-- The app saves a rating with an upsert, which updates every column it sends. Allow that,
-- and keep an updated rating or plan on its own team, checkpoint and player.
grant update (checkpoint_id, player_id, team_id, source, kind, block, area, level, note, updated_at) on public.idp_ratings to authenticated;
drop policy own_change on public.idp_ratings;
create policy own_change on public.idp_ratings for update to authenticated
  using (rater_id = (select auth.uid()))
  with check (rater_id = (select auth.uid()) and private.is_member(team_id) and private.idp_fits(checkpoint_id, team_id, player_id));
grant update (checkpoint_id, player_id, team_id) on public.idp_plans to authenticated;
drop policy own_or_head_change on public.idp_plans;
create policy own_or_head_change on public.idp_plans for update to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id))
  with check ((author_id = (select auth.uid()) or private.is_head(team_id)) and private.idp_fits(checkpoint_id, team_id, player_id));
