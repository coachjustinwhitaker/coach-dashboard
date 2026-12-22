-- Who sent it, filled in by the database so it can't be faked.
alter table public.app_feedback add column who text;
create or replace function private.feedback_who() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select u.email into new.who from auth.users u where u.id = new.user_id;
  return new;
end $$;
revoke all on function private.feedback_who() from public, anon, authenticated;
create trigger who before insert on public.app_feedback for each row execute function private.feedback_who();
