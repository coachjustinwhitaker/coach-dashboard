-- Coach Dashboard step 1: club, teams, coaches, roster, season setup, access rules.
-- No birthdays, addresses or medical fields, on purpose.
create schema if not exists private;

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null,
  age_group text,
  unique (id, club_id)
);
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null
);
create table public.club_members (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null check (role = 'doc'),
  primary key (club_id, user_id)
);
create table public.team_members (
  team_id uuid not null references public.teams on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null check (role in ('head','assistant')),
  primary key (team_id, user_id)
);
create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('head','assistant')),
  claimed_at timestamptz,
  unique (team_id, email)
);
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date,
  check (ends_on is null or ends_on >= starts_on),
  unique (id, team_id)
);
-- Practice, specialty and game days. effective_from/to lets cadence change mid season.
create table public.schedule_rules (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  kind text not null check (kind in ('practice','specialty','game')),
  weekday int not null check (weekday between 0 and 6), -- 0 = Sunday
  effective_from date not null,
  effective_to date,
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade
);
create table public.season_breaks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  note text,
  foreign key (season_id, team_id) references public.seasons (id, team_id) on delete cascade
);
create table public.players (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null,
  home_team_id uuid not null,
  first_name text not null,
  last_name text,
  jersey int,
  active boolean not null default true,
  foreign key (home_team_id, club_id) references public.teams (id, club_id)
);
create table public.player_guest_teams (
  player_id uuid not null references public.players on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  primary key (player_id, team_id)
);
-- Separate table so only the head coach can read parent email.
create table public.player_contacts (
  player_id uuid primary key references public.players on delete cascade,
  parent_email text not null
);

create index on public.teams (club_id);
create index on public.team_members (user_id);
create index on public.players (home_team_id);
create index on public.player_guest_teams (team_id);
create index on public.seasons (team_id);
create index on public.schedule_rules (season_id, team_id);
create index on public.season_breaks (season_id, team_id);
create index on public.club_members (user_id);

