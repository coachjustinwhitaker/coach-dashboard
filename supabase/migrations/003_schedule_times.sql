alter table public.schedule_rules
  add column start_time time,
  add column end_time time,
  add constraint end_after_start check (end_time is null or (start_time is not null and end_time > start_time));
