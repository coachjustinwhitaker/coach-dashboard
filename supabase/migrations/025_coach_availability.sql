-- Coach availability: each coach answers In, Maybe or Out for each practice, with an optional short note.
create table public.coach_availability (
  session_id uuid not null references public.planned_sessions on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  status text not null check (status in ('in','maybe','out')),
  note text check (char_length(note) <= 120),
  updated_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.coach_availability enable row level security;
revoke all on public.coach_availability from anon, authenticated;
grant select, insert, update, delete on public.coach_availability to authenticated;

-- Everyone who can see the team sees the answers. Coaches only answer for themselves, on their own team's practices.
create policy read on public.coach_availability for select to authenticated using (private.can_see_team(team_id));
create policy own_insert on public.coach_availability for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(team_id)
    and exists (select 1 from public.planned_sessions s where s.id = session_id and s.team_id = coach_availability.team_id));
create policy own_update on public.coach_availability for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.is_member(team_id));
create policy own_delete on public.coach_availability for delete to authenticated using (user_id = (select auth.uid()));

-- Answers go stale when a practice moves to another day, so they are cleared and coaches are asked again.
create function private.clear_availability() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.session_on is distinct from old.session_on then
    delete from public.coach_availability where session_id = new.id;
  end if;
  return new;
end $$;
create trigger clear_availability after update of session_on on public.planned_sessions
  for each row execute function private.clear_availability();
