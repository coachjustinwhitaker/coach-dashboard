-- Coaching journal: entries only their author can read. An entry can be linked to a practice (or one activity
-- in it) or a game, or stand on its own. "Just for me" on a practice reflection writes there, so the written
-- part is private while the Yes/Partly/No taps stay shared with the staff.

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,      -- the team it was written under, for context
  session_id uuid references public.planned_sessions(id) on delete cascade,
  session_activity_id uuid references public.session_activities(id) on delete cascade,
  game_id uuid references public.games(id) on delete cascade,
  written_on date not null default current_date,
  went_well text check (length(went_well) <= 2000),
  needs_work text check (length(needs_work) <= 2000),
  body text check (length(body) <= 4000),
  created_at timestamptz not null default now(),
  check (coalesce(trim(went_well), '') <> '' or coalesce(trim(needs_work), '') <> '' or coalesce(trim(body), '') <> '')
);
create index on public.journal_entries (author_id, written_on desc);
create unique index journal_one_per_reflection on public.journal_entries (author_id, session_id, session_activity_id) nulls not distinct
  where session_id is not null;
alter table public.journal_entries enable row level security;
grant select, insert, update (went_well, needs_work, body, written_on), delete on public.journal_entries to authenticated;
create policy mine on public.journal_entries for all to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
