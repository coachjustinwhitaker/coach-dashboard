-- Words under the diagram (Justin, Dec 24): a short heading and one line on what players do.
-- The question comes from the coaching points. Several stages: one line each, or one line for all.
alter table public.activities
  add column headline text check (length(headline) <= 400),
  add column action_line text check (length(action_line) <= 1000);

-- Library sync content. Only included when filled, so every existing copy keeps its content hash.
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
  || case when a.action_line is not null then jsonb_build_object('action_line', a.action_line) else '{}'::jsonb end $$;
grant select (headline, action_line), insert (headline, action_line), update (headline, action_line) on public.activities to authenticated;
