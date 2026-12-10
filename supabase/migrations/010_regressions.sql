-- An easier version of an activity, alongside progressions. Optional.
alter table public.activities add column regressions text check (char_length(regressions) <= 4000);
grant update (regressions) on public.activities to authenticated;
