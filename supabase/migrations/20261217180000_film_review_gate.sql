-- OneDream: Gate 3 two-step dream film confirmation (storyboard + 3 key stills review before filming 20 s video).
--
-- How to run it: after 20261215160000_dream_packs.sql. Safe to run twice.
--   python3 scripts/site-setup/setup_supabase.py migrate
--
-- Two-step flow:
-- 1. request_dream_film() spends 1 dream credit once and queues Phase 1 (film_jobs.phase = 'stills').
-- 2. The film worker generates & audits the storyboard (up to 5 rounds) + draws & visually inspects the 3 key stills,
--    uploads still1..3.jpg, stores the safe storyboard summary in dream_films.storyboard and the full plan in
--    server-only film_jobs.plan, and pauses at dream_films.status = 'review' (before spending 6 CNY on HappyWan video).
-- 3. On the website, the dreamer inspects the 3 key stills and 3 act summaries:
--    * confirm_dream_film(dream_id): approves the stills and queues Phase 2 (film_jobs.phase = 'clips', no extra credit).
--    * redraw_dream_film(dream_id, note, style, people, choices): up to 2 free redraws of storyboard + 3 stills per film.

-- 1. Allow 'review' in dream_films.status and dream_films.step, and add public-safe storyboard summary JSON.
do $$
declare
  c record;
