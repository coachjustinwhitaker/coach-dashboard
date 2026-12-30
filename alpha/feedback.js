'use strict';
// Alpha (Dec 22): Send feedback, the app owner's inbox and the tester list. Error reports are in report.js.

// Alpha visit record: that you opened the app today. Who and which day, nothing about what you did.
let visitDay;
function recordVisit() {
  const day = todayIso();
  if (!state.user || !navigator.onLine || visitDay === state.user.id + day) return;
  visitDay = state.user.id + day;
  db.rpc('record_visit').then(() => {}, () => {});
}
// A home-screen app can stay open for days, so coming back to it counts too.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recordVisit(); });

// Alpha checklist: "Try these" on Home for listed testers. Steps check themselves off when the thing is saved.
// The app owner sees which steps and which day, never what was written. The database ignores anyone who isn't a listed tester.
const TRIES = {
  plan: ['Plan a practice and publish it', () => { state.builder = null; state.toPlan = true; goTo('builder'); }], // one that isn't published yet
  suggest: ['Suggest an activity for a practice', () => goTo('builder')],
  run: ['Open Run it on your phone', () => openPractice()],
  reflect: ['Reflect on a practice', () => goTo('reflections')],
  note: ['Leave a note about a player', () => goTo('roster')],
  idp: ['Finish one IDP with a demo player', () => goTo('idps')],
  game: ['Reflect on a game', () => goTo('games')] }; // game notes or a full game report, either one counts
const triesFor = assistant => assistant ? ['suggest', 'run', 'reflect', 'note'] : ['plan', 'run', 'reflect', 'note', 'idp', 'game'];
let triesRead, triesUser;
const loadTries = () => {
  if (triesUser !== state.user?.id) { triesRead = null; triesUser = state.user?.id; }
  return triesRead ||= Promise.resolve(db.rpc('my_tries')).then(({ data, error }) => {
    if (error) { triesRead = null; return null; }
    return data && !Array.isArray(data) ? data : null; }, () => { triesRead = null; return null; });
};
// Steps can be done on another device, so Home asks again. With no signal, the last list stands.
const freshTries = async () => {
  if (!triesRead) return loadTries();
  const last = await loadTries(), kept = triesRead;
  triesRead = null;
  const now = await loadTries();
  if (now || !last) return now;
  triesRead = kept;
  return last;
};
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.user || state.tab !== 'home' || detailRoute() || !triesRead) return;
  const before = JSON.stringify(await loadTries()), now = JSON.stringify(await freshTries());
  if (before !== now && state.tab === 'home' && !detailRoute() && !document.activeElement?.closest?.('form, textarea, input')) keepPlace(async () => {});
});
async function tried(step) {
  try {
    const mine = await loadTries();
    if (!mine || mine[step] || !state.user) return;
    const { error } = await db.rpc('record_try', { p_step: step });
    if (!error) mine[step] = todayIso();
  } catch (e) { /* the checklist must never get in the way of a save */ }
}
const triesKey = () => 'alpha-tries-hidden-' + state.user?.id;
async function triesCard() {
  try { if (localStorage.getItem(triesKey())) return null; } catch (e) { if (state.triesHidden) return null; }
  const mine = await freshTries();
  if (!mine) return null;
  const steps = triesFor(myTeams().length > 0 && myTeams().every(t => t.role === 'assistant')), left = steps.filter(k => !mine[k]);
  const hide = () => { try { localStorage.setItem(triesKey(), '1'); } catch (e) { state.triesHidden = true; } render(); };
  return h('section', { class: 'side-part tries' }, h('h2', {}, left.length ? 'Try these' : 'You tried them all'),
    left.length ? h('ul', {}, steps.map(k => h('li', { class: mine[k] ? 'did' : null }, mine[k] ? [h('span', { class: 'tick', 'aria-hidden': 'true' }, '✓'), h('span', {}, TRIES[k][0], h('span', { class: 'visually-hidden' }, ', done'))]
      : h('button', { type: 'button', onclick: TRIES[k][1] }, h('span', { class: 'tick', 'aria-hidden': 'true' }), h('span', {}, TRIES[k][0]))))) : h('p', {}, 'Thank you. Anything that got in your way, tell me in Send feedback.'),
    left.length > 0 && h('p', { class: 'muted' }, 'Any order, skip what you like. Justin can see which of these you’ve tried and the day, not what you wrote.'),
    h('button', { type: 'button', class: 'link', onclick: hide }, 'Hide this list'));
}

