'use strict';
// Games: the next game first, a missing score before that, then what's coming and what's been played as plain rows.
// A game opens on its own page: where and when, the keys, the pregame routine. After it, the score and your reflection.
// Reflect on the game works like a practice: taps first, then a line or two. The staff's answers show once yours are in.

const GAME_VENUES = { home: 'Home', away: 'Away', neutral: 'Neutral' };
const GAME_TYPES = { league: 'League', friendly: 'Friendly', state_cup: 'State Cup', tournament: 'Tournament', other: 'Other' };
const FOCUS_SHOWED = { yes: 'Yes', some: 'Some', no: 'No' };

const isScored = g => g.our_score !== null && g.our_score !== undefined;
const gameResult = g => g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D';
const scoreText = g => gameResult(g) + ' ' + g.our_score + ' to ' + g.their_score;
const hasPens = g => g.pens_us !== null && g.pens_us !== undefined;
const pensText = g => hasPens(g) && (g.pens_us > g.pens_them ? 'Won ' : 'Lost ') + g.pens_us + ' to ' + g.pens_them + ' on penalties';
const minsNow = () => new Date().getHours() * 60 + new Date().getMinutes();
const isKickedOff = g => g.played_on < todayIso() || (g.played_on === todayIso() && !!g.kickoff && minutesAt(g.kickoff) <= minsNow());
// Two hours after kickoff it's time to ask how it went. Home uses the same rule.
const isOver = g => g.played_on < todayIso() || (g.played_on === todayIso() && !!g.kickoff && minutesAt(g.kickoff) + 120 <= minsNow());
const gameName = g => g.opponent ? 'vs ' + g.opponent : g.milestone ? milestoneName(g) : GAME_TYPES[g.game_type] || 'Game';
const gameKeys = g => (g.keys || []).filter(Boolean);
const gameDay = (d, opts) => new Date(d + 'T12:00').toLocaleDateString(undefined, opts);
function gameNear(d) {
  const n = dayNum(d) - dayNum(todayIso());
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : Math.abs(n) < 7 ? gameDay(d, { weekday: 'long' }) : gameDay(d, { weekday: 'short', month: 'short', day: 'numeric' });
}
// Opens a game: its page, or straight to your reflection.
function openGame(id, mode) {
  if (mode) state.gameMode[id] = mode; else delete state.gameMode[id];
  if (location.hash === hrefOf('game', id)) { window.scrollTo(0, 0); return render(); }
  location.hash = hrefOf('game', id);
}

// ---- Forms ----
const gameFields = (g = {}) => [
  field('Date', { name: 'on', type: 'date', required: true, value: g.played_on || '' }),
  pick('Home or away', 'venue', [['', 'Not set'], ...Object.entries(GAME_VENUES)], g.venue || ''),
  pick('Type', 'game_type', [['', 'Not set'], ...Object.entries(GAME_TYPES)], g.game_type || ''),
  field('Opponent', { name: 'opponent', value: g.opponent || '' }),
  field('Kickoff', { name: 'kickoff', type: 'time', value: g.kickoff?.slice(0, 5) || '' }),
  field('Location', { name: 'location', value: g.location || '' })];
const gameRecord = v => ({ played_on: v.on, game_type: v.game_type || null, venue: v.venue || null, opponent: v.opponent.trim() || null,
  kickoff: v.kickoff || null, location: v.location.trim() || null });

