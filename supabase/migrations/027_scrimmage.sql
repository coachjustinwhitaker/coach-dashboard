-- A scrimmage practice: no block, no activities. Teams and rules go in the note (aim).
alter table public.planned_sessions drop constraint if exists planned_sessions_block_check;
alter table public.planned_sessions add constraint planned_sessions_block_check
  check (block in ('ball','teammates','defending','game','moment','flex','scrimmage'));
