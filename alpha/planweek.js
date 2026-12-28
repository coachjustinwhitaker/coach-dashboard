'use strict';
// Big screens: one week laid out as a coaching plan, with the staff's talk beside it.
// Phones keep the list in plan.js, which is made for use on the field.

const bigScreen = window.matchMedia('(min-width:701px)');
bigScreen.addEventListener('change', () => { if (state.user && state.tab === 'plan') render(); });

const REACTIONS = { '👍': 'Agree', '🥅': 'Nailed it', '😂': 'Funny', '🤔': 'Let’s talk' };

function reactionBar(post, names) {
  if (!onTeam()) return null;
  const all = post.post_reactions || [];
  return h('div', { class: 'reactions' }, Object.entries(REACTIONS).map(([emoji, label]) => {
    const rows = all.filter(r => r.emoji === emoji);
    const mine = rows.some(r => r.user_id === state.user.id);
    return h('button', { type: 'button', 'aria-pressed': String(mine), 'aria-label': label + ', ' + rows.length,
      title: [label, rows.map(r => names.get(r.user_id) || 'Coach').join(', ')].filter(Boolean).join(': '),
      onclick: () => keepPlace(() => q(mine
        ? db.from('post_reactions').delete().eq('post_id', post.id).eq('user_id', state.user.id).eq('emoji', emoji)
        : db.from('post_reactions').insert({ post_id: post.id, team_id: post.team_id || state.teamId, emoji }))) },
      emoji, rows.length ? h('span', {}, String(rows.length)) : null);
  }));
}

// What this week is about: the saved words, or the block guide's when nothing is saved.
function weekWords(row, first) {
  const guide = GUIDE[first?.block] || GUIDE.flex;
  return { developing: row?.developing || guide[first?.level] || '', why: row?.why || guide.why,
    guide, fromGuide: !row?.developing && !row?.why };
}

// Which block a week's theme belongs to, so the words under it match. Themes from the list say so; for a typed one, its
// words usually do. No theme, or a week on one block: that block. Can't tell on a mixed week: null, and nothing is claimed.
const THEME_WORDS = { ball: /first touch|scan|receiv|dribbl|turning|shield|protect/, teammates: /support|combin|pass|third player|angles/,
  defending: /defend|press(?!ure)|compact|cover|tackl/, game: /transition|counter|react/, moment: /finish|shoot|scor|in the box/ };
function themeOn(theme, list, first) {
  const name = theme?.trim().toLowerCase();
  if (!name) return first;
  const known = THEMES.find(t => t.name.toLowerCase() === name)?.blocks;
  const said = Object.keys(THEME_WORDS).filter(b => THEME_WORDS[b].test(name));
  const blocks = known || (said.length === 1 ? said : null);
  if (blocks) return list.find(s => blocks.includes(s.block)) || { block: blocks[0], level: isBlock(first?.block) ? first.level : 'intro' };
  return new Set(list.filter(s => isBlock(s.block)).map(s => s.block)).size < 2 ? first : null;
}
// The week's words, from the block its theme is about. auto: what the guide says, so words left alone aren't saved.
function themeWords(row, list, first) {
  const on = themeOn(row?.focus, list, first), words = weekWords(row, on);
  return { ...words, auto: words.guide[on?.level] || '', watch: row?.developing ? '' : words.guide.watch || '' };
}