// Penalties: only for a cup or tournament game that ended level.
function pensFields(g) {
  if (g.game_type !== 'state_cup' && g.game_type !== 'tournament') return null;
  const asked = h('label', { class: 'check wide' }, h('input', { type: 'checkbox', name: 'pens', checked: hasPens(g) }), 'It went to penalties');
  const kicks = h('div', { class: 'pair' },
    field('Our penalties', { name: 'pus', type: 'number', min: 0, max: 99, inputMode: 'numeric', value: g.pens_us ?? '' }),
    field('Their penalties', { name: 'pthem', type: 'number', min: 0, max: 99, inputMode: 'numeric', value: g.pens_them ?? '' }));
  const wrap = h('div', { class: 'pens wide', hidden: true }, h('strong', {}, 'Level. Did this go to penalties?'), asked, kicks);
  wrap.sync = form => {
    const level = form.elements.us.value !== '' && form.elements.us.value === form.elements.them.value;
    wrap.hidden = !level;
    kicks.hidden = !form.elements.pens.checked;
    for (const i of [form.elements.pus, form.elements.pthem]) { i.disabled = !level || !form.elements.pens.checked; i.required = !i.disabled; }
  };
  return wrap;
}
// Saving a first score goes straight on to your reflection.
function scoreForm(g, onCancel) {
  const first = !isScored(g), pens = pensFields(g);
  const form = h('form', { class: 'g-score', onsubmit: onSubmit(async v => {
      if (v.pus !== undefined && v.pus === v.pthem) throw new Error('A shootout needs a winner. Check the penalty score.');
      await q(db.from('games').update({ our_score: Number(v.us), their_score: Number(v.them), summary: v.summary.trim() || null,
        pens_us: v.pus === undefined ? null : Number(v.pus), pens_them: v.pthem === undefined ? null : Number(v.pthem) }).eq('id', g.id));
      if (first) { state.gameMode[g.id] = 'reflect'; if (location.hash !== hrefOf('game', g.id)) location.hash = hrefOf('game', g.id); window.scrollTo(0, 0); }
    }, 'Score saved.') },
    h('div', { class: 'g-nums' },
      field('Us', { name: 'us', type: 'number', min: 0, max: 99, required: true, inputMode: 'numeric', value: g.our_score ?? '' }),
      field('Them', { name: 'them', type: 'number', min: 0, max: 99, required: true, inputMode: 'numeric', value: g.their_score ?? '' })),
    pens,
    field('Quick summary (optional)', { name: 'summary', maxLength: 280, value: g.summary || '' }),
    h('div', { class: 'now-go' }, h('button', { class: 'primary' }, 'Save score'),
      onCancel ? h('button', { type: 'button', class: 'link', onclick: onCancel }, 'Cancel')
        : first && h('button', { type: 'button', class: 'link', onclick: () => {
          if (confirm('Mark this game as not played?')) act(() => q(db.from('games').update({ cancelled: true }).eq('id', g.id)));
        } }, 'It wasn’t played')));
  if (pens) { form.addEventListener('input', () => pens.sync(form)); pens.sync(form); }
  return form;
}

// ---- The Games screen ----
const gameRow = (g, detail, end) => h('a', { class: 'g-row', href: hrefOf('game', g.id), onclick: () => { delete state.gameMode[g.id]; } },
  h('span', { class: 'g-date' }, detail ? [gameDay(g.played_on, { weekday: 'short' }), h('br')] : null, gameDay(g.played_on, { month: 'short', day: 'numeric' })),
  h('span', { class: 'grow' }, h('strong', {}, g.milestone && h('span', { class: 'g-star', 'aria-hidden': 'true' }, '★ '), gameName(g)), detail && h('span', { class: 'muted block' }, detail)),
  end && h('span', { class: 'g-end' }, end));
const gameKeyList = keys => h('ol', { class: 'now-keys' }, keys.map(k => h('li', {}, k)));

