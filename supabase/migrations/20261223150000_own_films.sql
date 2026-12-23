-- OneDream: a start button for the owner's own dreams, also while films are closed for everybody else.
--
-- How to run it: after 20261223120000_film_questions.sql. Supabase dashboard > SQL Editor > New query > paste this whole
-- file > Run. Safe to run twice. (Or `python3 setup_supabase.py migrate` in scripts/site-setup.)
--
-- Who is an owner: the accounts in film_question_dreamers (server only). Nobody else gets anything new here.
--
-- An owner's film goes in 3 steps while films are closed (film_settings.films_open = false), and spends no dream credit:
-- 1. request_dream_film() puts it in line with film_jobs.phase = 'storyboard'. The worker writes the storyboard only and
--    stops at status 'review' with the price of the pictures (dream_films.storyboard.price).
-- 2. confirm_dream_film(dream, 'storyboard') = the owner's yes to that price: the 5 pictures, then 'review' again.
-- 3. confirm_dream_film(dream, 'pictures')   = the yes to the video.
-- p_stage says what the page showed. When something else is waiting by now, nothing happens: a yes to one price is never
-- a yes to the next one. redraw_dream_film() starts again at step 1.
--
-- Privacy: dream_films.storyboard can be read by everybody who sees the dream, so with answers it has only the dream's own
-- words. The full storyboard for the dreamer's own eyes is in film_picks.board (only they read their rows).

create or replace function public.is_film_owner(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.film_question_dreamers q where q.user_id = p_user);
$$;
revoke execute on function public.is_film_owner(uuid) from public, anon, authenticated;
grant execute on function public.is_film_owner(uuid) to service_role;

-- For the film card: may I start films of my own dreams while films are closed?
create or replace function public.my_films_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_film_owner(auth.uid());
$$;
revoke execute on function public.my_films_open() from public, anon;
grant execute on function public.my_films_open() to authenticated;

comment on table public.film_question_dreamers is 'The owner''s accounts: their dreams may be sent to Qwen with a personal plan key, and they can start films of their own dreams while films are closed. Everybody else gets the fixed questions.';

alter table public.film_jobs drop constraint if exists film_jobs_phase_check;
alter table public.film_jobs add constraint film_jobs_phase_check check (phase in ('storyboard', 'stills', 'clips', 'full'));

alter table public.film_picks
  add column if not exists board jsonb;
alter table public.film_picks drop constraint if exists film_picks_board_check;
alter table public.film_picks add constraint film_picks_board_check
  check (board is null or (jsonb_typeof(board) = 'object' and pg_column_size(board) < 40000));
comment on column public.film_picks.board is 'The whole storyboard of this dream''s film, for the dreamer only. Written by the film worker.';

-- 1. Ask for a film.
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
  own boolean;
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
  own := not coalesce(s.films_open, false);  -- films are closed: only an owner may go on, step by step, without a credit
  if own and not public.is_film_owner(me) then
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

  if not own then
    perform public.spend_dream_credit(p_dream_id);
  end if;
  insert into public.dream_films (dream_id, user_id, style) values (p_dream_id, me, v_style) returning * into f;
  insert into public.film_jobs (film_id, people, choices, phase) values (f.id, v_people, v_choices, case when own then 'storyboard' else 'stills' end);
  return f;
end;
$$;

-- 2. The yes to the next step.
drop function if exists public.confirm_dream_film(text);
create or replace function public.confirm_dream_film(p_dream_id text, p_stage text default null)
returns public.dream_films
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.film_settings;
  f public.dream_films;
  now_at text;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into s from public.film_settings where id;
  if not coalesce(s.films_open, false) and not public.is_film_owner(me) then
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
  select case when j.phase = 'storyboard' then 'storyboard' else 'pictures' end into now_at from public.film_jobs j where j.film_id = f.id;
  if p_stage is not null and p_stage is distinct from now_at then
    return f;  -- the page is old: it shows another step (and another price) than the one that is waiting now
  end if;
  if now_at = 'storyboard' then
    update public.film_jobs set phase = 'stills', locked_until = null, error = null where film_id = f.id;
    update public.dream_films set status = 'queued', step = 'stills', tries = 0 where id = f.id returning * into f;
    return f;
  end if;
  update public.film_jobs set phase = 'clips', locked_until = null, error = null where film_id = f.id;
  update public.dream_films set status = 'queued', step = 'clips', tries = 0 where id = f.id returning * into f;
  return f;
end;
$$;
revoke execute on function public.confirm_dream_film(text, text) from public, anon;
grant execute on function public.confirm_dream_film(text, text) to authenticated;

-- 3. Start again with a note.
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
  own boolean;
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
  own := not coalesce(s.films_open, false);
  if own and not public.is_film_owner(me) then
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
  if coalesce(j.redraws, 0) >= (case when own then 5 else 2 end) then
    raise exception 'redraw_limit_reached' using errcode = 'P0001', hint = 'redraw_limit_reached';
  end if;

  update public.film_jobs
     set phase = case when own then 'storyboard' else 'stills' end,  -- an owner sees the new storyboard and the price first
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

-- 4. The worker of one owner takes only that owner's films (p_only), so a visitor's film can't stand in its way.
drop function if exists public.claim_dream_film(text, integer);
create or replace function public.claim_dream_film(p_worker text, p_lock_minutes integer default 60, p_only uuid default null)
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
     and (p_only is null or f.user_id = p_only)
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
revoke execute on function public.claim_dream_film(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_dream_film(text, integer, uuid) to service_role;

notify pgrst, 'reload schema';
