-- Chalk Talk: like the huddle, a few points written per practice and no cues of its own.
-- Its points use the same per-practice list as the huddle's questions.
alter table public.activities drop constraint activities_coaching_points_check;
alter table public.activities add constraint activities_coaching_points_check
  check (kind in ('break', 'huddle', 'talk') or coalesce(length(coaching_points), 0) > 0);
