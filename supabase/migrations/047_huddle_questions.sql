-- The closing huddle's questions belong to the practice, not the library activity: up to three per row.
alter table public.session_activities add column questions text[]
  check (questions is null or (cardinality(questions) <= 3 and length(array_to_string(questions, '')) <= 600));
grant update (questions) on public.session_activities to authenticated;

-- A huddle, like a water break, has no coaching cues of its own.
alter table public.activities drop constraint activities_coaching_points_check;
alter table public.activities add constraint activities_coaching_points_check
  check (kind in ('break', 'huddle') or coalesce(length(coaching_points), 0) > 0);
