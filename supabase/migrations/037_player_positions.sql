-- Positions per player per season: generic groups only (GK, defender, midfielder, forward),
-- a primary and an optional secondary. Kept per season so a player is never locked into one spot.
-- Deleting a player or a season removes these rows.
create table public.player_positions (
  player_id uuid not null references public.players(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  primary_pos text not null check (primary_pos in ('gk','def','mid','fwd')),
  secondary_pos text check (secondary_pos in ('gk','def','mid','fwd') and secondary_pos <> primary_pos),
  updated_at timestamptz not null default now(),
  primary key (player_id, season_id)
);
create index on public.player_positions (team_id);
alter table public.player_positions enable row level security;
grant select, insert, update, delete on public.player_positions to authenticated;
create policy read on public.player_positions for select to authenticated using (private.can_see_team(team_id));
-- Head coach of the team, for a season of that team and a player on that team.
create policy head_write on public.player_positions for all to authenticated
  using (private.is_head(team_id))
  with check (private.is_head(team_id)
    and exists (select 1 from public.seasons s where s.id = season_id and s.team_id = player_positions.team_id)
    and exists (select 1 from public.players p where p.id = player_id and p.home_team_id = player_positions.team_id));
