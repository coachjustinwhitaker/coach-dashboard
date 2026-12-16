-- A water break has no coaching cues. Every other activity still needs them.
alter table public.activities alter column coaching_points drop not null;
alter table public.activities drop constraint activities_coaching_points_check;
alter table public.activities add constraint activities_coaching_points_check
  check (kind = 'break' or coalesce(length(coaching_points), 0) > 0);
