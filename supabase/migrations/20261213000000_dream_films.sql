-- OneDream phase 3: dream films (one dream made into a 20-second film).
--
-- How to run it: after 20261212000000_foundation.sql. Supabase dashboard > SQL Editor > New query > paste this
-- whole file > Run. Run it once. (Or `supabase db push` if you use the Supabase CLI.)
--
-- How a film is made:
-- 1. The dreamer presses "Make my dream film". The browser calls request_dream_film(dream_id). It checks that the
--    dream is theirs, that films are open and the daily limits, spends 1 dream credit and puts the film in line.
-- 2. The film worker (dreamclip/worker/worker.py, on a computer that holds the AI keys) calls claim_dream_film(),
--    runs the pipeline (Qwen4-Max director, Nano Banana 3 stills, HappyWan clips, join), uploads the film to the
--    private `films` bucket and marks it done.
-- 3. The browser shows the film through a signed link. Whoever can see the dream can watch its film.
--
-- Rules this file keeps:
-- * Films stay closed until the site owner sets film_settings.films_open = true. Opening them is the owner's
--   "yes" to paid AI calls: each film costs about 7.7 CNY.
-- * One credit makes one film of one dream. A failed film can be tried again for free, up to 3 tries in all.
-- * Browsers can read films, never write them. Costs, errors and worker details are server only.

-- ---------------------------------------------------------------------------
-- 1. Film settings: one row the owner changes in the Table Editor.
-- ---------------------------------------------------------------------------
create table public.film_settings (
  id boolean primary key default true check (id),
  films_open boolean not null default false,
  daily_limit integer not null default 10 check (daily_limit between 0 and 1000),
  per_user_daily_limit integer not null default 2 check (per_user_daily_limit between 0 and 100),
  worker_seen_at timestamptz,
  worker_note text check (char_length(worker_note) <= 200),
  updated_at timestamptz not null default now()
);

comment on table public.film_settings is 'One row. films_open = true lets people spend dream credits on films (paid AI calls, about 7.7 CNY each).';
comment on column public.film_settings.daily_limit is 'Films that can be started in any 24 hours, for the whole site.';
comment on column public.film_settings.per_user_daily_limit is 'Films one person can start in any 24 hours.';
comment on column public.film_settings.worker_seen_at is 'Last time the film worker checked in. The site says the studio is resting when this is old.';

insert into public.film_settings (id) values (true) on conflict (id) do nothing;

alter table public.film_settings enable row level security;

create policy "Everyone can read the film settings" on public.film_settings
  for select to anon, authenticated using (true);

revoke insert, update, delete on public.film_settings from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Films: one per dream. What the browser may see.
-- ---------------------------------------------------------------------------
create table public.dream_films (
  id uuid primary key default gen_random_uuid(),
  dream_id text not null unique references public.dreams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  step text check (step in ('director', 'stills', 'clips', 'join', 'upload')),
  tries integer not null default 0 check (tries between 0 and 10),
  title text check (char_length(title) <= 120),
  tone text check (tone in ('sunny', 'dusk', 'uncanny', 'eerie')),
  seconds integer check (seconds between 1 and 120),
  video_path text check (char_length(video_path) <= 200),
  poster_path text check (char_length(poster_path) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.dream_films is 'A dream made into a film. Readable by whoever can see the dream; written only by the server and the film worker.';
comment on column public.dream_films.step is 'While running: director (storyboard), stills (key pictures), clips (video), join, upload.';
comment on column public.dream_films.video_path is 'Path in the private films bucket, for example <film id>/film.mp4.';

create index dream_films_queue_idx on public.dream_films (status, created_at);
create index dream_films_user_idx on public.dream_films (user_id, created_at desc);

alter table public.dream_films enable row level security;

create policy "Watch films of dreams you can see" on public.dream_films
  for select to anon, authenticated
  using (exists (select 1 from public.dreams d where d.id = dream_films.dream_id));

revoke insert, update, delete on public.dream_films from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Server-only tables: the worker's lock and last error, and every cost.
--    Row Level Security is on with no rules, so browsers can never read them.
-- ---------------------------------------------------------------------------
create table public.film_jobs (
  film_id uuid primary key references public.dream_films (id) on delete cascade,
  worker text,
  locked_until timestamptz,
  error text,
  started_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.film_jobs enable row level security;
revoke all on public.film_jobs from anon, authenticated;

create table public.cost_ledger (
  id bigint generated always as identity primary key,
  film_id uuid,
  service text not null check (service in ('director', 'stills', 'clips', 'other')),
  cny numeric(9, 3) not null check (cny >= 0),
  detail text,
  created_at timestamptz not null default now()
);

comment on table public.cost_ledger is 'Every paid AI call the film worker made, in CNY at list price. No foreign key, so costs stay after a dream is deleted.';

create index cost_ledger_created_at_idx on public.cost_ledger (created_at);

alter table public.cost_ledger enable row level security;
revoke all on public.cost_ledger from anon, authenticated;

-- updated_at for the tables above.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger film_settings_touch before update on public.film_settings
  for each row execute function public.touch_updated_at();
create trigger dream_films_touch before update on public.dream_films
  for each row execute function public.touch_updated_at();
create trigger film_jobs_touch before update on public.film_jobs
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Ask for a film (browser, signed in). Spends 1 credit the first time.
--    Asking again for a failed film puts it back in line for free.
-- ---------------------------------------------------------------------------
create or replace function public.request_dream_film(p_dream_id text)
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
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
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
  insert into public.dream_films (dream_id, user_id) values (p_dream_id, me) returning * into f;
  insert into public.film_jobs (film_id) values (f.id);
  return f;
end;
$$;

revoke execute on function public.request_dream_film(text) from public, anon;
grant execute on function public.request_dream_film(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The film worker takes the oldest film in line (secret key only).
--    A film whose worker stopped answering goes back in line; after 3 tries it fails.
-- ---------------------------------------------------------------------------
create or replace function public.claim_dream_film(p_worker text, p_lock_minutes integer default 60)
returns table (film_id uuid, dream_id text, tries integer, dream_text text, lang text, city text, country text, tone text)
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
    select f.id, f.dream_id, f.tries, d.text, d.lang, d.city, d.country, d.tone
      from public.dream_films f join public.dreams d on d.id = f.dream_id
     where f.id = fid;
end;
$$;

revoke execute on function public.claim_dream_film(text, integer) from public, anon, authenticated;
grant execute on function public.claim_dream_film(text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Private storage for the films. Supabase makes the storage schema; a plain
--    Postgres (some tests) has none, so this part is skipped there.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No Supabase Storage here: skipped the films bucket.';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('films', 'films', false, 52428800, array['video/mp4', 'image/jpeg'])
  on conflict (id) do nothing;
  execute $policy$
    create policy "OneDream: watch films of dreams you can see" on storage.objects
      for select to anon, authenticated
      using (
        bucket_id = 'films'
        and exists (
          select 1 from public.dream_films f
           where f.id::text = (storage.foldername(name))[1] and f.status = 'done'
        )
      )
  $policy$;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Live updates: the dream page changes as the film moves along.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.dream_films, public.film_settings;
  end if;
end;
$$;
