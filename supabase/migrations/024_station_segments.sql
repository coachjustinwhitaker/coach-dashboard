-- Station segments: two or more activities in a practice that run at the same time, with groups rotating.
-- Activities that share a station_set number in the same practice are one segment. Each one's minutes
-- is the time at one station, so a full rotation takes minutes times the number of stations.
alter table public.session_activities
  add column if not exists station_set smallint check (station_set > 0);
-- Updates on this table are granted column by column.
grant update (station_set) on public.session_activities to authenticated;
