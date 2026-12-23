'use strict';
// Home across every team you coach. One-team coaches never see it.

const myTeams = () => state.teams.filter(t => t.role !== 'view');
const manyTeams = () => myTeams().length > 1;

// Each of your teams gets its own color, so a card says whose it is at a glance.
// A team's chosen color comes first; if two of your teams chose the same one, the second gets a free color.
function teamTone(id) {
  const used = new Set(), tones = new Map();
  for (const t of myTeams()) if (t.color != null && !used.has(t.color)) { used.add(t.color); tones.set(t.id, t.color); }
  const rest = myTeams().filter(t => !tones.has(t.id)).map(t => t.id).sort();
  for (const t of rest) { let n = ownTone(t); for (let k = 0; k < 6 && used.has(n); k++) n = (n + 1) % 6; used.add(n); tones.set(t, n); }
  return tones.get(id) ?? 0;
}

// One Home for everyone: My week. With more than one team, the other teams' week joins in (see otherTeamsWeek).
const scopeSwitch = () => null;
const homeEntry = async () => [alphaWelcome(), ...[await homeView()].flat()];

// Alpha (Dec 20): a one-time welcome on a coach's first Home, per person and device. Links to the tester page.
const welcomeKey = () => 'alpha-welcome-' + state.user?.id;
function alphaWelcome() {
  try { if (localStorage.getItem(welcomeKey())) return null; } catch (e) { if (state.welcomed) return null; }
  const done = () => { try { localStorage.setItem(welcomeKey(), '1'); } catch (e) { state.welcomed = true; } render(); };
  const assistant = myTeams().length > 0 && myTeams().every(t => t.role === 'assistant');
  return h('div', { class: 'card alpha-welcome' },
    h('div', { class: 'eyebrow' }, 'Founding Coach · Early Alpha'),
    h('h2', {}, 'Welcome to Fieldwork'),
    h('p', {}, assistant
      ? 'You are an assistant coach here. See each plan, run your activities, reflect and suggest changes. If the head coach assigns you a practice, build it and send it for review. The head coach approves and publishes.'
      : 'I\u2019ve been building Fieldwork around how I plan, coach and learn throughout a season. The goal is to help us become better coaches. Try the whole loop with your demo team, and tell me what gets in your way.'),
    h('p', { class: 'muted' }, 'Demo data only. Send feedback is in the menu under your name.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => window.open('alpha.html', '_blank', 'noopener') }, 'What to try'),
      h('button', { type: 'button', class: 'link', onclick: done }, 'Got it')));
}

