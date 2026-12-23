-- Fieldwork Essentials, step 1. Additive: older app code keeps working.

-- Which layer a team uses. Existing teams stay on Coach. Not granted for update,
-- so a coach cannot change their own team's plan from the app.
alter table public.teams
  add column if not exists plan text not null default 'coach' check (plan in ('essentials','coach'));

-- Play, Practice, Practice, Play. Null on Coach practices.
alter table public.session_activities
  add column if not exists slot text check (slot in ('opening','practice_a','practice_b','closing'));
grant update (slot) on public.session_activities to authenticated;
