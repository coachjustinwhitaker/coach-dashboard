-- Activity library, activities on sessions, publishing, quick feedback, DOC review, penalty shootouts.

alter table public.planned_sessions add column published_at timestamptz;
alter table public.planned_sessions add constraint planned_sessions_id_team unique (id, team_id);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  team_id uuid references public.teams on delete cascade,        -- null means the whole club
  status text not null default 'approved' check (status in ('proposed','approved')),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  origin_id uuid references public.activities on delete set null, -- team activity a club copy came from
  slug text,                                                     -- set on starter activities only
  name text not null check (length(name) between 1 and 120),
  block text not null check (block in ('ball','teammates','defending','game','moment','flex')),
  objective text not null check (length(objective) > 0),
  coaching_points text not null check (length(coaching_points) > 0),
  setup text, rules text, scoring text, progressions text, equipment text, space text, kind text,
  players_min int, players_max int, minutes int,
  levels text[] not null default '{}', ages text[] not null default '{}',
  diagram text, diagram_caption text,
  created_at timestamptz not null default now(),
  unique (club_id, slug)
);
create index on public.activities (team_id);
create index on public.activities (created_by);
create index on public.activities (origin_id);

create table public.session_activities (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  team_id uuid not null,
  activity_id uuid not null references public.activities on delete cascade,
  status text not null default 'approved' check (status in ('requested','approved')),
  owner_id uuid default auth.uid() references public.profiles on delete set null,
  requested_by uuid references public.profiles on delete set null,
  led_by text check (length(led_by) <= 60),
  created_at timestamptz not null default now(),
  unique (session_id, activity_id),
  foreign key (session_id, team_id) references public.planned_sessions (id, team_id) on delete cascade
);
create index on public.session_activities (team_id);
create index on public.session_activities (activity_id);
create index on public.session_activities (owner_id);
create index on public.session_activities (requested_by);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  team_id uuid not null,
  session_activity_id uuid references public.session_activities on delete cascade, -- null: the whole session
  activity_id uuid references public.activities on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  difficulty text check (difficulty in ('easy','moderate','hard')),
  objective text check (objective in ('yes','partly','no')),
  comment text check (length(comment) <= 2000),
  created_at timestamptz not null default now(),
  check (coalesce(difficulty, objective, comment) is not null),
  unique nulls not distinct (session_id, session_activity_id, author_id),
  foreign key (session_id, team_id) references public.planned_sessions (id, team_id) on delete cascade
);
create index on public.feedback (team_id);
create index on public.feedback (activity_id);
create index on public.feedback (session_activity_id);
create index on public.feedback (author_id);

create table public.activity_reviews (
  activity_id uuid primary key references public.activities on delete cascade,
  decision text not null check (decision in ('added','kept')),
  decided_by uuid default auth.uid() references public.profiles on delete set null,
  decided_at timestamptz not null default now()
);
create index on public.activity_reviews (decided_by);

