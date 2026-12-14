-- A team logo, so each team looks like its own. The head coach sets it.
alter table public.teams add column if not exists logo_path text;
grant update (logo_path) on public.teams to authenticated;

-- Private bucket. Files live in a folder named for the team.
-- Head coaches write; anyone who can see the team can read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', false, 524288, array['image/png'])
on conflict (id) do nothing;
create policy logos_add on storage.objects for insert to authenticated with check (
  bucket_id = 'logos' and private.is_head(((storage.foldername(name))[1])::uuid));
create policy logos_read on storage.objects for select to authenticated using (
  bucket_id = 'logos' and private.can_see_team(((storage.foldername(objects.name))[1])::uuid));
create policy logos_remove on storage.objects for delete to authenticated using (
  bucket_id = 'logos' and private.is_head(((storage.foldername(name))[1])::uuid));
