-- Combined practices: the guest team's coaches can lead activities in the host's plan and take part in its review.

-- True when the caller coaches the guest team of an accepted link on this (host) practice.
create or replace function private.guest_coach_of(p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.session_links l join public.team_members m on m.team_id = l.guest_team_id
    where l.host_session_id = p_session and l.accepted_at is not null and m.user_id = (select auth.uid()))
$$;
revoke execute on function private.guest_coach_of(uuid) from public, anon;
grant execute on function private.guest_coach_of(uuid) to authenticated;

-- Review comments: the guest staff read and add them too.
drop policy read on public.plan_reviews;
create policy read on public.plan_reviews for select to authenticated
  using (private.is_member(team_id) or private.guest_coach_of(session_id));
drop policy add on public.plan_reviews;
create policy add on public.plan_reviews for insert to authenticated with check (
  author_id = (select auth.uid()) and (private.is_member(team_id) or private.guest_coach_of(session_id))
  and exists (select 1 from public.planned_sessions s where s.id = session_id and s.team_id = plan_reviews.team_id and s.published_at is null));

-- Who leads an activity: a coach on the team, or on the guest team of a combined practice.
create or replace function private.check_session_activity() returns trigger
language plpgsql security definer set search_path = '' as $$ begin
  if not exists (select 1 from public.activities a where a.id = new.activity_id
       and a.club_id = private.club_of(new.team_id) and (a.team_id is null or a.team_id = new.team_id)) then
    raise exception 'That activity is not in this team library';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (select 1 from public.team_members m where m.team_id = new.team_id and m.user_id = new.owner_id)
     and not exists (select 1 from public.session_links l join public.team_members m on m.team_id = l.guest_team_id
       where l.host_session_id = new.session_id and l.accepted_at is not null and m.user_id = new.owner_id) then
    raise exception 'The owner needs to be a coach on this team';
  end if;
  if new.status = 'approved' then
    update public.activities set status = 'approved' where id = new.activity_id and status = 'proposed';
  end if;
  return new;
end $$;

-- The other practice's publish and review state, so the guest sees when the plan is in review.
create or replace function public.linked_practice(p_session uuid) returns jsonb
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
    'other', (select jsonb_build_object('title', s.title, 'aim', s.aim, 'ask', s.ask, 'block', s.block, 'level', s.level, 'cancelled', s.cancelled,
                'published_at', s.published_at, 'review_until', s.review_until)
              from public.planned_sessions s where s.id = other_s),
    'items', case when role = 'guest' then coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('activities', to_jsonb(a)) order by i.position nulls last, i.created_at)
              from public.session_activities i left join public.activities a on a.id = i.activity_id
              where i.session_id = other_s and i.status = 'approved'), '[]'::jsonb) else '[]'::jsonb end,
    'availability', coalesce((select jsonb_agg(to_jsonb(c)) from public.coach_availability c where c.session_id = other_s), '[]'::jsonb),
    'coaches', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', p.display_name, 'role', m.role))
              from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = other_t), '[]'::jsonb));
end $$;
