-- Depth features, game reports and player availability (Dec 19).

-- Depth features: off by default, turned on per team by the head coach, invisible until then.
alter table public.teams add column features jsonb not null default '{}'::jsonb;
grant update (features) on public.teams to authenticated;

-- A game report: one per coach per game. The head coach's is the report; assistants add their own views,
-- shown beside the head coach's, never replacing it. An assistant sees others' only after finishing their own.
create table public.game_reports (
  game_id uuid not null references public.games(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  plan text check (length(plan) <= 2000),            -- written before kickoff: the game plan and focus
  formation text check (length(formation) <= 40),
  adjustments text check (length(adjustments) <= 2000),
  moments jsonb not null default '[]'::jsonb,        -- [{minute, text, link}]
  set_pieces text check (length(set_pieces) <= 2000),
  work_rate smallint check (work_rate between 1 and 3), work_rate_note text check (length(work_rate_note) <= 1000),
  communication smallint check (communication between 1 and 3), communication_note text check (length(communication_note) <= 1000),
  takeaways text check (length(takeaways) <= 2000),
  next_match text check (length(next_match) <= 2000),
  themes jsonb not null default '[]'::jsonb,         -- [{text, block}] team themes to emphasize
  admin_notes text check (length(admin_notes) <= 2000),
  counts jsonb not null default '{}'::jsonb,         -- {us: {shots, on_target, corners}, them: {...}}
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (game_id, author_id)
);
alter table public.game_reports enable row level security;
grant select, insert, delete on public.game_reports to authenticated;
grant update (game_id, team_id, plan, formation, adjustments, moments, set_pieces, work_rate, work_rate_note, communication, communication_note,
  takeaways, next_match, themes, admin_notes, counts, done, updated_at) on public.game_reports to authenticated;

create function private.game_on_team(g uuid, t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.games where id = g and team_id = t) $$;
create function private.report_done(g uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.game_reports where game_id = g and author_id = (select auth.uid()) and done) $$;
revoke all on function private.game_on_team(uuid, uuid), private.report_done(uuid) from public, anon;
grant execute on function private.game_on_team(uuid, uuid), private.report_done(uuid) to authenticated;

create policy read on public.game_reports for select to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id) or (private.is_member(team_id) and private.report_done(game_id)));
create policy own_add on public.game_reports for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(team_id) and private.game_on_team(game_id, team_id));
create policy own_change on public.game_reports for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and private.is_member(team_id) and private.game_on_team(game_id, team_id));
create policy own_remove on public.game_reports for delete to authenticated using (author_id = (select auth.uid()));

-- Player availability: Limited or Out, with an optional date it ends. No row means Fine.
-- No reason, body part or diagnosis is ever stored. Coaches on the team only.
create table public.player_availability (
  player_id uuid primary key references public.players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  status text not null check (status in ('limited', 'out')),
  until date,
  set_by uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.player_availability enable row level security;
grant select, insert, delete on public.player_availability to authenticated;
grant update (status, until, set_by, updated_at) on public.player_availability to authenticated;
create policy read on public.player_availability for select to authenticated using (private.is_member(team_id));
create policy coach_add on public.player_availability for insert to authenticated
  with check (private.is_member(team_id) and private.player_on_team(player_id, team_id));
create policy coach_change on public.player_availability for update to authenticated
  using (private.is_member(team_id)) with check (private.is_member(team_id) and private.player_on_team(player_id, team_id));
create policy coach_remove on public.player_availability for delete to authenticated using (private.is_member(team_id));
grant update (player_id, team_id) on public.player_availability to authenticated; -- the app saves with an upsert
