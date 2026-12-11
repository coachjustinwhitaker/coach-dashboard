-- A small optional profile for coaches: one line about them and a photo. Initials show until a photo is added.
alter table public.profiles
  add column about text check (char_length(about) <= 120),
  add column photo_path text check (photo_path is null or photo_path like id::text || '/%');
grant update (about, photo_path) on public.profiles to authenticated;

-- Private bucket. A coach writes only to their own folder. Photos are readable by whoever can already see that coach's profile.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg']);
create policy avatars_add on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_read on storage.objects for select to authenticated using (
  bucket_id = 'avatars' and exists (select 1 from public.profiles p where p.id::text = (storage.foldername(objects.name))[1]));
create policy avatars_remove on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
