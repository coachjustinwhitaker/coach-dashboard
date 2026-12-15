-- Skill areas an activity trains (1 to 3, from the standards' area names for its block),
-- so Session Builder can rank activities by the week's focus skills. Drafted by Claude,
-- checked by the standards editor (skills_checked). Part of library master content.
create temp table unedited on commit drop as
  select id from public.activities a where master_hash is not null and master_hash = private.content_hash(private.activity_content(a));

alter table public.activities add column skills text[] not null default '{}',
  add column skills_checked boolean not null default false;
alter table public.activities add constraint activities_skills_count check (cardinality(skills) <= 4);
grant update (skills, skills_checked) on public.activities to authenticated;

create or replace function private.guard_skills_checked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.skills_checked is distinct from (case when tg_op = 'UPDATE' then old.skills_checked else false end)
     and not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    new.skills_checked := case when tg_op = 'UPDATE' then old.skills_checked else false end;
  end if;
  return new;
end $$;
create trigger guard_skills_checked before insert or update on public.activities
  for each row execute function private.guard_skills_checked();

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
    'skills', to_jsonb(a.skills)) $$;

-- Copies nobody edited stay "unedited" under the new content shape.
update public.activities a set master_hash = private.content_hash(private.activity_content(a)) where id in (select id from unedited);
update public.library_master m set content = m.content || jsonb_build_object('skills', '[]'::jsonb) where not m.content ? 'skills';
