-- Team feed: coaches on a team post, share library activities and links, and reply.
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text check (char_length(body) between 1 and 2000),
  link text check (char_length(link) <= 500 and link ~* '^https?://'),
  activity_id uuid references public.activities on delete cascade,
  created_at timestamptz not null default now(),
  check (body is not null or link is not null or activity_id is not null),
  unique (id, team_id)
);
create index on public.posts (team_id, created_at desc);
create index on public.posts (author_id);
create index on public.posts (activity_id);

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null,
  team_id uuid not null,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (post_id, team_id) references public.posts (id, team_id) on delete cascade
);
create index on public.post_comments (post_id, team_id);
create index on public.post_comments (team_id);
create index on public.post_comments (author_id);

alter table public.posts enable row level security;
alter table public.post_comments enable row level security;
revoke all on public.posts, public.post_comments from anon, authenticated;
grant select, insert, delete on public.posts, public.post_comments to authenticated;
create policy read on public.posts for select to authenticated using (private.is_member(team_id));
create policy add_own on public.posts for insert to authenticated with check (
  private.is_member(team_id) and author_id = (select auth.uid())
  and (activity_id is null or private.activity_in_team_library(activity_id, team_id)));
create policy remove_own_or_head on public.posts for delete to authenticated using (
  private.is_head(team_id) or (private.is_member(team_id) and author_id = (select auth.uid())));
create policy read on public.post_comments for select to authenticated using (private.is_member(team_id));
create policy add_own on public.post_comments for insert to authenticated with check (
  private.is_member(team_id) and author_id = (select auth.uid()));
create policy remove_own_or_head on public.post_comments for delete to authenticated using (
  private.is_head(team_id) or (private.is_member(team_id) and author_id = (select auth.uid())));
