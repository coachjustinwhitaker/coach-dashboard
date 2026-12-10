alter table public.games
  add column our_score int check (our_score between 0 and 99),
  add column their_score int check (their_score between 0 and 99),
  add column cancelled boolean not null default false,
  add column summary text,
  add constraint both_scores check ((our_score is null) = (their_score is null));
