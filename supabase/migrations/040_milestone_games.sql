-- A game the season builds toward (State Cup, a tournament, playoffs). Flagged on the season map,
-- counted down on Home, and offered as a phase end date. It never changes the plan by itself.
alter table public.games add column milestone boolean not null default false;
