-- OneDream: the film director (Qwen4-Max) asks the dreamer its questions itself, one at a time. The first question comes
-- from the dream's own words, the next ones from what the dreamer has just answered.
--
-- How to run it: after 20261223090000_film_answers.sql. Supabase dashboard > SQL Editor > New query > paste this whole
-- file > Run. Safe to run twice. (Or `python3 setup_supabase.py migrate` in scripts/site-setup.)
--
-- Until it has run (or while the site has no Qwen key), the dreamer gets the fixed questions of data/film-options.json.
--
-- Money: every question is one small paid call. A dream gets at most 3, one person at most 30 in 24 hours, and the whole
-- site at most film_settings.questions_daily_limit (200). Set that number to 0 to stop all live questions at once.
--
-- Privacy: the questions and the director's notes ("brief") can repeat what the dreamer told us, so they live next to
-- the answers in film_picks: only the dreamer reads their own rows. When an answer is changed or emptied, the notes made
-- from it are deleted. Everything goes with the dream and with the account.

alter table public.film_picks
  add column if not exists asked jsonb not null default '[]'::jsonb,
  add column if not exists brief text,
  add column if not exists brief_from jsonb not null default '[]'::jsonb,
  add column if not exists asking_until timestamptz;

alter table public.film_picks drop constraint if exists film_picks_asked_check;
alter table public.film_picks add constraint film_picks_asked_check
  check (jsonb_typeof(asked) = 'array' and jsonb_typeof(brief_from) = 'array' and (brief is null or char_length(brief) <= 1200));

comment on column public.film_picks.asked is 'The questions Qwen asked about this dream, in order, [{"id": "askone" | "asktwo" | "askthree", "q"}]. Written only by save_film_question().';
comment on column public.film_picks.brief is 'The director''s own notes from that talk, for the storyboard. Private, like the answers.';
comment on column public.film_picks.brief_from is 'The answers those notes were made from: when one of them changes, the notes are deleted.';

alter table public.film_settings
  add column if not exists questions_daily_limit int not null default 200 check (questions_daily_limit between 0 and 100000);
comment on column public.film_settings.questions_daily_limit is 'Questions Qwen may ask in any 24 hours, for the whole site (about 0.02 CNY each). 0 = none: dreamers get the fixed questions.';

-- Every live question, for the limits and the costs. Server only.
create table if not exists public.film_question_calls (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  cny numeric(9, 4) check (cny >= 0),
  created_at timestamptz not null default now()
);
comment on table public.film_question_calls is 'One row for every question Qwen was asked to write, with its list price in CNY. Holds no words. Rows stay after an account is deleted, without the person.';
create index if not exists film_question_calls_created_idx on public.film_question_calls (created_at);
create index if not exists film_question_calls_user_idx on public.film_question_calls (user_id, created_at);
alter table public.film_question_calls enable row level security;
revoke all on public.film_question_calls from anon, authenticated;

