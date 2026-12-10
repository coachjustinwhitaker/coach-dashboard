-- Activities are retired, never deleted, so past sessions and their feedback stay whole.
-- Each activity can also name a second block.
alter table public.activities
  add column retired_at timestamptz,
  add column block2 text check (block2 in ('ball','teammates','defending','game','moment','flex')),
  add constraint activities_two_different_blocks check (block2 is distinct from block);
revoke delete on public.activities from authenticated;
drop policy remove on public.activities;
grant update (retired_at, block2, ages) on public.activities to authenticated;
