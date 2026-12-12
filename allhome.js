'use strict';
// Home across every team you coach. One-team coaches never see it.

const myTeams = () => state.teams.filter(t => t.role !== 'view');
const manyTeams = () => myTeams().length > 1;

// Each of your teams gets its own color, so a card says whose it is at a glance.
const teamTone = id => teamTones(myTeams().map(t => t.id)).get(id) ?? 0;

const scopeSwitch = () => manyTeams() && h('div', { class: 'practice-tabs scope' },
  [['all', 'All my teams'], ['team', 'This team']].map(([k, label]) =>
    h('button', { type: 'button', 'aria-pressed': (state.homeScope || 'all') === k, onclick: () => { state.homeScope = k; render(); } }, label)));

const homeEntry = () => (manyTeams() && (state.homeScope || 'all') === 'all') ? allHomeView() : homeView();

// Times as minutes from midnight, or null when the schedule has none.
const spanOf = (from, to, fallback) => from === null ? null : [from, to ?? from + fallback];
const overlaps = (a, b) => a && b && a[0] < b[1] && b[0] < a[1];

async function allHomeView() {
  const mine = myTeams(), ids = mine.map(t => t.id);
  const today = todayIso(), now = minutesNow();
  const recent = isoDay(dayNum(today) - 3);
  const [sessions, games, rules, fb, items] = await Promise.all([
    q(db.from('planned_sessions').select('*').in('team_id', ids).gte('session_on', recent).order('session_on')),
    q(db.from('games').select('*').in('team_id', ids).order('played_on')),
    q(db.from('schedule_rules').select('*').in('team_id', ids)),
    q(db.from('feedback').select('*').in('team_id', ids)),
    q(db.from('session_activities').select('*,activities(name)').in('team_id', ids))]);
  const name = id => mine.find(t => t.id === id)?.name || 'Team';
  const headOf = id => mine.find(t => t.id === id)?.role === 'head';
  const rule = s => rules.find(r => r.team_id === s.team_id && r.season_id === s.season_id && r.kind === 'practice'
    && r.weekday === new Date(s.session_on + 'T12:00').getDay() && (!r.effective_from || r.effective_from <= s.session_on) && (!r.effective_to || r.effective_to >= s.session_on));
  const startOf = s => rule(s)?.start_time;
  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const live = games.filter(g => !g.cancelled);
  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const vs = g => (g.opponent ? 'vs ' + g.opponent : 'Game');

  state.head = { title: 'Home', sub: new Date(today + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) };

  // One list of everything dated, across teams.
  const events = [
    ...sessions.filter(s => s.session_on >= today).map(s => ({ kind: 'practice', row: s, team: s.team_id, on: s.session_on,
      at: minutesAt(startOf(s)), span: spanOf(minutesAt(startOf(s)), minutesAt(rule(s)?.end_time), 90),
      title: s.title || BLOCKS[s.block], more: [s.title && BLOCKS[s.block], s.block !== 'flex' && LEVELS[s.level], !s.published_at && 'Draft'].filter(Boolean).join(' · ') })),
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

  const tag = e => [dayName(e.on), e.at !== null && clock(String(Math.floor(e.at / 60)).padStart(2, '0') + ':' + String(e.at % 60).padStart(2, '0')), e.kind === 'game' ? 'Game' : 'Practice'].filter(Boolean).join(' · ');
  const teamLine = id => h('div', { class: 'teamline' }, h('span', { class: 'dot ttbg' + teamTone(id), 'aria-hidden': 'true' }), name(id));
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

  // One compact row per team: how the last five went and when the next game is.
  const result = g => g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D';
  const glance = h('div', { class: 'card glance-all' }, mine.map(t => {
    const mineGames = live.filter(g => g.team_id === t.id);
    const last = mineGames.filter(scored).slice(-5);
    const next = mineGames.find(g => !scored(g) && g.played_on >= today && (g.played_on > today || !g.kickoff || g.kickoff.slice(0, 5) > nowIso));
    return h('div', { class: 'gteam ' + stripe(t.id) }, teamLine(t.id),
      h('div', { class: 'grow' },
        h('div', { class: 'pair' }, last.length ? last.map(g => h('a', { class: 'result ' + result(g), href: hrefOf('game', g.id),
          title: vs(g) + ' · ' + shortDate(g.played_on), 'aria-label': result(g) + ' ' + vs(g) + ' ' + shortDate(g.played_on) }, result(g))) : h('span', { class: 'muted' }, '0 games scored')),
        h('div', { class: 'muted' }, next ? 'Next: ' + [dayName(next.played_on), vs(next), next.kickoff && clock(next.kickoff)].filter(Boolean).join(' · ') : 'No game scheduled')));
  }));

  return h('div', { class: 'home' }, h('div', { class: 'col' },
    scopeSwitch(), todayCards,
    !todayCards.length && h('div', { class: 'card muted' }, 'Nothing today on any of your teams.'),
    glance, attention,
    h('div', { class: 'label' }, 'Coming up'),
    h('div', { class: 'week-cards' }, coming.length ? coming : h('div', { class: 'card muted' }, 'Nothing scheduled.'))));
}
