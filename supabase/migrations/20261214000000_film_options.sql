-- OneDream: the dreamer's choices for a dream film: the film style and how the people look.
--
-- How to run it: after 20261213000000_dream_films.sql. Supabase dashboard > SQL Editor > New query > paste this
-- whole file > Run. Run it once. (Or `supabase db push` if you use the Supabase CLI.)
--
-- The lists themselves live in data/film-options.json (website, director and film worker read the same file), so
-- adding a style later needs no database change. Here only the ids are stored:
-- * dream_films.style: the film style ('auto' = a real-looking film unless the dream asks for another look).
--   Everyone who can see the film may see its style.
-- * film_jobs.people: how the people in the film look ('auto' = like where the dreamer lives). It can hint at the
--   dreamer's own background, so it is kept in the server-only table: browsers never read it.
-- The choices are made once, when the film is asked for. Trying a failed film again keeps them.

alter table public.dream_films
  add column style text not null default 'auto' check (style ~ '^[a-z0-9_]{1,40}$');

comment on column public.dream_films.style is 'Film style id from data/film-options.json (styles), for example painted_fantasy. auto = the dream decides.';

alter table public.film_jobs
  add column people text not null default 'auto' check (people ~ '^[a-z0-9_]{1,40}$');

comment on column public.film_jobs.people is 'How the people in the film look, id from data/film-options.json (people), for example east_asia. auto = like where the dreamer lives. Server only.';

-- ---------------------------------------------------------------------------
-- Ask for a film with the two choices. The old one-argument version is dropped, so a call with only
-- p_dream_id still works (both choices default to auto) and there is no ambiguous overload.
-- ---------------------------------------------------------------------------
drop function if exists public.request_dream_film(text);

create or replace function public.request_dream_film(p_dream_id text, p_style text default 'auto', p_people text default 'auto')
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
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  if v_style !~ '^[a-z0-9_]{1,40}$' or v_people !~ '^[a-z0-9_]{1,40}$' then
    raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
  end if;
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
  insert into public.film_jobs (film_id, people) values (f.id, v_people);
  return f;
end;
$$;

revoke execute on function public.request_dream_film(text, text, text) from public, anon;
grant execute on function public.request_dream_film(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The film worker also gets the two choices. A function's result columns can't change in place, so it is
-- dropped and made again (same body as before, plus style and people).
-- ---------------------------------------------------------------------------
drop function if exists public.claim_dream_film(text, integer);

create function public.claim_dream_film(p_worker text, p_lock_minutes integer default 60)
returns table (film_id uuid, dream_id text, tries integer, dream_text text, lang text, city text, country text, tone text,
               style text, people text)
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
    select f.id, f.dream_id, f.tries, d.text, d.lang, d.city, d.country, d.tone, f.style, j.people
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
