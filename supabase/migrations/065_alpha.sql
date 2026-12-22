-- Alpha (Dec 22): feedback and crash reports, the tester list, one demo team per tester,
-- and review windows that publish on time.

create table public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'note' check (kind in ('note', 'error')),
  body text not null check (length(trim(body)) between 1 and 2000),
  screen text check (length(screen) <= 80),
  version text check (length(version) <= 20),
  role text check (length(role) <= 20),
  device text check (length(device) <= 200),
  created_at timestamptz not null default now()
);
create index on public.app_feedback (created_at desc);
alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant select, insert, delete on public.app_feedback to authenticated;
create policy send on public.app_feedback for insert to authenticated with check (user_id = (select auth.uid()));
create policy owner_read on public.app_feedback for select to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));
create policy owner_remove on public.app_feedback for delete to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));

-- Who may make a demo team. Only the app owner sees or changes the list.
create table public.alpha_testers (
  email text primary key check (email = lower(email) and length(email) <= 200),
  added_at timestamptz not null default now()
);
alter table public.alpha_testers enable row level security;
revoke all on public.alpha_testers from anon, authenticated;
grant select, insert, delete on public.alpha_testers to authenticated;
create policy owner on public.alpha_testers for all to authenticated
  using (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())))
  with check (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())));

alter table public.teams add column demo_for uuid unique references public.profiles(id) on delete set null;

create or replace function public.can_create_demo() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.teams t where t.demo_for = (select auth.uid()))
    and (exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid()))
      or exists (select 1 from auth.users u join public.alpha_testers a on a.email = lower(u.email)
                 where u.id = (select auth.uid()) and u.email_confirmed_at is not null)) $$;

-- A mid-season U13 team in its own club, all made up, dated around today.
create or replace function public.create_demo_team() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  club uuid; t uuid; season uuid; sess uuid; cp uuid; pid uuid; sa uuid; act uuid;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  starts date; d date; n int := 0; pos int; past_total int; past_n int := 0;
  blocks text[] := array['ball','teammates','ball','defending','teammates','game','defending','moment'];
  blk text; a record;
