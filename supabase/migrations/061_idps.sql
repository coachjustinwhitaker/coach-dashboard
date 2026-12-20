-- Individual Development Plans (Dec 19).
-- A checkpoint is a snapshot the head coach opens once or twice a season ("Midseason", "End of season").
-- Each coach rates each player on their own: the five blocks (whole block, or skill by skill), character traits,
-- and notes. The player's own answers from a sit-down are kept beside the coach's (source 'player') and never
-- count toward a block being met. An assistant can fill out a whole IDP and send it to the head coach, who
-- approves it. Only an approved IDP counts.
-- Who sees what: a coach sees their own ratings; the head coach sees everyone's on the team.
-- The DOC sees only blocks met, through idp_blocks_met().

create table public.idp_checkpoints (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid references public.seasons(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 60),
  opened_on date not null default current_date,
  due_on date,
  closed_at timestamptz,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.idp_checkpoints (team_id, opened_on);
alter table public.idp_checkpoints enable row level security;
grant select, insert, update (name, due_on, closed_at), delete on public.idp_checkpoints to authenticated;
create policy read on public.idp_checkpoints for select to authenticated using (private.is_member(team_id));
create policy head_add on public.idp_checkpoints for insert to authenticated with check (private.is_head(team_id));
create policy head_change on public.idp_checkpoints for update to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));
create policy head_remove on public.idp_checkpoints for delete to authenticated using (private.is_head(team_id));

-- A rating fits its checkpoint's team, and the player plays for that team.
create function private.idp_fits(c uuid, t uuid, p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.idp_checkpoints k join public.players pl on pl.home_team_id = k.team_id
     where k.id = c and k.team_id = t and pl.id = p) $$;
revoke all on function private.idp_fits(uuid, uuid, uuid) from public, anon;
grant execute on function private.idp_fits(uuid, uuid, uuid) to authenticated;

create table public.idp_ratings (
  id uuid primary key default gen_random_uuid(),
  checkpoint_id uuid not null references public.idp_checkpoints(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  rater_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  source text not null default 'coach' check (source in ('coach', 'player')),
  kind text not null check (kind in ('block', 'skill', 'character')),
  block text not null default '',
  area text not null check (length(area) between 1 and 80),
  level smallint check (level between 1 and 4), -- null: not seen yet
  note text check (length(note) <= 1000),
  updated_at timestamptz not null default now(),
  unique (checkpoint_id, player_id, rater_id, source, kind, block, area)
);
create index on public.idp_ratings (team_id, player_id);
alter table public.idp_ratings enable row level security;
grant select, insert, update (level, note, updated_at), delete on public.idp_ratings to authenticated;
create policy read on public.idp_ratings for select to authenticated
  using (rater_id = (select auth.uid()) or private.is_head(team_id));
create policy own_add on public.idp_ratings for insert to authenticated
  with check (rater_id = (select auth.uid()) and private.is_member(team_id) and private.idp_fits(checkpoint_id, team_id, player_id));
create policy own_change on public.idp_ratings for update to authenticated
  using (rater_id = (select auth.uid())) with check (rater_id = (select auth.uid()));
create policy own_remove on public.idp_ratings for delete to authenticated using (rater_id = (select auth.uid()));

create table public.idp_plans (
  checkpoint_id uuid not null references public.idp_checkpoints(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  going_well text check (length(going_well) <= 1500),
  working_on text check (length(working_on) <= 1500),
  supports text check (length(supports) <= 1000),
  player_good_at text check (length(player_good_at) <= 1000),
  player_goal text check (length(player_goal) <= 1000),
  met jsonb not null default '{}'::jsonb, -- block -> true/false when the coach overrides the suggestion
  talked boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'ready', 'approved')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (checkpoint_id, player_id, author_id)
);
alter table public.idp_plans enable row level security;
grant select, insert, delete on public.idp_plans to authenticated;
grant update (going_well, working_on, supports, player_good_at, player_goal, met, talked, status, approved_by, approved_at, updated_at) on public.idp_plans to authenticated;
create policy read on public.idp_plans for select to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id));
create policy own_add on public.idp_plans for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(team_id) and private.idp_fits(checkpoint_id, team_id, player_id));
create policy own_or_head_change on public.idp_plans for update to authenticated
  using (author_id = (select auth.uid()) or private.is_head(team_id))
  with check (author_id = (select auth.uid()) or private.is_head(team_id));
create policy own_remove on public.idp_plans for delete to authenticated using (author_id = (select auth.uid()));

-- Only the head coach approves. An assistant can send theirs (ready) or take it back (draft).
-- The head coach can approve someone else's IDP but not rewrite it.
create function private.guard_idp_plan() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_head(new.team_id) then
    if new.status = 'approved' or new.approved_by is distinct from old.approved_by then
      raise exception 'Only the head coach approves an IDP';
    end if;
  elsif new.author_id <> (select auth.uid()) then
    if row(new.going_well, new.working_on, new.supports, new.player_good_at, new.player_goal, new.met, new.talked)
       is distinct from row(old.going_well, old.working_on, old.supports, old.player_good_at, old.player_goal, old.met, old.talked) then
      raise exception 'Approve or send back; the notes stay the author''s';
    end if;
  end if;
  if new.status = 'approved' and old.status <> 'approved' then
    new.approved_by := (select auth.uid()); new.approved_at := now();
  elsif new.status <> 'approved' then
    new.approved_by := null; new.approved_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_idp_plan before update on public.idp_plans for each row execute function private.guard_idp_plan();

-- New plans start as drafts; only a head coach's own can be created approved.
create function private.guard_idp_plan_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and not private.is_head(new.team_id) then new.status := 'ready'; end if;
  if new.status = 'approved' then new.approved_by := (select auth.uid()); new.approved_at := now();
  else new.approved_by := null; new.approved_at := null; end if;
  return new;
end $$;
create trigger guard_idp_plan_insert before insert on public.idp_plans for each row execute function private.guard_idp_plan_insert();

-- For the DOC: blocks met per player per checkpoint, nothing else.
create function public.idp_blocks_met(p_team uuid)
returns table (checkpoint_id uuid, checkpoint text, player_id uuid, blocks_met int)
language sql stable security definer set search_path = '' as $$
  select k.id, k.name, p.player_id,
    (select count(*)::int from jsonb_each(p.met) m where m.value = 'true'::jsonb)
  from public.idp_checkpoints k
  join public.teams t on t.id = k.team_id
  join public.idp_plans p on p.checkpoint_id = k.id and p.status = 'approved'
  where k.team_id = p_team and (private.is_doc(t.club_id) or private.is_head(p_team))
$$;
revoke all on function public.idp_blocks_met(uuid) from public, anon;
grant execute on function public.idp_blocks_met(uuid) to authenticated;
