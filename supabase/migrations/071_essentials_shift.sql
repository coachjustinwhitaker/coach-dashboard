-- Essentials: "No practice this week". Moves the practices from a date onward by a week (or back),
-- all or nothing. Runs as the caller, so only someone who can change those practices moves them.
create or replace function public.essentials_shift(season uuid, from_date date, days int) returns int
language plpgsql security invoker set search_path = '' as $$
declare r record; n int := 0;
begin
  if days not in (7, -7) then raise exception 'Move by one week'; end if;
  -- latest first when moving back, earliest first when undoing, so two practices never share a date
  for r in select p.id from public.planned_sessions p
           where p.season_id = essentials_shift.season and p.session_on >= essentials_shift.from_date
           order by case when essentials_shift.days > 0 then p.session_on end desc, p.session_on asc loop
    update public.planned_sessions set session_on = session_on + essentials_shift.days where id = r.id;
    if not found then raise exception 'Only the head coach can move the season'; end if;
    n := n + 1;
  end loop;
  update public.seasons s set ends_on = (select max(p.session_on) from public.planned_sessions p where p.season_id = s.id)
    where s.id = essentials_shift.season;
  return n;
end $$;
revoke all on function public.essentials_shift(uuid, date, int) from public, anon;
grant execute on function public.essentials_shift(uuid, date, int) to authenticated;
