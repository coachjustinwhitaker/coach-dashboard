-- Combined sessions: one team plans, the other team runs the same plan on the same day.
-- The host's head coach asks; the guest's head coach accepts. Same head coach on both: accepted at once.
create table public.session_links (
  id uuid primary key default gen_random_uuid(),
  host_session_id uuid not null references public.planned_sessions on delete cascade,
  host_team_id uuid not null references public.teams on delete cascade,
  guest_team_id uuid not null references public.teams on delete cascade,
  guest_session_id uuid references public.planned_sessions on delete cascade,
  session_on date not null,
  requested_by uuid not null default auth.uid() references public.profiles on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (host_session_id, guest_team_id),
  unique (guest_session_id),
  check (host_team_id <> guest_team_id)
);
alter table public.session_links enable row level security;
revoke all on public.session_links from anon, authenticated;
grant select, insert, delete on public.session_links to authenticated;

create policy read on public.session_links for select to authenticated
  using (private.is_member(host_team_id) or private.is_member(guest_team_id));
-- Only the host's head coach asks, only for their own practice, only with a team in the same club.
create policy host_asks on public.session_links for insert to authenticated with check (
  private.is_head(host_team_id) and requested_by = (select auth.uid()) and accepted_at is null and guest_session_id is null
  and exists (select 1 from public.planned_sessions s where s.id = host_session_id and s.team_id = host_team_id and s.session_on = session_links.session_on)
  and private.club_of(guest_team_id) = private.club_of(host_team_id));
-- Either head coach can undo it.
create policy either_head_ends on public.session_links for delete to authenticated
  using (private.is_head(host_team_id) or private.is_head(guest_team_id));

-- Teams a head coach could combine with: other teams in the clubs where they are a head coach. Names only.
create function public.combine_teams() returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name from public.teams t
  where t.club_id in (select x.club_id from public.teams x where private.is_head(x.id))
  order by t.name $$;

-- Requests waiting on me: links to my teams where I am head coach and have not answered.
create function public.pending_links() returns table (id uuid, session_on date, host_team_name text, guest_team_id uuid)
language sql stable security definer set search_path = '' as $$
  select l.id, l.session_on, t.name, l.guest_team_id from public.session_links l join public.teams t on t.id = l.host_team_id
  where l.accepted_at is null and private.is_head(l.guest_team_id) order by l.session_on $$;

-- The guest's head coach accepts. Their practice that day is the one that joins.
create function public.accept_link(p_link uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.session_links; g uuid;
begin
  select * into l from public.session_links where id = p_link;
  if l.id is null or not private.is_head(l.guest_team_id) then raise exception 'Only the other team''s head coach can accept this.'; end if;
  select s.id into g from public.planned_sessions s
    where s.team_id = l.guest_team_id and s.session_on = l.session_on and not s.cancelled limit 1;
  if g is null then raise exception 'Your team has no practice that day. Add one in the season plan first.'; end if;
  if exists (select 1 from public.session_links x where x.guest_session_id = g) then raise exception 'That practice is already combined with another team.'; end if;
  update public.session_links set guest_session_id = g, accepted_at = now() where id = p_link;
  return g;
end $$;

-- The other half of a combined practice, for coaches of either team:
-- the host's plan (for the guest), and the other staff's answers about coming.
create function public.linked_practice(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid; l public.session_links; other_s uuid; other_t uuid; role text;
begin
  select team_id into me from public.planned_sessions where id = p_session;
  if me is null or not private.is_member(me) then return null; end if;
  select * into l from public.session_links where accepted_at is not null and (host_session_id = p_session or guest_session_id = p_session);
  if l.id is null then return null; end if;
  if l.host_session_id = p_session then role := 'host'; other_s := l.guest_session_id; other_t := l.guest_team_id;
  else role := 'guest'; other_s := l.host_session_id; other_t := l.host_team_id; end if;
  return jsonb_build_object(
    'link_id', l.id, 'role', role, 'other_session_id', other_s, 'other_team_id', other_t,
    'other_team', (select name from public.teams where id = other_t),
    'other', (select jsonb_build_object('title', s.title, 'aim', s.aim, 'ask', s.ask, 'block', s.block, 'level', s.level, 'cancelled', s.cancelled)
              from public.planned_sessions s where s.id = other_s),
    'items', case when role = 'guest' then coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('activities', to_jsonb(a)) order by i.position nulls last, i.created_at)
              from public.session_activities i left join public.activities a on a.id = i.activity_id
              where i.session_id = other_s and i.status = 'approved'), '[]'::jsonb) else '[]'::jsonb end,
    'availability', coalesce((select jsonb_agg(to_jsonb(c)) from public.coach_availability c where c.session_id = other_s), '[]'::jsonb),
    'coaches', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', p.display_name))
              from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = other_t), '[]'::jsonb));
end $$;

revoke execute on function public.combine_teams(), public.pending_links(), public.accept_link(uuid), public.linked_practice(uuid) from public, anon;
grant execute on function public.combine_teams(), public.pending_links(), public.accept_link(uuid), public.linked_practice(uuid) to authenticated;

-- A link is for one day. Moving either practice ends it.
create function private.clear_links() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.session_on is distinct from old.session_on then
    delete from public.session_links where host_session_id = new.id or guest_session_id = new.id;
  end if;
  return new;
end $$;
create trigger clear_links after update of session_on on public.planned_sessions
  for each row execute function private.clear_links();