async function gamesView(only, mode) {
  if (mode === 'pregame') {
    const [pregame, library] = await Promise.all([loadPregame(state.teamId), isHead() ? libraryRows() : []]);
    return [h('h1', {}, 'Pregame routine'),
      hint('What the team does before every game. Change it for one game from that game’s page.'),
      isHead() || teamRoutine(pregame).length > 0 ? pregameCard(pregame, null, library) : emptyNote('No pregame routine yet. Your head coach sets it here.')];
  }
  const [seasons, games] = await Promise.all([
    q(db.from('seasons').select('id,name').eq('team_id', state.teamId).order('starts_on', { ascending: false })),
    q(db.from('games').select('*').eq('team_id', state.teamId).order('played_on'))]);
  const canAdd = isHead() && seasons.length > 0;
  state.head = { title: 'Games', action: canAdd && !state.addGame && h('button', { type: 'button', class: 'backlink', onclick: () => { state.addGame = true; window.scrollTo(0, 0); render(); } }, 'Add a game') };
  const addForm = canAdd && state.addGame && h('section', { class: 'card now-card g-add' }, h('h2', { class: 'first' }, 'Add a game'), h('p', { class: 'muted' }, 'Only the date is required.'),
    h('form', { class: 'add', onsubmit: onSubmit(async v => {
        await q(db.from('games').insert({ season_id: v.season || seasons[0].id, team_id: state.teamId, ...gameRecord(v) }));
        state.addGame = false;
      }, 'Game added.') },
      seasons.length > 1 && pick('Season', 'season', seasons.map(x => [x.id, x.name])), gameFields(),
      h('div', { class: 'now-go wide' }, h('button', { class: 'primary' }, 'Add game'), h('button', { type: 'button', class: 'link', onclick: () => { state.addGame = false; render(); } }, 'Cancel'))));

  const live = games.filter(g => !g.cancelled);
  const unscored = live.filter(g => !isScored(g) && isOver(g)).reverse();
  const ahead = live.filter(g => !isScored(g) && !isOver(g)).sort((a, b) => (a.played_on + (a.kickoff || '')).localeCompare(b.played_on + (b.kickoff || '')));
  const past = games.filter(g => g.cancelled || isScored(g) || (!isHead() && unscored.includes(g))).reverse();
  const lastFive = live.filter(isScored).slice(-5);
  // A missing score leads for three days, as long as Home asks for a reflection, or when nothing is coming up. After that it waits in a row.
  const fresh = unscored[0] && (dayNum(todayIso()) - dayNum(unscored[0].played_on) <= 3 || !ahead.length);
  const ask = isHead() && fresh && unscored[0], next = !ask && ahead[0], later = next ? ahead.slice(1) : ahead;
  const meta = g => [GAME_TYPES[g.game_type], GAME_VENUES[g.venue], g.kickoff && clock(g.kickoff)].filter(Boolean).join(' · ') || 'Details not set yet';

  const lead = ask ? h('section', { class: 'card now-card', 'aria-label': 'Score needed' },
      h('div', { class: 'now-when' }, gameNear(ask.played_on) + (/^\w+$/.test(gameNear(ask.played_on)) ? '’s game' : '')),
      h('h2', {}, 'How did it go' + (ask.opponent ? ' against ' + ask.opponent : '') + '?'), scoreForm(ask))
    : next ? h('section', { class: 'card now-card', 'aria-label': 'Next game' },
      h('div', { class: 'now-when' }, [[gameNear(next.played_on), next.kickoff && clock(next.kickoff)].filter(Boolean).join(', '), next.location].filter(Boolean).join(' · ')),
      h('h2', {}, next.milestone && h('span', { class: 'g-star', 'aria-hidden': 'true' }, '★ '), gameName(next)),
      h('p', { class: 'now-state' }, [GAME_TYPES[next.game_type], GAME_VENUES[next.venue]].filter(Boolean).join(' · ') || (isHead() ? 'Home or away not set' : '')),
      gameKeys(next).length > 0 ? [h('div', { class: 'muted g-label' }, 'Keys to the game'), gameKeyList(gameKeys(next))]
        : h('p', { class: 'muted' }, isHead() ? 'No keys yet. Pick up to three for the players.' : 'No keys set yet.'),
      h('div', { class: 'now-go' }, h('button', { type: 'button', class: 'primary', onclick: () => openGame(next.id) }, gameKeys(next).length || !isHead() ? 'Open the game' : 'Set the keys')))
    : !addForm && h('section', { class: 'card now-card', 'aria-label': 'Next game' }, h('h2', { class: 'first' }, 'No games coming up'),
      h('p', { class: 'muted' }, !seasons.length ? 'Set up a season first, then add games.' : canAdd ? 'Add your next one and it leads this page.' : 'Your head coach adds them here.'),
      canAdd && h('div', { class: 'now-go' }, h('button', { type: 'button', class: 'primary', onclick: () => { state.addGame = true; render(); } }, 'Add a game')));

  const others = isHead() ? unscored.filter(g => g !== ask) : [];
  const FEW = 5; // on a phone; an iPad or Mac has room for every game
  const played = past.length > 0 && h('section', { class: 'side-part g-list g-played' + (state.gamesAll ? ' all' : '') },
    h('div', { class: 'g-head' }, h('h2', {}, 'Played'), lastFive.length > 1 && h('span', { class: 'muted' }, 'Last ' + lastFive.length + ': ', h('strong', { class: 'g-form' }, lastFive.map(gameResult).join('')))),
    past.map(g => gameRow(g, null, g.cancelled ? 'Not played' : isScored(g) ? scoreText(g) : 'No score yet')),
    past.length > FEW && !state.gamesAll && h('button', { type: 'button', class: 'link on-phone', onclick: e => { state.gamesAll = true; e.target.parentElement.classList.add('all'); e.target.remove(); } }, 'See all ' + past.length));
  return h('div', { class: 'home games' }, h('div', { class: 'home-cols' },
    h('div', { class: 'g-main' }, addForm, lead,
      others.length > 0 && h('section', { class: 'side-part g-list' }, h('h2', {}, ask ? 'Also needs a score' : 'Needs a score'), others.map(g => gameRow(g, meta(g)))),
      later.length > 0 && h('section', { class: 'side-part g-list' }, h('h2', {}, 'Coming up'), later.map(g => gameRow(g, g.milestone ? 'Building toward this' : meta(g))))),
    h('aside', { class: 'home-side' }, played || h('section', { class: 'side-part g-list' }, h('h2', {}, 'Played'), emptyNote('Played games show here with their scores.')))));
}

