-- What an error report can hold, and who can read one. Throwaway local database only:  sh tests/db/run.sh error_reports.sql
\set ON_ERROR_STOP on
select 'create role anon' where not exists (select 1 from pg_roles where rolname = 'anon') \gexec
select 'create role authenticated' where not exists (select 1 from pg_roles where rolname = 'authenticated') \gexec
create schema auth; create schema cron;
grant usage on schema public, auth to authenticated, anon;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant execute on function auth.uid() to authenticated, anon;
create function cron.schedule(text, text, text) returns int language sql as 'select 1';
create table public.standard_editors (user_id uuid);
create table public.app_feedback (id int, body text);
grant select on public.standard_editors to authenticated;
insert into standard_editors values ('a0000000-0000-0000-0000-000000000001');
\ir ../../supabase/migrations/078_error_reports.sql
create function public.can(who int, what text, r text default 'authenticated') returns text language plpgsql as $$
declare n int; begin
  perform set_config('test.uid', case when who = 0 then '' else 'a0000000-0000-0000-0000-00000000000' || who end, true);
  execute 'set local role ' || r;
  begin execute what; get diagnostics n = row_count; exception when others then execute 'reset role'; return 'refused'; end;
  execute 'reset role'; return n::text; end $$;
create function public.want(label text, got text, expected text) returns void language plpgsql as $$
begin if got is distinct from expected then raise exception 'FAIL %: got %, expected %', label, got, expected; end if; raise notice 'ok   %', label; end $$;
create function public.send(more jsonb) returns text language sql as
$$ select format('select public.report_error(%L::jsonb)', '{"code":"FW-4821","kind":"save","error":"42501","spot":"app.js:60 < library.js:784","screen":"practice","version":"374","role":"head","steps":["home: Plan (3s before)"]}'::jsonb || more) $$;
\o /dev/null
begin;
select want('a coach can report', can(2, send('{}')), '1');
select want('extra fields are ignored', can(2, send('{"email":"x@y.z","team":"Rovers"}')), '1');
select want('two are in', (select count(*)::text from app_errors), '2');
select want('nothing extra kept', (select count(*)::text from app_errors e where to_jsonb(e)::text ~ 'x@y.z|Rovers'), '0');
select want('no column says who', (select count(*)::text from information_schema.columns where table_name = 'app_errors' and column_name ~ 'user|who|email|team|club|player'), '0');
select want('words in the error field', can(2, send('{"error":"Avery Demo"}')), 'refused');
select want('an ID in the screen', can(2, send('{"screen":"practice=1f2e"}')), 'refused');
select want('a web address in the spot', can(2, send('{"spot":"https://x.y/?email=a@b"}')), 'refused');
select want('a made-up code', can(2, send('{"code":"Avery"}')), 'refused');
select want('signed out', can(0, send('{}')), 'refused');
select want('anon', can(0, send('{}'), 'anon'), 'refused');
select want('no writing straight in', can(2, 'insert into public.app_errors (code, kind) values (''FW-1111'', ''save'')'), 'refused');
select want('a coach reads none', can(2, 'select 1 from public.app_errors'), '0');
select want('a coach removes none', can(2, 'delete from public.app_errors'), '0');
select want('the owner reads them', can(1, 'select 1 from public.app_errors'), '2');
insert into app_errors (code, kind) select 'FW-1000', 'crash' from generate_series(1, 200);
select want('a loop is cut off', can(2, send('{}')), '1');
select want('at 200 an hour', (select count(*)::text from app_errors), '202');
select want('the owner clears them', can(1, 'delete from public.app_errors'), '202');
rollback;
