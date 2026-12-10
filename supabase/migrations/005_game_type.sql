alter table public.games add column game_type text check (game_type in ('friendly','league','state_cup','tournament','other'));
