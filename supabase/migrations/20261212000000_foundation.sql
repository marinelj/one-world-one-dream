-- OneDream phase 1 (foundation): accounts, dreams, likes, comments, messages,
-- connections between dreams, and dream credits.
--
-- How to run it: Supabase dashboard > SQL Editor > New query > paste this whole
-- file > Run. Run it once, on an empty project. (Or `supabase db push` if you use
-- the Supabase CLI.)
--
-- Rules this file keeps:
-- * Row Level Security is on for every table, so the browser can only read and
--   write what the rules below allow, even with the public key.
-- * A new account gets 1 free dream credit. A credit is spent when a dream is
--   made into a film (phase 3). Packs of 10 more credits for 99 CNY come later
--   through `orders`; no payment code exists yet.
-- * Dreams are private by default. The owner decides when one becomes public.
-- * Ethnicity is optional, never shown and never used for matching.

-- ---------------------------------------------------------------------------
-- 0. Helper: is this statement coming from a visitor's browser?
--    PostgREST switches to the `anon` or `authenticated` role for browser calls.
--    The server's secret key uses `service_role`; the SQL editor uses `postgres`.
-- ---------------------------------------------------------------------------
create or replace function public.is_client_call()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user in ('anon', 'authenticated');
$$;

-- ---------------------------------------------------------------------------
-- 1. Profiles: one row per account, made automatically at sign-up.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  birth_year smallint check (birth_year between 1900 and 2100),
  gender text check (char_length(gender) <= 40),
  occupation text check (char_length(occupation) <= 60),
  ethnicity text check (char_length(ethnicity) <= 60),
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.profiles.display_name is 'Anonymous dream name, for example "Quiet Heron 42". Shown with dreams and comments instead of the email.';
comment on column public.profiles.birth_year is 'Optional. Birth year, not age, because age changes every year.';
comment on column public.profiles.ethnicity is 'Optional. Never shown publicly and never used for search, matching or recommendations.';
comment on column public.profiles.consent_at is 'When the person ticked the consent box before saving their first dream.';

alter table public.profiles enable row level security;

create policy "Read your own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy "Update your own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Browsers may change only the optional fields. The dream name, the account id
-- and the dates stay as the server set them. Writing any value to consent_at
-- records "now" (and only the first time).
create or replace function public.profiles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_client_call() then
    new.id := old.id;
    new.display_name := old.display_name;
    new.created_at := old.created_at;
    if new.consent_at is distinct from old.consent_at then
      new.consent_at := coalesce(old.consent_at, now());
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------------
-- 2. Dreams: the 1,000 sample dreams (is_sample) and the ones people post.
-- ---------------------------------------------------------------------------
create table public.dreams (
  id text primary key default ('d' || replace(gen_random_uuid()::text, '-', '')),
  user_id uuid references public.profiles (id) on delete cascade,
  author_name text not null default '',
  is_sample boolean not null default false,
  is_public boolean not null default false,
  text text not null check (char_length(text) between 15 and 1200),
  lang text not null check (char_length(lang) between 2 and 8),
  tone text check (tone in ('sunny', 'dusk', 'uncanny', 'eerie')),
  city text check (char_length(city) <= 80),
  country text check (char_length(country) <= 80),
  region text check (char_length(region) <= 40),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  color text check (char_length(color) <= 20),
  symbols text[] not null default '{}',
  figures text[] not null default '{}',
  objects text[] not null default '{}',
  feelings text[] not null default '{}',
  weather text check (char_length(weather) <= 30),
  signals text[] not null default '{}',
  times_dreamt integer not null default 1 check (times_dreamt between 1 and 999),
  age_range text check (char_length(age_range) <= 20),
  gender text check (char_length(gender) <= 40),
  occupation text check (char_length(occupation) <= 60),
  script jsonb,
  phrase jsonb,
  base_likes integer not null default 0 check (base_likes >= 0),
  like_count integer not null default 0 check (like_count >= 0),
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_sample or user_id is not null)
);

comment on table public.dreams is 'Night dreams. Sample dreams have no owner. Posted dreams are private until the owner makes them public.';
comment on column public.dreams.author_name is 'The owner''s anonymous dream name when the dream was posted.';
comment on column public.dreams.times_dreamt is 'How many times the dreamer has had this dream (the game''s counter).';
comment on column public.dreams.age_range is 'Age range at the time of the dream, worked out from the profile''s birth year.';
comment on column public.dreams.script is 'Scene script for the 3D dream walk (js/walk.js).';
comment on column public.dreams.phrase is 'Sample dreams only: the phrase parts that rebuild the text in 10 languages.';
comment on column public.dreams.base_likes is 'Sample dreams only: the made-up like count they started with.';
comment on column public.dreams.like_count is 'Real likes, kept up to date by a trigger on likes.';

