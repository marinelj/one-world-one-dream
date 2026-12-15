-- OneDream: remember each dreamer's film choices, so the film card quietly starts from what they picked before.
--
-- How to run it: after 20261214190000_film_choices.sql. Supabase dashboard > SQL Editor > New query > paste this
-- whole file > Run. Safe to run twice. (Or `python3 setup_supabase.py migrate` in scripts/site-setup.)
--
-- What the website does with it (js/app.js, film card):
-- * A choice you change on a dream's film card is saved here at once, for that dream. When you make the film, the
--   whole set is saved. Next time (another visit, another device) the card starts from it.
-- * On a dream you have not touched yet, the choices about you carry over from the dream you changed last: film
--   style, faces and people, your age, gender and work. The choices about the dream (where it takes place, light
--   and mood, the language of the voices, recurring) start from the dream itself.
--
-- Privacy: age, gender and work are personal. Each person reads only their own rows; nobody writes the table
-- directly; save_film_picks() only accepts known keys and ids, and only for the caller's own dream.

create table if not exists public.film_picks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  dream_id text not null references public.dreams (id) on delete cascade,
  picks jsonb not null default '{}'::jsonb check (jsonb_typeof(picks) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, dream_id)
);

comment on table public.film_picks is 'Film card choices a dreamer made for one of their dreams, key -> id from data/film-options.json (style, people, place, tone, voice, recurring, age, gender, job). Private: only the dreamer reads them; written only by save_film_picks().';

create index if not exists film_picks_user_updated_idx on public.film_picks (user_id, updated_at desc);

alter table public.film_picks enable row level security;

drop policy if exists "Read your own film picks" on public.film_picks;
create policy "Read your own film picks" on public.film_picks
  for select to authenticated using (user_id = (select auth.uid()));

revoke insert, update, delete on public.film_picks from anon, authenticated;
revoke select on public.film_picks from anon;

-- ---------------------------------------------------------------------------
-- Save some choices for one of your dreams. New keys are added, the same keys are replaced, others are kept.
-- "auto" is saved too: it means you chose "let the film decide" on purpose.
-- ---------------------------------------------------------------------------
create or replace function public.save_film_picks(p_dream_id text, p_picks jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  k text;
  v jsonb;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  if p_picks is null or jsonb_typeof(p_picks) <> 'object' or p_picks = '{}'::jsonb then
    raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
  end if;
  for k, v in select * from jsonb_each(p_picks) loop
    if k not in ('style', 'people', 'place', 'tone', 'voice', 'recurring', 'age', 'gender', 'job')
       or jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[a-z0-9_]{1,40}$' then
      raise exception 'bad_film_option' using errcode = 'P0001', hint = 'bad_film_option';
    end if;
  end loop;
  if not exists (select 1 from public.dreams d where d.id = p_dream_id and d.user_id = me) then
    raise exception 'Only the dreamer can choose how this dream''s film looks.' using errcode = '42501', hint = 'not_your_dream';
  end if;
  insert into public.film_picks as fp (user_id, dream_id, picks)
  values (me, p_dream_id, p_picks)
  on conflict (user_id, dream_id) do update
    set picks = fp.picks || excluded.picks, updated_at = now();
end;
$$;

revoke execute on function public.save_film_picks(text, jsonb) from public, anon;
grant execute on function public.save_film_picks(text, jsonb) to authenticated;

notify pgrst, 'reload schema';
