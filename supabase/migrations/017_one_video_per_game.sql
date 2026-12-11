-- One video link per game for now. Clips can drop this later.
alter table public.game_videos add constraint game_videos_one_per_game unique (game_id);
