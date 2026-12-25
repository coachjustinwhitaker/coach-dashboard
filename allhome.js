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
const homeEntry = async () => [alphaWelcome() || newsCard(), ...[await homeView()].flat()];

// Alpha (Dec 20): a one-time welcome on a coach's first Home, per person and device. Links to the tester page.
const welcomeKey = () => 'alpha-welcome-' + state.user?.id;
function alphaWelcome() {
  try { if (localStorage.getItem(welcomeKey())) return null; } catch (e) { if (state.welcomed) return null; }
  const done = () => { markNews(); try { localStorage.setItem(welcomeKey(), '1'); } catch (e) { state.welcomed = true; } render(); };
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
