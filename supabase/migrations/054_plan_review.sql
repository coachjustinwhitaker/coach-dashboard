-- Review window: the head coach sends a finished practice to the assistants with a deadline.
-- Assistants leave Looks good, a Suggestion or a Concern. At the deadline it publishes, unless a
-- concern is still open. No scheduler: the practice publishes the next time anyone on the team
-- opens the app after the deadline (publish_due_reviews). A scheduled job can come later.

alter table public.planned_sessions add column review_until timestamptz;

create table public.plan_reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  team_id uuid not null,
  session_activity_id uuid references public.session_activities(id) on delete cascade, -- null: the whole practice
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('good', 'suggestion', 'concern')),
  comment text check (length(comment) <= 500),
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind = 'good' or length(trim(comment)) > 0),
  foreign key (session_id, team_id) references public.planned_sessions (id, team_id) on delete cascade
);
create index on public.plan_reviews (session_id);
create index on public.plan_reviews (team_id);
alter table public.plan_reviews enable row level security;
grant select, insert, delete on public.plan_reviews to authenticated;
grant update (handled_at) on public.plan_reviews to authenticated;

create policy read on public.plan_reviews for select to authenticated using (private.is_member(team_id));
-- Coaches on the team comment as themselves, only while the practice is still unpublished.
create policy add on public.plan_reviews for insert to authenticated with check (
  author_id = (select auth.uid()) and private.is_member(team_id)
  and exists (select 1 from public.planned_sessions s where s.id = session_id and s.team_id = plan_reviews.team_id and s.published_at is null));
-- The head coach marks a concern handled; the author can too (they changed their mind).
create policy handle on public.plan_reviews for update to authenticated
  using (private.is_head(team_id) or author_id = (select auth.uid()))
  with check (private.is_head(team_id) or author_id = (select auth.uid()));
create policy remove on public.plan_reviews for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id));

-- Publish this team's reviewed practices whose deadline has passed and that have no open concern.
-- Any coach on the team can trigger it; it only ever does what the head coach already set up.
create or replace function public.publish_due_reviews(p_team uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.is_member(p_team) then return 0; end if;
  update public.planned_sessions s set published_at = now()
    where s.team_id = p_team and s.published_at is null and s.review_until is not null and s.review_until <= now()
      and coalesce(s.cancelled, false) = false
      and not exists (select 1 from public.plan_reviews r where r.session_id = s.id and r.kind = 'concern' and r.handled_at is null);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.publish_due_reviews(uuid) from public, anon;
grant execute on function public.publish_due_reviews(uuid) to authenticated;