-- Helpers. security definer avoids rules calling themselves.
create function private.is_member(t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.team_members where team_id = t and user_id = (select auth.uid())) $$;
create function private.is_head(t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.team_members where team_id = t and user_id = (select auth.uid()) and role = 'head') $$;
create function private.is_doc(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.club_members where club_id = c and user_id = (select auth.uid()) and role = 'doc') $$;
create function private.can_see_team(t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select private.is_member(t) or exists (select 1 from public.teams x where x.id = t and private.is_doc(x.club_id)) $$;
create function private.can_see_club(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select private.is_doc(c) or exists (select 1 from public.teams x where x.club_id = c and private.is_member(x.id)) $$;
create function private.can_see_player(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.players x where x.id = p and (private.can_see_team(x.home_team_id)
     or exists (select 1 from public.player_guest_teams g where g.player_id = p and private.can_see_team(g.team_id)))) $$;
create function private.is_player_head(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.players x where x.id = p and private.is_head(x.home_team_id)) $$;
create function private.same_club(p uuid, t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.players x join public.teams y on y.club_id = x.club_id where x.id = p and y.id = t) $$;

create function private.new_profile() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(split_part(new.email, '@', 1), 'Coach'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.new_profile();

-- A team can never lose its last head coach.
create function private.keep_a_head() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if old.role = 'head' and (tg_op = 'DELETE' or new.role <> 'head') then
    perform 1 from public.teams where id = old.team_id for update;
    if found and not exists (select 1 from public.team_members where team_id = old.team_id and role = 'head' and user_id <> old.user_id) then
      raise exception 'A team needs at least one head coach';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger keep_a_head before update or delete on public.team_members for each row execute function private.keep_a_head();

-- App actions that need more than one step.
create function public.create_team(p_club uuid, p_name text, p_age_group text) returns uuid
language plpgsql security definer set search_path = '' as
$$ declare new_id uuid;
begin
  if not (private.is_doc(p_club) or exists (select 1 from public.teams t where t.club_id = p_club and private.is_head(t.id))) then
    raise exception 'Not allowed';
  end if;
  insert into public.teams (club_id, name, age_group) values (p_club, p_name, p_age_group) returning id into new_id;
  insert into public.team_members (team_id, user_id, role) values (new_id, (select auth.uid()), 'head');
  return new_id;
end $$;
-- Called after sign in. Only a confirmed email can claim an invite.
create function public.claim_invites() returns int language plpgsql security definer set search_path = '' as
$$ declare mail text; n int;
begin
  select lower(email) into mail from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
  if mail is null then return 0; end if;
  insert into public.team_members (team_id, user_id, role)
    select team_id, (select auth.uid()), role from public.team_invites where email = mail and claimed_at is null
    on conflict do nothing;
  update public.team_invites set claimed_at = now() where email = mail and claimed_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Grants: signed in users only, and only what the app needs.
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema private from public;
revoke execute on function public.create_team(uuid, text, text), public.claim_invites() from public, anon;
grant usage on schema public to authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_head(uuid), private.is_doc(uuid), private.can_see_team(uuid),
  private.can_see_club(uuid), private.can_see_player(uuid), private.is_player_head(uuid), private.same_club(uuid, uuid) to authenticated;
grant execute on function public.create_team(uuid, text, text), public.claim_invites() to authenticated;

grant select on public.clubs, public.club_members to authenticated;
grant select on public.teams to authenticated;
grant update (name, age_group) on public.teams to authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select, insert, delete on public.team_members to authenticated;
grant update (role) on public.team_members to authenticated;
grant select, insert, delete on public.team_invites, public.player_guest_teams to authenticated;
grant select, insert, update, delete on public.seasons, public.schedule_rules, public.season_breaks, public.player_contacts to authenticated;
grant select, insert, delete on public.players to authenticated;
grant update (first_name, last_name, jersey, active, home_team_id) on public.players to authenticated;

alter table public.clubs enable row level security;
alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.club_members enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.seasons enable row level security;
alter table public.schedule_rules enable row level security;
alter table public.season_breaks enable row level security;
alter table public.players enable row level security;
alter table public.player_guest_teams enable row level security;
alter table public.player_contacts enable row level security;

create policy read on public.clubs for select to authenticated using (private.can_see_club(id));
create policy read on public.teams for select to authenticated using (private.can_see_team(id));
create policy head_update on public.teams for update to authenticated using (private.is_head(id)) with check (private.is_head(id));
create policy read on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (select 1 from public.team_members m where m.user_id = profiles.id and private.can_see_team(m.team_id)));
create policy own_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy read on public.club_members for select to authenticated using (user_id = (select auth.uid()) or private.is_doc(club_id));
create policy read on public.team_members for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.team_members for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy head_all on public.team_invites for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));

create policy read on public.seasons for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.seasons for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy read on public.schedule_rules for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.schedule_rules for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy read on public.season_breaks for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.season_breaks for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));

create policy read on public.players for select to authenticated using (private.can_see_team(home_team_id) or private.can_see_player(id));
create policy head_insert on public.players for insert to authenticated with check (private.is_head(home_team_id));
create policy head_update on public.players for update to authenticated using (private.is_head(home_team_id)) with check (private.is_head(home_team_id));
create policy head_delete on public.players for delete to authenticated using (private.is_head(home_team_id));

create policy read on public.player_guest_teams for select to authenticated using (private.can_see_player(player_id));
create policy head_insert on public.player_guest_teams for insert to authenticated
  with check (private.is_player_head(player_id) and private.is_member(team_id) and private.same_club(player_id, team_id));
create policy head_delete on public.player_guest_teams for delete to authenticated using (private.is_player_head(player_id) or private.is_head(team_id));
create policy head_all on public.player_contacts for all to authenticated using (private.is_player_head(player_id)) with check (private.is_player_head(player_id));
