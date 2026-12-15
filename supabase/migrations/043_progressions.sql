-- Progressions: a saved sequence of activities that grow one idea (pattern, then rondo, then a game).
-- A head coach saves one from Session Builder; everyone in the club can use it. Adding one to a practice
-- adds its steps in order, each marked with the progression and its step number.
create table public.progressions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);
create table public.progression_steps (
  progression_id uuid not null references public.progressions(id) on delete cascade,
  position smallint not null check (position between 1 and 8),
  activity_id uuid not null references public.activities(id) on delete cascade,
  primary key (progression_id, position)
);
alter table public.session_activities
  add column progression_id uuid references public.progressions(id) on delete set null,
  add column progression_step smallint;
create index on public.progressions (club_id);

alter table public.progressions enable row level security;
alter table public.progression_steps enable row level security;
grant select, insert, update, delete on public.progressions, public.progression_steps to authenticated;

create function private.may_edit_progression(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.progressions x where x.id = p
     and (x.created_by = (select auth.uid()) or private.is_head(x.team_id) or private.is_doc(x.club_id))) $$;
revoke execute on function private.may_edit_progression(uuid) from public, anon;
grant execute on function private.may_edit_progression(uuid) to authenticated;

create policy read on public.progressions for select to authenticated using (private.can_see_club(club_id));
create policy head_add on public.progressions for insert to authenticated
  with check (private.is_head(team_id) and private.club_of(team_id) = club_id);
create policy owner_change on public.progressions for update to authenticated using (private.may_edit_progression(id)) with check (private.may_edit_progression(id));
create policy owner_remove on public.progressions for delete to authenticated using (private.may_edit_progression(id));

create policy read on public.progression_steps for select to authenticated
  using (exists (select 1 from public.progressions x where x.id = progression_id and private.can_see_club(x.club_id)));
create policy owner_write on public.progression_steps for all to authenticated
  using (private.may_edit_progression(progression_id)) with check (private.may_edit_progression(progression_id));
grant update (progression_id, progression_step) on public.session_activities to authenticated;
