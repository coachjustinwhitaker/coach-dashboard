-- Essentials screens need to know which club is the shared library. Coaches can't read that
-- club's row (they aren't members), so this hands back its id and nothing else.
create or replace function public.shared_library_id() returns uuid
language sql stable security definer set search_path = '' as
$$ select id from public.clubs where shared_library $$;
revoke all on function public.shared_library_id() from public, anon;
grant execute on function public.shared_library_id() to authenticated;
