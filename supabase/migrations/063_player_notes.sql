-- Player notes (Dec 19): short observations after a practice or game, the evidence an IDP rests on.
-- A coach sees their own notes; the head coach sees everyone's on the team. Not the DOC, players or families.
-- A note can carry a clip link (Veo, YouTube…): only the link is kept; the video stays where it is.
-- A note marked shareable can be shown to the player during a sit-down.
-- No medical or injury details (the app says so where notes are written).

create function private.player_on_team(p uuid, t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.players where id = p and home_team_id = t) $$;
revoke all on function private.player_on_team(uuid, uuid) from public, anon;
grant execute on function private.player_on_team(uuid, uuid) to authenticated;

create table public.player_notes (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  session_id uuid references public.planned_sessions(id) on delete set null,
  game_id uuid references public.games(id) on delete set null,
  kind text not null default 'well' check (kind in ('well', 'work')),
  block text check (block in ('ball', 'teammates', 'defending', 'game', 'moment', 'character')),
  skill text check (length(skill) <= 80),
  body text not null check (length(trim(body)) between 1 and 1000),
  link text check (link ~ '^https?://' and length(link) <= 500),
  shareable boolean not null default false,
  noted_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index on public.player_notes (team_id, player_id, noted_on);
alter table public.player_notes enable row level security;
grant select, insert, delete on public.player_notes to authenticated;
grant update (kind, block, skill, body, link, shareable) on public.player_notes to authenticated;
create policy read on public.player_notes for select to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id));
create policy own_add on public.player_notes for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(team_id) and private.player_on_team(player_id, team_id));
create policy own_change on public.player_notes for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy own_or_head_remove on public.player_notes for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id));
