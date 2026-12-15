-- Warm-ups get their own library category, next to the five blocks and Flex. Practices never take it.
alter table public.activities drop constraint activities_block_check;
alter table public.activities add constraint activities_block_check
  check (block in ('ball','teammates','defending','game','moment','flex','warmup'));
alter table public.activities drop constraint activities_block2_check;
alter table public.activities add constraint activities_block2_check
  check (block2 in ('ball','teammates','defending','game','moment','flex','warmup'));