function weekTalk(week, posts, names) {
  const key = 'week-post-' + state.teamId + week;
  const box = draftBox(key, 'textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Say something about this week' });
  const reply = post => {
    const rkey = 'reply-' + post.id;
    const input = draftBox(rkey, 'input', { maxLength: 2000, 'aria-label': 'Reply', placeholder: 'Reply' });
    return h('form', { class: 'reply', onsubmit: e => {
        e.preventDefault();
        const body = input.value.trim();
        if (body) keepPlace(async () => {
          await q(db.from('post_comments').insert({ post_id: post.id, team_id: state.teamId, body }));
          state.drafts.delete(rkey);
        });
      } }, input, h('button', {}, 'Send'));
  };
  const mayRemove = row => row.author_id === state.user.id || isHead();
  const when = row => new Date(row.created_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return h('div', { class: 'card weektalk' },
    h('h2', {}, 'Talk about this week'),
    h('p', { class: 'muted' }, 'Only this team’s coaches see this. No medical info or private details about a player.'),
    posts.map(p => h('article', {},
      byline(p, p.profiles?.display_name || 'Coach', when(p), null, null,
        mayRemove(p) && removeBtn('this post and its replies', () => q(db.from('posts').delete().eq('id', p.id)))),
      p.body && h('div', { class: 'words' }, p.body),
      linkBlock(p.link),
      reactionBar(p, names),
      [...(p.post_comments || [])].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(c => h('div', { class: 'note' },
        byline(c, c.profiles?.display_name || 'Coach', null, 'small', null,
          mayRemove(c) && removeBtn('this reply', () => q(db.from('post_comments').delete().eq('id', c.id)))),
        h('div', { class: 'words' }, c.body))),
      reply(p))),
    h('form', { class: 'say', onsubmit: e => {
        e.preventDefault();
        const body = box.value.trim();
        if (body) keepPlace(async () => {
          await q(db.from('posts').insert({ team_id: state.teamId, week_of: week, body }));
          state.drafts.delete(key);
        });
      } },
      h('label', {}, 'Say something', box),
      h('button', { class: 'primary' }, 'Post')));
}

