-- The week as a coaching plan: what we are developing, why, what to watch, and a short plan line per practice.
alter table public.week_focus
  alter column focus drop not null,
  add column developing text check (char_length(developing) <= 200),
  add column why text check (char_length(why) <= 500),
  add column watch text check (char_length(watch) <= 200);
alter table public.planned_sessions
  add column title text check (char_length(title) <= 80),
  add column aim text check (char_length(aim) <= 200),
  add column ask text check (char_length(ask) <= 200);

-- A post can belong to a week, and coaches can answer with an emoji.
alter table public.posts add column week_of date;
create index on public.posts (team_id, week_of);

create table public.post_reactions (
  post_id uuid not null,
  team_id uuid not null,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  emoji text not null check (emoji in ('😂','🙌','🤝','💡')),
  primary key (post_id, user_id, emoji),
  foreign key (post_id, team_id) references public.posts (id, team_id) on delete cascade
);
create index on public.post_reactions (post_id, team_id);
create index on public.post_reactions (team_id);
create index on public.post_reactions (user_id);
alter table public.post_reactions enable row level security;
revoke all on public.post_reactions from anon, authenticated;
grant select, insert, delete on public.post_reactions to authenticated;
create policy read on public.post_reactions for select to authenticated using (private.is_member(team_id));
create policy add_own on public.post_reactions for insert to authenticated with check (
  private.is_member(team_id) and user_id = (select auth.uid()));
create policy remove_own on public.post_reactions for delete to authenticated using (
  private.is_member(team_id) and user_id = (select auth.uid()));