// ---- One game ----
async function gamePage(g) {
  const mineTeam = onTeam(), after = !g.cancelled && (isScored(g) || isKickedOff(g));
  const [notes, videos, pregame, library, journal, weeks, coming, allGames, names, ahead, gamePlan] = await Promise.all([
    q(db.from('game_notes').select('*').eq('game_id', g.id).order('created_at')),
    q(db.from('game_videos').select('*,profiles(display_name)').eq('game_id', g.id).order('created_at')),
    loadPregame(g.team_id), isHead() ? libraryRows() : [],
    // Your private "Next time I'll" on this game. The database only ever returns yours.
    q(db.from('journal_entries').select('*').eq('game_id', g.id)).catch(() => []),
    q(db.from('week_focus').select('*').eq('season_id', g.season_id)).catch(() => []),
    q(db.from('planned_sessions').select('id,session_on,cancelled').eq('team_id', g.team_id).gt('session_on', g.played_on).order('session_on')).catch(() => []),
    q(db.from('games').select('id,played_on,cancelled').eq('team_id', g.team_id)).catch(() => []),
    coachNames(g.team_id), loadNextWeek(g).catch(() => null), loadGamePlan(g)]); // what's next is extra: never worth blocking the game
  const mine = notes.find(n => n.author_id === state.user.id), secret = journal.find(e => e.game_id === g.id);
  const focus = weeks.find(w => w.week_of === mondayOf(g.played_on))?.focus;
  // The practice this game's keys at Not yet and what needs work will show up for: the next one ahead, if no newer game comes first.
  const nextUp = coming.find(s => !s.cancelled && s.session_on > g.played_on && s.session_on >= todayIso() && gameBefore(allGames, s.session_on)?.id === g.id);
  const parts = { g, mine, secret, focus, nextUp, names, others: notes.filter(n => n.author_id !== state.user.id) };
  const pastPlan = mineTeam && after && gamePlan.ready && gamePlanCard(g, gamePlan, names, false);
  const more = mineTeam && after && h('section', { class: 'side-part g-list g-more' }, h('h2', {}, state.gameMode[g.id] === 'reflect' ? 'If you have more' : 'Players and video'),
    // Teams with Game reports on open it right here, on the way through Reflect. On the game's own page it's already open.
    state.gameMode[g.id] === 'reflect' && featureOn('game_reports') && fold('report-' + g.id, {}, ['Full game report', h('span', { class: 'muted block' }, 'Formation, key moments, set pieces, counts')], gameReportCard(g, gamePlan.ready)),
    pastPlan && fold('plan-' + g.id, {}, ['Game plan', h('span', { class: 'muted block' }, gamePlan.comments.length ? gamePlan.comments.length + (gamePlan.comments.length === 1 ? ' comment' : ' comments') : 'What you set out to do')], pastPlan),
    fold('gp-' + g.id, {}, ['Notes on a player', h('span', { class: 'muted block' }, 'Goes on their player page')], playerNotesCard({ key: 'g' + g.id, gameId: g.id, date: g.played_on })),
    fold('film-' + g.id, {}, ['Game video', h('span', { class: 'muted block' }, videos.length ? 'Added' : 'Veo, Hudl or YouTube link')], gameVideo(g, videos)));

  const drafted = state.gameDrafts?.[g.id]?.ratings || mine?.key_ratings;
  const panel = ahead && nextWeekPanel(g, ahead, drafted);
  if (state.gameMode[g.id] === 'reflect' && mineTeam && after) {
    if (panel) parts.onRate = panel.draw;
    state.head = { title: 'Reflect on the game', sub: gameName(g) + ' · ' + gameNear(g.played_on), action: h('button', { type: 'button', class: 'backlink', onclick: () => openGame(g.id) }, 'Later') };
    const r = reflectForm(parts);
    // Your reflection is one column, Save last. With room beside it (iPad on its side, Mac), what's next answers as you tap.
    const form = h('div', { class: 'g-main g-one' }, r.shared, r.own, more, r.save);
    return h('div', { class: 'home games' }, panel ? h('div', { class: 'g-two' }, form, h('aside', { class: 'nw-beside' }, panel.el)) : form);
  }

  state.head = { title: gameName(g), sub: gameDay(g.played_on, { weekday: 'long', month: 'long', day: 'numeric' }), action: backButton() };
  const away = dayNum(g.played_on) - dayNum(todayIso());
  // Where and when, with Edit swapping the form in.
  const facts = h('dl', { class: 'now-facts g-facts' }, [['Kickoff', g.kickoff ? clock(g.kickoff) : 'Not set'], ['Field', g.location || 'Not set'],
    ['Type', [GAME_TYPES[g.game_type], GAME_VENUES[g.venue]?.toLowerCase()].filter(Boolean).join(', ') || 'Not set']].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
  const edit = isHead() && h('button', { type: 'button', class: 'link', onclick: () => { edit.hidden = true; facts.replaceWith(h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('games').update(gameRecord(v)).eq('id', g.id)), 'Saved.') },
    gameFields(g), h('div', { class: 'now-go wide' }, h('button', { class: 'primary' }, 'Save'), h('button', { type: 'button', class: 'link', onclick: () => render() }, 'Cancel'),
      h('button', { type: 'button', class: 'link danger', onclick: () => {
        if (confirm('Remove the game on ' + fmt(g.played_on) + '? Its notes go too.')) act(async () => { await q(db.from('games').delete().eq('id', g.id)); closeDetail(); state.tab = 'games'; }, 'Game removed.');
      } }, 'Remove game')))); } }, 'Edit');
  const star = isHead() && !g.cancelled && !after && h('button', { type: 'button', class: 'link g-build', 'aria-pressed': String(!!g.milestone),
    onclick: () => keepPlace(() => q(db.from('games').update({ milestone: !g.milestone }).eq('id', g.id)), g.milestone ? 'No longer building toward this game.' : 'Building toward this game. It shows on Home and the season map.') },
    g.milestone ? '★ Building toward this. Tap to stop' : '☆ Build toward this game');
  const label = g.cancelled ? 'Not played' : after ? (isScored(g) ? 'Played' : 'Under way or done') : away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : 'In ' + away + ' days';
  const details = [h('div', { class: 'g-head' }, h('span', { class: 'now-when' }, label), edit), facts,
    g.cancelled && isHead() && h('button', { type: 'button', class: 'link', onclick: () => act(() => q(db.from('games').update({ cancelled: false }).eq('id', g.id))) }, 'It was played after all')];

  if (!after) return h('div', { class: 'home games' }, h('div', { class: 'home-cols' },
    h('div', { class: 'g-main' }, h('section', { class: 'card now-card', 'aria-label': 'The game' }, details, !g.cancelled && keysPart(g),
      focus && !g.cancelled && h('div', { class: 'now-note g-focus' }, h('span', { class: 'muted block' }, 'This week’s focus'), h('span', { class: 'quote' }, focus)), star), mineTeam && !g.cancelled && (gamePlan.ready ? gamePlanCard(g, gamePlan, names, true) : gameReportCard(g))),
    h('aside', { class: 'home-side' }, !g.cancelled && pregameCard(pregame, g, library),
      mineTeam && !g.cancelled && h('section', { class: 'side-part g-list' }, h('h2', {}, 'After the game'), h('p', { class: 'muted g-line' }, 'Score, reflection and video open here at kickoff.')))));

  // It has kicked off: the score, then what you thought, then the staff.
  const score = isScored(g) ? (() => {
    const line = h('div', { class: 'g-head' }, h('h2', { class: 'first' }, scoreText(g)), isHead() && h('button', { type: 'button', class: 'link', onclick: () => { const form = scoreForm(g, () => render()); line.replaceWith(form); form.elements.us.focus(); form.elements.us.select(); } }, 'Change score'));
    return [line, pensText(g) && h('p', {}, pensText(g)), g.summary && h('p', {}, g.summary)];
  })() : isHead() ? [h('h2', { class: 'first' }, 'How did it go' + (g.opponent ? ' against ' + g.opponent : '') + '?'), scoreForm(g)] : h('h2', { class: 'first' }, 'No score yet');
  const said = !!mine || !!secret;
  const theGame = h('section', { class: 'side-part g-list g-when' }, h('div', { class: 'g-head' }, h('h2', {}, 'The game'), edit), facts, gameKeys(g).length > 0 && !said && [h('div', { class: 'muted g-label' }, 'Keys to the game'), gameKeyList(gameKeys(g))]);
  const nextPart = panel && (bigScreen.matches ? panel.el : h('section', { class: 'side-part g-list g-more nw-fold' }, fold('next-' + g.id, {}, ['What’s next', h('span', { class: 'muted block' }, 'Take it into your next practice')], panel.el)));
  return h('div', { class: 'home games' }, h('div', { class: panel ? 'g-two' : 'home-cols' },
    h('div', { class: 'g-main' }, h('section', { class: 'card now-card', 'aria-label': 'The score' }, score,
        mineTeam && !said && (isScored(g) || !isHead() ? h('div', { class: 'now-go' }, h('button', { type: 'button', class: 'primary', onclick: () => openGame(g.id, 'reflect') }, 'Reflect on the game'))
          : h('button', { type: 'button', class: 'link', onclick: () => openGame(g.id, 'reflect') }, 'Reflect first, score later'))),
      mineTeam && said && myReflection(parts), mineTeam && staffReflections(parts), mineTeam && gameReportCard(g, gamePlan.ready), panel && bigScreen.matches && more),
    h('aside', { class: 'home-side' }, nextPart, !(panel && bigScreen.matches) && more, theGame)));
}

