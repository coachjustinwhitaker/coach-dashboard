-- A progression can be shared to the team or club feed. If the progression is removed later, the post keeps its words.
alter table public.posts add column progression_id uuid references public.progressions(id) on delete set null;
create index on public.posts (progression_id);

drop policy add_own on public.posts;
create policy add_own on public.posts for insert to authenticated with check (
  private.is_member(team_id) and author_id = (select auth.uid())
  and (activity_id is null or private.activity_in_team_library(activity_id, team_id))
  and (progression_id is null or exists (select 1 from public.progressions p where p.id = progression_id and p.club_id = private.club_of(team_id))));
