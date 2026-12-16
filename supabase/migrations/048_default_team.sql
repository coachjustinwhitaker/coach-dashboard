-- The team the app opens on, picked by the coach. Unset: the team they head, else the first.
alter table public.profiles add column default_team_id uuid references public.teams(id) on delete set null;
grant update (default_team_id) on public.profiles to authenticated;
