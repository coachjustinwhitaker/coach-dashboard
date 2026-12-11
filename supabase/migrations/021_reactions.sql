-- New reaction set: agree, nailed it, funny, let's talk.
alter table public.post_reactions drop constraint post_reactions_emoji_check;
-- Move old ones across, without giving one coach the same reaction twice on a post.
insert into public.post_reactions (post_id, team_id, user_id, emoji)
  select post_id, team_id, user_id, case emoji when '🙌' then '🥅' else '👍' end
  from public.post_reactions where emoji in ('🙌','🤝','💡')
  on conflict do nothing;
delete from public.post_reactions where emoji in ('🙌','🤝','💡');
alter table public.post_reactions add constraint post_reactions_emoji_check check (emoji in ('👍','🥅','😂','🤔'));
