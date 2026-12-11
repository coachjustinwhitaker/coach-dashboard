'use strict';
// Home: what needs you, what is coming up, how it has been going, what the other coaches said.

const goTo = tab => { state.tab = tab; state.flash = null; window.scrollTo(0, 0); render(); };
const linkTo = (text, tab) => h('button', { type: 'button', class: 'link', onclick: () => goTo(tab) }, text);

async function homeView() {
  const title = h('h1', {}, 'Home');
  const mineTeam = onTeam();
  const today = todayIso();
  const of = table => db.from(table).select('*').eq('team_id', state.teamId);
  const sessions = await q(of('planned_sessions').order('session_on'));
  const games = await q(of('games').order('played_on'));
  const items = await q(db.from('session_activities').select('*,activities(*)').eq('team_id', state.teamId).order('created_at'));
  const focus = await q(of('week_focus'));
  const rules = await q(of('schedule_rules'));
  const fb = await q(of('feedback'));
  const notes = mineTeam ? await q(of('game_notes')) : [];
  const posts = mineTeam ? await q(db.from('posts').select('*,activities(name),post_comments(*)').eq('team_id', state.teamId)
    .order('created_at', { ascending: false }).limit(20)) : [];
  const names = await coachNames();
  const who = id => names.get(id) || 'Coach';

  const now = new Date().toTimeString().slice(0, 5);
  // A practice or game today only counts as done once it has started.
  const startsAt = s => rules.find(r => r.season_id === s.season_id && r.kind === 'practice' && r.weekday === new Date(s.session_on + 'T12:00').getDay())?.start_time;
  const started = s => s.session_on < today || (s.session_on === today && (!startsAt(s) || startsAt(s).slice(0, 5) <= now));
  const kickedOff = g => g.played_on < today || (g.played_on === today && g.kickoff && g.kickoff.slice(0, 5) <= now);
  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const live = games.filter(g => !g.cancelled);
  const vs = g => (g.opponent ? 'vs ' + g.opponent : 'Game') + ' · ' + shortDate(g.played_on);
  const on = s => items.filter(i => i.session_id === s.id);

  // Needs you
  const unscored = isHead() ? live.filter(g => !scored(g) && kickedOff(g)) : [];
  const recent = mineTeam ? sessions.filter(s => started(s) && dayNum(s.session_on) >= dayNum(today) - 3).reverse() : [];
  const requests = isHead() ? items.filter(i => i.status === 'requested')
    .map(i => ({ item: i, session: sessions.find(s => s.id === i.session_id) }))
    .filter(r => r.session && r.session.session_on >= today)
    .sort((a, b) => a.session.session_on.localeCompare(b.session.session_on)) : [];
  const drafts = isHead() ? sessions.filter(s => !s.published_at && s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + 7) : [];

  const tapIn = s => {
    const answered = fb.some(f => f.session_id === s.id && !f.session_activity_id && f.author_id === state.user.id);
    return fold('home-after-' + s.id, { class: 'need' },
      h('span', {}, h('strong', {}, 'How did ' + shortDate(s.session_on) + ' go?'), ' ', h('span', { class: 'muted' }, BLOCKS[s.block]),
        answered && h('span', { class: 'badge' }, 'Answered')),
      feedbackBlock(s, null, fb, names, false),
      on(s).filter(i => i.status === 'approved').map(i => h('div', { class: 'item' },
        h('strong', {}, i.activities?.name || 'Activity'), feedbackBlock(s, i, fb, names, i.activities?.team_id))));
  };
  const request = ({ item, session }) => h('div', { class: 'need' },
    fold('home-req-' + item.id, {}, h('span', {}, h('strong', {}, item.activities?.name || 'Activity'),
        h('span', { class: 'muted block' }, 'From ' + who(item.requested_by) + ' for ' + shortDate(session.session_on))),
      item.activities && activityBody(item.activities)),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => keepPlace(() => q(db.from('session_activities').update({ status: 'approved' }).eq('id', item.id))) }, 'Approve'),
      removeBtn(item.activities?.name || 'this request', () => q(db.from('session_activities').delete().eq('id', item.id)))));

  const needs = [
    unscored.map(g => h('div', { class: 'need row' }, h('div', { class: 'grow' }, h('strong', {}, 'No score yet'), h('div', { class: 'muted' }, vs(g))), linkTo('Add score', 'games'))),
    recent.map(tapIn),
    requests.map(request),
    drafts.length > 0 && h('div', { class: 'need row' }, h('div', { class: 'grow' },
      drafts.length + (drafts.length === 1 ? ' practice' : ' practices') + ' in the next 7 days still in draft'), linkTo('Open plan', 'plan'))].flat().filter(Boolean);

  // Coming up
  const next = sessions.find(s => s.session_on >= today);
  const nextGame = live.find(g => !scored(g) && !kickedOff(g));
  const theme = focus.find(f => f.week_of === mondayOf(next?.session_on || today))?.focus;
  const plan = next ? on(next).filter(i => i.status === 'approved') : [];
  const practice = next && h('div', { class: 'upnext' },
    h('h3', {}, (next.session_on === today ? 'Practice today' : 'Next practice') + ', ' + shortDate(next.session_on)),
    h('div', { class: 'muted' }, [startsAt(next) && clock(startsAt(next)), BLOCKS[next.block], next.block !== 'flex' && LEVELS[next.level],
      !next.published_at && 'Draft'].filter(Boolean).join(' · ')),
    plan.map(i => {
      const yours = i.owner_id === state.user.id;
      return fold('home-item-' + i.id, { class: yours ? 'job yours' : 'job' },
        h('span', {}, h('strong', {}, i.activities?.name || 'Activity'), yours && h('span', { class: 'tag' }, 'Yours'),
          h('span', { class: 'muted block' }, [yours ? null : i.owner_id && who(i.owner_id),
            i.led_by && 'led by ' + (i.led_by === LED_CAPTAINS ? 'captains' : i.led_by)].filter(Boolean).join(', '))),
        i.activities && activityBody(i.activities));
    }),
    !plan.length && h('p', { class: 'muted' }, 'No activities picked yet.'));
  const game = nextGame && h('div', { class: 'upnext' }, h('h3', {}, 'Next game, ' + shortDate(nextGame.played_on)),
    h('div', {}, nextGame.opponent ? 'vs ' + nextGame.opponent : 'Opponent not set'),
    h('div', { class: 'muted' }, [nextGame.kickoff && clock(nextGame.kickoff), { home: 'Home', away: 'Away', neutral: 'Neutral' }[nextGame.venue], nextGame.location]
      .filter(Boolean).join(' · ')));

  // Last 5
  const result = g => g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D';
  const lastFive = live.filter(scored).slice(-5);

  // From your coaches: newest first, nothing older than 10 days, your own left out.
  const fresh = d => dayNum(d) >= dayNum(today) - 10;
  const heard = [];
  const say = (at, author, where, text, tab) => { if (text && author !== state.user.id && fresh(at.slice(0, 10))) heard.push({ at, author, where, text, tab }); };
  for (const p of posts) {
    say(p.created_at, p.author_id, 'posted', p.body || p.activities?.name || p.link, 'feed');
    for (const c of p.post_comments || []) say(c.created_at, c.author_id, 'replied', c.body, 'feed');
  }
  for (const f of fb) {
    const s = sessions.find(x => x.id === f.session_id);
    if (s) say(s.session_on, f.author_id, 'on ' + shortDate(s.session_on) + ' practice', f.comment || f.needs_work || f.went_well, 'plan');
  }
  for (const n of notes) {
    const g = games.find(x => x.id === n.game_id);
    if (g) say(g.played_on, n.author_id, 'on ' + (g.opponent ? 'the ' + g.opponent + ' game' : 'a game'), n.note || n.needs_work || n.went_well, 'games');
  }
  heard.sort((a, b) => b.at.localeCompare(a.at));

  if (!sessions.length && !games.length) return [title, h('div', { class: 'card' },
    h('p', {}, isHead() ? 'Start by setting up the season and the roster.' : 'No plan yet.'), isHead() && linkTo('Set up the season', 'season'))];

  return [title,
    mineTeam && h('div', { class: 'card' }, h('h2', {}, 'Needs you'), needs.length ? needs : h('p', { class: 'muted' }, 'Nothing waiting.')),
    h('div', { class: 'card' }, h('h2', {}, 'Coming up'), theme && h('p', {}, h('span', { class: 'muted' }, 'Theme: '), theme),
      practice, game, !practice && !game && h('p', { class: 'muted' }, 'Nothing scheduled.')),
    lastFive.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Last ' + lastFive.length),
      h('div', { class: 'pair' }, lastFive.map(g => h('span', { class: 'result ' + result(g), title: vs(g) }, result(g)))),
      [...lastFive].reverse().slice(0, 1).map(g => h('p', {}, 'Latest: ' + result(g) + ' ' + g.our_score + ' to ' + g.their_score + ' ' + vs(g))),
      linkTo('All games', 'games')),
    mineTeam && h('div', { class: 'card' }, h('h2', {}, 'From your coaches'),
      heard.slice(0, 5).map(m => h('button', { type: 'button', class: 'heard', onclick: () => goTo(m.tab) },
        h('span', {}, h('strong', {}, who(m.author)), ' ', h('span', { class: 'muted' }, m.where)), h('span', { class: 'quote' }, m.text))),
      !heard.length && h('p', { class: 'muted' }, 'Nothing new in the last 10 days.'))];
}
