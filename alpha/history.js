'use strict';
// Swiping back, or the browser's Back button, goes to the last screen instead of leaving the app.
// Each screen is one entry in the browser's history, holding what it takes to open it again.
// A practice or game also has its own address (see detail.js).

const places = { n: -1, at: new Map(), started: false }; // n: which entry we're on. at: how far down each one was scrolled.

function placeNow() {
  const hash = detailRoute() ? location.hash : '';
  const { tab, teamId, playerId, builder, editActivity, draftId, byDetails, idpRate, idpCp, setupStep, seasonId } = state;
  // What makes it a different screen. Changing team, or paging through practices to plan, stays on the same one.
  const about = tab === 'player' || tab === 'handout' ? playerId : tab === 'activity' ? editActivity
    : tab === 'idprate' ? [idpRate?.player, idpRate?.step] : tab === 'guide' ? setupStep : null;
  return { key: hash || [tab, about ?? ''].join('|'), keep: { tab, teamId, playerId, builder, editActivity, draftId, byDetails, idpRate, idpCp, setupStep, seasonId } };
}

function writePlace(how, place) {
  try { history[how]({ ...place, n: places.n }, ''); } catch (e) { /* Safari refuses when there are too many at once */ }
}

// As a screen starts to load: a new entry if it's a different screen, else the same one brought up to date.
function recordPlace() {
  const place = placeNow(), here = history.state;
  if (here?.key === place.key) { places.n = here.n; writePlace('replaceState', place); return; }
  places.fresh = true; // a different screen: it starts at the top once it has drawn
  if (here?.key) { places.n = here.n + 1; writePlace('pushState', place); }
  else { places.n++; writePlace('replaceState', place); } // the browser made the entry: the first screen, or a practice's address
}
// Once it has drawn: screens settle some of this as they load, such as which practice is next to plan.
function settlePlace() {
  if (history.state?.n === places.n) writePlace('replaceState', { ...placeNow(), key: history.state.key });
}

function openPlace({ keep }) {
  if (!keep || !VIEWS[keep.tab]) return;
  const teamId = state.teams.some(t => t.id === keep.teamId) ? keep.teamId : state.teamId;
  Object.assign(state, keep, { teamId, flash: null });
}
// A refresh comes back to the screen you were on.
function reopenPlace() {
  if (places.started) return;
  places.started = true;
  if (history.state?.key) openPlace(history.state);
}

history.scrollRestoration = 'manual'; // the screen has to load before it can go back to where it was
window.addEventListener('scroll', () => places.at.set(places.n, window.scrollY), { passive: true });
window.addEventListener('popstate', async e => {
  if (feedbackBack() || drawingBack() || enlargedBack() || sheetBack()) return; // Back only closed an enlarged diagram: the screen under it hasn't changed
  if (!state.user || !e.state?.key) return; // no key: a practice or game just opened (hashchange, in detail.js)
  const y = places.at.get(e.state.n) || 0;
  places.n = e.state.n;
  openPlace(e.state);
  await render();
  if (history.state?.n === e.state.n) window.scrollTo(0, y);
});
