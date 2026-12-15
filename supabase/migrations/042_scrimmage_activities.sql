-- Scrimmage is a library category too (like Warm-up): a closing game inside a practice.
-- (A whole practice can still be a Scrimmage practice type, which has no activities.)
alter table public.activities drop constraint activities_block_check;
alter table public.activities add constraint activities_block_check
  check (block in ('ball','teammates','defending','game','moment','flex','warmup','scrimmage'));
alter table public.activities drop constraint if exists activities_block2_check;
alter table public.activities add constraint activities_block2_check
  check (block2 in ('ball','teammates','defending','game','moment','flex','warmup','scrimmage'));