// Send feedback opens over the page you're on (Justin, Dec 29), so nothing half typed under it is lost.
// Like an enlarged diagram, it gets its own entry in the browser's history, so swiping back closes it.
const fbox = { box: null, ignoreBack: false, draft: '' };
// For history.js: true when this Back was about the feedback box and nothing else.
function feedbackBack() {
  if (fbox.ignoreBack) { fbox.ignoreBack = false; return true; }
  if (!fbox.box) return false;
  const box = fbox.box; fbox.box = null; box.close();
  return true;
}
// code: the error they just hit, if that's what they're writing about.
function openFeedback(code) {
  if (fbox.box || fbox.ignoreBack) return;
  root.querySelector('.shell > nav.open .more')?.click(); // the phone's More menu folds away behind it
  const from = { screen: team()?.plan === 'essentials' ? 'essentials' : screenNow(), version: appVersion(), role: team()?.role || null, device: deviceNow(), steps: recentSteps(), code: code || null }, y = scrollY;
  const problem = h('p', { class: 'msg error', role: 'alert', hidden: true });
  const area = h('textarea', { name: 'body', rows: 5, required: true, maxLength: 2000, value: fbox.draft, oninput: () => { fbox.draft = area.value; } });
  const send = h('button', { class: 'primary' }, 'Send');
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    if (!area.value.trim() || send.disabled) return;
    send.disabled = true; problem.hidden = true;
    try {
      await q(db.from('app_feedback').insert({ body: area.value.trim(), ...from }));
      fbox.draft = '';
      form.replaceChildren(h('p', { class: 'fb-sent', role: 'status' }, 'Sent. Thank you.'));
      setTimeout(() => box.open && box.close(), 1400);
    } catch (err) { send.disabled = false; problem.textContent = (noSignalSaid(err) ? 'No signal, so it didn’t send.' : sayProblem(err).text) + ' What you wrote is still here.'; problem.hidden = false; }
  } },
    code && h('p', { class: 'fb-code' }, 'About ' + code + '. What were you trying to do?'),
    h('label', {}, code ? 'What happened' : 'What worked, what got in your way, or what you expected', area),
    h('p', { class: 'fb-names' }, 'No player names, please.'),
    problem,
    h('div', { class: 'row' }, send),
    h('p', { class: 'muted' }, 'Goes to Justin only, with your email, this screen, the last few buttons you tapped and your device type.'));
  const box = h('dialog', { class: 'fb-box', 'aria-label': 'Send feedback',
    onclick: e => { if (e.target === box && !area.value.trim()) box.close(); }, // a tap outside closes it, unless something's been written
    onclose: () => {
      box.remove();
      if (scrollY !== y) scrollTo(0, y); // a phone's keyboard can nudge the page behind
      if (fbox.box !== box) return; // Back closed it
      fbox.box = null;
      if (!entry) return;
      fbox.ignoreBack = true;
      history.back();
    } },
    h('div', { class: 'fb-bar' }, h('h2', {}, 'Send feedback'), h('button', { type: 'button', class: 'fb-close', 'aria-label': 'Close', onclick: () => box.close() }, '×')), form);
  document.body.append(box);
  let entry = true;
  try { history.pushState(history.state, ''); } catch (e) { entry = false; } // Safari refuses when there are too many at once
  fbox.box = box;
  box.showModal();
  area.focus({ preventScroll: true });
}

