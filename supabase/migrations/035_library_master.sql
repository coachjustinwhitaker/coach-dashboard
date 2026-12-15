-- Library updates: one master library (Justin's), pushed out to every club.
-- A club's copy that nobody edited takes updates on its own. A copy the club edited
-- shows "Update available" and the club chooses: take it, keep theirs, or take parts.

create table public.library_master (
  slug text primary key,
  version int not null default 1,
  content jsonb not null,
  retired boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.library_master enable row level security;
revoke all on public.library_master from anon, authenticated;
grant select on public.library_master to authenticated;
create policy read on public.library_master for select to authenticated using (true);

-- Which master version a club's copy came from, and what the master said then.
alter table public.activities
  add column if not exists master_version int,
  add column if not exists master_hash text;

-- The fields that make up an activity's content (what an update can change).
create or replace function private.activity_content(a public.activities) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'name', a.name, 'block', a.block, 'block2', a.block2, 'kind', a.kind, 'objective', a.objective,
    'coaching_points', a.coaching_points, 'setup', a.setup, 'rules', a.rules, 'scoring', a.scoring,
    'progressions', a.progressions, 'regressions', a.regressions, 'equipment', a.equipment, 'space', a.space,
    'players_min', a.players_min, 'players_max', a.players_max, 'minutes', a.minutes, 'levels', to_jsonb(a.levels),
    'ages', to_jsonb(a.ages), 'diagram', a.diagram, 'diagram_caption', a.diagram_caption,
    'width_yd', a.width_yd, 'length_yd', a.length_yd, 'anchor', a.anchor, 'full_goals', a.full_goals,
    'small_goals', a.small_goals, 'keeper', a.keeper, 'zones', to_jsonb(a.zones), 'thirds', to_jsonb(a.thirds)) $$;
create or replace function private.content_hash(c jsonb) returns text language sql immutable set search_path = '' as $$
  select md5(c::text) $$;

-- Write master content into an activity row, all fields or only the ones named.
create or replace function private.apply_content(p_id uuid, c jsonb, fields text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare f text;
begin
  foreach f in array coalesce(fields, array(select jsonb_object_keys(c))) loop
    if not c ? f then continue; end if;
    execute format(
      'update public.activities set %1$I = (select %1$I from jsonb_populate_record(null::public.activities, jsonb_build_object(%2$L, $1 -> %2$L))) where id = $2',
      f, f) using c, p_id;
  end loop;
end $$;

-- Bring one club's library up to date with the master. Any coach in the club can run it;
-- it only touches the club's own shared library (rows with no team).
create or replace function public.sync_library(p_club uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m record; r public.activities; added int := 0; updated int := 0; waiting int := 0; nid uuid;
begin
  if not private.can_see_club(p_club) then raise exception 'Not your club.'; end if;
  for m in select * from public.library_master loop
    select * into r from public.activities where club_id = p_club and team_id is null and slug = m.slug;
    if r.id is null then
      if m.retired then continue; end if;
      insert into public.activities (club_id, slug, status, name, block, objective, coaching_points)
        values (p_club, m.slug, 'approved', m.content->>'name', m.content->>'block', m.content->>'objective', m.content->>'coaching_points')
        returning id into nid;
      perform private.apply_content(nid, m.content, null);
      update public.activities set master_version = m.version, master_hash = private.content_hash(m.content) where id = nid;
      added := added + 1;
    elsif coalesce(r.master_version, 0) < m.version then
      if r.master_hash is null or private.content_hash(private.activity_content(r)) = r.master_hash then
        -- Nobody edited the club's copy: take the update.
        perform private.apply_content(r.id, m.content, null);
        update public.activities set master_version = m.version, master_hash = private.content_hash(m.content),
          retired_at = case when m.retired then coalesce(retired_at, now()) else retired_at end where id = r.id;
        updated := updated + 1;
      else
        waiting := waiting + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'updated', updated, 'waiting', waiting);
end $$;

-- Edited copies with a newer master: what the club sees as "Update available".
create or replace function public.library_updates(p_club uuid) returns table (activity_id uuid, version int, content jsonb, retired boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, m.version, m.content, m.retired from public.activities a join public.library_master m on m.slug = a.slug
  where a.club_id = p_club and a.team_id is null and coalesce(a.master_version, 0) < m.version and private.can_see_club(p_club) $$;

-- The club decides: take all of it (fields null), take some fields, or keep theirs (fields empty).
create or replace function public.resolve_update(p_activity uuid, fields text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.activities; m public.library_master;
begin
  select * into a from public.activities where id = p_activity;
  if a.id is null or a.team_id is not null or not private.is_doc(a.club_id) then raise exception 'Only the director of coaching updates the club library.'; end if;
  select * into m from public.library_master where slug = a.slug;
  if m.slug is null then raise exception 'No update for this activity.'; end if;
  if fields is null or cardinality(fields) > 0 then perform private.apply_content(a.id, m.content, fields); end if;
  if m.retired and fields is null then update public.activities set retired_at = coalesce(retired_at, now()) where id = a.id; end if;
  update public.activities set master_version = m.version, master_hash = private.content_hash(m.content) where id = a.id;
end $$;

-- Justin publishes: a whole library (from the starter file) or one activity from his own club.
create or replace function public.publish_library(rows jsonb, retire_missing boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; c jsonb; cur public.library_master; changed int := 0; added int := 0; retired int := 0;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the library editor publishes.'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    c := private.activity_content(jsonb_populate_record(null::public.activities, r));
    select * into cur from public.library_master where slug = r->>'slug';
    if cur.slug is null then
      insert into public.library_master (slug, content) values (r->>'slug', c); added := added + 1;
    elsif cur.content is distinct from c or cur.retired then
      update public.library_master set content = c, version = cur.version + 1, retired = false, updated_at = now() where slug = cur.slug;
      changed := changed + 1;
    end if;
  end loop;
  if retire_missing then
    update public.library_master set retired = true, version = version + 1, updated_at = now()
      where not retired and slug not in (select x->>'slug' from jsonb_array_elements(rows) x);
    get diagnostics retired = row_count;
  end if;
  return jsonb_build_object('added', added, 'changed', changed, 'retired', retired);
end $$;

create or replace function public.publish_activity(p_activity uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare a public.activities; c jsonb; v int;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the library editor publishes.'; end if;
  select * into a from public.activities where id = p_activity;
  if a.slug is null then raise exception 'Only library activities can be sent to every club.'; end if;
  c := private.activity_content(a);
  insert into public.library_master (slug, content) values (a.slug, c)
    on conflict (slug) do update set content = excluded.content, version = library_master.version + 1, retired = false, updated_at = now()
    where library_master.content is distinct from excluded.content
    returning version into v;
  -- The editor's own copy is the source, so it is current.
  update public.activities set master_version = coalesce(v, (select version from public.library_master where slug = a.slug)),
    master_hash = private.content_hash(c) where id = a.id;
  return coalesce(v, 0);
end $$;

revoke execute on function public.sync_library(uuid), public.library_updates(uuid), public.resolve_update(uuid, text[]),
  public.publish_library(jsonb, boolean), public.publish_activity(uuid) from public, anon;
grant execute on function public.sync_library(uuid), public.library_updates(uuid), public.resolve_update(uuid, text[]),
  public.publish_library(jsonb, boolean), public.publish_activity(uuid) to authenticated;

-- Copies made before this: mark them as matching version 1 of the master as they stand now,
-- so the first publish only pushes real changes.
update public.activities a set master_version = 1, master_hash = private.content_hash(private.activity_content(a))
  where a.slug is not null and a.team_id is null and a.master_version is null;
