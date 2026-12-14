-- Combined practices: the other team's coaches can suggest activities for the lead team's plan.
-- A suggestion is a request on the lead team's practice; its head coach accepts or passes, as with an assistant's.
-- It has no owner: the lead team's head coach picks who runs it.
create policy guest_request on public.session_activities for insert to authenticated with check (
  status = 'requested' and requested_by = (select auth.uid()) and owner_id is null and led_by is null
  and exists (select 1 from public.session_links l where l.accepted_at is not null
    and l.host_session_id = session_activities.session_id and l.host_team_id = session_activities.team_id
    and private.is_member(l.guest_team_id))
  and exists (select 1 from public.activities a where a.id = activity_id and a.team_id is null));
-- You can always see and take back your own suggestions.
create policy own_requests_read on public.session_activities for select to authenticated
  using (requested_by = (select auth.uid()));
create policy own_requests_withdraw on public.session_activities for delete to authenticated
  using (status = 'requested' and requested_by = (select auth.uid()));
