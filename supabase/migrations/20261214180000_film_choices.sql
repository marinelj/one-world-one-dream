-- OneDream: the dreamer's other choices for a dream film: where it takes place, the tone, the language of the voices,
-- whether the dream keeps coming back, and the dreamer's age, gender and work. Each one changes the film's pictures or
-- sound (the pipeline adds its fixed text to every still and clip prompt), so they are more than search filters.
--
-- How to run it: after 20261214000000_film_options.sql. Supabase dashboard > SQL Editor > New query > paste this
-- whole file > Run. Run it once. (Or `supabase db push` if you use the Supabase CLI.)
--
-- The lists live in data/film-options.json (places, tones, voices, recurring, ages, genders, jobs). Here only the ids
-- are kept, in film_jobs.choices, for example {"place": "east_asia", "tone": "dusk", "age": "65_plus"}. Age, gender and
-- work are personal, so they stay in the server-only table: browsers never read them. "auto" choices are not stored.

alter table public.film_jobs
  add column choices jsonb not null default '{}'::jsonb check (jsonb_typeof(choices) = 'object');

comment on column public.film_jobs.choices is 'The dreamer''s other film choices, key -> id from data/film-options.json: place, tone, voice, recurring, age, gender, job. Server only.';

-- ---------------------------------------------------------------------------
-- Ask for a film with all the choices. The three-argument version is dropped, so older calls still work (every
-- choice defaults to auto) and there is no ambiguous overload.
-- ---------------------------------------------------------------------------
drop function if exists public.request_dream_film(text, text, text);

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
  -- The other choices: only these keys, each one id (the film worker checks the id against data/film-options.json).
  if jsonb_typeof(v_choices) <> 'object' or exists (
       select 1 from jsonb_each(v_choices) e
        where e.key not in ('place', 'tone', 'voice', 'recurring', 'age', 'gender', 'job')
           or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^[a-z0-9_]{1,40}$') then
    raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
  end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_choices
    from jsonb_each(v_choices) e where (e.value #>> '{}') <> 'auto';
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
      -- Trying again keeps the first choices: the steps already made on the worker used them.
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

  perform public.spend_dream_credit(p_dream_id);  -- raises no_dream_credits when the balance is 0
  insert into public.dream_films (dream_id, user_id, style) values (p_dream_id, me, v_style) returning * into f;
  insert into public.film_jobs (film_id, people, choices) values (f.id, v_people, v_choices);
  return f;
end;
$$;

revoke execute on function public.request_dream_film(text, text, text, jsonb) from public, anon;
grant execute on function public.request_dream_film(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- The film worker also gets the other choices. A function's result columns can't change in place, so it is
-- dropped and made again (same body as before, plus choices).
-- ---------------------------------------------------------------------------
drop function if exists public.claim_dream_film(text, integer);

create function public.claim_dream_film(p_worker text, p_lock_minutes integer default 60)
returns table (film_id uuid, dream_id text, tries integer, dream_text text, lang text, city text, country text, tone text,
               style text, people text, choices jsonb)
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
    select f.id, f.dream_id, f.tries, d.text, d.lang, d.city, d.country, d.tone, f.style, j.people, j.choices
      from public.dream_films f
      join public.dreams d on d.id = f.dream_id
      join public.film_jobs j on j.film_id = f.id
     where f.id = fid;
end;
$$;

revoke execute on function public.claim_dream_film(text, integer) from public, anon, authenticated;
grant execute on function public.claim_dream_film(text, integer) to service_role;

-- PostgREST reads the new function signatures at once.
notify pgrst, 'reload schema';
