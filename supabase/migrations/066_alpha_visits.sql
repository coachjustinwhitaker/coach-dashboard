-- Alpha (Dec 22): one row per coach per day they open the app. Who and which day, nothing else.
-- Only the app owner reads it. Disclosed in the privacy notice. Delete when the alpha ends.
create table public.app_visits (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  who text,
  primary key (user_id, day)
);
alter table public.app_visits enable row level security;
revoke all on public.app_visits from anon, authenticated;
grant select, delete on public.app_visits to authenticated;
create policy owner_read on public.app_visits for select to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));
create policy owner_remove on public.app_visits for delete to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));

-- The only way in: it records the signed-in person, for today.
create or replace function public.record_visit() returns void
language sql security definer set search_path = '' as $$
  insert into public.app_visits (user_id, day, who)
  select u.id, (now() at time zone 'America/Los_Angeles')::date, u.email
  from auth.users u join public.profiles p on p.id = u.id where u.id = (select auth.uid())
  on conflict do nothing $$;
revoke execute on function public.record_visit() from public, anon;
grant execute on function public.record_visit() to authenticated;

-- Backstop in case nobody clears it: nothing older than 90 days is kept.
select cron.schedule('forget-old-visits', '17 10 * * *',
  $$delete from public.app_visits where day < current_date - 90$$);