// The keys, read first; the head coach's Change swaps in the boxes. With none set yet, the boxes are already open.
function keysPart(g) {
  const keys = gameKeys(g), box = h('div', { class: 'g-keys' });
  const form = () => {
    const inputs = [0, 1, 2].map(n => h('input', { maxLength: 80, value: keys[n] || '', 'aria-label': 'Key ' + (n + 1),
      placeholder: ['Win the second ball', 'Play forward when we can', 'Talk on defense'][n] }));
    return [h('h2', {}, 'Keys to the game'), h('p', { class: 'muted' }, 'Up to three things to work on. Coaches see them before the game and rate them after.'),
      h('form', { class: 'g-keyform', onsubmit: onSubmit(() => {
          const list = inputs.map(i => i.value.trim()).filter(Boolean);
          return q(db.from('games').update({ keys: list.length ? list : null }).eq('id', g.id));
        }, 'Keys saved.') }, inputs, h('div', { class: 'now-go' }, h('button', { class: 'primary' }, 'Save keys'), keys.length > 0 && h('button', { type: 'button', class: 'link', onclick: () => render() }, 'Cancel')))];
  };
  if (isHead() && !keys.length) box.append(...form());
  else box.append(h('div', { class: 'g-head' }, h('h2', {}, 'Keys to the game'), isHead() ? h('button', { type: 'button', class: 'link', onclick: () => box.replaceChildren(...form()) }, 'Change') : ''),
    keys.length ? gameKeyList(keys) : h('p', { class: 'muted' }, 'Your head coach hasn’t set any yet.'));
  return box;
}

