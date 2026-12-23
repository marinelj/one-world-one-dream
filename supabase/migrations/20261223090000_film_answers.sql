-- OneDream: the dreamer's answers to 3 short questions before a film is made (what they felt, what was wrong, who a
-- person was to them). The film director uses them to get the feeling right.
--
-- How to run it: after 20261217180000_film_review_gate.sql. Supabase dashboard > SQL Editor > New query > paste this
-- whole file > Run. Safe to run twice. (Or `python3 setup_supabase.py migrate` in scripts/site-setup.)
--
-- Until it has run, the website does not show the questions and films are made without them.
--
-- Privacy: the answers can be about family, love or fear, so they are more private than the dream itself. They live next
-- to the film card choices in film_picks: only the dreamer reads their own rows, and the film worker reads them when it
-- writes the storyboard. They never go to dream_films, which everybody can read when a dream is public. They are deleted
-- with the dream and with the account.

alter table public.film_picks
  add column if not exists answers jsonb not null default '[]'::jsonb;

alter table public.film_picks drop constraint if exists film_picks_answers_check;
alter table public.film_picks add constraint film_picks_answers_check check (jsonb_typeof(answers) = 'array');

comment on column public.film_picks.answers is 'The dreamer''s answers before a film, [{"id", "q": the question as asked, "a": the answer}], at most 3. Ids from "questions" in data/film-options.json. Private: only the dreamer reads them; written only by save_film_answers().';

-- ---------------------------------------------------------------------------
-- Save the answers for one of your dreams. The whole list is replaced, so an emptied answer is really gone.
-- ---------------------------------------------------------------------------
create or replace function public.save_film_answers(p_dream_id text, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  x jsonb;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501', hint = 'sign_in';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 3 then
    raise exception 'bad_film_answers' using errcode = 'P0001', hint = 'bad_film_answers';
  end if;
  for x in select * from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(x) <> 'object'
       or exists (select 1 from jsonb_each(x) e where e.key not in ('id', 'q', 'a') or jsonb_typeof(e.value) <> 'string')
       or coalesce(x ->> 'id', '') !~ '^[a-z]{2,20}$'
       or char_length(coalesce(x ->> 'q', '')) not between 1 and 200
       or char_length(coalesce(x ->> 'a', '')) not between 1 and 240 then
      raise exception 'bad_film_answers' using errcode = 'P0001', hint = 'bad_film_answers';
    end if;
  end loop;
  if (select count(distinct a ->> 'id') from jsonb_array_elements(p_answers) a) <> jsonb_array_length(p_answers) then
    raise exception 'bad_film_answers' using errcode = 'P0001', hint = 'bad_film_answers';
  end if;
  if not exists (select 1 from public.dreams d where d.id = p_dream_id and d.user_id = me) then
    raise exception 'Only the dreamer can answer questions about this dream.' using errcode = '42501', hint = 'not_your_dream';
  end if;
  insert into public.film_picks as fp (user_id, dream_id, answers)
  values (me, p_dream_id, p_answers)
  on conflict (user_id, dream_id) do update
    set answers = excluded.answers, updated_at = now();
end;
$$;

revoke execute on function public.save_film_answers(text, jsonb) from public, anon;
grant execute on function public.save_film_answers(text, jsonb) to authenticated;

notify pgrst, 'reload schema';