begin
  perform pg_advisory_xact_lock(hashtext('demo-' || me::text));
  if not public.can_create_demo() then raise exception 'No demo team available for this sign-in.'; end if;
  starts := date_trunc('week', today - 56)::date;

  insert into public.clubs (name) values ('Demo club') returning id into club;
  insert into public.teams (club_id, name, age_group, demo_for) values (club, 'Demo U13', 'U13', me) returning id into t;
  insert into public.team_members (team_id, user_id, role) values (t, me, 'head');
  perform public.sync_library(club);

  insert into public.players (club_id, home_team_id, first_name, last_name, jersey)
  select club, t, name, 'Demo', i::int
  from unnest(array['Avery','Blake','Casey','Devon','Emery','Finley','Harper','Jordan','Kai','Logan','Morgan','Parker','Quinn','Riley'])
    with ordinality as x(name, i);

  insert into public.seasons (team_id, name, starts_on, ends_on) values (t, 'Demo season', starts, today + 70) returning id into season;
  insert into public.schedule_rules (season_id, team_id, kind, weekday, effective_from, start_time, end_time, location)
  values (season, t, 'practice', 1, starts, '17:30', '19:00', 'Demo Park'),
         (season, t, 'practice', 3, starts, '17:30', '19:00', 'Demo Park');
  insert into public.schedule_rules (season_id, team_id, kind, weekday, effective_from) values (season, t, 'game', 6, starts);
  insert into public.season_phases (season_id, team_id, name, starts_on, ends_on, aim) values
    (season, t, 'Preseason', starts, starts + 27, 'Get on the ball and learn how we train'),
    (season, t, 'Early season', starts + 28, starts + 76, 'Play through pressure together'),
    (season, t, 'Peak season', starts + 77, today + 70, 'Use it in games that count');
  insert into public.week_focus (season_id, team_id, week_of, focus, why, watch) values
    (season, t, date_trunc('week', today)::date, 'Find the open side', 'Receivers look up before the ball arrives',
     'Where are they looking while the ball travels?');

  select count(*) into past_total from generate_series(starts, today - 1, interval '1 day') g where extract(isodow from g) in (1, 3);

  for d in select g::date from generate_series(starts, today + 14, interval '1 day') g where extract(isodow from g) in (1, 3) order by g loop
    n := n + 1;
    blk := blocks[1 + (n - 1) % array_length(blocks, 1)];
    insert into public.planned_sessions (season_id, team_id, session_on, block, level, published_at)
    values (season, t, d, blk, 'intro', case when d <= today + 3 then (d - 3)::timestamptz end) returning id into sess;
    -- Past practices and the next one are planned. Later ones are left open for the tester to build.
    if d <= today + 3 then
      pos := 0;
      for a in
        (select id, 1 as o, 15 as mins from public.activities where club_id = club and team_id is null and block = 'warmup' and retired_at is null order by slug offset n % 4 limit 1)
        union all
        (select id, 2, 20 from public.activities where club_id = club and team_id is null and block = blk and retired_at is null and 'intro' = any(levels) order by slug offset n % 3 limit 2)
        union all
        (select id, 3, 25 from public.activities where club_id = club and team_id is null and block = 'scrimmage' and retired_at is null order by slug limit 1)
        order by 2
      loop
        pos := pos + 1;
        insert into public.session_activities (session_id, team_id, activity_id, status, position, minutes)
        values (sess, t, a.id, 'approved', pos, a.mins);
      end loop;
    end if;
    if d < today then
      past_n := past_n + 1;
      -- The newest past practice is left for the tester to reflect on.
      if past_n < past_total then
        insert into public.feedback (session_id, team_id, author_id, difficulty, objective, comment)
        values (sess, t, me, (array['moderate','easy','hard'])[1 + n % 3], (array['yes','partly','yes','no'])[1 + n % 4],
          (array['Players found the free teammate more often by the end.','Good energy. Scanning dropped when pressure arrived.',
                 'Too crowded early. More space next time.','Short rounds worked. Keep them.'])[1 + n % 4]);
        select id, activity_id into sa, act from public.session_activities where session_id = sess and position = 2;
        if sa is not null then
          insert into public.feedback (session_id, team_id, session_activity_id, activity_id, author_id, difficulty, objective, comment)
          values (sess, t, sa, act, me, 'moderate', 'partly', 'Start with a bigger area, then narrow it.');
        end if;
      end if;
    end if;
  end loop;

  insert into public.games (season_id, team_id, played_on, kickoff, venue, opponent, game_type, our_score, their_score, summary)
  select season, t, date_trunc('week', today)::date - 2 - 7 * w, '10:00', case when w % 2 = 0 then 'home' else 'away' end, opp, 'league', us, them, note
  from (values (0, 'Demo Rovers', 2, 1, 'Switched the ball well in the second half.'), (1, 'Demo Athletic', 0, 2, 'Lost second balls in the middle.'),
               (2, 'Demo City', 3, 3, 'Scored from two quick restarts.'), (3, 'Demo Wanderers', 1, 0, 'Patient at the back.')) as v(w, opp, us, them, note);
  insert into public.games (season_id, team_id, played_on, kickoff, venue, opponent, game_type, milestone) values
    (season, t, date_trunc('week', today)::date + 5, '10:00', 'home', 'Demo United', 'league', false),
    (season, t, date_trunc('week', today)::date + 26, '12:00', 'away', 'Demo Rangers', 'state_cup', true);

  select id into pid from public.players where home_team_id = t and first_name = 'Avery';
  insert into public.player_notes (player_id, team_id, author_id, kind, block, body, noted_on, shareable) values
    (pid, t, me, 'well', 'ball', 'Looked over a shoulder before receiving twice in the small game.', today - 6, true),
    (pid, t, me, 'work', 'teammates', 'Passed and stood still. Ask where the next angle is.', today - 2, false);

  insert into public.idp_checkpoints (team_id, season_id, name, opened_on, due_on, created_by)
  values (t, season, 'Midseason (demo)', today - 14, today + 21, me) returning id into cp;
  insert into public.idp_ratings (checkpoint_id, player_id, team_id, rater_id, source, kind, block, area, level)
  select cp, pid, t, me, 'coach', 'block', '', b, lv
  from (values ('ball', 3), ('teammates', 2), ('defending', 2), ('game', 3), ('moment', 2)) as v(b, lv);
  insert into public.idp_plans (checkpoint_id, player_id, author_id, team_id, going_well, working_on, player_goal, status, approved_by, approved_at)
  values (cp, pid, me, t, 'Calm first touch under light pressure.', 'Moving after the pass to offer a new angle.',
    'I want to check my shoulder before every touch.', 'approved', me, now());

  insert into public.posts (team_id, author_id, body) values (t, me, 'Demo team is ready. Try planning next week, then run it from your phone.');
  return t;
end $$;
revoke execute on function public.can_create_demo(), public.create_demo_team() from public, anon;
grant execute on function public.can_create_demo(), public.create_demo_team() to authenticated;

-- Review windows publish on time, whether or not anyone opens the app.
create or replace function private.publish_all_due_reviews() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.planned_sessions s set published_at = now()
    where s.published_at is null and s.review_until is not null and s.review_until <= now()
      and coalesce(s.cancelled, false) = false
      and not exists (select 1 from public.plan_reviews r where r.session_id = s.id and r.kind = 'concern' and r.handled_at is null);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.publish_all_due_reviews() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('publish-due-reviews', '*/5 * * * *', 'select private.publish_all_due_reviews()');