create index dreams_created_at_idx on public.dreams (created_at desc);
create index dreams_user_id_idx on public.dreams (user_id);
create index dreams_public_idx on public.dreams (created_at desc) where is_public and not is_sample;

alter table public.dreams enable row level security;

create policy "Read public, sample and your own dreams" on public.dreams
  for select to anon, authenticated
  using (is_public or is_sample or user_id = (select auth.uid()));

create policy "Post your own dreams" on public.dreams
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not is_sample);

create policy "Edit your own dreams" on public.dreams
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not is_sample);

create policy "Delete your own dreams" on public.dreams
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- What a browser cannot fake: who posted, the dream name, sample status, like
-- counts and dates. Posting needs the consent box first.
create or replace function public.dreams_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  p record;
begin
  if not public.is_client_call() then
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    select display_name, consent_at into p
      from public.profiles where id = (select auth.uid());
    if not found then
      raise exception 'Sign in to post a dream.' using errcode = '42501', hint = 'sign_in';
    end if;
    if p.consent_at is null then
      raise exception 'Please tick the consent box before saving a dream.' using errcode = 'P0001', hint = 'consent_required';
    end if;
    new.user_id := (select auth.uid());
    new.author_name := p.display_name;
    new.consent_at := p.consent_at;
    new.is_sample := false;
    new.phrase := null;
    new.base_likes := 0;
    new.like_count := 0;
    new.created_at := now();
  else
    new.id := old.id;
    new.user_id := old.user_id;
    new.author_name := old.author_name;
    new.consent_at := old.consent_at;
    new.is_sample := old.is_sample;
    new.phrase := old.phrase;
    new.base_likes := old.base_likes;
    new.like_count := old.like_count;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger dreams_guard before insert or update on public.dreams
  for each row execute function public.dreams_guard();

-- ---------------------------------------------------------------------------
-- 3. Likes: each person sees only their own; totals live in dreams.like_count.
-- ---------------------------------------------------------------------------
create table public.likes (
  dream_id text not null references public.dreams (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (dream_id, user_id)
);

create index likes_user_id_idx on public.likes (user_id);

alter table public.likes enable row level security;

create policy "Read your own likes" on public.likes
  for select to authenticated using (user_id = (select auth.uid()));

create policy "Like dreams you can see" on public.likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.dreams d where d.id = likes.dream_id)
  );

create policy "Remove your own likes" on public.likes
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.likes_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.dreams set like_count = like_count + 1 where id = new.dream_id;
    return new;
  else
    update public.dreams set like_count = greatest(like_count - 1, 0) where id = old.dream_id;
    return old;
  end if;
end;
$$;

revoke execute on function public.likes_count() from public, anon, authenticated;

create trigger likes_count after insert or delete on public.likes
  for each row execute function public.likes_count();

-- ---------------------------------------------------------------------------
-- 4. Comments on dreams you can see.
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  dream_id text not null references public.dreams (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  text text not null check (char_length(text) between 1 and 400),
  created_at timestamptz not null default now()
);

create index comments_dream_id_idx on public.comments (dream_id);

alter table public.comments enable row level security;

create policy "Read comments on dreams you can see" on public.comments
  for select to anon, authenticated
  using (exists (select 1 from public.dreams d where d.id = comments.dream_id));

create policy "Comment on dreams you can see" on public.comments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.dreams d where d.id = comments.dream_id)
  );

create policy "Delete your own comments" on public.comments
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. Messages to a dreamer, sent from one of their dreams.
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  to_dream_id text not null references public.dreams (id) on delete cascade,
  to_user_id uuid references public.profiles (id) on delete cascade,
  from_user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  text text not null check (char_length(text) between 1 and 500),
  created_at timestamptz not null default now()
);

create index messages_to_user_idx on public.messages (to_user_id);
create index messages_from_user_idx on public.messages (from_user_id);

alter table public.messages enable row level security;

create policy "Read messages you sent or got" on public.messages
  for select to authenticated
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));

create policy "Message the owner of a dream you can see" on public.messages
  for insert to authenticated
  with check (
    from_user_id = (select auth.uid())
    and exists (select 1 from public.dreams d where d.id = messages.to_dream_id)
  );

create policy "Delete messages you sent or got" on public.messages
  for delete to authenticated
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. Connections: link one of your dreams to another dream.
-- ---------------------------------------------------------------------------
create table public.links (
  id uuid primary key default gen_random_uuid(),
  from_dream text not null references public.dreams (id) on delete cascade,
  to_dream text not null references public.dreams (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (from_dream, to_dream),
  check (from_dream <> to_dream)
);

create index links_to_dream_idx on public.links (to_dream);

alter table public.links enable row level security;

create policy "Read links between dreams you can see" on public.links
  for select to anon, authenticated
  using (
    exists (select 1 from public.dreams d where d.id = links.from_dream)
    and exists (select 1 from public.dreams d where d.id = links.to_dream)
  );

create policy "Link your own dream to a dream you can see" on public.links
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.dreams d where d.id = links.from_dream and d.user_id = (select auth.uid()))
    and exists (select 1 from public.dreams d where d.id = links.to_dream)
  );

