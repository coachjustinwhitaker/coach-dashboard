-- A team's practice routine: what every practice starts and ends with (a warm-up, a scrimmage, the huddle).
-- It fills a practice once, the first time the head coach opens it empty in Session Builder.
create table public.practice_routine (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  activity_id uuid not null references public.activities on delete cascade,
  place text not null check (place in ('start', 'end')),
  position smallint not null default 1,
  minutes smallint check (minutes between 1 and 90),
  led_by text check (char_length(led_by) <= 60),
  created_at timestamptz not null default now()
);
create index on public.practice_routine (team_id);
alter table public.practice_routine enable row level security;
revoke all on public.practice_routine from anon, authenticated;
grant select, insert, update, delete on public.practice_routine to authenticated;
create policy read on public.practice_routine for select to authenticated using (private.can_see_team(team_id));
create policy head_write on public.practice_routine for all to authenticated
  using (private.is_head(team_id)) with check (private.is_head(team_id));

-- Set once the routine has gone into a practice, so emptying it later doesn't refill it.
alter table public.planned_sessions add column routine_added boolean not null default false;
