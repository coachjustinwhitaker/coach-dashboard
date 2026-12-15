-- Field facts on every activity, so the app can say what it needs and where it goes
-- (and later lay stations out on a real field). Drafted by Claude from the text and
-- diagrams; tags_checked turns true once Justin has looked them over.
alter table public.activities
  add column if not exists width_yd smallint check (width_yd between 1 and 120),
  add column if not exists length_yd smallint check (length_yd between 1 and 120),
  add column if not exists anchor text check (anchor in ('goal','box','corner','wide','anywhere')),
  add column if not exists full_goals smallint check (full_goals between 0 and 2),
  add column if not exists small_goals smallint check (small_goals between 0 and 8),
  add column if not exists keeper boolean,
  add column if not exists zones text[] check (zones <@ array['wide','half','central']::text[]),
  add column if not exists thirds text[] check (thirds <@ array['def','mid','att']::text[]),
  add column if not exists tags_checked boolean not null default false;

-- Coaches who can edit an activity can edit its field facts. Only the standards editor
-- (Justin) can mark them checked.
grant update (width_yd, length_yd, anchor, full_goals, small_goals, keeper, zones, thirds, tags_checked) on public.activities to authenticated;
create or replace function private.guard_tags_checked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tags_checked is distinct from (case when tg_op = 'UPDATE' then old.tags_checked else false end)
     and not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    new.tags_checked := case when tg_op = 'UPDATE' then old.tags_checked else false end;
  end if;
  return new;
end $$;
create trigger guard_tags_checked before insert or update on public.activities
  for each row execute function private.guard_tags_checked();
