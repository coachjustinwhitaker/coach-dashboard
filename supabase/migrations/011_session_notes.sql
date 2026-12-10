-- Longer notes on a whole training session, like game notes. Optional. Activities stay two taps and a comment.
alter table public.feedback
  add column went_well text check (char_length(went_well) <= 2000),
  add column needs_work text check (char_length(needs_work) <= 2000);
alter table public.feedback drop constraint feedback_check;
alter table public.feedback
  add constraint feedback_check check (coalesce(difficulty, objective, comment, went_well, needs_work) is not null),
  add constraint feedback_notes_on_session check (session_activity_id is null or (went_well is null and needs_work is null));
grant update (went_well, needs_work) on public.feedback to authenticated;
