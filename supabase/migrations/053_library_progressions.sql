-- Library progressions: Justin's progressions go out to every club with the library, like activities.
-- A progression is a list of library activity slugs. Each club gets its own copy, built from its own
-- copies of those activities. Clubs can hide one; they don't edit its steps.

create table public.library_progressions (
  slug text primary key,
  version int not null default 1,
  name text not null check (char_length(name) between 1 and 100),
  steps text[] not null check (cardinality(steps) between 2 and 8),
  retired boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.library_progressions enable row level security;
revoke all on public.library_progressions from anon, authenticated;
grant select on public.library_progressions to authenticated;
create policy read on public.library_progressions for select to authenticated using (true);

alter table public.progressions
  add column master_slug text,
  add column master_version int,
  add column hidden_at timestamptz;
create unique index progressions_master on public.progressions (club_id, master_slug) where master_slug is not null;
grant update (hidden_at) on public.progressions to authenticated;

-- Bring one club's library progressions up to date. Called from sync_library.
create or replace function private.sync_progressions(p_club uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare m public.library_progressions; cur public.progressions; ids uuid[]; pid uuid; n int := 0;
begin
  for m in select * from public.library_progressions loop
    select * into cur from public.progressions where club_id = p_club and master_slug = m.slug;
    if cur.id is not null and coalesce(cur.master_version, 0) >= m.version then continue; end if;
    if m.retired then
      if cur.id is not null then
        update public.progressions set hidden_at = coalesce(hidden_at, now()), master_version = m.version where id = cur.id;
      end if;
      continue;
    end if;
    -- The club's copies of each step, in order. Skip until the club has all of them.
    select array_agg(a.id order by s.ord) into ids
      from unnest(m.steps) with ordinality s(slug, ord)
      join public.activities a on a.club_id = p_club and a.team_id is null and a.slug = s.slug and a.retired_at is null;
    if coalesce(cardinality(ids), 0) <> cardinality(m.steps) then continue; end if;
    if cur.id is null then
      insert into public.progressions (club_id, team_id, created_by, name, master_slug, master_version)
        values (p_club, null, null, m.name, m.slug, m.version) returning id into pid;
    else
      pid := cur.id;
      update public.progressions set name = m.name, master_version = m.version where id = pid;
      delete from public.progression_steps where progression_id = pid;
    end if;
    insert into public.progression_steps (progression_id, position, activity_id)
      select pid, ord, id from unnest(ids) with ordinality u(id, ord);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function private.sync_progressions(uuid) from public, anon, authenticated;

-- sync_library now does progressions too, after the activities they're built from.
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
        perform private.apply_content(r.id, m.content, null);
        update public.activities set master_version = m.version, master_hash = private.content_hash(m.content),
          retired_at = case when m.retired then coalesce(retired_at, now()) else retired_at end where id = r.id;
        updated := updated + 1;
      else
        waiting := waiting + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'updated', updated, 'waiting', waiting,
    'progressions', private.sync_progressions(p_club));
end $$;

-- Justin publishes progressions: rows of {slug, name, steps: [activity slugs]}, or {slug, retired: true}.
-- Every step must already be in the master library.
create or replace function public.publish_progressions(rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; st text[]; cur public.library_progressions; added int := 0; changed int := 0; missing text;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the library editor publishes.'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    select * into cur from public.library_progressions where slug = r->>'slug';
    if coalesce((r->>'retired')::boolean, false) then
      if cur.slug is not null and not cur.retired then
        update public.library_progressions set retired = true, version = version + 1, updated_at = now() where slug = cur.slug;
        changed := changed + 1;
      end if;
      continue;
    end if;
    st := array(select jsonb_array_elements_text(r->'steps'));
    select s into missing from unnest(st) s
      where not exists (select 1 from public.library_master m where m.slug = s and not m.retired) limit 1;
    if missing is not null then raise exception '% is not in the library, so % cannot go out yet.', missing, r->>'name'; end if;
    if cur.slug is null then
      insert into public.library_progressions (slug, name, steps) values (r->>'slug', r->>'name', st);
      added := added + 1;
    elsif cur.name is distinct from r->>'name' or cur.steps is distinct from st or cur.retired then
      update public.library_progressions set name = r->>'name', steps = st, retired = false, version = version + 1, updated_at = now()
        where slug = cur.slug;
      changed := changed + 1;
    end if;
    -- Sent from one of the editor's own progressions: that one becomes the club's copy, not a duplicate.
    if r ? 'from' then
      update public.progressions p set master_slug = r->>'slug',
        master_version = (select version from public.library_progressions where slug = r->>'slug')
        where p.id = (r->>'from')::uuid and private.can_see_club(p.club_id);
    end if;
  end loop;
  return jsonb_build_object('added', added, 'changed', changed);
end $$;
revoke execute on function public.publish_progressions(jsonb) from public, anon;
grant execute on function public.publish_progressions(jsonb) to authenticated;
