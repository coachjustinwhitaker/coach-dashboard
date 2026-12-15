-- Team tab: a short motto under the name and a chosen team color (one of the six app colors).
alter table public.teams add column if not exists motto text check (char_length(motto) <= 80);
alter table public.teams add column if not exists color smallint check (color between 0 and 5);
grant update (motto, color) on public.teams to authenticated;
