'use strict';
// One practice or one game on its own screen. The address names it, so the Back button works
// and a coach can send the link to another coach.

const detailRoute = () => location.hash.match(/^#(practice|game)=([\w-]+)$/);
const hrefOf = (kind, id) => '#' + kind + '=' + id;

// Leave a practice or game for another screen. The practice stays in the history, so Back returns to it.
function closeDetail() {
  if (detailRoute()) history.pushState(null, '', location.pathname + location.search);
}

// A practice or game was opened. (Going back to one is in history.js.)
window.addEventListener('hashchange', () => {
  if (!state.user || history.state?.key) return;
  state.flash = null;
  window.scrollTo(0, 0);
  render();
});

const backButton = () => h('button', { type: 'button', class: 'backlink', onclick: () => {
  if (places.n > 0) history.back();
  else goTo('home'); // opened from a link: there is no screen before this one
} }, '‹ Back');

// Taps anywhere on a card open it, except on the things inside that do their own job.
const openOnTap = (kind, id) => e => {
  if (!e.target.closest('a,button,summary,details,input,select,textarea,form,label')) location.hash = hrefOf(kind, id);
};

// The row behind a link, switching to its team if it belongs to another of yours.
async function linked(table, id) {
  const row = (await q(db.from(table).select('*').eq('id', id)))[0];
  if (row && state.teams.some(t => t.id === row.team_id)) { state.teamId = row.team_id; return row; }
  return null;
}

async function detailView([, kind, id]) {
  const row = await linked(kind === 'game' ? 'games' : 'planned_sessions', id);
  if (!row) {
    state.head = { title: 'Not found', action: backButton() };
    return [h('p', { class: 'muted' }, 'That ' + kind + ' is not there any more, or it belongs to a team you are not on.')];
  }
  if (kind === 'game') {
    state.openGame = row.id;
    state.open.add('film-' + row.id);
    const body = await gamesView(row.id);
    state.head = { title: row.opponent ? 'vs ' + row.opponent : 'Game', sub: shortDate(row.played_on), action: backButton() };
    // After the game: notes on players, the same as after a practice.
    return [body, onTeam() && !row.cancelled && gameReportCard(row), onTeam() && row.played_on <= todayIso() && !row.cancelled && playerNotesCard({ key: 'g' + row.id, gameId: row.id, date: row.played_on })].flat();
  }
  return practiceView(row);
}

async function practiceView(s, quiet) {
  const today = todayIso();
  state.myJournal ||= {};
  // Everything the screen needs is asked for at once, so a tap does not wait on a dozen reads in a row.
  const [rows, link, fb, journal, [focus], [selfNote], weeks, ownNames, avail, sessions, standards] = await Promise.all([
    q(db.from('session_activities').select('*,activities(*)').eq('team_id', s.team_id).order('created_at')),
    loadLink(s),
    q(db.from('feedback').select('*').eq('team_id', s.team_id)),
    // Your private written reflections on this practice (only ever returned to you).
    q(db.from('journal_entries').select('*').eq('session_id', s.id)).catch(() => []),
    // Your coaching focus and your private note on this practice.
    q(db.from('coach_focuses').select('*').is('ended_on', null)).catch(() => []),
    q(db.from('coach_session_notes').select('*').eq('session_id', s.id)).catch(() => []),
    q(db.from('week_focus').select('*').eq('season_id', s.season_id)),
    coachNames(s.team_id),
    loadAvailability([s.id]),
    q(db.from('planned_sessions').select('*').eq('season_id', s.season_id).order('session_on')),
    loadStandards(),
    loadSeen()]);
  state.myJournal[s.id] = journal;
  const items = inOrder(rows.filter(i => i.session_id === s.id && i.status === 'approved' && s.block !== 'scrimmage'));
  const guest = linkedItems(link);
  if (guest) items.splice(0, items.length, ...guest); // a combined practice runs the host's plan
  const week = mondayOf(s.session_on);
  const row = weeks.find(f => f.week_of === week);
  const names = withLinkedNames(ownNames, link);
  const goal = (guest && link.info.other?.aim) || s.aim || weekWords(row, s).developing;
  const past = s.session_on <= today || (onDemoTeam(s.team_id) && !s.cancelled);
  const times = await practiceTimes(s, items);
  // Run it until the final whistle, then reflect. Either one is a tap away.
  const mode = !past ? 'run' : state.practiceMode[s.id] || (practiceEnded(s, times) ? 'reflect' : 'run');
  const setMode = m => { state.practiceMode[s.id] = m; window.scrollTo(0, 0); render(); };
  const clocks = times.from !== null && timeAt(times.from) + (times.to !== null ? ' to ' + timeAt(times.to) : '');

  const shownTitle = (guest && link.info.other?.title) || s.title;
  if (!quiet) state.head = { title: shownTitle || shortDate(s.session_on),
    sub: [s.cancelled && 'Cancelled', guest && 'Combined with ' + link.info.other_team, shownTitle && shortDate(s.session_on), clocks, BLOCKS[s.block], isBlock(s.block) && LEVELS[s.level], !s.published_at && planState(s, items), builtLine(s, names)].filter(Boolean).join(' · '),
    action: backButton() };

  const scrim = s.block === 'scrimmage';
  // The one idea for the night, set apart so it is the first thing read at the field.
  const goalCard = h('div', { class: 'card one-idea' },
      h('div', { class: 'label' }, scrim ? 'Scrimmage' : 'Session goal'),
      h('div', { class: 'big' }, scrim ? s.aim || 'No note yet.' : goal || 'Not set'),
      s.ask && h('div', { class: 'ask-them' }, h('strong', {}, 'Ask them: '), s.ask),
      focusLine(s, sessions, standards, 'd-focus-' + s.id));
  // A two-part switch, not buttons: which view of the practice you're looking at.
  const modeSwitch = () => h('div', { class: 'mode-switch', role: 'group', 'aria-label': 'View' }, [['run', 'Run it'], ['reflect', 'Reflect']].map(([k, label]) =>
    h('button', { type: 'button', 'aria-pressed': String(mode === k), onclick: () => { setMode(k); if (k === 'reflect') window.scrollTo(0, 0); } }, label)));
  const tabs = past && modeSwitch();
  const change = h('button', { type: 'button', class: 'link', onclick: () => openBuilder(s) }, scrim ? 'Change the note' : guest ? 'See the plan' : 'Add or change activities');
  const editLink = h('button', { type: 'button', class: 'link', onclick: () => openBuilder(s) }, guest ? 'See the plan' : 'Edit');

  // At the field: the plan first. Who's coming is one line; changing the practice sits at the bottom.
  if (mode === 'run') return h('div', { class: 'detail running' }, tabs, !s.cancelled && outLeadersCard(s, items, avail, ownNames), goalCard,
    !s.cancelled && availabilityBox(s, avail, ownNames, linkedStaff(link), 'line'),
    !scrim && items.length > 0 && packCard(s, items),
    // Editing is a small link on the time line; combining is planning, so it stays in Session Builder.
    scrim ? h('div', { class: 'row' }, change) : items.length ? runList(s, items, times, names, editLink) : h('div', { class: 'row' }, emptyNote(isHead() ? 'Nothing planned yet.' : 'Nothing planned yet. Your head coach is still building it.'), isHead() && change),
    // The same switch as the top, for when the practice is done.
    past && h('div', { class: 'mode-switch-end' }, modeSwitch()),
    !scrim && !s.cancelled && items.length > 0 && h('div', { class: 'row' }, h('button', { type: 'button', class: 'secondary',
      onclick: () => printPractice(s, items, times, names, goal, shownTitle) }, 'Print this practice')),
    practiceControls(s, sessions));

  // Staff answers stay hidden until you've finished your whole reflection: the session and every activity.
  const mineDone = sa => { const f = fb.find(x => x.session_id === s.id && (x.session_activity_id || null) === sa && x.author_id === state.user.id); return !!(f?.objective && f?.difficulty); };
  (state.reflectDone ||= {})[s.id] = mineDone(null) && (scrim || guest || items.every(i => mineDone(i.id)));
  return h('div', { class: 'detail' }, tabs, outLeadersCard(s, items, avail, names), goalCard,
    h('div', { class: 'card' }, h('h2', {}, 'Session reflection'), feedbackBlock(s, null, fb, names, false)),
    onTeam() && selfCard(s, focus, selfNote),
    onTeam() && !guest && playerNotesCard({ key: 's' + s.id, sessionId: s.id, block: isBlock(s.block) ? s.block : null, date: s.session_on }),
    scrim || guest ? h('div', { class: 'row' }, change) : reflectList(s, items, fb, names),
    !guest && h('div', { class: 'row' }, h('button', { type: 'button', class: 'link', onclick: () => goTo('reflections') }, 'See the season\'s reflections')),
    past && h('div', { class: 'mode-switch-end' }, modeSwitch()));
}

// Activity reflection: the same rows as Run it, one open at a time. A closed row shows your answers.
// Answering both questions closes it and opens the next one you haven't done.
function reflectList(s, items, fb, names) {
  state.reflectOpen ||= {};
  const mine = i => fb.find(f => f.session_id === s.id && f.session_activity_id === i.id && f.author_id === state.user.id);
  const done = i => mine(i)?.objective && mine(i)?.difficulty;
  if (state.reflectOpen[s.id] === undefined) state.reflectOpen[s.id] = items.find(i => !done(i))?.id || '';
  const nextAfter = i => { const k = items.indexOf(i); return [...items.slice(k + 1), ...items.slice(0, k)].find(x => !done(x))?.id || ''; };
  const rows = items.map((i, n) => {
    const on = state.reflectOpen[s.id] === i.id, f = mine(i);
    const said = f && [f.objective && REACHED[f.objective], f.difficulty && DIFFICULTY[f.difficulty]].filter(Boolean).join(' · ');
    const row = h('button', { type: 'button', class: 'runrow bk-' + (i.activities?.block || s.block), 'aria-expanded': String(on),
      onclick: () => { state.reflectOpen[s.id] = on ? '' : i.id; render(); } },
      h('span', { class: 'num' }, String(n + 1)),
      h('span', { class: 'grow' }, h('strong', {}, i.activities?.name || 'Activity'),
        h('span', { class: 'muted block' }, [i.owner_id === state.user.id ? 'Yours' : names.get(i.owner_id), minutesFor(i) && minutesFor(i) + ' min'].filter(Boolean).join(' · '))),
      h('span', { class: 'when reflect-said' + (done(i) ? ' done' : '') }, said ? (done(i) ? '✓ ' : '') + said : ''));
    return [row, on && h('div', { class: 'runpanel card on reflect-panel bk-' + (i.activities?.block || s.block) },
      feedbackBlock(s, i, fb, names, i.activities?.team_id, () => { state.reflectOpen[s.id] = nextAfter(i); }),
      i.activities && fold('d-item-' + i.id, { class: 'plus' }, 'See the activity', activityBody(i.activities)))];
  });
  const left = items.filter(i => !done(i)).length;
  return h('div', { class: 'reflect-list' }, h('h2', {}, 'Activity reflection'),
    h('p', { class: 'muted' }, items.length ? (left ? left + ' of ' + items.length + ' to go. Tap one to answer.' : 'All done. Thanks.') : 'No activities were planned, so there\'s just the session to reflect on.'),
    h('div', { class: 'run' }, rows));
}

// Just for you: did I work on my focus, and what I'll do next time. Both go to your journal; nobody else sees them.
function selfCard(s, focus, note) {
  const key = 'self-' + s.id;
  const save = change => {
    state.selfQueue ||= {};
    const prev = state.selfQueue[key] || Promise.resolve();
    return (state.selfQueue[key] = prev.then(() => keepPlace(() => q(db.from('coach_session_notes').upsert({ author_id: state.user.id, session_id: s.id, team_id: state.teamId,
      // Only the field that changed: an upsert leaves the others alone.
      ...(!note && focus && { focus_id: focus.id }), ...change, updated_at: new Date().toISOString() }, { onConflict: 'author_id,session_id' })))).catch(() => {}));
  };
  const area = h('textarea', { rows: 2, maxLength: 1000, 'aria-label': 'Next time I\'ll',
    placeholder: 'One thing you\'ll try or change in your coaching', value: state.drafts.get(key) ?? note?.next_time ?? '',
    oninput: () => state.drafts.set(key, area.value),
    onblur: () => { const v = area.value.trim() || null; if (v !== (note?.next_time || null)) save({ next_time: v }).then(() => state.drafts.delete(key)); } });
  const answer = note?.focus_id === focus?.id ? note?.focus_answer : null;
  return h('div', { class: 'card self-card' }, h('h2', {}, 'Just for me'),
    focus ? h('div', { class: 'taps' }, h('span', { class: 'muted' }, 'My focus: ' + focus.focus + '. Did I work on it today?'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Did I work on my focus' }, Object.entries({ yes: 'Yes', partly: 'Partly', no: 'No' }).map(([v, t]) =>
        h('button', { type: 'button', 'aria-pressed': String(answer === v), onclick: e => {
          const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
          markTap(e.currentTarget, on);
          save({ focus_id: focus.id, focus_answer: on ? v : null });
        } }, t))))
      : h('p', { class: 'muted' }, 'No coaching focus set. ', h('button', { type: 'button', class: 'link', onclick: () => { state.reflWho = 'mine'; goTo('reflections'); } }, 'Set one in your journal')),
    h('label', { class: 'wide' }, 'Next time I\'ll…', area),
    h('p', { class: 'muted' }, 'Only you see this. It goes in your coaching journal.'));
}
