alter table public.seasons add column plan_mix jsonb;
create table public.planned_sessions (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  session_on date not null,
  block text not null check (block in ('ball','teammates','defending','game','moment','flex')),
  level text not null default 'intro' check (level in ('intro','dev','app')),
  unique (season_id, session_on),
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade
);
create table public.week_focus (
  season_id uuid not null,
  team_id uuid not null,
  week_of date not null,
  focus text not null,
  primary key (season_id, week_of),
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade
);
alter table public.planned_sessions enable row level security;
alter table public.week_focus enable row level security;
revoke all on public.planned_sessions, public.week_focus from anon, authenticated;
grant select, insert, update, delete on public.planned_sessions, public.week_focus to authenticated;
create policy read on public.planned_sessions for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.planned_sessions for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy read on public.week_focus for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.week_focus for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