// Error reports in the inbox: the same problem on one card, however often it happened.
function errorCards(rows) {
  const groups = new Map();
  for (const r of rows) { const k = [r.kind, r.error, r.what, r.spot, r.screen].join('|'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const kinds = { crash: 'Something broke', save: 'Didn’t save', load: 'Didn’t load', signin: 'Signed out' };
  return [...groups.values()].map(list => { const r = list[0];
    return h('div', { class: 'card err-card' },
      h('p', {}, h('span', { class: 'badge' }, kinds[r.kind] || r.kind), ' ', h('strong', {}, list.map(x => x.code).slice(0, 5).join(', ')), list.length > 1 && ' · ' + list.length + ' times'),
      h('p', {}, [r.error, r.what].filter(Boolean).join(': ')),
      h('p', { class: 'muted' }, [r.screen, r.spot, r.role, 'v' + r.version, new Date(r.happened_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')),
      r.steps?.length > 0 && h('details', {}, h('summary', {}, 'Last ' + (r.steps.length === 1 ? 'step' : r.steps.length + ' steps')), h('ol', {}, r.steps.map(s => h('li', {}, s)))),
      r.device && h('p', { class: 'muted' }, r.device),
      removeBtn(list.length > 1 ? 'these ' + list.length + ' reports' : 'this report', () => q(db.from('app_errors').delete().in('id', list.map(x => x.id))))); });
}

async function inboxView() {
  if (!state.editor) return [h('h1', {}, 'Feedback'), h('p', { class: 'muted' }, 'Only the app owner reads feedback.')];
  const [rows, testers, canDemo, going, errors] = await Promise.all([
    q(db.from('app_feedback').select('*').order('created_at', { ascending: false }).limit(100)),
    q(db.from('alpha_testers').select('email,added_at').order('added_at')),
    q(db.rpc('can_create_demo')),
    q(db.rpc('alpha_report')),
    q(db.from('app_errors').select('*').order('created_at', { ascending: false }).limit(200))]);
  const dayOf = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const name = k => TRIES[k][0].replace(/ and publish it$/, '');
  const testerRow = t => {
    const did = Object.entries(t.tries || {}).filter(([k]) => TRIES[k]).sort((a, b) => a[1].localeCompare(b[1])), not = triesFor(t.assistant).filter(k => !t.tries?.[k]), days = t.days || [];
    return h('div', { class: 'tester-row' }, h('strong', {}, t.email),
      h('div', { class: 'muted' }, !t.signed_in ? 'Hasn’t signed in yet.' : [t.assistant && 'Assistant', days.length ? 'Opened on ' + days.length + (days.length === 1 ? ' day' : ' days') + ', last ' + dayOf(days[0]) : 'No visits recorded'].filter(Boolean).join(' · ')),
      t.signed_in && [did.length > 0 && h('div', {}, h('span', { class: 'muted' }, 'Tried: '), did.map(([k, d]) => name(k) + ' (' + dayOf(d) + ')').join(', ')),
        not.length > 0 && h('div', {}, h('span', { class: 'muted' }, 'Not yet: '), not.map(name).join(', '))]);
  };
  const card = f => h('div', { class: 'card' },
    h('p', {}, f.kind === 'error' && h('span', { class: 'badge' }, 'Crash'), f.code && h('span', { class: 'badge' }, f.code), ' ', f.body),
    h('p', { class: 'muted' }, [f.who, f.screen, f.role, 'v' + f.version, new Date(f.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')),
    f.steps?.length > 0 && h('details', {}, h('summary', {}, 'Just before'), h('ol', {}, f.steps.map(s => h('li', {}, s)))),
    f.device && h('p', { class: 'muted' }, f.device),
    removeBtn('this message', () => q(db.from('app_feedback').delete().eq('id', f.id))));
  return [h('h1', {}, 'Feedback'),
    h('div', { class: 'card' }, h('h2', {}, 'Testers'),
      h('p', { class: 'muted' }, 'Anyone listed here can make one demo team after signing in. Send them the link yourself.'),
      testers.map(t => h('div', { class: 'row' }, h('div', { class: 'grow' }, t.email),
        removeBtn(t.email, () => q(db.from('alpha_testers').delete().eq('email', t.email))))),
      h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('alpha_testers').insert({ email: v.email.trim().toLowerCase() })), 'Tester added.') },
        field('Tester email', { name: 'email', type: 'email', required: true, autocomplete: 'off' }),
        h('button', { class: 'primary' }, 'Add tester')),
      canDemo && h('button', { type: 'button', class: 'secondary', onclick: () => act(makeDemoTeam, 'Demo team ready. Pick Demo U13 in the team menu.') }, 'Make my own demo team')),
    h('div', { class: 'card' }, h('h2', {}, 'How it’s going'),
      h('p', { class: 'muted' }, 'Listed testers only: what they’ve tried and the days they opened the app. Never what they wrote. This is for the alpha and comes out before the beta.'),
      going.length ? going.map(testerRow) : h('p', { class: 'muted' }, 'No testers listed yet.'),
      removeBtn('all visit records', () => q(db.from('app_visits').delete().gte('day', '2000-01-01')))),
    h('h2', {}, 'Error reports'),
    h('p', { class: 'muted' }, 'About the app, never who. A coach can text you the code.'),
    errors.length ? errorCards(errors) : h('p', { class: 'muted' }, 'Nothing yet.'),
    h('h2', {}, 'Messages'),
    rows.length ? rows.map(card) : h('p', { class: 'muted' }, 'Nothing yet.')];
}

async function makeDemoTeam() {
  await q(db.rpc('create_demo_team'));
  await loadTeams();
}
