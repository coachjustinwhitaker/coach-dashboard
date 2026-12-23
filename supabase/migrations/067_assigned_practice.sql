-- Assigned practice (Dec 22): the head coach gives one practice to an assistant to build.
-- assign, build, submit, review, publish. Publishing stays with the head coach.
alter table public.planned_sessions
  add column assigned_to uuid references public.profiles(id) on delete set null,
  add column submitted_at timestamptz,
  add column return_note text check (length(return_note) <= 500);

create or replace function private.check_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to then
    if new.assigned_to is not null then
      if not exists (select 1 from public.team_members m where m.team_id = new.team_id and m.user_id = new.assigned_to and m.role = 'assistant') then
        raise exception 'Assign a practice to an assistant coach on this team';
      end if;
      new.submitted_at := null; new.return_note := null; new.review_until := null;
    else
      new.submitted_at := null; new.return_note := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function private.check_assignment() from public, anon, authenticated;
create trigger check_assignment before insert or update on public.planned_sessions for each row execute function private.check_assignment();

create or replace function private.can_build(s uuid, t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.planned_sessions p where p.id = s and p.team_id = t
    and p.assigned_to = (select auth.uid()) and p.published_at is null and p.submitted_at is null
    and coalesce(p.cancelled, false) = false and p.block <> 'scrimmage' and private.is_member(t)) $$;
create or replace function private.is_assigned(s uuid, t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.planned_sessions p where p.id = s and p.team_id = t
    and p.assigned_to = (select auth.uid()) and private.is_member(t)) $$;
grant execute on function private.can_build(uuid, uuid), private.is_assigned(uuid, uuid) to authenticated;

create policy assigned_read on public.session_activities for select to authenticated using (private.is_assigned(session_id, team_id));
create policy assigned_add on public.session_activities for insert to authenticated
  with check (private.can_build(session_id, team_id) and (requested_by is null or requested_by = (select auth.uid())));
create policy assigned_change on public.session_activities for update to authenticated
  using (private.can_build(session_id, team_id)) with check (private.can_build(session_id, team_id));
create policy assigned_remove on public.session_activities for delete to authenticated using (private.can_build(session_id, team_id));

create or replace function public.assigned_words(p_session uuid, p_column text, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid; v text := nullif(btrim(p_value), '');
begin
  select team_id into t from public.planned_sessions where id = p_session;
  if t is null or not private.can_build(p_session, t) then raise exception 'This practice is not yours to edit right now.'; end if;
  if p_column = 'title' then update public.planned_sessions set title = left(v, 80) where id = p_session;
  elsif p_column = 'aim' then update public.planned_sessions set aim = left(v, 200) where id = p_session;
  elsif p_column = 'ask' then update public.planned_sessions set ask = left(v, 200) where id = p_session;
  else raise exception 'Unknown field'; end if;
end $$;

create or replace function public.submit_practice(p_session uuid, p_submit boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.planned_sessions;
begin
  select * into s from public.planned_sessions where id = p_session;
  if s.id is null or s.assigned_to is distinct from (select auth.uid()) or not private.is_member(s.team_id) then
    raise exception 'This practice is not assigned to you.'; end if;
  if s.published_at is not null then raise exception 'This practice is already published.'; end if;
  if p_submit and not exists (select 1 from public.session_activities a where a.session_id = p_session and a.status = 'approved') then
    raise exception 'Add at least one activity first.'; end if;
  update public.planned_sessions set submitted_at = case when p_submit then now() end,
    return_note = case when p_submit then null else return_note end where id = p_session;
end $$;
revoke execute on function public.assigned_words(uuid, text, text), public.submit_practice(uuid, boolean) from public, anon;
grant execute on function public.assigned_words(uuid, text, text), public.submit_practice(uuid, boolean) to authenticated;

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
  if new.status = 'approved' and private.is_head(new.team_id) then
    update public.activities set status = 'approved' where id = new.activity_id and status = 'proposed';
  end if;
  return new;
end $$;
create or replace function private.approve_on_publish() returns trigger
language plpgsql security definer set search_path = '' as $$ begin
  if new.assigned_to is not null and new.published_at is not null and old.published_at is null then
    update public.activities a set status = 'approved' from public.session_activities i
      where i.session_id = new.id and i.status = 'approved' and a.id = i.activity_id and a.status = 'proposed';
  end if;
  return new;
end $$;
revoke all on function private.approve_on_publish() from public, anon, authenticated;
create trigger approve_on_publish after update of published_at on public.planned_sessions for each row execute function private.approve_on_publish();
