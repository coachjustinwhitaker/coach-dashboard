-- Any coach on a team adds activities straight to the team library (no head coach approval).
-- A coach edits what they made; the head coach edits everything on the team. Club activities stay with the DOC.
drop policy add on public.activities;
drop policy edit on public.activities;
create policy add on public.activities for insert to authenticated with check (
  case when team_id is null then private.is_doc(club_id)
  else private.is_head(team_id) or (private.is_member(team_id) and created_by = (select auth.uid())) end);
create policy edit on public.activities for update to authenticated
  using (case when team_id is null then private.is_doc(club_id)
    else private.is_head(team_id) or (private.is_member(team_id) and created_by = (select auth.uid())) end)
  with check (case when team_id is null then private.is_doc(club_id)
    else private.is_head(team_id) or (private.is_member(team_id) and created_by = (select auth.uid())) end);
