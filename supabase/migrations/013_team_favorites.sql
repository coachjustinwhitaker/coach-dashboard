-- One shared favorites list per team. Any coach on the team can star or unstar.
create table public.activity_favorites (
  team_id uuid not null references public.teams on delete cascade,
  activity_id uuid not null references public.activities on delete cascade,
  added_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (team_id, activity_id)
);
create index on public.activity_favorites (activity_id);
create index on public.activity_favorites (added_by);

create function private.activity_in_team_library(a uuid, t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.activities x where x.id = a and x.club_id = private.club_of(t) and (x.team_id is null or x.team_id = t)) $$;
revoke execute on function private.activity_in_team_library(uuid, uuid) from public;
grant execute on function private.activity_in_team_library(uuid, uuid) to authenticated;

alter table public.activity_favorites enable row level security;
revoke all on public.activity_favorites from anon, authenticated;
grant select, insert, delete on public.activity_favorites to authenticated;
create policy read on public.activity_favorites for select to authenticated using (private.is_member(team_id));
create policy add on public.activity_favorites for insert to authenticated
  with check (private.is_member(team_id) and added_by = (select auth.uid()) and private.activity_in_team_library(activity_id, team_id));
create policy remove on public.activity_favorites for delete to authenticated using (private.is_member(team_id));
