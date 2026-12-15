-- OneDream: "Who has the same dream as you" becomes a small recommender.
--
-- How to run it: after 20261212000000_foundation.sql (it needs nothing from the film files).
-- Supabase dashboard > SQL Editor > New query > paste this whole file > Run. Safe to run twice.
--
-- The list on the website mixes two things:
-- * what the dreams say: how alike two dreams are (js/match.js, in the browser, free), and
-- * what people do: item-to-item collaborative filtering, here. "People who liked, commented on,
--   connected or opened this dream (and the dreams you engaged with) also did that to these dreams."
-- The browser blends them and sorts the list (js/recs.js). Until real people use the site, the
-- people part is empty and the list falls back to how alike the dreams are.
--
-- Privacy rules this file keeps:
-- * dream_views is private: each person reads only their own rows, and nobody writes it directly.
-- * same_dream_neighbors() returns dream ids, a score and how many people back each one, never who.
-- * It only answers for a dream the caller can see, and only returns dreams the caller can see.
-- * Ethnicity and other profile fields are never read here.
--
-- Engagement weights (a first guess, to tune once there is real traffic): your own dream 3,
-- connection 3, comment 2, message 2, like 1, opened 0.5 (up to 1 with repeat visits).
-- One person's weight on one dream is capped at 4, so a very busy person cannot swamp the score.
-- Plan: move to Gorse once likes pass about 100,000 (docs/product-architecture.md, item 8).

-- ---------------------------------------------------------------------------
-- 1. Which dreams a signed-in person opened. One row per person and dream.
-- ---------------------------------------------------------------------------
create table if not exists public.dream_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  dream_id text not null references public.dreams (id) on delete cascade,
  views integer not null default 1 check (views between 1 and 999),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (user_id, dream_id)
);

comment on table public.dream_views is 'Dreams a signed-in person opened, for "same dream" recommendations. Private: only the person can read their rows; written only by note_dream_view().';

create index if not exists dream_views_dream_id_idx on public.dream_views (dream_id);

alter table public.dream_views enable row level security;

drop policy if exists "Read your own dream views" on public.dream_views;
create policy "Read your own dream views" on public.dream_views
  for select to authenticated using (user_id = (select auth.uid()));

revoke insert, update, delete on public.dream_views from anon, authenticated;

-- The engagement query looks up dreams by person as well as by dream.
create index if not exists comments_user_id_idx on public.comments (user_id);
create index if not exists links_user_id_idx on public.links (user_id);

-- ---------------------------------------------------------------------------
-- 2. Note that the signed-in person opened a dream. Visits in the same 10 minutes count once;
--    your own dreams are not counted (writing one already counts more).
-- ---------------------------------------------------------------------------
create or replace function public.note_dream_view(p_dream_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    return;
  end if;
  if not exists (
    select 1 from public.dreams d
    where d.id = p_dream_id
      and (d.is_sample or d.is_public)
      and d.user_id is distinct from me
  ) then
    return;
  end if;
  insert into public.dream_views as v (user_id, dream_id)
  values (me, p_dream_id)
  on conflict (user_id, dream_id) do update
    set views = least(v.views + 1, 999), last_at = now()
    where v.last_at < now() - interval '10 minutes';
end;
$$;

revoke execute on function public.note_dream_view(text) from public, anon;
grant execute on function public.note_dream_view(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Item-to-item collaborative filtering for one dream.
--    score(c) = sum over seeds s of weight(s) x cosine(s, c), where cosine is taken over the people
--    who engaged with both (the caller is left out, so the evidence always comes from other people).
--    Seeds: the dream asked about (weight 1) and up to 50 dreams the caller engaged with most (0.5).
-- ---------------------------------------------------------------------------
create or replace function public.same_dream_neighbors(p_dream_id text, p_limit integer default 200)
returns table (dream_id text, score double precision, people integer)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as uid
  ),
  can_see as (
    select exists (
      select 1 from public.dreams d, me
      where d.id = p_dream_id and (d.is_sample or d.is_public or d.user_id = me.uid)
    ) as ok
  ),
  ev as (
    select l.user_id, l.dream_id, 1.0::double precision as w from public.likes l
    union all
    select c.user_id, c.dream_id, 2.0 from public.comments c
    union all
    select m.from_user_id, m.to_dream_id, 2.0 from public.messages m
    union all
    select k.user_id, k.from_dream, 3.0 from public.links k
    union all
    select k.user_id, k.to_dream, 3.0 from public.links k
    union all
    select v.user_id, v.dream_id, least(1.0, 0.4 + 0.1 * v.views) from public.dream_views v
    union all
    select d.user_id, d.id, 3.0 from public.dreams d where d.user_id is not null
  ),
  e as (
    select ev.user_id, ev.dream_id, least(sum(ev.w), 4.0) as w
    from ev
    group by ev.user_id, ev.dream_id
  ),
  seeds as (
    select p_dream_id as dream_id, 1.0::double precision as s
    union all
    select h.dream_id, 0.5 from (
      select e.dream_id from e, me
      where e.user_id = me.uid and e.dream_id <> p_dream_id
      order by e.w desc, e.dream_id
      limit 50
    ) h
  ),
  -- Other people who engaged with a seed, and every other dream each of them engaged with.
  pairs as (
    select s.dream_id as seed, s.s, e1.user_id, e1.w as w1, e2.dream_id as cand, e2.w as w2
    from seeds s
    join e e1 on e1.dream_id = s.dream_id
    join e e2 on e2.user_id = e1.user_id and e2.dream_id <> s.dream_id
    where e1.user_id is distinct from (select uid from me)
  ),
  norms as (
    select e.dream_id, sqrt(sum(e.w * e.w)) as n
    from e
    where e.user_id is distinct from (select uid from me)
      and e.dream_id in (select p.seed from pairs p union select p.cand from pairs p)
    group by e.dream_id
  ),
  scored as (
    select p.cand, sum(p.s * p.w1 * p.w2 / (ns.n * nc.n)) as score, count(distinct p.user_id)::integer as people
    from pairs p
    join norms ns on ns.dream_id = p.seed
    join norms nc on nc.dream_id = p.cand
    group by p.cand
  )
  select x.cand, x.score, x.people
  from scored x
  join public.dreams d on d.id = x.cand
  cross join me
  where (select ok from can_see)
    and x.cand <> p_dream_id
    and (d.is_sample or d.is_public or d.user_id = me.uid)
  order by x.score desc, x.cand
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

revoke execute on function public.same_dream_neighbors(text, integer) from public;
grant execute on function public.same_dream_neighbors(text, integer) to anon, authenticated;
