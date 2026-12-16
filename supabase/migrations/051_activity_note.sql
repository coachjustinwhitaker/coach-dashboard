-- A note on one activity in one practice: how it ties to the rest of the session. Written by the head coach.
alter table public.session_activities add column note text check (note is null or length(note) <= 300);
grant update (note) on public.session_activities to authenticated;
