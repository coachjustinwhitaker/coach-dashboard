-- A club-wide feed beside each team's own. Team posts stay private to the team.
alter table public.posts
  add column club boolean not null default false,
  add column club_id uuid references public.clubs on delete cascade,
  add column from_team text;
create index on public.posts (club_id, created_at desc) where club;

-- The club and team name on a club post come from the posting team, never from the app.
create function private.stamp_club_post() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  new.club_id := null; new.from_team := null;
  if new.club then
    select t.club_id, t.name into new.club_id, new.from_team from public.teams t where t.id = new.team_id;
  end if;
  return new;
end $$;
create trigger stamp_club_post before insert on public.posts for each row execute function private.stamp_club_post();

create function private.can_see_post(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.posts x where x.id = p
     and (private.is_member(x.team_id) or (x.club and private.can_see_club(x.club_id)))) $$;
create function private.is_post_doc(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.posts x where x.id = p and x.club and private.is_doc(x.club_id)) $$;
create function private.shares_a_club(who uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id where m.user_id = who and private.can_see_club(t.club_id))
       or exists (select 1 from public.club_members c where c.user_id = who and private.can_see_club(c.club_id)) $$;
revoke all on function private.can_see_post(uuid), private.is_post_doc(uuid), private.shares_a_club(uuid) from public, anon;
grant execute on function private.can_see_post(uuid), private.is_post_doc(uuid), private.shares_a_club(uuid) to authenticated;

drop policy read on public.posts;
create policy read on public.posts for select to authenticated using (
  private.is_member(team_id) or (club and private.can_see_club(club_id)));
drop policy remove_own_or_head on public.posts;
create policy remove_own_or_head on public.posts for delete to authenticated using (
  private.is_head(team_id) or (private.is_member(team_id) and author_id = (select auth.uid())) or (club and private.is_doc(club_id)));

drop policy read on public.post_comments;
create policy read on public.post_comments for select to authenticated using (private.can_see_post(post_id));
drop policy add_own on public.post_comments;
create policy add_own on public.post_comments for insert to authenticated with check (
  private.can_see_post(post_id) and author_id = (select auth.uid()));
drop policy remove_own_or_head on public.post_comments;
create policy remove_own_or_head on public.post_comments for delete to authenticated using (
  private.is_head(team_id) or (private.can_see_post(post_id) and author_id = (select auth.uid())) or private.is_post_doc(post_id));

drop policy read on public.post_reactions;
create policy read on public.post_reactions for select to authenticated using (private.can_see_post(post_id));
drop policy add_own on public.post_reactions;
create policy add_own on public.post_reactions for insert to authenticated with check (
  private.can_see_post(post_id) and user_id = (select auth.uid()));
drop policy remove_own on public.post_reactions;
create policy remove_own on public.post_reactions for delete to authenticated using (
  private.can_see_post(post_id) and user_id = (select auth.uid()));

-- Coaches in a club can see each other's name, line and photo.
drop policy read on public.profiles;
create policy read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or private.shares_a_club(id));

-- An activity shared to the club can be opened by the club. Nothing else about the team's library opens up.
create policy shared_to_club on public.activities for select to authenticated using (
  exists (select 1 from public.posts p where p.activity_id = activities.id and p.club and private.can_see_club(p.club_id)));