create policy "Remove your own links" on public.links
  for delete to authenticated using (user_id = (select auth.uid()));

-- Comments and messages carry the sender's dream name; a message goes to the
-- dream's owner. Sample dreams have no owner, so they cannot get messages.
create or replace function public.stamp_author()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  owner uuid;
begin
  if public.is_client_call() then
    select display_name into new.author_name from public.profiles where id = (select auth.uid());
    if new.author_name is null then
      raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
    end if;
    new.created_at := now();
  end if;
  if tg_table_name = 'messages' then
    select user_id into owner from public.dreams where id = new.to_dream_id;
    if owner is null then
      raise exception 'Sample dreams have no dreamer to message.' using errcode = 'P0001', hint = 'sample_dream';
    end if;
    new.to_user_id := owner;
  end if;
  return new;
end;
$$;

create trigger comments_author before insert on public.comments
  for each row execute function public.stamp_author();

create trigger messages_author before insert on public.messages
  for each row execute function public.stamp_author();

-- ---------------------------------------------------------------------------
-- 7. Dream credits. The ledger is the source of truth: +1 free at sign-up,
--    +10 per pack later, -1 when a dream is made into a film.
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  pack text not null default 'dreams_10',
  dreams integer not null default 10 check (dreams > 0),
  amount_fen integer not null default 9900 check (amount_fen >= 0),
  currency text not null default 'CNY',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  provider text,
  provider_ref text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

comment on table public.orders is 'Credit packs (10 dreams for 99 CNY = 9900 fen). Created and updated only by the server once payments exist.';

create index orders_user_id_idx on public.orders (user_id);

alter table public.orders enable row level security;

create policy "Read your own orders" on public.orders
  for select to authenticated using (user_id = (select auth.uid()));

create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason text not null check (reason in ('signup_free', 'pack', 'dream_film', 'refund', 'admin')),
  dream_id text references public.dreams (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create index credit_ledger_user_id_idx on public.credit_ledger (user_id);
create unique index credit_ledger_one_film_per_dream on public.credit_ledger (dream_id) where reason = 'dream_film';

alter table public.credit_ledger enable row level security;

create policy "Read your own credit history" on public.credit_ledger
  for select to authenticated using (user_id = (select auth.uid()));

-- Browsers can read their balance but never write credits or orders.
revoke insert, update, delete on public.credit_ledger from anon, authenticated;
revoke insert, update, delete on public.orders from anon, authenticated;

create or replace function public.my_dream_credits()
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(delta), 0)::integer from public.credit_ledger where user_id = (select auth.uid());
$$;

-- Spend 1 credit to make a dream into a film. Server only (secret key).
-- Charging the same dream twice is a no-op. Raises 'no_dream_credits' when empty.
create or replace function public.spend_dream_credit(p_dream_id text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  balance integer;
begin
  select user_id into owner from public.dreams where id = p_dream_id;
  if owner is null then
    raise exception 'Dream % has no owner.', p_dream_id using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  select coalesce(sum(delta), 0) into balance from public.credit_ledger where user_id = owner;
  if exists (select 1 from public.credit_ledger where dream_id = p_dream_id and reason = 'dream_film') then
    return balance;
  end if;
  if balance < 1 then
    raise exception 'no_dream_credits' using errcode = 'P0001', hint = 'no_dream_credits';
  end if;
  insert into public.credit_ledger (user_id, delta, reason, dream_id) values (owner, -1, 'dream_film', p_dream_id);
  return balance - 1;
end;
$$;

revoke execute on function public.spend_dream_credit(text) from public, anon, authenticated;
grant execute on function public.spend_dream_credit(text) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Sign-up: make the profile with an anonymous dream name and 1 free credit.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  adj text[] := array['Quiet', 'Blue', 'Silver', 'Night', 'Paper', 'Velvet', 'Hidden', 'Soft', 'Wandering', 'Lunar', 'Salt', 'Amber'];
  noun text[] := array['Heron', 'Moth', 'Lantern', 'Fox', 'Comet', 'Willow', 'Owl', 'Pebble', 'Crane', 'Koi', 'Sparrow', 'Tide'];
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    adj[1 + floor(random() * array_length(adj, 1))::int] || ' ' ||
    noun[1 + floor(random() * array_length(noun, 1))::int] || ' ' ||
    (10 + floor(random() * 90))::int
  );
  insert into public.credit_ledger (user_id, delta, reason, note)
  values (new.id, 1, 'signup_free', 'First dream is free');
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 9. Live updates: the globe refreshes when dreams, likes or comments change.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.dreams, public.likes, public.comments, public.messages, public.links;
  end if;
end;
$$;