async function weekStory(c) {
  const { season, sessions, focus, items, fb, names, weeks, current, rules, picker } = c;
  const today = todayIso();
  if (!weeks.includes(state.week)) state.week = current || weeks[weeks.length - 1];
  const week = state.week;
  const at = weeks.indexOf(week);
  const go = w => { state.week = w; state.flash = null; render(); };

  const inWeek = w => sessions.filter(s => mondayOf(s.session_on) === w);
  const firstOf = w => inWeek(w).find(s => isBlock(s.block)) || inWeek(w)[0];
  const rowOf = w => focus.find(f => f.week_of === w);
  const nameOf = w => rowOf(w)?.focus || BLOCKS[firstOf(w).block];
  const mine = inWeek(week);
  const first = firstOf(week);
  const row = rowOf(week);
  const words = themeWords(row, mine, first);

  const games = await q(db.from('games').select('*').eq('team_id', state.teamId).order('played_on'));
  const weekGames = games.filter(g => !g.cancelled && mondayOf(g.played_on) === week);
  const avail = await loadAvailability(mine.map(x => x.id));
  const posts = onTeam() ? await q(db.from('posts').select('*,profiles(display_name),post_comments(*,profiles(display_name)),post_reactions(*)')
    .eq('team_id', state.teamId).eq('week_of', week).eq('club', false).order('created_at')) : [];

  const short = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const standards = await loadStandards();
  const phase = phaseOf(await q(db.from('season_phases').select('*').eq('season_id', season.id)), week);
  const res = await loadResources(season.id);
  const head = [BLOCKS[first.block], isBlock(first.block) && LEVELS[first.level]].filter(Boolean).join(' · ');
  state.head = { title: nameOf(week), sub: ['Week ' + (at + 1) + ' of ' + weeks.length, short(week), phase?.name, head].filter(Boolean).join(' · '),
    action: h('div', { class: 'actions' },
      at > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => go(weeks[at - 1]) }, 'Previous week'),
      current && week !== current && h('button', { type: 'button', class: 'secondary', onclick: () => go(current) }, 'Current week'),
      at < weeks.length - 1 && h('button', { type: 'button', class: 'secondary', onclick: () => go(weeks[at + 1]) }, 'Next week')) };

  // The season as a story: weeks in a row with the same name count once.
  const runs = [];
  for (const w of weeks) {
    const last = runs[runs.length - 1];
    if (last && last.name === nameOf(w)) last.weeks.push(w);
    else runs.push({ name: nameOf(w), weeks: [w] });
  }
  const here = runs.findIndex(r => r.weeks.includes(week));
  const from = Math.max(0, Math.min(here - 2, runs.length - 4));
  const strip = h('div', { class: 'strip' }, runs.slice(from, from + 4).map((r, i) => {
    const n = from + i;
    const label = n === here ? (week === mondayOf(today) ? 'This week' : 'Looking at ' + short(week))
      : n === here + 1 ? 'Next' : short(r.weeks[0]);
    return h('button', { type: 'button', 'aria-current': n === here ? 'step' : null, onclick: () => go(n === here ? week : r.weeks[0]) },
      h('span', {}, label), h('strong', {}, r.name));
  }));

  const editWeek = () => {
    const area = (label, name, value, max) => h('label', { class: 'wide' }, label, h('textarea', { name, rows: 2, maxLength: max, value }));
    return h('form', { class: 'card add', onsubmit: onSubmit(async v => {
        const span = weeks.slice(at, at + (Number(v.span) || 1));
        const clean = (value, same) => { const t = value.trim(); return t && t !== same ? t : null; };
        // Words left as the guide wrote them are not saved, so they keep following the block and level.
        const rec = { focus: v.focus.trim() || null, developing: clean(v.developing, words.auto),
          why: clean(v.why, words.guide.why) };
        await q(db.from('week_focus').upsert(span.map(w => ({ season_id: season.id, team_id: state.teamId, week_of: w, ...rec,
          ...(w === week ? { watch: v.watch.trim() || null } : { watch: rowOf(w)?.watch || null }) })), { onConflict: 'season_id,week_of' }));
      }, 'Saved.') },
      field('Name for the week', { name: 'focus', maxLength: 80, value: row?.focus || '', placeholder: BLOCKS[first.block] }),
      area('What we are developing', 'developing', words.developing, 200),
      area('Why', 'why', words.why, 500),
      area('One thing to watch in the game (optional)', 'watch', row?.watch || '', 200),
      field('Use for how many weeks', { name: 'span', type: 'number', min: 1, max: 12, value: 1 }),
      h('button', { class: 'primary' }, 'Save'),
      h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'));
  };

  const work = mine.filter((s, i) => isBlock(s.block) && mine.findIndex(x => sameWork(x, s)) === i);
  const picked = work.map(s => ({ s, rows: focusFor(s, sessions, standards) }));
  const focusPanel = work.length > 0 && h('div', {}, h('div', { class: 'label' }, 'Focus skills'),
    picked.map(p => p.rows.length ? focusLine(p.s, sessions, standards, 'focus-' + week + p.s.block + p.s.level)
      : h('div', { class: 'muted' }, BLOCKS[p.s.block].split(' ')[0] + ': not picked yet.')),
    isHead() && h('button', { type: 'button', class: 'link', onclick: () => openBuilder(work[0]) }, 'Pick in Session Builder'));

  const plan = h('div', { class: 'card story' },
    h('div', {}, h('div', { class: 'label' }, 'What we are developing'), h('div', { class: 'lead' }, words.developing || 'Not set.')),
    h('div', {}, h('div', { class: 'label' }, 'Why'), h('div', {}, words.why || 'Not set.')),
    focusPanel,
    h('div', {}, h('div', { class: 'label' }, 'Resources'), weekResources(res, week, phase, row?.focus, 'story-' + week)),
    isHead() && h('div', { class: 'foot' }, h('span', { class: 'muted' }, words.fromGuide && words.why ? 'Started from the block guide' : ''),
      h('button', { type: 'button', class: 'link', onclick: e => e.target.closest('.story').replaceWith(editWeek()) }, 'Edit')));

  // Builds on: the last week before this one that worked on the same block.
  const before = isBlock(first.block) && weeks.slice(0, at).reverse().find(w => inWeek(w).some(s => s.block === first.block));
  const buildsOn = () => {
    const then = inWeek(before).filter(s => s.block === first.block);
    const ids = new Set(then.map(s => s.id));
    const said = fb.filter(f => ids.has(f.session_id) && !f.session_activity_id);
    const taps = Object.entries(REACHED).map(([k, text]) => [said.filter(f => f.objective === k).length, text]);
    const answered = taps.reduce((n, [count]) => n + count, 0);
    const quote = said.filter(f => f.needs_work || f.comment || f.went_well)
      .sort((a, b) => then.findIndex(s => s.id === b.session_id) - then.findIndex(s => s.id === a.session_id))[0];
    const played = then[0].session_on <= today;
    return h('div', { class: 'builds' },
      h('div', { class: 'label' }, ['Builds on', 'week of ' + short(before), LEVELS[then[0].level]].join(' · ')),
      h('strong', {}, weekWords(rowOf(before), then[0]).developing || nameOf(before)),
      h('div', {}, !played ? 'Coming up before this one.'
        : answered ? 'Did we achieve the session goal? ' + taps.filter(([n]) => n).map(([n, text]) => n + ' ' + text.toLowerCase()).join(', ')
        : 'Did we achieve the session goal? 0 answers.'),
      quote && h('div', {}, (names.get(quote.author_id) || 'Coach') + ': “' + (quote.needs_work || quote.comment || quote.went_well) + '”'));
  };

  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const startsAt = s => sessionRule({ season_id: s.season_id, ...s }, rules.map(r => ({ season_id: s.season_id, ...r })))?.start_time;

  const practiceCard = s => {
    const doing = inOrder(items.filter(i => i.session_id === s.id && i.status === 'approved')).map(i => i.activities?.name).filter(Boolean);
    return h('div', { class: s.session_on === today ? 'card day today tap' : 'card day tap', onclick: openOnTap('practice', s.id) },
      h('div', { class: 'label' }, [dayName(s.session_on), startsAt(s) && clock(startsAt(s)), s.cancelled ? 'Cancelled' : !s.published_at && planState(s, items)].filter(Boolean).join(' · ')),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('practice', s.id) }, (s.title || BLOCKS[s.block]) + ' ›')),
      s.aim && h('div', {}, s.aim),
      h('div', { class: 'doing' }, doing.length ? doing.join(', ') : h('span', { class: 'muted' }, 'No activities picked yet.')),
      s.ask && h('div', { class: 'muted' }, 'Ask them: ' + s.ask),
      names.size > 0 && !s.cancelled && h('div', { class: 'muted avail-line' }, 'Coaches · ' + availabilityNames(s, avail, names)),
      rsvpPill(s, avail, names),
      h('div', { class: 'actions' },
        onTeam() && h('button', { type: 'button', class: 'link', onclick: () => openBuilder(s) }, 'Open in Session Builder'),
        items.some(i => i.session_id === s.id && i.status === 'requested') && h('span', { class: 'tag' },
          items.filter(i => i.session_id === s.id && i.status === 'requested').length + ' requested')));
  };
  const gameCard = (g, n) => {
    const watch = n === 0 && row?.watch;
    const who = g.opponent ? 'vs ' + g.opponent : 'Opponent not set';
    return h('div', { class: g.played_on === today ? 'card day today tap' : 'card day tap', onclick: openOnTap('game', g.id) },
      h('div', { class: 'label' }, [dayName(g.played_on), 'Game', g.kickoff && clock(g.kickoff)].filter(Boolean).join(' · ')),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('game', g.id) }, (watch || who) + ' ›')),
      watch && h('div', {}, 'One thing to watch.'),
      watch && h('div', { class: 'doing' }, who));
  };
  const cards = [...mine.map(s => [s.session_on, practiceCard(s)]), ...weekGames.map((g, n) => [g.played_on, gameCard(g, n)])]
    .sort((a, b) => a[0].localeCompare(b[0])).map(([, card]) => card);

  return [h('h1', {}, 'This Week'), picker, strip,
    h('div', { class: onTeam() ? 'planweek' : null },
      h('div', {}, plan, before && buildsOn(),
        h('div', { class: 'label' }, 'This week'), h('div', { class: 'week-cards' }, cards)),
      onTeam() && weekTalk(week, posts, names))];
}
