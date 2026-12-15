-- A practice the coach set by hand (type changed, moved, or added as a one-off) keeps its type
-- when the season plan rebuilds. Practices with a plan are kept too; that is worked out in the app.
alter table public.planned_sessions add column pinned boolean not null default false;
