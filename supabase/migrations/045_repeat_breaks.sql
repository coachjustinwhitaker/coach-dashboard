-- A practice can hold the same activity more than once (two water breaks). The app still stops repeats of ordinary activities.
alter table public.session_activities drop constraint session_activities_session_id_activity_id_key;
create index if not exists session_activities_session_activity on public.session_activities (session_id, activity_id);
