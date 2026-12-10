-- New teams need DOC approval: only a DOC can create one.
create or replace function public.create_team(p_club uuid, p_name text, p_age_group text) returns uuid
language plpgsql security definer set search_path = '' as
$$ declare new_id uuid;
begin
  if not private.is_doc(p_club) then
    raise exception 'Only a DOC can add a team';
  end if;
  insert into public.teams (club_id, name, age_group) values (p_club, p_name, p_age_group) returning id into new_id;
  insert into public.team_members (team_id, user_id, role) values (new_id, (select auth.uid()), 'head');
  return new_id;
end $$;
