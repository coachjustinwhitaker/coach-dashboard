-- Fieldwork Essentials: one shared library, no copies.
-- One club is marked as the shared library. Every signed-in coach can read its approved
-- club activities. Only that club's director of coaching changes them (existing rules).

-- No update grant on clubs, so the mark can only be set from the database.
alter table public.clubs add column if not exists shared_library boolean not null default false;
create unique index if not exists clubs_one_shared_library on public.clubs (shared_library) where shared_library;

create or replace function private.is_shared_library(c uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.clubs where id = c and shared_library) $$;
revoke all on function private.is_shared_library(uuid) from public, anon;
grant execute on function private.is_shared_library(uuid) to authenticated;

create policy shared_library on public.activities for select to authenticated using (
  team_id is null and status = 'approved' and private.is_shared_library(club_id));

-- As in 067, plus: Essentials teams can put shared activities in a practice. A team that has
-- since moved to Coach can still edit the rows it already has.
create or replace function private.check_session_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kept boolean := false;
begin
  if tg_op = 'UPDATE' then kept := new.activity_id = old.activity_id; end if;
  if not exists (select 1 from public.activities a where a.id = new.activity_id
       and ((a.club_id = private.club_of(new.team_id) and (a.team_id is null or a.team_id = new.team_id))
         or (a.team_id is null and a.status = 'approved' and private.is_shared_library(a.club_id)
             and (kept or exists (select 1 from public.teams t where t.id = new.team_id and t.plan = 'essentials'))))) then
    raise exception 'That activity is not in this team library';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (select 1 from public.team_members m where m.team_id = new.team_id and m.user_id = new.owner_id)
     and not exists (select 1 from public.session_links l join public.team_members m on m.team_id = l.guest_team_id
       where l.host_session_id = new.session_id and l.accepted_at is not null and m.user_id = new.owner_id) then
    raise exception 'The owner needs to be a coach on this team';
  end if;
  if new.status = 'approved' and private.is_head(new.team_id) then
    update public.activities set status = 'approved' where id = new.activity_id and status = 'proposed';
  end if;
  return new;
end $$;
