-- Self-reflection, private to each coach.
-- A coaching focus: one thing the coach is working on, one active at a time, kept as history when changed.
-- A session note: per coach per practice, "Next time I'll..." and whether they worked on their focus that day.

create table public.coach_focuses (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  focus text not null check (length(trim(focus)) between 1 and 200),
  started_on date not null default current_date,
  ended_on date,
  created_at timestamptz not null default now()
);
create unique index coach_one_active_focus on public.coach_focuses (author_id) where ended_on is null;
alter table public.coach_focuses enable row level security;
grant select, insert, update (focus, ended_on), delete on public.coach_focuses to authenticated;
create policy mine on public.coach_focuses for all to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

create table public.coach_session_notes (
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  session_id uuid not null references public.planned_sessions(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  next_time text check (length(next_time) <= 1000),
  focus_id uuid references public.coach_focuses(id) on delete set null,
  focus_answer text check (focus_answer in ('yes', 'partly', 'no')),
  updated_at timestamptz not null default now(),
  primary key (author_id, session_id)
);
alter table public.coach_session_notes enable row level security;
grant select, insert, update, delete on public.coach_session_notes to authenticated;
create policy mine on public.coach_session_notes for all to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