// The rest of your teams for one week: their practices and games as cards with the team's stripe, their needs as chips,
// and clash flags across every team. The team picked in the menu is drawn by Home itself; its events come in as `own`.
async function otherTeamsWeek(week, own) {
  const others = myTeams().filter(t => t.id !== state.teamId);
  if (!others.length) return { cards: [], needs: [], flag: () => null };
  const ids = others.map(t => t.id), today = todayIso();
  const end = isoDay(dayNum(week) + 6), recent = isoDay(dayNum(today) - 3);
  const from = recent < week ? recent : week;
  const [sessions, games, rules, fb, items] = await Promise.all([
    q(db.from('planned_sessions').select('*').in('team_id', ids).gte('session_on', from).lte('session_on', isoDay(dayNum(today) + 28)).order('session_on')).then(r => r.filter(s => !s.cancelled)),
    q(db.from('games').select('*').in('team_id', ids).order('played_on')),
    q(db.from('schedule_rules').select('*').in('team_id', ids)),
    q(db.from('feedback').select('id,session_id,session_activity_id,author_id').in('team_id', ids)),
    q(db.from('session_activities').select('*,activities(name)').in('team_id', ids))]);
  const name = id => myTeams().find(t => t.id === id)?.name || 'Team';
  const headOf = id => myTeams().find(t => t.id === id)?.role === 'head';
  const rule = s => sessionRule(s, rules.filter(r => r.team_id === s.team_id));
  const startOf = s => rule(s)?.start_time;
  const nowIso = new Date().toTimeString().slice(0, 5);
  const started = s => s.session_on < today || (s.session_on === today && (!startOf(s) || startOf(s).slice(0, 5) <= nowIso));
  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const kickedOff = g => g.played_on < today || (g.played_on === today && g.kickoff && g.kickoff.slice(0, 5) <= nowIso);
  const live = games.filter(g => !g.cancelled);
  const vs = g => (g.opponent ? 'vs ' + g.opponent : 'Game');
  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const inWeek = d => d >= week && d <= end;
  const answered = s => fb.some(f => f.session_id === s.id && !f.session_activity_id && f.author_id === state.user.id);
  const avail = await loadAvailability(sessions.filter(s => s.session_on >= today).map(s => s.id));
  const open = (kind, id, mode) => () => { if (mode) state.practiceMode[id] = mode; location.hash = hrefOf(kind, id); };

  // Every event this week, yours and theirs, for clash flags.
  const theirs = [
    ...sessions.filter(s => inWeek(s.session_on)).map(s => ({ kind: 'practice', row: s, team: s.team_id, on: s.session_on, at: minutesAt(startOf(s)),
      span: spanOf(minutesAt(startOf(s)), minutesAt(rule(s)?.end_time), 90) })),
    ...live.filter(g => inWeek(g.played_on)).map(g => ({ kind: 'game', row: g, team: g.team_id, on: g.played_on, at: minutesAt(g.kickoff), span: spanOf(minutesAt(g.kickoff), null, 120) }))];
  const all = [...own, ...theirs];
  const flag = e => {
    const rest = all.filter(o => o !== e && o.on === e.on && o.team !== e.team);
    const hit = rest.find(o => overlaps(e.span, o.span));
    if (hit) return h('div', { class: 'clash hard' }, 'Clash: overlaps ' + name(hit.team));
    const soft = rest.find(o => e.at === null || o.at === null);
    return soft ? h('div', { class: 'clash' }, 'Check: same day as ' + name(soft.team) + ', times not set') : null;
  };
  const teamTag = id => h('div', { class: 'team-tag tc' + teamTone(id) }, h('span', { class: 'dot ttbg' + teamTone(id), 'aria-hidden': 'true' }), name(id));
  // Earlier this week, one line each: day, team, what it was, and Reflect or the score.
  const pastRow = (e, x, isGame, done) => h('div', { class: 'past-row' },
    h('span', { class: 'muted' }, dayName(e.on)),
    h('span', { class: 'dot ttbg' + teamTone(e.team), title: name(e.team) }),
    h('a', { href: hrefOf(e.kind, x.id) }, isGame ? vs(x) + (done ? ' · ' + x.our_score + '–' + x.their_score : '') : x.title || BLOCKS[x.block]),
    flagWord(e),
    isGame ? (done ? h('span', { class: 'ok' }, 'Scored') : h('button', { type: 'button', class: 'link', onclick: open('game', x.id) }, 'Add score ›'))
      : done ? h('span', { class: 'ok' }, '✓ Reflected') : h('button', { type: 'button', class: 'link', onclick: open('practice', x.id, 'reflect') }, 'Reflect ›'));
  const flagWord = e => all.some(o => o !== e && o.on === e.on && o.team !== e.team && overlaps(e.span, o.span)) ? h('span', { class: 'clash-word' }, 'clashed') : null;
  const teamLine = id => h('div', { class: 'teamline' }, teamLogo(myTeams().find(t => t.id === id), 'line-logo') || h('span', { class: 'dot ttbg' + teamTone(id), 'aria-hidden': 'true' }), name(id));
  const cards = theirs.map(e => {
    const x = e.row, isGame = e.kind === 'game';
    const done = isGame ? kickedOff(x) : started(x);
    if (done) return [e.on + (e.at ?? 1440).toString().padStart(4, '0'), pastRow(e, x, isGame, isGame ? scored(x) : answered(x)), true];
    const ran = isGame ? kickedOff(x) : started(x);
    const label = [x.session_on === today || x.played_on === today ? 'Today' : dayName(e.on), (isGame ? x.kickoff : startOf(x)) && clock(isGame ? x.kickoff : startOf(x))].filter(Boolean).join(' · ');
    const btn = isGame ? [ran ? 'Game notes' : 'Game day', open('game', x.id)] : ran ? ['Reflect', open('practice', x.id, 'reflect')]
      : !x.published_at && (headOf(e.team) || assignedToMe(x)) ? [x.submitted_at && headOf(e.team) ? 'Review it' : 'Build it', () => { state.teamId = e.team; openBuilder(x); }]
      : !x.published_at ? ['See the plan', open('practice', x.id, 'run')] : ['Run it', open('practice', x.id, 'run')];
    return [e.on + (e.at ?? 1440).toString().padStart(4, '0'), h('div', { class: 'card day-card other' },
      teamTag(e.team),
      h('div', { class: 'day-top' }, h('span', { class: 'label' }, label), h('span', { class: 'day-state' }, isGame ? 'Game' : ran ? 'Ran' : planState(x, items))),
      h('h3', {}, h('a', { class: 'open', href: hrefOf(e.kind, x.id) }, (isGame ? vs(x) : x.title || BLOCKS[x.block]) + ' ›')),
      !isGame && h('div', { class: 'day-tags' }, blockTag(x.block, isSpecialty(x) ? x.title || BLOCKS.specialty : blockShort(x.block)), isBlock(x.block) && h('span', { class: 'muted' }, LEVELS[x.level])),
      flag(e),
      h('button', { type: 'button', class: 'link go-link', onclick: btn[1] }, btn[0] + ' ›'))];
  });

  // Their needs, as chips that say whose they are.
  const chip = (id, text, go) => ({ team: id, el: h('button', { type: 'button', class: 'need-chip', onclick: () => { state.teamId = id; go(); } }, text + ' ›') });
  const needs = [
    sessions.filter(s => s.assigned_to && !s.published_at && s.session_on >= today && (headOf(s.team_id) ? s.submitted_at : assignedToMe(s) && !s.submitted_at))
      .map(s => chip(s.team_id, (headOf(s.team_id) ? 'Review the plan for ' : 'Build ') + shortDate(s.session_on), () => openBuilder(s))),
    // This week's practices to reflect on show in Earlier this week instead.
    sessions.filter(s => started(s) && dayNum(s.session_on) >= dayNum(today) - 3 && !answered(s) && !inWeek(s.session_on)).reverse()
      .map(s => chip(s.team_id, 'Reflect on ' + shortDate(s.session_on), open('practice', s.id, 'reflect'))),
    items.filter(i => i.status === 'requested' && headOf(i.team_id)).map(i => ({ i, s: sessions.find(x => x.id === i.session_id) }))
      .filter(r => r.s && r.s.session_on >= today).map(({ i, s }) => chip(i.team_id, 'Request: ' + (i.activities?.name || 'an activity'), () => openBuilder(s))),
    others.map(t => { const u = live.filter(g => g.team_id === t.id && !scored(g) && kickedOff(g) && headOf(g.team_id));
      return u.length ? chip(t.id, u.length === 1 ? 'Add the score: ' + vs(u[0]) : u.length + ' scores to add', open('game', u[0].id)) : null; }).filter(Boolean),
    others.map(t => { const a = unanswered(sessions.filter(s => s.team_id === t.id), avail);
      return a.length ? chip(t.id, a.length === 1 ? 'Are you coming ' + shortDate(a[0].session_on) + '?' : a.length + ' practices need your answer', () => { state.teamId = t.id; goTo('rsvp'); }) : null; }).filter(Boolean),
    others.filter(t => t.role === 'head').map(t => { const d = sessions.filter(s => s.team_id === t.id && !s.published_at && s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + 7);
      return d.length ? chip(t.id, d.length + (d.length === 1 ? ' practice' : ' practices') + ' still in draft', () => openBuilder(d[0])) : null; }).filter(Boolean)].flat();
  // Their events for the week strip: done, and whether you've reflected or it's scored.
  const strip = theirs.map(e => { const isGame = e.kind === 'game', done = isGame ? kickedOff(e.row) : started(e.row);
    return { ...e, done, ok: isGame ? scored(e.row) : answered(e.row), clash: all.some(o => o !== e && o.on === e.on && o.team !== e.team && overlaps(e.span, o.span)) }; });
  return { cards: cards.filter(c => !c[2]), needs, flag, strip };
}