-- The accounts a personal Qwen plan may answer for (p_plan = true below): the subscriber's own. Empty = nobody.
-- Server only. Add yourself with: insert into public.film_question_dreamers (user_id) values ('<your account id>');
create table if not exists public.film_question_dreamers (
  user_id uuid primary key references public.profiles (id) on delete cascade
);
comment on table public.film_question_dreamers is 'Accounts whose dreams may be sent to Qwen with a personal plan key. Everybody else gets the fixed questions.';
alter table public.film_question_dreamers enable row level security;
revoke all on public.film_question_dreamers from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The website's server asks: may Qwen write the next question about this dream? p_have = how many of Qwen's questions
-- the page already shows, so a double tap or a second tab gets the waiting question and never pays for another one.
-- Returns {"state": "ask", ...what Qwen needs} | "have" (a newer question is there) | "done" | "busy" | "limit".
-- p_plan = the site's key is a personal plan: only the accounts in film_question_dreamers may use it.
-- ---------------------------------------------------------------------------
create or replace function public.start_film_question(p_user uuid, p_dream_id text, p_have int, p_plan boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.dreams;
  fp public.film_picks;
  told int;
  call_id bigint;
  day_ago timestamptz := now() - interval '24 hours';
begin
  select * into d from public.dreams where id = p_dream_id and user_id = p_user;
  if not found then
    raise exception 'Only the dreamer can answer questions about this dream.' using errcode = '42501', hint = 'not_your_dream';
  end if;
  if coalesce(p_plan, true) and not exists (select 1 from public.film_question_dreamers q where q.user_id = p_user) then
    return jsonb_build_object('state', 'limit', 'asked', '[]'::jsonb);
  end if;
  insert into public.film_picks (user_id, dream_id) values (p_user, p_dream_id) on conflict (user_id, dream_id) do nothing;
  select * into fp from public.film_picks where user_id = p_user and dream_id = p_dream_id for update;

  if jsonb_array_length(fp.asked) > greatest(coalesce(p_have, 0), 0) then
    return jsonb_build_object('state', 'have', 'asked', fp.asked);
  end if;
  -- Answers to the fixed questions count too: 3 questions about a dream, whoever asked them.
  select count(distinct x ->> 'id') into told from jsonb_array_elements(fp.asked || fp.answers) x;
  if told >= 3 then
    return jsonb_build_object('state', 'done', 'asked', fp.asked);
  end if;
  if fp.asking_until > now() then
    return jsonb_build_object('state', 'busy', 'asked', fp.asked);
  end if;

  perform pg_advisory_xact_lock(hashtext('film_question_calls'));
  if (select count(*) from public.film_question_calls c where c.created_at > day_ago)
       >= coalesce((select s.questions_daily_limit from public.film_settings s where s.id), 0)
     or (select count(*) from public.film_question_calls c where c.user_id = p_user and c.created_at > day_ago) >= 30 then
    return jsonb_build_object('state', 'limit', 'asked', fp.asked);
  end if;
  insert into public.film_question_calls (user_id) values (p_user) returning id into call_id;
  update public.film_picks set asking_until = now() + interval '60 seconds' where user_id = p_user and dream_id = p_dream_id;
  return jsonb_build_object('state', 'ask', 'call', call_id, 'text', d.text, 'lang', d.lang, 'city', d.city, 'country', d.country,
    'asked', fp.asked, 'answers', fp.answers, 'brief', fp.brief);
end;
$$;

-- ---------------------------------------------------------------------------
-- Keep the question Qwen wrote, and its notes. With p_question null the call failed: only its cost is kept.
-- p_answers = the answers Qwen saw. Notes from an answer that has changed since then are not kept.
-- ---------------------------------------------------------------------------
create or replace function public.save_film_question(p_user uuid, p_dream_id text, p_call bigint, p_question text, p_brief text, p_answers jsonb, p_cny numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  fp public.film_picks;
  new_id text;
begin
  update public.film_question_calls set cny = p_cny where id = p_call;
  select * into fp from public.film_picks where user_id = p_user and dream_id = p_dream_id for update;
  if not found then
    return '[]'::jsonb; -- the dream was deleted while Qwen was thinking
  end if;
  select w into new_id from unnest(array['askone', 'asktwo', 'askthree']) with ordinality t(w, n)
    where not exists (select 1 from jsonb_array_elements(fp.asked) x where x ->> 'id' = w) order by n limit 1;
  if p_question is null or new_id is null then
    update public.film_picks set asking_until = null where user_id = p_user and dream_id = p_dream_id;
    return fp.asked;
  end if;
  if char_length(p_question) not between 1 and 200 then
    raise exception 'bad_film_question' using errcode = 'P0001', hint = 'bad_film_question';
  end if;
  update public.film_picks set
    asked = fp.asked || jsonb_build_object('id', new_id, 'q', p_question),
    brief = case when fp.answers @> coalesce(p_answers, '[]'::jsonb) then nullif(left(p_brief, 1200), '') end,
    brief_from = case when fp.answers @> coalesce(p_answers, '[]'::jsonb) then coalesce(p_answers, '[]'::jsonb) else '[]'::jsonb end,
    asking_until = null
  where user_id = p_user and dream_id = p_dream_id
  returning * into fp;
  return fp.asked;
end;
$$;

-- Only the website's server may call them: they cost money, and they trust the account id they are given.
revoke execute on function public.start_film_question(uuid, text, int, boolean) from public, anon, authenticated;
revoke execute on function public.save_film_question(uuid, text, bigint, text, text, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.start_film_question(uuid, text, int, boolean) to service_role;
grant execute on function public.save_film_question(uuid, text, bigint, text, text, jsonb, numeric) to service_role;

-- ---------------------------------------------------------------------------
-- The director's notes never outlive an answer they were made from.
-- ---------------------------------------------------------------------------
create or replace function public.film_picks_forget_brief()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.answers is distinct from old.answers and not (new.answers @> new.brief_from) then
    new.brief := null;
    new.brief_from := '[]'::jsonb;
  end if;
  return new;
end;
$$;

drop trigger if exists film_picks_forget_brief on public.film_picks;
create trigger film_picks_forget_brief before update on public.film_picks
  for each row execute function public.film_picks_forget_brief();

notify pgrst, 'reload schema';
