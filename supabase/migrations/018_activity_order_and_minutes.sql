-- Session Builder: the head coach sets the order of a practice and how long each activity gets.
-- Both are optional. With no minutes set, the activity's own length is used.
alter table public.session_activities
  add column if not exists position integer,
  add column if not exists minutes integer check (minutes between 1 and 240);
-- Updates on this table are granted column by column.
grant update (position, minutes) on public.session_activities to authenticated;
