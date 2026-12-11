-- A team's resource shelf, and where each resource is used: a week or a season phase.
-- Pointers only: titles, notes and web links. No files.
create table public.resources (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  kind text not null check (kind in ('read','watch','do','link')),
  url text check (char_length(url) <= 500 and url ~* '^https?://'),
  unique (id, team_id)
);
create index on public.resources (team_id);

alter table public.season_phases add constraint season_phases_id_team unique (id, team_id);

create table public.resource_uses (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null,
  season_id uuid not null,
  resource_id uuid not null,
  week_of date,
  phase_id uuid,
  note text check (char_length(note) <= 200),
  families boolean not null default true,
  check (num_nonnulls(week_of, phase_id) = 1),
  foreign key (resource_id, team_id) references public.resources (id, team_id) on delete cascade,
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade,
  foreign key (phase_id, team_id) references public.season_phases (id, team_id) on delete cascade
);
create index on public.resource_uses (season_id, team_id);
create index on public.resource_uses (resource_id, team_id);
create index on public.resource_uses (phase_id, team_id);

alter table public.resources enable row level security;
alter table public.resource_uses enable row level security;
revoke all on public.resources, public.resource_uses from anon, authenticated;
grant select, insert, update, delete on public.resources, public.resource_uses to authenticated;
create policy read on public.resources for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.resources for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy read on public.resource_uses for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.resource_uses for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
