-- Drawings and drafts (Justin, Dec 24). NOT APPLIED to the test database yet: ask Justin first.
-- The drawing itself is kept on the activity, so it can be opened and changed again. The pictures made from it stay in "diagram".
alter table public.activities add column drawing jsonb check (octet_length(drawing::text) <= 400000);
grant select (drawing), insert (drawing), update (drawing) on public.activities to authenticated;

-- A new picture without a new drawing (an upload, a script) means the old drawing no longer matches it.
create or replace function private.drop_old_drawing() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.diagram is distinct from old.diagram and new.drawing is not distinct from old.drawing then new.drawing := null; end if;
  return new;
end $$;
create trigger drop_old_drawing before update on public.activities for each row execute function private.drop_old_drawing();

-- As in 009, with two changes. Every picture has to belong here, not only the first one listed (the rule below lets each be opened).
-- And a library activity's pictures are allowed in every club: without this, a drawing sent to every club would stop their library sync.
create or replace function private.check_activity() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if new.team_id is not null and new.club_id <> private.club_of(new.team_id) then raise exception 'Team is not in this club'; end if;
  if new.diagram is not null
     and not (tg_op = 'UPDATE' and new.diagram is not distinct from old.diagram)
     and exists (select 1 from unnest(string_to_array(new.diagram, ';')) p where not starts_with(trim(p), 'diagrams/')
       and not starts_with(trim(p), coalesce(new.team_id::text, 'club/' || new.club_id::text) || '/'))
     and not exists (select 1 from public.activities o where o.id = new.origin_id and o.club_id = new.club_id and o.diagram = new.diagram)
     and not (new.team_id is null and exists (select 1 from public.library_master m where m.slug = new.slug and m.content->>'diagram' = new.diagram))
  then raise exception 'That picture does not belong here'; end if;
  return new;
end $$;

-- An activity can hold several pictures, separated by ";". Until now an uploaded picture only opened when it was the only one.
drop policy diagrams_read on storage.objects;
create policy diagrams_read on storage.objects for select to authenticated using (
  bucket_id = 'diagrams' and (owner_id = (select auth.uid())::text
    or exists (select 1 from public.activities a where a.diagram = objects.name or (a.diagram like '%;%' and objects.name = any (string_to_array(a.diagram, ';'))))));

-- As in 072, plus the drawing. Only included when there is one, so every existing copy keeps its content hash.
create or replace function private.activity_content(a public.activities) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'name', a.name, 'block', a.block, 'block2', a.block2, 'kind', a.kind, 'objective', a.objective,
    'coaching_points', a.coaching_points, 'setup', a.setup, 'rules', a.rules, 'scoring', a.scoring,
    'progressions', a.progressions, 'regressions', a.regressions, 'equipment', a.equipment, 'space', a.space,
    'players_min', a.players_min, 'players_max', a.players_max, 'minutes', a.minutes, 'levels', to_jsonb(a.levels),
    'ages', to_jsonb(a.ages), 'diagram', a.diagram, 'diagram_caption', a.diagram_caption,
    'width_yd', a.width_yd, 'length_yd', a.length_yd, 'anchor', a.anchor, 'full_goals', a.full_goals,
    'small_goals', a.small_goals, 'keeper', a.keeper, 'zones', to_jsonb(a.zones), 'thirds', to_jsonb(a.thirds),
    'skills', to_jsonb(a.skills))
  || case when a.coaching_points_2 is not null then jsonb_build_object('coaching_points_2', a.coaching_points_2) else '{}'::jsonb end
  || case when a.headline is not null then jsonb_build_object('headline', a.headline) else '{}'::jsonb end
  || case when a.action_line is not null then jsonb_build_object('action_line', a.action_line) else '{}'::jsonb end
  || case when a.drawing is not null then jsonb_build_object('drawing', a.drawing) else '{}'::jsonb end $$;

-- Drafts: an idea that isn't an activity yet, or a drawing being changed on one that is (activity_id).
-- Kept apart from activities so a half-finished idea can never reach the library, a practice or Suggested.
-- Only the coach who made it can see it: not the head coach, not the DOC, not the library editor.
create table public.activity_drafts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  activity_id uuid references public.activities on delete cascade,
  note text check (length(note) <= 300),
  drawing jsonb check (octet_length(drawing::text) <= 400000),
  fields jsonb not null default '{}' check (octet_length(fields::text) <= 100000),
  edited_at timestamptz not null default now()
);
create index on public.activity_drafts (user_id);
create index on public.activity_drafts (activity_id);
alter table public.activity_drafts enable row level security;
revoke all on public.activity_drafts from anon, authenticated;
grant select, insert, update, delete on public.activity_drafts to authenticated;
create policy own on public.activity_drafts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
