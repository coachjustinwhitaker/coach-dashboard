alter table public.schedule_rules add column location text;
create table public.games (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  played_on date not null,
  kickoff time,
  venue text check (venue in ('home','away','neutral')),
  location text,
  opponent text,
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade
);
create index on public.games (season_id, team_id);
alter table public.games enable row level security;
revoke all on public.games from anon, authenticated;
grant select, insert, update, delete on public.games to authenticated;
create policy read on public.games for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.games for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
