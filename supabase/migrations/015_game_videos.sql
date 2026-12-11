-- Links to game film (Veo, Hudl, YouTube and the like). Links only, never video files.
create table public.game_videos (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null,
  team_id uuid not null,
  url text not null check (char_length(url) <= 500 and url ~* '^https?://'),
  label text check (char_length(label) <= 80),
  added_by uuid not null default auth.uid() references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (game_id, team_id) references public.games (id, team_id) on delete cascade
);
create index on public.game_videos (game_id, team_id);
create index on public.game_videos (team_id);
create index on public.game_videos (added_by);
alter table public.game_videos enable row level security;
revoke all on public.game_videos from anon, authenticated;
grant select, insert, delete on public.game_videos to authenticated;
create policy read on public.game_videos for select to authenticated using (private.is_member(team_id));
create policy add_own on public.game_videos for insert to authenticated
  with check (private.is_member(team_id) and added_by = (select auth.uid()));
create policy remove_own_or_head on public.game_videos for delete to authenticated using (
  private.is_head(team_id) or (private.is_member(team_id) and added_by = (select auth.uid())));
