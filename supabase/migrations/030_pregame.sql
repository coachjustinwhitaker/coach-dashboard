-- Game day: a pregame warm-up routine and up to three keys per game, checked in the game reflection.

-- Routine steps. game_id null = the team routine every game uses.
-- Steps with a game_id replace the team routine for that one game.
create table public.pregame_items (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  game_id uuid references public.games on delete cascade,
  activity_id uuid references public.activities on delete set null,
  label text check (char_length(label) <= 80),
  minutes smallint check (minutes between 1 and 90),
  led_by text check (char_length(led_by) <= 60),
  position smallint not null default 1,
  created_at timestamptz not null default now(),
  check (activity_id is not null or label is not null)
);
create index on public.pregame_items (team_id, game_id);
alter table public.pregame_items enable row level security;
revoke all on public.pregame_items from anon, authenticated;
grant select, insert, update, delete on public.pregame_items to authenticated;
create policy read on public.pregame_items for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.pregame_items for all to authenticated
  using (private.is_head(team_id))
  with check (private.is_head(team_id) and (game_id is null or exists (select 1 from public.games g where g.id = game_id and g.team_id = pregame_items.team_id)));

-- Up to three things to work on in a game. The head coach sets them.
alter table public.games add column if not exists keys text[] check (cardinality(keys) <= 3);
grant insert (keys), update (keys) on public.games to authenticated;

-- Each coach's game reflection rates each key, in the same order as the game's keys.
alter table public.game_notes add column if not exists key_ratings text[]
  check (cardinality(key_ratings) <= 3 and key_ratings <@ array['not_yet','sometimes','usually','']::text[]);
grant insert (key_ratings), update (key_ratings) on public.game_notes to authenticated;
