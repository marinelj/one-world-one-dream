-- OneDream: the dreamer's own photo of the place where a dream happened.
--
-- How to run it: after 20261224130000_dream_spots.sql. Supabase dashboard > SQL Editor > New query > paste this whole
-- file > Run. Safe to run twice. (Or `python3 setup_supabase.py migrate` in scripts/site-setup.)
--
-- Until it has run, the website does not ask for a photo.
--
-- Privacy: a photo can show somebody's home. It is in a private bucket, and only the dreamer can open it, also when the
-- dream is public and the place is shared. The film worker reads it to draw the place. One photo per dream, always called
-- <account>/<dream>.jpg, so that everything of one account is in one folder. The website removes it before it deletes the
-- dream; what is left over after that (a closed laptop, a deleted account) goes when the film worker cleans up.

-- 1. A place can have a photo, and with a photo it needs no Street View: a kitchen is not on Google's map.
alter table public.dream_spots add column if not exists photo boolean not null default false;
alter table public.dream_spots alter column pano drop not null;
alter table public.dream_spots drop constraint if exists dream_spots_pano_or_photo;
alter table public.dream_spots add constraint dream_spots_pano_or_photo check (pano is not null or photo);

comment on column public.dream_spots.photo is 'The dreamer added a photo of the place: storage bucket place-photos, <user_id>/<dream_id>.jpg. Never shown to others.';

-- The shared place of one public dream, or null. Only Street View can be shared, never the photo.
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
  where s.dream_id = p_dream_id and s.shared and s.pano is not null and d.is_public;
$$;

-- 2. The private bucket. Supabase makes the storage schema; a plain Postgres (some tests) has none.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No Supabase Storage here: skipped the place-photos bucket.';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('place-photos', 'place-photos', false, 2097152, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists "OneDream: open your own place photos" on storage.objects';
  execute 'drop policy if exists "OneDream: remove your own place photos" on storage.objects';
  execute 'drop policy if exists "OneDream: add a place photo to your own dream" on storage.objects';
  execute 'drop policy if exists "OneDream: change the place photo of your own dream" on storage.objects';
  execute $policy$
    create policy "OneDream: open your own place photos" on storage.objects
      for select to authenticated
      using (bucket_id = 'place-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  $policy$;
  execute $policy$
    create policy "OneDream: remove your own place photos" on storage.objects
      for delete to authenticated
      using (bucket_id = 'place-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  $policy$;
  execute $policy$
    create policy "OneDream: add a place photo to your own dream" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'place-photos'
        and name in (select d.user_id::text || '/' || d.id || '.jpg' from public.dreams d where d.user_id = (select auth.uid()))
      )
  $policy$;
  execute $policy$
    create policy "OneDream: change the place photo of your own dream" on storage.objects
      for update to authenticated
      using (bucket_id = 'place-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (
        bucket_id = 'place-photos'
        and name in (select d.user_id::text || '/' || d.id || '.jpg' from public.dreams d where d.user_id = (select auth.uid()))
      )
  $policy$;
end;
$$;

notify pgrst, 'reload schema';
