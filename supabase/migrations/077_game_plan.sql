-- One game plan per game, written by the head coach. Private while it's a draft. Once shared, the team's coaches can
-- read it before the game and comment on it. The after-game report is untouched: those answers still wait for your own.
-- Before this, a plan was a line in each coach's own game report, so assistants couldn't read the head coach's in time.
create table public.game_plans (
  game_id uuid primary key,
  team_id uuid not null,
  body text not null default '' check (char_length(body) <= 2000),
  shared_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (game_id, team_id),
  foreign key (game_id, team_id) references public.games (id, team_id) on delete cascade,
  check (shared_at is null or btrim(body) <> '')
);
create index on public.game_plans (team_id);
alter table public.game_plans enable row level security;
revoke all on public.game_plans from anon, authenticated;
grant select, insert (game_id, team_id, body, shared_at), update (body, shared_at) on public.game_plans to authenticated;
create policy read on public.game_plans for select to authenticated
  using (private.is_head(team_id) or (shared_at is not null and private.is_member(team_id)));
create policy head_add on public.game_plans for insert to authenticated with check (private.is_head(team_id));
create policy head_change on public.game_plans for update to authenticated using (private.is_head(team_id)) with check (private.is_head(team_id));

create or replace function private.stamp_game_plan() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger stamp before update on public.game_plans for each row execute function private.stamp_game_plan();
revoke execute on function private.stamp_game_plan() from public, anon, authenticated;

create or replace function private.plan_shared(g uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.game_plans where game_id = g and shared_at is not null) $$;
revoke execute on function private.plan_shared(uuid) from public, anon;
grant execute on function private.plan_shared(uuid) to authenticated;

create table public.game_plan_comments (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null,
  team_id uuid not null,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) <= 1000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  foreign key (game_id, team_id) references public.game_plans (game_id, team_id) on delete cascade
);
create index on public.game_plan_comments (game_id, team_id);
create index on public.game_plan_comments (author_id);
alter table public.game_plan_comments enable row level security;
revoke all on public.game_plan_comments from anon, authenticated;
grant select, insert (game_id, team_id, body), delete on public.game_plan_comments to authenticated;
-- The team's coaches, while the plan is shared. The head coach always.
create policy read on public.game_plan_comments for select to authenticated
  using (private.is_head(team_id) or (private.is_member(team_id) and private.plan_shared(game_id)));
create policy own_add on public.game_plan_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_member(team_id) and private.plan_shared(game_id));
create policy own_or_head_remove on public.game_plan_comments for delete to authenticated
  using (private.is_head(team_id) or (author_id = (select auth.uid()) and private.is_member(team_id)));

-- Plans head coaches already wrote come along as drafts. Nothing is shared for them, and nothing is removed.
insert into public.game_plans (game_id, team_id, body)
  select distinct on (r.game_id) r.game_id, r.team_id, r.plan from public.game_reports r
  join public.team_members m on m.team_id = r.team_id and m.user_id = r.author_id and m.role = 'head'
  where btrim(coalesce(r.plan, '')) <> '' order by r.game_id, r.updated_at desc;