// Times as minutes from midnight, or null when the schedule has none.
const spanOf = (from, to, fallback) => from === null ? null : [from, to ?? from + fallback];
const overlaps = (a, b) => a && b && a[0] < b[1] && b[0] < a[1];

async function allHomeView() {
  const mine = myTeams(), ids = mine.map(t => t.id);
  const today = todayIso(), now = minutesNow();
  const recent = isoDay(dayNum(today) - 3);
  const clubIds = [...new Set(mine.map(t => t.club_id))];
  const [sessions, games, rules, fb, items, focus, posts, members] = await Promise.all([
    q(db.from('planned_sessions').select('*').in('team_id', ids).gte('session_on', recent).order('session_on')).then(r => r.filter(s => !s.cancelled)),
    q(db.from('games').select('*').in('team_id', ids).order('played_on')),
    q(db.from('schedule_rules').select('*').in('team_id', ids)),
    q(db.from('feedback').select('*').in('team_id', ids)),
    q(db.from('session_activities').select('*,activities(name)').in('team_id', ids)),
    q(db.from('week_focus').select('*').in('team_id', ids)),
    Promise.all([
      q(db.from('posts').select('*,profiles(display_name),activities(name),post_comments(*),post_reactions(*)')
        .eq('club', true).in('club_id', clubIds).order('created_at', { ascending: false }).limit(8)),
      q(db.from('posts').select('*,profiles(display_name),activities(name),post_comments(*),post_reactions(*)')
        .eq('club', false).in('team_id', ids).order('created_at', { ascending: false }).limit(8))])
      .then(([club, own]) => [...club.filter(p => p.club), ...own.filter(p => !p.club)].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8)),
    q(db.from('team_members').select('user_id,profiles(display_name)').in('team_id', ids))]);
  const names = new Map(members.map(m => [m.user_id, m.profiles?.display_name || 'Coach']));
  const name = id => mine.find(t => t.id === id)?.name || 'Team';
  const headOf = id => mine.find(t => t.id === id)?.role === 'head';
  const rule = s => sessionRule(s, rules.filter(r => r.team_id === s.team_id));
  const startOf = s => rule(s)?.start_time;
  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const avail = await loadAvailability(sessions.filter(s => s.session_on >= today).map(s => s.id));
  const live = games.filter(g => !g.cancelled);
  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const vs = g => (g.opponent ? 'vs ' + g.opponent : 'Game');

  state.head = { title: 'Home', sub: new Date(today + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) };

  // One list of everything dated, across teams.
  const events = [
    ...sessions.filter(s => s.session_on >= today).map(s => ({ kind: 'practice', row: s, team: s.team_id, on: s.session_on,
      at: minutesAt(startOf(s)), span: spanOf(minutesAt(startOf(s)), minutesAt(rule(s)?.end_time), 90),
      title: s.title || BLOCKS[s.block], more: [s.title && BLOCKS[s.block], isBlock(s.block) && LEVELS[s.level], !s.published_at && planState(s, items)].filter(Boolean).join(' · ') })),
    ...live.filter(g => g.played_on >= today).map(g => ({ kind: 'game', row: g, team: g.team_id, on: g.played_on,
      at: minutesAt(g.kickoff), span: spanOf(minutesAt(g.kickoff), null, 120), title: vs(g),
      more: [{ home: 'Home', away: 'Away', neutral: 'Neutral' }[g.venue], g.location].filter(Boolean).join(' · ') }))]
    .sort((a, b) => a.on.localeCompare(b.on) || (a.at ?? 1440) - (b.at ?? 1440));

  // A clash is two of your teams at the same time. Same day with no times set is worth a look.
  const clashOf = e => {
    const others = events.filter(o => o !== e && o.on === e.on && o.team !== e.team);
    const hit = others.find(o => overlaps(e.span, o.span));
    if (hit) return { hard: true, text: 'Overlaps ' + name(hit.team) + (hit.at !== null ? ' at ' + clock(String(Math.floor(hit.at / 60)).padStart(2, '0') + ':' + String(hit.at % 60).padStart(2, '0')) : '') };
    const soft = others.find(o => e.at === null || o.at === null);
    return soft ? { hard: false, text: 'Same day as ' + name(soft.team) + ', times not set' } : null;
  };

  const tag = e => [dayName(e.on), e.at !== null && clock(String(Math.floor(e.at / 60)).padStart(2, '0') + ':' + String(e.at % 60).padStart(2, '0')), e.kind === 'game' ? 'Game' : isSpecialty(e.row) ? 'Specialty' : 'Practice'].filter(Boolean).join(' · ');
  const teamLine = id => h('div', { class: 'teamline' }, teamLogo(mine.find(t => t.id === id), 'line-logo') || h('span', { class: 'dot ttbg' + teamTone(id), 'aria-hidden': 'true' }), name(id));
  const flag = e => { const c = clashOf(e); return c && h('div', { class: c.hard ? 'clash hard' : 'clash' }, (c.hard ? 'Clash: ' : 'Check: ') + c.text); };
  const open = e => () => { location.hash = hrefOf(e.kind, e.row.id); };
  const stripe = id => 'tt' + teamTone(id);

  const todays = events.filter(e => e.on === today);
  const todayCards = todays.map(e => h('div', { class: 'card today-card tap ' + stripe(e.team), onclick: openOnTap(e.kind, e.row.id) },
    h('div', { class: 'grow' }, teamLine(e.team), h('div', { class: 'label' }, 'Today · ' + tag(e).split(' · ').slice(1).join(' · ')),
      h('h3', {}, e.title), e.more && h('div', { class: 'muted' }, e.more), flag(e)),
    h('a', { class: 'go', href: hrefOf(e.kind, e.row.id) }, e.kind === 'game' ? 'Open game' : 'Open practice')));

  // Needs your attention, every team, each row says whose.
  const need = (id, title, detail, label, go) => ({ team: id, row: h('div', { class: 'need' },
    h('div', { class: 'grow' }, h('strong', {}, title), h('div', { class: 'muted' }, detail)),
    h('button', { type: 'button', class: 'secondary', onclick: go }, label)) });
  const nowIso = new Date().toTimeString().slice(0, 5);
  const started = s => s.session_on < today || (s.session_on === today && (!startOf(s) || startOf(s).slice(0, 5) <= nowIso));
  const answered = s => fb.some(f => f.session_id === s.id && !f.session_activity_id && f.author_id === state.user.id);
  const kickedOff = g => g.played_on < today || (g.played_on === today && g.kickoff && g.kickoff.slice(0, 5) <= nowIso);
  const needs = [
    sessions.filter(s => started(s) && dayNum(s.session_on) >= dayNum(today) - 3 && !answered(s)).reverse()
      .map(s => need(s.team_id, 'Reflect on ' + shortDate(s.session_on), BLOCKS[s.block], 'Reflect', () => { state.practiceMode[s.id] = 'reflect'; open({ kind: 'practice', row: s })(); })),
    items.filter(i => i.status === 'requested' && headOf(i.team_id)).map(i => ({ i, s: sessions.find(x => x.id === i.session_id) }))
      .filter(r => r.s && r.s.session_on >= today)
      .map(({ i, s }) => need(i.team_id, 'Activity request: ' + (i.activities?.name || 'an activity'), 'For ' + shortDate(s.session_on), 'Review',
        () => { state.teamId = s.team_id; openBuilder(s); })),
    live.filter(g => !scored(g) && kickedOff(g) && headOf(g.team_id)).map(g => need(g.team_id, 'No score yet', vs(g) + ' · ' + shortDate(g.played_on), 'Add score', open({ kind: 'game', row: g }))),
    mine.map(t => {
      const a = unanswered(sessions.filter(s => s.team_id === t.id), avail);
      return a.length ? need(t.id, a.length === 1 ? 'Are you coming? ' + shortDate(a[0].session_on) : a.length + ' practices need your answer',
        a.length === 1 ? 'Tell the staff: in, maybe or out' : 'In the next 4 weeks, first ' + shortDate(a[0].session_on), 'Answer',
        () => { state.teamId = t.id; goTo('rsvp'); }) : null;
    }).filter(Boolean),
    mine.filter(t => t.role === 'head').map(t => {
      const d = sessions.filter(s => s.team_id === t.id && !s.published_at && s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + 7);
      return d.length ? need(t.id, d.length + (d.length === 1 ? ' practice' : ' practices') + ' still in draft', 'In the next 7 days', 'Open', () => { state.teamId = t.id; openBuilder(d[0]); }) : null;
    }).filter(Boolean)].flat();
  // Grouped by team, the team named once. Four to start with, the rest a tap away.
  const LIMIT = 4, shown = state.needsAll ? needs : needs.slice(0, LIMIT);
  const groups = mine.map(t => [t.id, shown.filter(n => n.team === t.id)]).filter(([, rows]) => rows.length);
  const attention = h('div', { class: 'card needs' },
    h('div', { class: 'label' }, 'Needs your attention · ' + needs.length),
    needs.length ? groups.map(([id, rows]) => h('div', { class: 'needgroup ' + stripe(id) }, teamLine(id), rows.map(r => r.row)))
      : h('div', { class: 'muted' }, 'Nothing waiting on you.'),
    needs.length > LIMIT && h('button', { type: 'button', class: 'link', onclick: () => { state.needsAll = !state.needsAll; render(); } },
      state.needsAll ? 'Show fewer' : 'Show all ' + needs.length));

  const coming = events.filter(e => e.on > today).slice(0, 6).map(e => h('div', { class: 'card day tap ' + stripe(e.team), onclick: openOnTap(e.kind, e.row.id) },
    teamLine(e.team), flag(e), h('div', { class: 'label' }, tag(e)),
    h('h3', {}, h('a', { class: 'open', href: hrefOf(e.kind, e.row.id) }, e.title + ' ›')),
    e.more && h('div', { class: 'muted' }, e.more)));

  // The same strip a one-team Home has, once for each team: last five, next game, this week's focus.
  const result = g => g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D';
  const glanceFor = t => {
    const mineGames = live.filter(g => g.team_id === t.id), mineSessions = sessions.filter(s => s.team_id === t.id);
    const last = mineGames.filter(scored).slice(-5);
    const next = mineGames.find(g => !scored(g) && g.played_on >= today && (g.played_on > today || !g.kickoff || g.kickoff.slice(0, 5) > nowIso));
    const nextDay = [...mineSessions.map(s => s.session_on), ...mineGames.map(g => g.played_on)].filter(d => d >= today).sort()[0];
    const week = mondayOf(nextDay || today);
    const first = mineSessions.find(s => mondayOf(s.session_on) === week && isBlock(s.block)) || mineSessions.find(s => mondayOf(s.session_on) === week);
    const theme = focus.find(f => f.team_id === t.id && f.week_of === week)?.focus || (first && BLOCKS[first.block]);
    return h('div', { class: 'card glance ' + stripe(t.id) },
      h('div', { class: 'glance-head' }, teamLine(t.id)),
      h('div', {}, h('div', { class: 'label' }, 'Last ' + last.length),
        last.length ? h('div', { class: 'pair' }, last.map(g => h('a', { class: 'result ' + result(g), href: hrefOf('game', g.id),
          title: vs(g) + ' · ' + shortDate(g.played_on), 'aria-label': result(g) + ' ' + vs(g) + ' ' + shortDate(g.played_on) }, result(g))))
          : h('div', { class: 'muted' }, '0 games scored.')),
      h('div', {}, h('div', { class: 'label' }, 'Next game'),
        next ? [h('a', { class: 'open', href: hrefOf('game', next.id) }, h('strong', {}, dayName(next.played_on) + ' ›')),
          h('div', { class: 'muted' }, [vs(next), next.kickoff && clock(next.kickoff), { home: 'Home', away: 'Away', neutral: 'Neutral' }[next.venue]].filter(Boolean).join(' · '))]
          : h('div', { class: 'muted' }, 'None scheduled.')),
      h('div', {}, h('div', { class: 'label' }, 'This week’s focus'),
        theme ? h('button', { type: 'button', class: 'name big', onclick: () => openWeek(week, t.id) }, theme)
          : h('div', { class: 'muted' }, 'Nothing planned.')));
  };
  const glance = mine.map(glanceFor);

  // The club feed, the one place coaches from every team talk. Team posts stay in each team's own feed.
  const ago = at => { const days = dayNum(today) - dayNum(at.slice(0, 10)); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : shortDate(at.slice(0, 10)); };
  // Club posts and each of your teams' own posts in one list, every post saying who can read it.
  const audience = state.homeAudience && mine.some(t => t.id === state.homeAudience) ? state.homeAudience : 'club';
  const clubFrom = mine.find(t => t.id === state.teamId) || mine[0];
  const readers = audience === 'club' ? 'Every coach in the club will see this. Keep players out of it.' : 'Only ' + name(audience) + ' coaches will see this.';
  const box = draftBox('home-feed-post', 'textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Say something' });
  const say = h('form', { class: 'say', onsubmit: e => {
      e.preventDefault();
      const body = box.value.trim();
      if (body) keepPlace(async () => {
        await q(db.from('posts').insert({ team_id: audience === 'club' ? clubFrom.id : audience, club: audience === 'club', body }));
        state.drafts.delete('home-feed-post');
      });
    } },
    h('label', {}, 'Who sees this', h('select', { name: 'audience', onchange: e => { state.homeAudience = e.target.value; render(); } },
      [['club', 'The whole club'], ...mine.map(t => [t.id, t.name + ' only'])].map(([v, t]) => h('option', { value: v, selected: v === audience }, t)))),
    h('p', { class: 'muted' }, readers),
    h('label', {}, 'Say something', box),
    h('button', { class: 'primary' }, 'Post'));
  const fresh = posts.filter(p => dayNum(p.created_at.slice(0, 10)) >= dayNum(today) - 10);
  const openPost = p => () => { if (p.club) state.feedScope = 'club'; else { state.teamId = p.team_id; state.feedScope = 'team'; } goTo('feed'); };
  const feed = h('aside', { class: fresh.length ? 'home-feed' : 'home-feed quiet' },
    h('h2', {}, 'Feed'),
    fresh.length ? [say,
        fresh.map(p => h('article', { class: p.club ? null : 'teampost ' + stripe(p.team_id) },
          byline(p, p.profiles?.display_name || 'Coach', ago(p.created_at), 'small'),
          h('div', { class: 'audience' }, p.club ? ['Club', p.from_team && ' · ' + p.from_team] : ['Team only · ', name(p.team_id)]),
          p.body && h('div', { class: 'words' }, p.body),
          !p.body && p.activities && h('div', { class: 'words' }, 'Shared ' + p.activities.name),
          linkBlock(p.link),
          reactionBar(p, names),
          p.post_comments?.length > 0 && h('button', { type: 'button', class: 'link', onclick: openPost(p) }, p.post_comments.length + (p.post_comments.length === 1 ? ' reply' : ' replies')))),
        h('button', { type: 'button', class: 'link', onclick: () => { state.feedScope = 'club'; goTo('feed'); } }, 'Open the feed')]
      : fold('home-club-say', {}, 'Quiet lately. Say something', say));

  return h('div', { class: 'home' }, h('div', { class: 'col' },
    scopeSwitch(), todayCards,
    !todayCards.length && h('div', { class: 'card muted' }, 'Nothing today on any of your teams.'),
    glance, attention,
    h('div', { class: 'label' }, 'Coming up'),
    h('div', { class: 'week-cards' }, coming.length ? coming : h('div', { class: 'card muted' }, 'Nothing scheduled.'))),
    feed);
}
