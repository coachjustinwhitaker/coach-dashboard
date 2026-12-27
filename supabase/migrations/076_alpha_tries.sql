-- Alpha only (Justin, Dec 26): which of the "Try these" steps each listed tester has done, and the day they first did it.
-- Never what they wrote. For the alpha with made-up data; the beta, with real players, must not have this.
-- To remove everything the alpha collects, see tools/end_alpha.sql.
create table public.alpha_tries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  step text not null check (step in ('plan', 'suggest', 'run', 'reflect', 'note', 'idp', 'game')),
  first_on date not null,
  primary key (user_id, step)
);
alter table public.alpha_tries enable row level security;
-- No direct access for anyone. The three functions below are the only way in.
revoke all on public.alpha_tries from anon, authenticated;

create or replace function private.is_tester() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u join public.alpha_testers a on a.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null) $$;

-- Your own list. Null for anyone who isn't a listed tester, and the card doesn't show.
create or replace function public.my_tries() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.is_tester() then
    (select coalesce(jsonb_object_agg(t.step, t.first_on), '{}'::jsonb) from public.alpha_tries t where t.user_id = (select auth.uid())) end $$;

-- Records a step for the signed-in tester, once. Does nothing for everyone else.
create or replace function public.record_try(p_step text) returns void
language sql security definer set search_path = '' as $$
  insert into public.alpha_tries (user_id, step, first_on)
  select p.id, p_step, (now() at time zone 'America/Los_Angeles')::date from public.profiles p
  where p.id = (select auth.uid()) and private.is_tester()
  on conflict do nothing $$;

-- The app owner's view: one row per tester. Listed testers only.
create or replace function public.alpha_report() returns table (email text, signed_in boolean, assistant boolean, tries jsonb, days date[], errors bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then raise exception 'Only the app owner sees this.'; end if;
  return query select a.email, p.id is not null,
    exists (select 1 from public.team_members m where m.user_id = p.id) and not exists (select 1 from public.team_members m where m.user_id = p.id and m.role = 'head'),
    (select coalesce(jsonb_object_agg(t.step, t.first_on), '{}'::jsonb) from public.alpha_tries t where t.user_id = p.id),
    (select coalesce(array_agg(v.day order by v.day desc), '{}') from public.app_visits v where v.user_id = p.id),
    (select count(*) from public.app_feedback f where f.user_id = p.id and f.kind = 'error')
  from public.alpha_testers a left join auth.users u on lower(u.email) = a.email left join public.profiles p on p.id = u.id
  order by a.added_at;
end $$;

revoke execute on function public.my_tries(), public.record_try(text), public.alpha_report() from public, anon;
grant execute on function public.my_tries(), public.record_try(text), public.alpha_report() to authenticated;
revoke execute on function private.is_tester() from public, anon;

-- Same limit as visits: nothing older than 90 days is kept.
select cron.schedule('forget-old-tries', '23 10 * * *', $$delete from public.alpha_tries where first_on < current_date - 90$$);