-- Helpers (security definer so the table rules do not call each other in a loop).
create function private.club_of(t uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select club_id from public.teams where id = t $$;
create function private.doc_can_see_activity(a uuid, c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select private.is_doc(c) and (
     exists (select 1 from public.feedback f where f.activity_id = a and f.comment is not null)
     or exists (select 1 from public.session_activities s join public.planned_sessions p on p.id = s.session_id
                where s.activity_id = a and s.status = 'approved' and p.published_at is not null)) $$;
create function private.is_team_activity_for_doc(a uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.activities x where x.id = a and x.team_id is not null and private.is_doc(x.club_id)) $$;
create function private.is_doc_of_activity(a uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.activities x where x.id = a and private.is_doc(x.club_id)) $$;
create function private.is_published(s uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.planned_sessions where id = s and published_at is not null) $$;

create function private.check_activity() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if new.team_id is not null and new.club_id <> private.club_of(new.team_id) then raise exception 'Team is not in this club'; end if;
  if new.diagram is not null
     and not starts_with(new.diagram, 'diagrams/')
     and not starts_with(new.diagram, coalesce(new.team_id::text, 'club/' || new.club_id::text) || '/')
     and not exists (select 1 from public.activities o where o.id = new.origin_id and o.club_id = new.club_id and o.diagram = new.diagram)
     and not (tg_op = 'UPDATE' and new.diagram is not distinct from old.diagram)
  then raise exception 'That picture does not belong here'; end if;
  return new;
end $$;
create trigger check_activity before insert or update on public.activities for each row execute function private.check_activity();

create function private.check_session_activity() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if not exists (select 1 from public.activities a where a.id = new.activity_id
       and a.club_id = private.club_of(new.team_id) and (a.team_id is null or a.team_id = new.team_id)) then
    raise exception 'That activity is not in this team library';
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (select 1 from public.team_members m where m.team_id = new.team_id and m.user_id = new.owner_id) then
    raise exception 'The owner needs to be a coach on this team';
  end if;
  -- Approving a new activity puts it in the team library for every coach on the team.
  if new.status = 'approved' then
    update public.activities set status = 'approved' where id = new.activity_id and status = 'proposed';
  end if;
  return new;
end $$;
create trigger check_session_activity before insert or update on public.session_activities for each row execute function private.check_session_activity();

create function private.fill_feedback() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  new.activity_id := null;
  if new.session_activity_id is not null then
    select s.activity_id into new.activity_id from public.session_activities s
      where s.id = new.session_activity_id and s.session_id = new.session_id and s.status = 'approved';
    if new.activity_id is null then raise exception 'That activity is not on this session'; end if;
  end if;
  return new;
end $$;
create trigger fill_feedback before insert or update on public.feedback for each row execute function private.fill_feedback();

revoke execute on function private.club_of(uuid), private.doc_can_see_activity(uuid, uuid), private.is_team_activity_for_doc(uuid),
  private.is_doc_of_activity(uuid), private.is_published(uuid), private.check_activity(), private.check_session_activity(), private.fill_feedback() from public;
grant execute on function private.club_of(uuid), private.doc_can_see_activity(uuid, uuid), private.is_team_activity_for_doc(uuid),
  private.is_doc_of_activity(uuid), private.is_published(uuid) to authenticated;

alter table public.activities enable row level security;
alter table public.session_activities enable row level security;
alter table public.feedback enable row level security;
alter table public.activity_reviews enable row level security;
revoke all on public.activities, public.session_activities, public.feedback, public.activity_reviews from anon, authenticated;
grant select, insert, delete on public.activities to authenticated;
grant update (status, name, block, objective, coaching_points, setup, rules, scoring, progressions, equipment, space,
  players_min, players_max, minutes, levels, diagram, diagram_caption) on public.activities to authenticated;
grant select, insert, delete on public.session_activities to authenticated;
grant update (status, owner_id, led_by) on public.session_activities to authenticated;
grant select, insert, delete on public.feedback to authenticated;
grant update (difficulty, objective, comment) on public.feedback to authenticated;
grant select, insert on public.activity_reviews to authenticated;

-- Library: club activities for everyone in the club. Team activities for the team once approved,
-- before that only the head coach and whoever wrote it.
create policy read on public.activities for select to authenticated using (
  case when team_id is null then private.can_see_club(club_id)
  else private.is_head(team_id)
    or (private.is_member(team_id) and (status = 'approved' or created_by = (select auth.uid())))
    or private.doc_can_see_activity(id, club_id) end);
create policy add on public.activities for insert to authenticated with check (
  case when team_id is null then private.is_doc(club_id)
  else private.is_head(team_id)
    or (private.is_member(team_id) and created_by = (select auth.uid()) and status = 'proposed') end);
create policy edit on public.activities for update to authenticated
  using (case when team_id is null then private.is_doc(club_id)
    else private.is_head(team_id) or (private.is_member(team_id) and created_by = (select auth.uid()) and status = 'proposed') end)
  with check (case when team_id is null then private.is_doc(club_id)
    else private.is_head(team_id) or (private.is_member(team_id) and created_by = (select auth.uid()) and status = 'proposed') end);
create policy remove on public.activities for delete to authenticated using (
  case when team_id is null then private.is_doc(club_id)
  else private.is_head(team_id) or (private.is_member(team_id) and created_by = (select auth.uid()) and status = 'proposed') end);

-- Requests are only seen by the head coach and whoever asked. The DOC sees published plans.
create policy read on public.session_activities for select to authenticated using (
  (private.is_member(team_id) and (status = 'approved' or requested_by = (select auth.uid()) or private.is_head(team_id)))
  or (status = 'approved' and private.is_doc(private.club_of(team_id)) and private.is_published(session_id)));
create policy head_write on public.session_activities for all to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy request on public.session_activities for insert to authenticated with check (
  private.is_member(team_id) and status = 'requested' and requested_by = (select auth.uid())
  and owner_id = (select auth.uid()) and led_by is null and not private.is_published(session_id));
create policy withdraw on public.session_activities for delete to authenticated using (
  private.is_member(team_id) and status = 'requested' and requested_by = (select auth.uid()));

-- The DOC reads comments only on activities a team wrote itself.
create policy read on public.feedback for select to authenticated using (
  private.is_member(team_id) or (comment is not null and activity_id is not null and private.is_team_activity_for_doc(activity_id)));
create policy add_own on public.feedback for insert to authenticated with check (private.is_member(team_id) and author_id = (select auth.uid()));
create policy edit_own on public.feedback for update to authenticated using (private.is_member(team_id) and author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy remove_own_or_head on public.feedback for delete to authenticated using (
  private.is_head(team_id) or (private.is_member(team_id) and author_id = (select auth.uid())));

create policy read on public.activity_reviews for select to authenticated using (private.is_doc_of_activity(activity_id));
create policy add on public.activity_reviews for insert to authenticated with check (private.is_doc_of_activity(activity_id));

-- The DOC sees plans once published, not drafts.
drop policy read on public.planned_sessions;
create policy read on public.planned_sessions for select to authenticated using (
  private.is_member(team_id) or (published_at is not null and private.is_doc(private.club_of(team_id))));

-- Pictures: private bucket, small images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diagrams', 'diagrams', false, 2097152, array['image/jpeg','image/png']);
create policy diagrams_add on storage.objects for insert to authenticated with check (
  bucket_id = 'diagrams' and (
    exists (select 1 from public.team_members m where m.user_id = (select auth.uid()) and m.team_id::text = (storage.foldername(objects.name))[1])
    or exists (select 1 from public.club_members c where c.user_id = (select auth.uid()) and (storage.foldername(objects.name))[1] = 'club' and c.club_id::text = (storage.foldername(objects.name))[2])));
create policy diagrams_read on storage.objects for select to authenticated using (
  bucket_id = 'diagrams' and (owner_id = (select auth.uid())::text
    or exists (select 1 from public.activities a where a.diagram = objects.name)));

-- Penalty shootouts: only on a level State Cup or tournament game.
alter table public.games
  add column pens_us int check (pens_us between 0 and 99),
  add column pens_them int check (pens_them between 0 and 99),
  add constraint both_pens check ((pens_us is null) = (pens_them is null)),
  add constraint pens_winner check (pens_us <> pens_them);
create function private.tidy_pens() returns trigger language plpgsql set search_path = '' as
$$ begin
  if new.our_score is distinct from new.their_score or new.our_score is null or coalesce(new.game_type, '') not in ('state_cup','tournament') then
    new.pens_us := null; new.pens_them := null;
  end if;
  return new;
end $$;
create trigger tidy_pens before insert or update on public.games for each row execute function private.tidy_pens();
