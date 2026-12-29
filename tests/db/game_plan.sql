-- Who can do what with a game plan. Runs on a throwaway local database, never the real one:  sh tests/db/run.sh
\set ON_ERROR_STOP on
select 'create role anon' where not exists (select 1 from pg_roles where rolname = 'anon') \gexec
select 'create role authenticated' where not exists (select 1 from pg_roles where rolname = 'authenticated') \gexec
create schema auth; create schema private;
grant usage on schema public, private, auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant execute on function auth.uid() to authenticated;
create table public.profiles (id uuid primary key, display_name text);
create table public.clubs (id uuid primary key);
create table public.club_members (club_id uuid, user_id uuid, role text);
create table public.teams (id uuid primary key, club_id uuid);
create table public.team_members (team_id uuid, user_id uuid, role text);
create table public.games (id uuid primary key, team_id uuid, opponent text, unique (id, team_id));
create table public.game_reports (game_id uuid, team_id uuid, author_id uuid, plan text, updated_at timestamptz default now());
create function private.is_member(t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.team_members where team_id = t and user_id = (select auth.uid())) $$;
create function private.is_head(t uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.team_members where team_id = t and user_id = (select auth.uid()) and role = 'head') $$;
grant execute on all functions in schema private to authenticated;
-- a1 head, a2 assistant, a3 head of another team, a4 the club's DOC, a5 a second assistant.
insert into profiles select ('a0000000-0000-0000-0000-00000000000' || n)::uuid, 'Coach ' || n from generate_series(1, 5) n;
insert into teams values ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001'), ('b0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001');
insert into team_members values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'head'), ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'assistant'),
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000005', 'assistant'), ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'head');
insert into club_members values ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', 'doc');
insert into games values ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Rovers'), ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'Comets');
insert into game_reports values ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Old plan'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'An assistant''s own plan');
\ir ../../supabase/migrations/077_game_plan.sql

create function public.can(who int, what text) returns text language plpgsql as $$
declare n int; begin
  perform set_config('test.uid', 'a0000000-0000-0000-0000-00000000000' || who, true);
  execute 'set local role authenticated';
  begin execute what; get diagnostics n = row_count; exception when others then execute 'reset role'; return 'refused'; end;
  execute 'reset role'; return n::text; end $$;
create function public.want(label text, got text, expected text) returns void language plpgsql as $$
begin if got is distinct from expected then raise exception 'FAIL %: got %, expected %', label, got, expected; end if; raise notice 'ok   %', label; end $$;
\set g '''d0000000-0000-0000-0000-000000000001'''
\set t '''b0000000-0000-0000-0000-000000000001'''
\o /dev/null
begin;
select want('old head plan came along', (select body from game_plans where game_id = 'd0000000-0000-0000-0000-000000000002'), 'Old plan');
select want('as a draft', (select count(*)::text from game_plans where shared_at is not null), '0');
select want('an assistant''s own did not', (select count(*)::text from game_plans where game_id = :g), '0');
select want('assistant cannot write the plan', can(2, 'insert into public.game_plans (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''mine'')'), 'refused');
select want('another team cannot', can(3, 'insert into public.game_plans (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''mine'')'), 'refused');
select want('nor by naming their own team', can(3, 'insert into public.game_plans (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000002'', ''mine'')'), 'refused');
select want('head writes a draft', can(1, 'insert into public.game_plans (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''Press high'')'), '1');
select want('draft hidden from assistant', can(2, 'select 1 from public.game_plans'), '0');
select want('no comments on a draft', can(2, 'insert into public.game_plan_comments (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''hi'')'), 'refused');
select want('head shares', can(1, 'update public.game_plans set shared_at = now() where game_id = ''d0000000-0000-0000-0000-000000000001'''), '1');
select want('assistant reads only the shared one', can(2, 'select 1 from public.game_plans'), '1');
select want('assistant cannot change it', can(2, 'update public.game_plans set body = ''x'''), '0');
select want('assistant cannot unshare it', can(2, 'update public.game_plans set shared_at = null'), '0');
select want('another team cannot read', can(3, 'select 1 from public.game_plans'), '0');
select want('DOC cannot read', can(4, 'select 1 from public.game_plans'), '0');
select want('assistant comments', can(2, 'insert into public.game_plan_comments (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''Who marks the 9?'')'), '1');
select want('comment is theirs', (select author_id::text from game_plan_comments), 'a0000000-0000-0000-0000-000000000002');
select want('cannot sign it as someone else', can(2, 'insert into public.game_plan_comments (game_id, team_id, author_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''a0000000-0000-0000-0000-000000000001'', ''x'')'), 'refused');
select want('blank comment refused', can(2, 'insert into public.game_plan_comments (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''  '')'), 'refused');
select want('head reads and replies', can(1, 'insert into public.game_plan_comments (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''The 4.'')'), '1');
select want('other assistant sees both', can(5, 'select 1 from public.game_plan_comments'), '2');
select want('other team and DOC see none', can(3, 'select 1 from public.game_plan_comments') || can(4, 'select 1 from public.game_plan_comments'), '00');
select want('other team cannot comment', can(3, 'insert into public.game_plan_comments (game_id, team_id, body) values (''d0000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-000000000001'', ''x'')'), 'refused');
select want('assistant cannot remove another''s', can(5, 'delete from public.game_plan_comments'), '0');
select want('assistant removes only their own', can(2, 'delete from public.game_plan_comments'), '1');
select want('a shared plan cannot be blank', can(1, 'update public.game_plans set body = '' '' where game_id = ''d0000000-0000-0000-0000-000000000001'''), 'refused');
select want('head stops sharing', can(1, 'update public.game_plans set shared_at = null where game_id = ''d0000000-0000-0000-0000-000000000001'''), '1');
select want('hidden again', can(2, 'select 1 from public.game_plans') || can(2, 'select 1 from public.game_plan_comments'), '00');
select want('head cannot move a plan to another game', can(1, 'update public.game_plans set game_id = game_id'), 'refused');
delete from games where id = :g;
select want('a removed game takes its plan along', (select count(*)::text from game_plans where game_id = :g) || (select count(*)::text from game_plan_comments), '00');
commit;
