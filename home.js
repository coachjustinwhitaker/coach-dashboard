'use strict';
// Home: what needs you, what is coming up, how it has been going, what the other coaches said.

const goTo = tab => { closeDetail(); state.tab = tab; state.flash = null; window.scrollTo(0, 0); render(); };
const linkTo = (text, tab) => h('button', { type: 'button', class: 'link', onclick: () => goTo(tab) }, text);

async function homeView() {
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

  const answered = s => fb.some(f => f.session_id === s.id && !f.session_activity_id && f.author_id === state.user.id);
  const prompt = s => h('a', { class: 'flag row', href: hrefOf('practice', s.id) },
    h('div', { class: 'grow' }, h('strong', {}, 'Reflect on ' + shortDate(s.session_on)), h('div', { class: 'muted' }, BLOCKS[s.block])),
    h('span', { 'aria-hidden': 'true' }, '›'));
  const request = ({ item, session }) => h('div', { class: 'ask' },
    h('div', { class: 'label' }, h('a', { class: 'open', href: hrefOf('practice', session.id) }, 'For ' + shortDate(session.session_on) + ' ›')),
    fold('home-req-' + item.id, {}, item.activities?.name || 'Activity', item.activities && activityBody(item.activities)),
    h('p', { class: 'muted' }, 'Requested by ' + who(item.requested_by)),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => keepPlace(() => q(db.from('session_activities').update({ status: 'approved' }).eq('id', item.id))) }, 'Approve'),
      h('button', { class: 'secondary', onclick: () => { if (confirm('Remove this request?')) keepPlace(() => q(db.from('session_activities').delete().eq('id', item.id))); } }, 'Remove')));

  const banners = [
    unscored.map(g => h('div', { class: 'flag row' }, h('div', { class: 'grow' }, h('strong', {}, 'No score yet'), h('div', { class: 'muted' }, vs(g))), h('a', { class: 'open', href: hrefOf('game', g.id) }, 'Add score ›'))),
    recent.filter(s => !answered(s)).map(prompt),
    drafts.length > 0 && h('div', { class: 'flag row' }, h('div', { class: 'grow' },
      drafts.length + (drafts.length === 1 ? ' practice' : ' practices') + ' in the next 7 days still in draft'), linkTo('Open plan', 'plan'))].flat().filter(Boolean);

  // This week, or the next week that has something in it.
  const nextDay = [...sessions.map(s => s.session_on), ...live.map(g => g.played_on)].filter(d => d >= today).sort()[0];
  const week = mondayOf(nextDay || today);
  const inWeek = d => mondayOf(d) === week;
  const theme = focus.find(f => f.week_of === week)?.focus;
  const practices = sessions.filter(s => inWeek(s.session_on) && s.session_on >= today);
  const weekGames = live.filter(g => inWeek(g.played_on) && g.played_on >= today);
  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const first = practices[0];

  const practiceCard = s => {
    const plan = on(s).filter(i => i.status === 'approved');
    return h('div', { class: s.session_on === today ? 'card day today tap' : 'card day tap', onclick: openOnTap('practice', s.id) },
      h('div', { class: 'label' }, [s.session_on === today ? 'Today' : dayName(s.session_on), startsAt(s) && clock(startsAt(s)), !s.published_at && 'Draft'].filter(Boolean).join(' · ')),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('practice', s.id) }, BLOCKS[s.block] + ' ›')),
      s.block !== 'flex' && h('div', { class: 'muted' }, LEVELS[s.level]),
      plan.map((i, n) => {
        const yours = i.owner_id === state.user.id;
        return fold('home-item-' + i.id, { class: yours ? 'job yours' : 'job' },
          h('span', {}, h('strong', {}, (n + 1) + '. ' + (i.activities?.name || 'Activity')),
            h('span', { class: 'muted block' }, [yours ? 'Yours' : i.owner_id && who(i.owner_id), i.activities?.minutes && i.activities.minutes + ' min',
              i.led_by && 'led by ' + (i.led_by === LED_CAPTAINS ? 'captains' : i.led_by)].filter(Boolean).join(' · '))),
          i.activities && activityBody(i.activities));
      }),
      !plan.length && h('p', { class: 'muted' }, 'No activities picked yet.'));
  };
  const gameCard = g => h('div', { class: g.played_on === today ? 'card day today tap' : 'card day tap', onclick: openOnTap('game', g.id) },
    h('div', { class: 'label' }, [g.played_on === today ? 'Today' : dayName(g.played_on), 'Game', g.kickoff && clock(g.kickoff)].filter(Boolean).join(' · ')),
    h('h3', {}, h('a', { class: 'open', href: hrefOf('game', g.id) }, (g.opponent ? 'vs ' + g.opponent : 'Opponent not set') + ' ›')),
    scored(g) && h('div', { class: 'big' }, result(g) + ' ' + g.our_score + ' to ' + g.their_score),
    h('div', { class: 'muted' }, [{ home: 'Home', away: 'Away', neutral: 'Neutral' }[g.venue], g.location].filter(Boolean).join(' · ')));
  const weekCards = [...practices.map(s => [s.session_on, practiceCard(s)]), ...weekGames.map(g => [g.played_on, gameCard(g)])]
    .sort((a, b) => a[0].localeCompare(b[0])).map(([, card]) => card);

  const result = g => g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D';
  const lastFive = live.filter(scored).slice(-5);
  const latest = lastFive[lastFive.length - 1];
  const nextGame = live.find(g => !scored(g) && !kickedOff(g));
  const trio = h('div', { class: 'trio' },
    h('div', { class: 'card' }, h('div', { class: 'label' }, 'Last ' + lastFive.length + ', newest on right'),
      h('div', { class: 'pair' }, lastFive.map(g => h('a', { class: 'result ' + result(g), href: hrefOf('game', g.id), title: vs(g), 'aria-label': result(g) + ' ' + vs(g) }, result(g)))),
      latest ? h('div', { class: 'muted' }, latest.our_score + ' to ' + latest.their_score + ' ' + vs(latest)) : h('div', { class: 'muted' }, '0 games scored.'),
      linkTo('All games', 'games')),
    h('div', { class: nextGame ? 'card tap' : 'card', onclick: nextGame && openOnTap('game', nextGame.id) }, h('div', { class: 'label' }, 'Next game'),
      nextGame ? [h('a', { class: 'open', href: hrefOf('game', nextGame.id) }, h('strong', {}, dayName(nextGame.played_on) + ' ›')), h('div', {}, nextGame.opponent ? 'vs ' + nextGame.opponent : 'Opponent not set'),
        h('div', { class: 'muted' }, [nextGame.kickoff && clock(nextGame.kickoff), { home: 'Home', away: 'Away', neutral: 'Neutral' }[nextGame.venue], nextGame.location].filter(Boolean).join(' · '))]
        : h('div', { class: 'muted' }, 'None scheduled.')),
    h('div', { class: 'card' }, h('div', { class: 'label' }, 'This week’s focus'),
      theme ? h('div', { class: 'big' }, theme) : h('div', { class: 'muted' }, 'No theme set.')));

  // From your coaches: newest first, nothing older than 10 days, your own left out.
  const fresh = d => dayNum(d) >= dayNum(today) - 10;
  const heard = [];
  const say = (at, author, where, text, tab, href) => { if (text && author !== state.user.id && fresh(at.slice(0, 10))) heard.push({ at, author, where, text, tab, href }); };
  for (const p of posts) {
    say(p.created_at, p.author_id, 'posted', p.body || p.activities?.name || p.link, 'feed');
    for (const c of p.post_comments || []) say(c.created_at, c.author_id, 'replied', c.body, 'feed');
  }
  for (const f of fb) {
    const s = sessions.find(x => x.id === f.session_id);
    if (s) say(s.session_on, f.author_id, 'on ' + shortDate(s.session_on) + ' practice', f.comment || f.needs_work || f.went_well, 'plan', hrefOf('practice', s.id));
  }
  for (const n of notes) {
    const g = games.find(x => x.id === n.game_id);
    if (g) say(g.played_on, n.author_id, 'on ' + (g.opponent ? 'the ' + g.opponent + ' game' : 'a game'), n.note || n.needs_work || n.went_well, 'games', hrefOf('game', g.id));
  }
  heard.sort((a, b) => b.at.localeCompare(a.at));

  state.head = { title: 'Week of ' + new Date(week + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    sub: first && [BLOCKS[first.block], first.block !== 'flex' && LEVELS[first.level], !first.published_at && 'Draft'].filter(Boolean).join(' · '),
    action: h('button', { type: 'button', class: 'secondary', onclick: () => goTo('plan') }, 'Open plan') };

  if (!sessions.length && !games.length) {
    state.head = { title: 'Home' };
    return [h('div', { class: 'card' }, h('p', {}, isHead() ? 'Start by setting up the season and the roster.' : 'No plan yet.'),
      isHead() && linkTo('Set up the season', 'season'))];
  }

  return h('div', { class: 'home' },
    h('div', { class: 'col' },
      banners.length > 0 && h('div', { class: 'banners' }, banners),
      h('div', { class: 'week-cards' }, weekCards.length ? weekCards : h('div', { class: 'card muted' }, 'Nothing scheduled.')),
      trio),
    mineTeam && h('aside', {},
      requests.length > 0 && h('div', { class: 'asks' }, h('h2', {}, 'Waiting on you'), requests.map(request)),
      h('div', { class: 'talk' }, h('h2', {}, 'From your coaches'),
        heard.slice(0, 5).map(m => h('button', { type: 'button', class: 'heard', onclick: () => { if (m.href) location.hash = m.href; else goTo(m.tab); } },
          h('span', {}, h('strong', {}, who(m.author)), ' ', h('span', { class: 'muted' }, m.where)), h('span', { class: 'quote' }, m.text))),
        !heard.length && h('p', { class: 'muted' }, 'Nothing new in the last 10 days.'))));
}
