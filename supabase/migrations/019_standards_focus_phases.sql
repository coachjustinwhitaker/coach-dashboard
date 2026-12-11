-- The methodology standards, the focus skills picked for a practice, and the season's phases.

-- Only a standards editor can change the standards. Rows are added here by hand, never through the app.
create table public.standard_editors (
  user_id uuid primary key references public.profiles on delete cascade
);
alter table public.standard_editors enable row level security;
revoke all on public.standard_editors from anon, authenticated;
grant select on public.standard_editors to authenticated;
create policy read_own on public.standard_editors for select to authenticated using (user_id = (select auth.uid()));

create function private.is_editor() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.standard_editors where user_id = (select auth.uid())) $$;
create function private.is_coach() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.team_members where user_id = (select auth.uid()))
       or exists (select 1 from public.club_members where user_id = (select auth.uid())) $$;
revoke all on function private.is_editor(), private.is_coach() from public, anon;
grant execute on function private.is_editor(), private.is_coach() to authenticated;

-- One row per age band, block, level and skill area. Ids stay the same when words change.
create table public.standards (
  id text primary key,
  age text not null,
  block text not null check (block in ('ball','teammates','defending','game','moment')),
  level text not null check (level in ('intro','dev','app')),
  area text not null check (char_length(area) <= 80),
  position int not null default 0,
  bullets text[] not null
);
create index on public.standards (age, block, level);
alter table public.standards enable row level security;
revoke all on public.standards from anon, authenticated;
grant select, insert, update, delete on public.standards to authenticated;
create policy read on public.standards for select to authenticated using (private.is_coach() or private.is_editor());
create policy editor_add on public.standards for insert to authenticated with check (private.is_editor());
create policy editor_change on public.standards for update to authenticated using (private.is_editor()) with check (private.is_editor());
create policy editor_remove on public.standards for delete to authenticated using (private.is_editor());

-- The skills this practice is focused on.
alter table public.planned_sessions add column skills text[] check (cardinality(skills) <= 6);

-- Preseason, early season, peak season, or whatever a team calls its phases.
create table public.season_phases (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  name text not null check (char_length(name) between 1 and 60),
  starts_on date not null,
  ends_on date not null,
  aim text check (char_length(aim) <= 200),
  success text check (char_length(success) <= 500),
  check (ends_on >= starts_on),
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade
);
create index on public.season_phases (season_id, team_id);
create index on public.season_phases (team_id);
alter table public.season_phases enable row level security;
revoke all on public.season_phases from anon, authenticated;
grant select, insert, update, delete on public.season_phases to authenticated;
create policy read on public.season_phases for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.season_phases for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
