-- "Got it": a head coach marks a written reflection from their staff as read. Whoever can read the
-- reflection can see that it was seen, so the author knows their note landed.

create table public.feedback_seen (
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (feedback_id, user_id)
);
alter table public.feedback_seen enable row level security;
grant select, insert, delete on public.feedback_seen to authenticated;
create policy read on public.feedback_seen for select to authenticated
  using (exists (select 1 from public.feedback f where f.id = feedback_id));
create policy add on public.feedback_seen for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.feedback f
    where f.id = feedback_id and private.is_head(f.team_id) and f.author_id <> (select auth.uid())));
create policy undo on public.feedback_seen for delete to authenticated using (user_id = (select auth.uid()));
