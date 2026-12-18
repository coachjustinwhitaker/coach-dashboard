'use strict';
// One practice or one game on its own screen. The address names it, so the Back button works
// and a coach can send the link to another coach.

const detailRoute = () => location.hash.match(/^#(practice|game)=([\w-]+)$/);
const hrefOf = (kind, id) => '#' + kind + '=' + id;

// Leave a practice or game screen without adding to the history.
function closeDetail() {
  if (detailRoute()) history.replaceState(null, '', location.pathname + location.search);
}

let cameFromApp = false;
window.addEventListener('hashchange', () => {
  if (!state.user) return;
  if (detailRoute()) { cameFromApp = true; state.flash = null; }
  window.scrollTo(0, 0);
  render();
});

const backButton = () => h('button', { type: 'button', class: 'backlink', onclick: () => {
  if (cameFromApp) history.back();
  else { closeDetail(); render(); }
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
    return body;
  }
  return practiceView(row);
}

async function practiceView(s, quiet) {
  const today = todayIso();
  const items = (await q(db.from('session_activities').select('*,activities(*)').eq('team_id', s.team_id).order('created_at')))
    .filter(i => i.session_id === s.id && i.status === 'approved' && s.block !== 'scrimmage');
  items.splice(0, items.length, ...inOrder(items));
  const link = await loadLink(s);
  const guest = linkedItems(link);
  if (guest) items.splice(0, items.length, ...guest); // a combined practice runs the host's plan
  const fb = await q(db.from('feedback').select('*').eq('team_id', s.team_id));
  const week = mondayOf(s.session_on);
  const row = (await q(db.from('week_focus').select('*').eq('season_id', s.season_id))).find(f => f.week_of === week);
  const ownNames = await coachNames(s.team_id);
  const names = withLinkedNames(ownNames, link);
  const avail = await loadAvailability([s.id]);
  const goal = (guest && link.info.other?.aim) || s.aim || weekWords(row, s).developing;
  const sessions = await q(db.from('planned_sessions').select('*').eq('season_id', s.season_id).order('session_on'));
  const standards = await loadStandards();
  const past = s.session_on <= today;
  const times = await practiceTimes(s, items);
  // Run it until the final whistle, then reflect. Either one is a tap away.
  const mode = !past ? 'run' : state.practiceMode[s.id] || (practiceEnded(s, times) ? 'reflect' : 'run');
  const setMode = m => { state.practiceMode[s.id] = m; window.scrollTo(0, 0); render(); };
  const clocks = times.from !== null && timeAt(times.from) + (times.to !== null ? ' to ' + timeAt(times.to) : '');

  const shownTitle = (guest && link.info.other?.title) || s.title;
  if (!quiet) state.head = { title: shownTitle || shortDate(s.session_on),
    sub: [s.cancelled && 'Cancelled', guest && 'Combined with ' + link.info.other_team, shownTitle && shortDate(s.session_on), clocks, BLOCKS[s.block], isBlock(s.block) && LEVELS[s.level], !s.published_at && planState(s, items)].filter(Boolean).join(' · '),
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
    scrim ? h('div', { class: 'row' }, change) : items.length ? runList(s, items, times, names, editLink) : h('div', { class: 'row' }, h('p', { class: 'muted' }, '0 activities picked.'), change),
    // The same switch as the top, for when the practice is done.
    past && h('div', { class: 'mode-switch-end' }, modeSwitch()),
    practiceControls(s, sessions));

  return h('div', { class: 'detail' }, tabs, outLeadersCard(s, items, avail, names), goalCard,
    h('div', { class: 'card' }, h('h2', {}, 'Session reflection'), feedbackBlock(s, null, fb, names, false)),
    scrim || guest ? h('div', { class: 'row' }, change) : h('div', { class: 'card' },
      h('h2', {}, 'Activity reflection'),
      items.map((i, n) => h('div', { class: 'item' },
        fold('d-item-' + i.id, {}, h('span', {}, h('strong', {}, (n + 1) + '. ' + (i.activities?.name || 'Activity')),
            h('span', { class: 'muted block' }, [i.owner_id === state.user.id ? 'Yours' : names.get(i.owner_id),
              minutesFor(i) && minutesFor(i) + ' min'].filter(Boolean).join(' · '))),
          i.activities && activityBody(i.activities)),
        feedbackBlock(s, i, fb, names, i.activities?.team_id))),
      !items.length && h('p', { class: 'muted' }, '0 activities picked.'),
      change));
}
