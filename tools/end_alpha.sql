-- Run when the alpha ends, and never carry these into a database with real players (Justin, Dec 26).
-- Removes everything the app owner could see about what a coach does.
select cron.unschedule('forget-old-tries');
select cron.unschedule('forget-old-visits');
drop function if exists public.alpha_report(), public.my_tries(), public.record_try(text), private.is_tester(), public.record_visit();
drop table if exists public.alpha_tries, public.app_visits;
-- Feedback a coach chooses to send stays in public.app_feedback. Error reports stay in public.app_errors: they name no one (078).
-- Then take recordVisit and the Try these card out of the app, and the alpha lines out of privacy.html.