// One video per game for now: remove it to add a different one.
function gameVideo(g, videos) {
  const url = draftBox('video-' + g.id, 'input', { maxLength: 500, inputMode: 'url', autocapitalize: 'none', placeholder: 'Veo, Hudl or YouTube link', 'aria-label': 'Video link' });
  return h('div', { class: 'g-video' }, videos.map(v => h('div', {}, linkBlock(v.url), h('div', { class: 'muted' }, 'Added by ' + (v.profiles?.display_name || 'Coach')),
      (v.added_by === state.user.id || isHead()) && removeBtn('this video link', () => q(db.from('game_videos').delete().eq('id', v.id))))),
    videos.length === 0 && h('form', { onsubmit: e => {
        e.preventDefault();
        keepPlace(async () => {
          const link = webLink(url.value);
          if (!link) throw new Error('Paste a video link first.');
          await q(db.from('game_videos').insert({ game_id: g.id, team_id: g.team_id, url: link }));
          state.drafts.delete('video-' + g.id);
        }, 'Video link added.');
      } }, url, h('button', { class: 'secondary' }, 'Add video')),
    h('p', { class: 'muted' }, 'Coaches on this team can see it. The video site may ask them to sign in.'));
}

// ---- Reflect on the game ----
const keyRatingsOf = (g, n) => gameKeys(g).map((_, i) => n?.key_ratings?.[i] || '');
// Done means every tap is answered. Writing is always extra.
const reflectionDone = (g, n) => !!n?.focus_showed && keyRatingsOf(g, n).every(Boolean);
const gamePeekKey = g => 'peek:' + state.user.id + ':game:' + g.id;
const gamePeeked = g => { try { return localStorage.getItem(gamePeekKey(g)) === '1'; } catch { return !!state.peeks?.has(gamePeekKey(g)); } };

