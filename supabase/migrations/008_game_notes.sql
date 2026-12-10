alter table public.games add constraint games_id_team unique (id, team_id);
create table public.game_notes (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null,
  team_id uuid not null,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  went_well text,
  needs_work text,
  note text,
  focus_showed text check (focus_showed in ('yes','some','no')),
  created_at timestamptz not null default now(),
  check (coalesce(went_well, needs_work, note, focus_showed) is not null),
  foreign key (game_id, team_id) references public.games (id, team_id) on delete cascade
);
create index on public.game_notes (game_id, team_id);
alter table public.game_notes enable row level security;
revoke all on public.game_notes from anon, authenticated;
grant select, insert, delete on public.game_notes to authenticated;
grant update (went_well, needs_work, note, focus_showed) on public.game_notes to authenticated;
-- Team coaches only. The DOC sees the game summary, not these.
create policy read on public.game_notes for select to authenticated using (private.is_member(team_id));
create policy add_own on public.game_notes for insert to authenticated with check (private.is_member(team_id) and author_id = (select auth.uid()));
create policy edit_own on public.game_notes for update to authenticated using (private.is_member(team_id) and author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy remove_own_or_head on public.game_notes for delete to authenticated using (private.is_head(team_id) or (private.is_member(team_id) and author_id = (select auth.uid())));
