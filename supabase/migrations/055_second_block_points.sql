-- Coaching points for an activity's second block. Scan and Decide is B1 (the receiver's scan and first touch);
-- run in a B2 practice, its B2 points (support angles, switching the point) lead on Run it.
alter table public.activities add column coaching_points_2 text check (length(coaching_points_2) <= 4000);

-- Library sync content. The new field is only included when it has text, so every existing activity keeps
-- the same content hash and no club copy suddenly looks edited.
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
  || case when a.coaching_points_2 is not null then jsonb_build_object('coaching_points_2', a.coaching_points_2) else '{}'::jsonb end $$;
grant insert (coaching_points_2), update (coaching_points_2) on public.activities to authenticated;