function reflectForm({ g, mine, secret, focus, nextUp, onRate }) {
  const drafts = (state.gameDrafts ||= {}), key = 'game-' + g.id;
  const v = drafts[g.id] || { ratings: keyRatingsOf(g, mine), focus: mine?.focus_showed || null, went: mine?.went_well || '', needs: mine?.needs_work || '', also: mine?.note || '', next: secret?.body || '' };
  const locked = gamePeeked(g);
  const problem = h('p', { class: 'msg error', role: 'alert', hidden: true });
  // Everything saves as you go. Saves run one at a time, each against what is stored by then, so quick taps never
  // overwrite each other. What isn't saved yet stays here if the screen redraws.
  const run = what => { drafts[g.id] = v; const at = (v.at = (v.at || 0) + 1);
    return queueSave(key, async () => {
      try { await what(); if (v.at === at) delete drafts[g.id]; v.failed = false; problem.hidden = true; }
      catch (e) { v.failed = true; const said = sayProblem(e); problem.textContent = (said.code ? '' : 'That didn’t save. ') + said.text + ' Your answers are still here; try Save again.'; problem.hidden = false; }
    }); };
  const saveShared = () => run(async () => {
    const row = (await q(db.from('game_notes').select('*').eq('game_id', g.id).eq('author_id', state.user.id).order('created_at')))[0];
    const next = { went_well: v.went.trim() || null, needs_work: v.needs.trim() || null, note: v.also.trim() || null, focus_showed: v.focus, key_ratings: v.ratings.some(Boolean) ? [...v.ratings] : null };
    if (!Object.values(next).some(Boolean)) { if (row) await q(db.from('game_notes').delete().eq('id', row.id)); return; }
    // The table wants a word or the focus answer on every row. Key ratings alone count too, so they go in with an empty note.
    if (!next.went_well && !next.needs_work && !next.note && !next.focus_showed) next.note = '';
    await q(row ? db.from('game_notes').update(next).eq('id', row.id) : db.from('game_notes').insert({ ...next, game_id: g.id, team_id: g.team_id }));
    tried('game');
  });
  const saveOwn = () => run(async () => {
    const row = (await q(db.from('journal_entries').select('*').eq('game_id', g.id))).find(e => e.game_id === g.id), body = v.next.trim();
    if (body) await q(row ? db.from('journal_entries').update({ body }).eq('id', row.id) : db.from('journal_entries').insert({ body, team_id: g.team_id, game_id: g.id, written_on: g.played_on }));
    else if (row) await q(db.from('journal_entries').delete().eq('id', row.id));
  });
  const taps = (label, options, get, set, before) => { const off = locked && !get();
    return h('div', { class: 'g-tap' }, before && h('div', { class: 'muted' }, before), h('strong', {}, label),
      h('div', { class: 'g-seg', role: 'group', 'aria-label': label }, Object.entries(options).map(([k, text]) => h('button', { type: 'button', disabled: off, 'aria-pressed': String(get() === k), onclick: e => {
        set(get() === k ? null : k); markTap(e.currentTarget, !!get()); saveShared();
      } }, text)))); };
  const area = (label, name, max, save) => { let last = v[name];
    const box = h('textarea', { rows: 2, maxLength: max, value: v[name], oninput: () => { v[name] = box.value; drafts[g.id] = v; grow(); }, onblur: () => { if (v[name] !== last) { last = v[name]; save(); } } });
    // The box grows with what you write, so nothing scrolls out of sight.
    const grow = () => { box.style.height = 'auto'; if (box.scrollHeight) box.style.height = box.scrollHeight + 2 + 'px'; };
    requestAnimationFrame(() => requestAnimationFrame(grow));
    return h('label', { class: 'g-area' }, label, box); };
  const keys = gameKeys(g);
  const shared = h('section', { class: 'card now-card g-reflect', 'aria-label': 'Reflection' },
    isScored(g) && h('div', { class: 'g-head' }, h('h2', { class: 'first' }, scoreText(g)), isHead() && h('button', { type: 'button', class: 'link', onclick: () => openGame(g.id) }, 'Change score')),
    keys.length > 0 && h('h2', { class: 'g-ask' }, 'Did the keys show up?'),
    keys.map((k, i) => taps(k, KEY_RATINGS, () => v.ratings[i] || null, x => { v.ratings[i] = x || ''; onRate?.([...v.ratings]); })),
    taps(focus || 'Did our focus show up?', FOCUS_SHOWED, () => v.focus, x => { v.focus = x; }, focus && 'Did this week’s focus show up?'),
    locked && !reflectionDone(g, mine) && h('p', { class: 'muted' }, 'You read the staff’s answers first, so the taps you hadn’t answered are off for this game.'),
    h('div', { class: 'g-write' }, area('What went well', 'went', 2000, saveShared), area('What needs work', 'needs', 2000, saveShared)),
    mine?.note && area('Anything else', 'also', 2000, saveShared), // an older note keeps its box
    h('p', { class: 'muted' }, 'Your staff can read this once they finish their own. No medical info.' + (nextUp ? ' What needs work, and any key at Not yet, shows up when you plan ' + gameDay(nextUp.session_on, { weekday: 'long' }) + '’s practice.' : '')));
  const own = [h('section', { class: 'card now-card g-own', 'aria-label': 'Only for you' }, h('h2', { class: 'first' }, 'Only for you'),
      h('p', { class: 'muted' }, 'Only you see this. It stays in your coaching journal.'), area('Next time I’ll…', 'next', 1000, saveOwn))];
  const save = [problem, h('button', { type: 'button', class: 'primary g-save', onclick: async e => {
      const btn = e.currentTarget;
      if (!v.focus && !v.ratings.some(Boolean) && ![v.went, v.needs, v.also, v.next].some(t => t.trim()) && !mine && !secret) { problem.textContent = 'Tap an answer or write a line first.'; problem.hidden = false; return; }
      btn.disabled = true;
      saveShared(); await saveOwn();
      btn.disabled = false;
      if (v.failed) return;
      delete state.gameMode[g.id];
      state.flash = { text: 'Reflection saved.' };
      window.scrollTo(0, 0);
      render();
    } }, 'Save reflection')];
  return { shared, own, save };
}

