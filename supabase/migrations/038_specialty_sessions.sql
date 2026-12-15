-- Specialty sessions: extra trainings outside the team's regular schedule (keeper training, speed work).
-- A specialty schedule day has a name. Each of its dates becomes a planned session with block 'specialty':
-- no level, not part of the block plan, removed with its schedule day.
-- Sessions carry a slot so a specialty session can share a date with a team practice:
-- 'team' for the regular plan, the schedule day's id for a specialty session.
alter table public.schedule_rules add column title text check (char_length(title) <= 80);
alter table public.planned_sessions
  add column rule_id uuid references public.schedule_rules(id) on delete cascade,
  add column slot text not null default 'team';
alter table public.planned_sessions drop constraint planned_sessions_block_check;
alter table public.planned_sessions add constraint planned_sessions_block_check
  check (block in ('ball','teammates','defending','game','moment','flex','scrimmage','specialty'));
alter table public.planned_sessions drop constraint planned_sessions_season_id_session_on_key;
alter table public.planned_sessions add constraint planned_sessions_slot_day unique (season_id, session_on, slot);
alter table public.planned_sessions add constraint planned_sessions_slot_rule
  check ((slot = 'team' and rule_id is null and block <> 'specialty') or (slot = rule_id::text and block = 'specialty'));

-- Combining joins the guest's team practice that day, never a specialty session.
create or replace function public.accept_link(p_link uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.session_links; g uuid;
begin
  select * into l from public.session_links where id = p_link;
  if l.id is null or not private.is_head(l.guest_team_id) then raise exception 'Only the other team''s head coach can accept this.'; end if;
  select s.id into g from public.planned_sessions s
    where s.team_id = l.guest_team_id and s.session_on = l.session_on and s.slot = 'team' and not s.cancelled limit 1;
  if g is null then raise exception 'Your team has no practice that day. Add one in the season plan first.'; end if;
  if exists (select 1 from public.session_links x where x.guest_session_id = g) then raise exception 'That practice is already combined with another team.'; end if;
  update public.session_links set guest_session_id = g, accepted_at = now() where id = p_link;
  return g;
end $$;
