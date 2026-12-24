-- Draft activities (Dec 23): activities the library miner built that the library editor has not approved yet.
-- A draft lives only on the editor's club copy. It is not in library_master, so no other club ever syncs it.
-- Only library editors can see it. Approving clears the flag and sends it to every club. Rejecting retires it.
alter table public.activities add column draft boolean not null default false;

create policy hide_drafts on public.activities as restrictive for select
  using (not draft or exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));

-- A draft cannot be sent to every club by the old buttons.
create or replace function public.publish_activity(p_activity uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare a public.activities; c jsonb; v int;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the library editor publishes.'; end if;
  select * into a from public.activities where id = p_activity;
  if a.slug is null then raise exception 'Only library activities can be sent to every club.'; end if;
  if a.draft then raise exception 'This is a draft. Approve it first.'; end if;
  c := private.activity_content(a);
  insert into public.library_master (slug, content) values (a.slug, c)
    on conflict (slug) do update set content = excluded.content, version = library_master.version + 1, retired = false, updated_at = now()
    where library_master.content is distinct from excluded.content
    returning version into v;
  update public.activities set master_version = coalesce(v, (select version from public.library_master where slug = a.slug)),
    master_hash = private.content_hash(c) where id = a.id;
  return coalesce(v, 0);
end $$;

-- Approve: clear the flag and send to every club.
create or replace function public.approve_draft(p_activity uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare a public.activities;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the library editor approves drafts.'; end if;
  select * into a from public.activities where id = p_activity;
  if a.id is null or not a.draft then raise exception 'That is not a draft.'; end if;
  update public.activities set draft = false, retired_at = null where id = p_activity;
  return public.publish_activity(p_activity);
end $$;

revoke execute on function public.approve_draft(uuid) from public, anon;
grant execute on function public.approve_draft(uuid) to authenticated;
