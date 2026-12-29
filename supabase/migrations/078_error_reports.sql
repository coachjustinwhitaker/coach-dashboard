-- Error reports get their own table (Justin, Dec 29), separate from feedback, holding only a fixed list of facts about the app.
-- Never who, which team, anything typed, record IDs or the database's own message. Not even which coach: they can text the code.
-- Every column only takes the shape it should have, so a mistake in the app can't slip free text in.
-- The testers' older copy keeps writing its reports to app_feedback until its next release.
create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^FW-[0-9]{4}$'),
  kind text not null check (kind in ('crash', 'save', 'load', 'signin')),
  error text check (error ~ '^[A-Za-z0-9_]{1,40}$'),
  what text check (length(what) <= 160),
  spot text check (spot ~ '^[A-Za-z0-9_.:< -]{1,160}$'),
  screen text check (screen ~ '^[a-z]{1,20}$'),
  version text check (version ~ '^[0-9]{1,8}$'),
  role text check (role in ('head', 'assistant', 'view')),
  device text check (length(device) <= 200),
  steps text[] not null default '{}' check (cardinality(steps) <= 12 and length(array_to_string(steps, '')) <= 1200),
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;
grant select, delete on public.app_errors to authenticated;
create policy owner_read on public.app_errors for select to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));
create policy owner_remove on public.app_errors for delete to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));

-- The only way in. It picks out the fields it knows and ignores the rest.
-- An app stuck in a loop can't fill the table: 200 an hour across everyone, then they're dropped.
create or replace function public.report_error(r jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Sign in first.'; end if;
  if (select count(*) from public.app_errors where created_at > now() - interval '1 hour') >= 200 then return; end if;
  insert into public.app_errors (code, kind, error, what, spot, screen, version, role, device, steps, happened_at)
  values (r->>'code', r->>'kind', r->>'error', r->>'what', r->>'spot', r->>'screen', r->>'version', r->>'role', left(r->>'device', 200),
    case when jsonb_typeof(r->'steps') = 'array' then array(select left(x, 90) from jsonb_array_elements_text(r->'steps') with ordinality s(x, n) order by n limit 12) else '{}' end,
    least(now(), greatest(now() - interval '30 days', coalesce((r->>'at')::timestamptz, now()))));
end $$;
revoke execute on function public.report_error(jsonb) from public, anon;
grant execute on function public.report_error(jsonb) to authenticated;

-- Feedback can carry the code of an error the coach just hit, and the last few taps.
alter table public.app_feedback add column code text check (code ~ '^FW-[0-9]{4}$'),
  add column steps text[] check (cardinality(steps) <= 12 and length(array_to_string(steps, '')) <= 1200);

select cron.schedule('forget-old-errors', '29 10 * * *', $$delete from public.app_errors where created_at < now() - interval '90 days'$$);