begin
  for c in
    select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
     where nsp.nspname = 'public'
       and rel.relname = 'dream_films'
       and con.contype = 'c'
       and (pg_get_constraintdef(con.oid) ilike '%status%' or pg_get_constraintdef(con.oid) ilike '%step%')
  loop
    execute format('alter table public.dream_films drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.dream_films
  add constraint dream_films_status_check check (status in ('queued', 'running', 'review', 'done', 'failed')),
  add constraint dream_films_step_check check (step in ('director', 'stills', 'review', 'clips', 'join', 'upload')),
  add column if not exists storyboard jsonb check (storyboard is null or jsonb_typeof(storyboard) = 'object');

comment on column public.dream_films.storyboard is 'Public-safe 3-act storyboard summary and quality-gate scores shown with the 3 key stills before video filming.';

-- 2. Server-only phase, redraw count, dreamer revision note, and cached plan on film_jobs.
alter table public.film_jobs
  add column if not exists phase text not null default 'stills' check (phase in ('stills', 'clips', 'full')),
  add column if not exists redraws integer not null default 0 check (redraws between 0 and 5),
  add column if not exists note text check (note is null or char_length(note) <= 400),
  add column if not exists plan jsonb check (plan is null or jsonb_typeof(plan) = 'object');

-- 3. request_dream_film: queues Phase 1 ('stills'). Retrying a failed film preserves its current phase.
create or replace function public.request_dream_film(p_dream_id text, p_style text default 'auto', p_people text default 'auto',
                                                     p_choices jsonb default '{}'::jsonb)
returns public.dream_films
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  owner uuid;
  s public.film_settings;
  f public.dream_films;
  n integer;
  v_style text := lower(coalesce(nullif(trim(p_style), ''), 'auto'));
  v_people text := lower(coalesce(nullif(trim(p_people), ''), 'auto'));
  v_choices jsonb := coalesce(p_choices, '{}'::jsonb);
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  if v_style !~ '^[a-z0-9_]{1,40}$' or v_people !~ '^[a-z0-9_]{1,40}$' then
    raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
  end if;
  if jsonb_typeof(v_choices) <> 'object' or exists (
       select 1 from jsonb_each(v_choices) e
        where e.key not in ('place', 'tone', 'voice', 'recurring', 'age', 'gender', 'job')
           or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^[a-z0-9_]{1,40}$') then
    raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
  end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_choices
    from jsonb_each(v_choices) e where (e.value #>> '{}') <> 'auto' and e.key <> 'recurring';
  select d.user_id into owner from public.dreams d where d.id = p_dream_id;
  if owner is distinct from me then
    raise exception 'Only the dreamer can make a film of this dream.' using errcode = '42501', hint = 'not_your_dream';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));

  select * into s from public.film_settings where id;
  if not coalesce(s.films_open, false) then
    raise exception 'films_closed' using errcode = 'P0001', hint = 'films_closed';
  end if;

  select * into f from public.dream_films where dream_id = p_dream_id;
  if found then
    if f.status = 'failed' then
      if f.tries >= 3 then
        raise exception 'film_gave_up' using errcode = 'P0001', hint = 'film_gave_up';
      end if;
      update public.dream_films set status = 'queued', step = null where id = f.id returning * into f;
    end if;
    return f;
  end if;

  select count(*) into n from public.dream_films where user_id = me and created_at > now() - interval '1 day';
  if n >= s.per_user_daily_limit then
    raise exception 'films_user_limit' using errcode = 'P0001', hint = 'films_user_limit';
  end if;
  select count(*) into n from public.dream_films where created_at > now() - interval '1 day';
  if n >= s.daily_limit then
    raise exception 'films_busy' using errcode = 'P0001', hint = 'films_busy';
  end if;

  perform public.spend_dream_credit(p_dream_id);
  insert into public.dream_films (dream_id, user_id, style) values (p_dream_id, me, v_style) returning * into f;
  insert into public.film_jobs (film_id, people, choices, phase) values (f.id, v_people, v_choices, 'stills');
  return f;
end;
$$;

revoke execute on function public.request_dream_film(text, text, text, jsonb) from public, anon;
grant execute on function public.request_dream_film(text, text, text, jsonb) to authenticated;

-- 4. confirm_dream_film: Gate 3 approval -> queues Phase 2 ('clips') with no extra credit charge.
create or replace function public.confirm_dream_film(p_dream_id text)
returns public.dream_films
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.film_settings;
  f public.dream_films;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into s from public.film_settings where id;
  if not coalesce(s.films_open, false) then
    raise exception 'films_closed' using errcode = 'P0001', hint = 'films_closed';
  end if;
  select * into f from public.dream_films where dream_id = p_dream_id;
  if not found then
    raise exception 'film_not_found' using errcode = 'P0001', hint = 'film_not_found';
  end if;
  if f.user_id is distinct from me then
    raise exception 'Only the dreamer can confirm this dream film.' using errcode = '42501', hint = 'not_your_dream';
  end if;
  if f.status <> 'review' then
    return f;
  end if;
  update public.film_jobs set phase = 'clips', locked_until = null, error = null where film_id = f.id;
  update public.dream_films set status = 'queued', step = 'clips', tries = 0 where id = f.id returning * into f;
  return f;
end;
$$;

revoke execute on function public.confirm_dream_film(text) from public, anon;
grant execute on function public.confirm_dream_film(text) to authenticated;

-- 5. redraw_dream_film: Gate 3 rejection -> re-runs storyboard + 3 stills (up to 2 free redraws per film).
create or replace function public.redraw_dream_film(p_dream_id text, p_note text default '',
                                                    p_style text default null, p_people text default null,
                                                    p_choices jsonb default null)
returns public.dream_films
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.film_settings;
  f public.dream_films;
  j public.film_jobs;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 400), '');
  v_style text := case when p_style is null then null else lower(coalesce(nullif(trim(p_style), ''), 'auto')) end;
  v_people text := case when p_people is null then null else lower(coalesce(nullif(trim(p_people), ''), 'auto')) end;
  v_choices jsonb := p_choices;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  if (v_style is not null and v_style !~ '^[a-z0-9_]{1,40}$') or (v_people is not null and v_people !~ '^[a-z0-9_]{1,40}$') then
    raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
  end if;
  if v_choices is not null then
    if jsonb_typeof(v_choices) <> 'object' or exists (
         select 1 from jsonb_each(v_choices) e
          where e.key not in ('place', 'tone', 'voice', 'recurring', 'age', 'gender', 'job')
             or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^[a-z0-9_]{1,40}$') then
      raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
    end if;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_choices
      from jsonb_each(v_choices) e where (e.value #>> '{}') <> 'auto' and e.key <> 'recurring';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into s from public.film_settings where id;
  if not coalesce(s.films_open, false) then
    raise exception 'films_closed' using errcode = 'P0001', hint = 'films_closed';
  end if;
  select * into f from public.dream_films where dream_id = p_dream_id;
  if not found then
    raise exception 'film_not_found' using errcode = 'P0001', hint = 'film_not_found';
  end if;
  if f.user_id is distinct from me then
    raise exception 'Only the dreamer can redraw this dream film.' using errcode = '42501', hint = 'not_your_dream';
  end if;
  if f.status <> 'review' then
    raise exception 'film_not_in_review' using errcode = 'P0001', hint = 'film_not_in_review';
  end if;
  select * into j from public.film_jobs where film_id = f.id;
  if coalesce(j.redraws, 0) >= 2 then
    raise exception 'redraw_limit_reached' using errcode = 'P0001', hint = 'redraw_limit_reached';
  end if;

  update public.film_jobs
     set phase = 'stills',
         redraws = coalesce(redraws, 0) + 1,
         note = v_note,
         plan = null,
         people = coalesce(v_people, people),
         choices = coalesce(v_choices, choices),
         locked_until = null,
         error = null
   where film_id = f.id;

  update public.dream_films
     set status = 'queued',
         step = null,
         tries = 0,
         storyboard = null,
         style = coalesce(v_style, style)
   where id = f.id
   returning * into f;
  return f;
end;
$$;

revoke execute on function public.redraw_dream_film(text, text, text, text, jsonb) from public, anon;
grant execute on function public.redraw_dream_film(text, text, text, text, jsonb) to authenticated;

-- 6. claim_dream_film: returns phase, redraws, note and plan; never touches films waiting in 'review'.
drop function if exists public.claim_dream_film(text, integer);

create function public.claim_dream_film(p_worker text, p_lock_minutes integer default 60)
returns table (film_id uuid, dream_id text, tries integer, dream_text text, lang text, city text, country text, tone text,
               style text, people text, choices jsonb, phase text, redraws integer, note text, plan jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  fid uuid;
begin
  update public.dream_films f set status = 'failed'
    from public.film_jobs j
   where j.film_id = f.id and f.status = 'running' and j.locked_until < now() and f.tries >= 3;

  select f.id into fid
    from public.dream_films f
    join public.film_jobs j on j.film_id = f.id
   where (f.status = 'queued' or (f.status = 'running' and j.locked_until < now())) and f.tries < 3
   order by f.created_at
   limit 1
   for update of f skip locked;
  if fid is null then
    return;
  end if;

  update public.dream_films f set status = 'running', step = null, tries = f.tries + 1 where f.id = fid;
  update public.film_jobs j
     set worker = left(p_worker, 80), locked_until = now() + make_interval(mins => greatest(p_lock_minutes, 5)),
         started_at = coalesce(j.started_at, now()), error = null
   where j.film_id = fid;

  return query
    select f.id, f.dream_id, f.tries, d.text, d.lang, d.city, d.country, d.tone,
           f.style, j.people, j.choices, j.phase, j.redraws, j.note, j.plan
      from public.dream_films f
      join public.dreams d on d.id = f.dream_id
      join public.film_jobs j on j.film_id = f.id
     where f.id = fid;
end;
$$;

revoke execute on function public.claim_dream_film(text, integer) from public, anon, authenticated;
grant execute on function public.claim_dream_film(text, integer) to service_role;

notify pgrst, 'reload schema';
