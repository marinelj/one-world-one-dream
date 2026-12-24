-- OneDream: the exact place where a dream happened, pointed out by the dreamer in Google Street View.
--
-- How to run it: after 20261223150000_own_films.sql. Supabase dashboard > SQL Editor > New query > paste this whole
-- file > Run. Safe to run twice. (Or `python3 setup_supabase.py migrate` in scripts/site-setup.)
--
-- Until it has run, the website does not show the "exact place" button.
--
-- Privacy: a spot can be somebody's home. Only the dreamer reads their own rows. When they tick "share", people who can
-- see that public dream get the spot from dream_spot(), one dream at a time, and never the words about how the place
-- looked in the dream. It goes with the dream and with the account.
--
-- What is kept: Google's id of the panorama and where the dreamer looked, plus the dreamer's own words. Google lets a
-- site keep the panorama id for good; it does not let a site keep the picture, the address or the coordinates.

create table if not exists public.dream_spots (
  dream_id text primary key references public.dreams (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  pano text not null check (pano ~ '^[A-Za-z0-9_:.-]{8,200}$'),
  heading real not null default 0 check (heading >= 0 and heading < 360),
  pitch real not null default 0 check (pitch between -90 and 90),
  fov real not null default 90 check (fov between 10 and 100),
  name text not null default '' check (char_length(name) <= 80),
  look text not null default '' check (char_length(look) <= 240),
  shared boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.dream_spots is 'Where a dream happened, in Google Street View. Private: only the dreamer reads the rows; others use dream_spot().';
comment on column public.dream_spots.pano is 'Google''s panorama id. heading, pitch and fov (degrees) are where the dreamer looked.';
comment on column public.dream_spots.name is 'What the dreamer calls the place, in their own words.';
comment on column public.dream_spots.look is 'How the place looked in the dream, in the dreamer''s own words. For the film director; never shown to others.';
comment on column public.dream_spots.shared is 'The dreamer lets everybody who can see this public dream stand there too.';

create index if not exists dream_spots_user_idx on public.dream_spots (user_id);

alter table public.dream_spots enable row level security;
revoke all on public.dream_spots from anon;

drop policy if exists "Keep the places of your own dreams" on public.dream_spots;
create policy "Keep the places of your own dreams" on public.dream_spots
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.dreams d where d.id = dream_id and d.user_id = (select auth.uid()))
  );

-- The shared place of one public dream, or null.
create or replace function public.dream_spot(p_dream_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('pano', s.pano, 'heading', s.heading, 'pitch', s.pitch, 'fov', s.fov, 'name', s.name)
  from public.dream_spots s
  join public.dreams d on d.id = s.dream_id
  where s.dream_id = p_dream_id and s.shared and d.is_public;
$$;

revoke execute on function public.dream_spot(text) from public;
grant execute on function public.dream_spot(text) to anon, authenticated;

notify pgrst, 'reload schema';
