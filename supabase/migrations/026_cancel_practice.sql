-- A practice can be cancelled (kept in the season, marked) and moved to another day (its plan moves with it).
alter table public.planned_sessions add column if not exists cancelled boolean not null default false;
