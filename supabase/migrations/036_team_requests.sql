-- New teams wait for approval. A signed-in coach with no team asks; the app owner
-- (the library editor, Justin for now) approves or declines. Approving makes the club
-- if it is new, the team, and the asker its head coach.

create table public.team_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  email text not null check (char_length(email) <= 200),
  coach_name text not null check (char_length(coach_name) between 1 and 80),
  club_name text not null check (char_length(club_name) between 1 and 120),
  team_name text not null check (char_length(team_name) between 1 and 80),
  age_group text check (char_length(age_group) <= 20),
  note text check (char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.team_requests enable row level security;
revoke all on public.team_requests from anon, authenticated;
grant select, insert, delete on public.team_requests to authenticated;
create policy own_or_owner_read on public.team_requests for select to authenticated using (
  user_id = (select auth.uid()) or exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));
-- One waiting request per coach. (A helper, so the policy doesn't read its own table.)
create or replace function private.has_pending_request() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_requests r where r.user_id = (select auth.uid()) and r.status = 'pending') $$;
create policy ask on public.team_requests for insert to authenticated with check (
  user_id = (select auth.uid()) and status = 'pending' and decided_at is null and not private.has_pending_request());
create policy withdraw on public.team_requests for delete to authenticated using (user_id = (select auth.uid()) and status = 'pending');

-- Clubs the owner can add a team to, for the approval screen.
create function public.all_clubs() returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name from public.clubs c
  where exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) order by c.name $$;

create function public.decide_team_request(p_request uuid, p_approve boolean, p_club uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.team_requests; club uuid; t uuid;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the app owner approves new teams.'; end if;
  select * into r from public.team_requests where id = p_request and status = 'pending';
  if r.id is null then raise exception 'That request was already decided.'; end if;
  if not p_approve then
    update public.team_requests set status = 'declined', decided_at = now() where id = r.id;
    return null;
  end if;
  club := p_club;
  if club is null then
    insert into public.clubs (name) values (r.club_name) returning id into club;
    -- A new club's first coach runs its library and approvals until the club names a director of coaching.
    insert into public.club_members (club_id, user_id, role) values (club, r.user_id, 'doc') on conflict do nothing;
  end if;
  insert into public.teams (club_id, name, age_group) values (club, r.team_name, r.age_group) returning id into t;
  insert into public.team_members (team_id, user_id, role) values (t, r.user_id, 'head');
  update public.team_requests set status = 'approved', decided_at = now() where id = r.id;
  return t;
end $$;

revoke execute on function public.all_clubs(), public.decide_team_request(uuid, boolean, uuid) from public, anon;
grant execute on function public.all_clubs(), public.decide_team_request(uuid, boolean, uuid) to authenticated;
