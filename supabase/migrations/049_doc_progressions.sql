-- The DOC can build club progressions from the Library without heading a team.
create policy doc_add on public.progressions for insert to authenticated
  with check (private.is_doc(club_id) and (team_id is null or private.club_of(team_id) = club_id));
