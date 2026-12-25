-- Weekly check-in: a head coach tells the club's director of coaching how the week is going, and can ask for a hand.
-- Only the coach who wrote it and their club's DOC can read it. Reflections and the journal are untouched and stay private.
-- It is for coaches in a club that uses the app, so it needs a DOC who is somebody else: a new club's first coach is
-- made its DOC (036_team_requests), and a coach on their own has nobody to check in with.

-- The other people who are DOC of this team's club. Empty for anyone not on the team, and for a coach on their own.
create or replace function public.club_docs(p_team uuid) returns table (id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name from public.club_members c join public.profiles p on p.id = c.user_id
  where c.club_id = private.club_of(p_team) and c.role = 'doc' and c.user_id <> (select auth.uid()) and private.is_member(p_team)
  order by p.display_name $$;
revoke execute on function public.club_docs(uuid) from public, anon;
grant execute on function public.club_docs(uuid) to authenticated;

-- May the signed-in coach check in for this team? Head coach, a Coach team (not Essentials yet), a DOC to tell.
create or replace function private.may_check_in(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_head(p_team) and exists (select 1 from public.teams t where t.id = p_team and t.plan = 'coach')
    and exists (select 1 from public.club_docs(p_team)) $$;
revoke execute on function private.may_check_in(uuid) from public, anon;
grant execute on function private.may_check_in(uuid) to authenticated;

create table public.check_ins (
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  week_of date not null check (extract(isodow from week_of) = 1),
  going text not null check (going in ('well', 'mixed', 'hand')),
  help text check (help in ('ideas', 'visit', 'talk')),
  words text check (char_length(words) <= 500),
  shared_at timestamptz not null default now(),
  primary key (team_id, author_id, week_of),
  check ((going = 'hand') = (help is not null)),
  check (going = 'hand' or words is null)
);
create index on public.check_ins (author_id);
alter table public.check_ins enable row level security;
revoke all on public.check_ins from anon, authenticated;
grant select, delete, insert (team_id, week_of, going, help, words), update (going, help, words) on public.check_ins to authenticated;

create policy read on public.check_ins for select to authenticated
  using (author_id = (select auth.uid()) or private.is_doc(private.club_of(team_id)));
-- This week only. A day either side covers coaches in other time zones.
create policy own_add on public.check_ins for insert to authenticated
  with check (author_id = (select auth.uid()) and private.may_check_in(team_id) and current_date between week_of - 1 and week_of + 7);
create policy own_change on public.check_ins for update to authenticated
  using (author_id = (select auth.uid()) and private.may_check_in(team_id) and current_date between week_of - 1 and week_of + 7)
  with check (author_id = (select auth.uid()) and private.may_check_in(team_id));
-- Taking it back is always allowed, any week.
create policy own_remove on public.check_ins for delete to authenticated using (author_id = (select auth.uid()));

create or replace function private.stamp_check_in() returns trigger language plpgsql set search_path = '' as $$
begin new.shared_at := now(); return new; end $$;
create trigger stamp before update on public.check_ins for each row execute function private.stamp_check_in();
revoke execute on function private.stamp_check_in() from public, anon, authenticated;