const reflectionLines = (g, n) => [...keyRatingLines(g, n).map(x => [...x, true]), n.focus_showed && ['Focus showed up', FOCUS_SHOWED[n.focus_showed], true], n.went_well && ['Went well', n.went_well], n.needs_work && ['Needs work', n.needs_work], n.note && ['Also', n.note]]
  .filter(Boolean).map(([k, t, tap]) => h('div', { class: 'g-said' + (tap ? ' g-rate' : '') }, h('span', { class: 'muted' }, k), h('span', {}, t)));

function myReflection({ g, mine, secret }) {
  return h('section', { class: 'card now-card', 'aria-label': 'Your reflection' },
    h('div', { class: 'g-head' }, h('h2', { class: 'first' }, 'Your reflection'), h('button', { type: 'button', class: 'link', onclick: () => openGame(g.id, 'reflect') }, reflectionDone(g, mine) ? 'Change' : 'Finish it')),
    mine && h('div', {}, reflectionLines(g, mine)),
    secret && h('div', { class: 'now-note g-focus' }, h('span', { class: 'muted block' }, 'Next time I’ll · only you see this'), h('span', { class: 'quote' }, secret.body)));
}

// The staff's answers wait for yours, so nobody's leans on someone else's. "Show anyway" turns off what you hadn't answered.
function staffReflections({ g, mine, others, names }) {
  if (!others.length) return null;
  const n = others.length;
  if (!reflectionDone(g, mine) && !gamePeeked(g)) return h('p', { class: 'muted hidden-answers' }, n + (n === 1 ? ' coach has' : ' coaches have') + ' reflected on this game. You’ll see it when yours is finished. ',
    h('button', { type: 'button', class: 'link', onclick: () => {
      try { localStorage.setItem(gamePeekKey(g), '1'); } catch { (state.peeks ||= new Set()).add(gamePeekKey(g)); }
      keepPlace(async () => {});
    } }, 'Show anyway'));
  return h('section', { class: 'side-part g-list g-staff' }, h('h2', {}, 'From your staff'), others.map(o => h('div', { class: 'staff-row' }, avatar(o.author_id, names.get(o.author_id) || 'Coach'),
    h('div', { class: 'grow' }, h('strong', {}, names.get(o.author_id) || 'Coach'), reflectionLines(g, o),
      isHead() && removeBtn('these notes', () => q(db.from('game_notes').delete().eq('id', o.id)))))));
}
