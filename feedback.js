'use strict';
// Alpha (Dec 22): Send feedback, a quiet crash report, and the app owner's inbox and tester list.

const APP_VERSION = document.currentScript?.src.split('?v=')[1] || '';
const feedbackContext = () => ({ version: APP_VERSION,
  screen: (location.hash.replace(/^#/, '').split('/')[0] || state.tab).slice(0, 80),
  role: team()?.role || null,
  device: (window.innerWidth + 'x' + window.innerHeight + ' · ' + navigator.userAgent).slice(0, 200) });

// A save the database refused never reaches the crash catcher, since the coach sees the message instead. Report it too.
// Not the app's own messages (no code, or P0001), which are meant for the coach.
const reportRefused = e => { if (e?.code && e.code !== 'P0001') reportCrash('Save refused ' + e.code + ': ' + e.message); };

// Crashes are reported once each, a few at most, and never interrupt the coach.
const crashesSent = new Set();
function reportCrash(what) {
  try {
    const body = String(what?.message || what || '').slice(0, 500).trim();
    if (!body || !state.user || !navigator.onLine || crashesSent.size >= 5 || crashesSent.has(body)) return;
    if (/failed to fetch|networkerror|load failed|abort/i.test(body)) return; // no signal isn't a bug
    crashesSent.add(body);
    const where = String(what?.stack || '').match(/[\w-]+\.js(\?v=\d+)?:\d+/)?.[0];
    db.from('app_feedback').insert({ kind: 'error', body: body + (where ? ' (' + where + ')' : ''), ...feedbackContext() }).then(() => {}, () => {});
  } catch (e) { /* reporting must never break the app */ }
}
window.addEventListener('error', e => reportCrash(e.error || e.message));
window.addEventListener('unhandledrejection', e => reportCrash(e.reason));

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
  plan: ['Plan a practice and publish it', () => goTo('builder')],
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

// The screen you were on when you tapped Send feedback is the one that gets recorded.
function openFeedback() {
  if (state.tab !== 'feedback') state.feedbackFrom = feedbackContext().screen;
  goTo('feedback');
}
function feedbackView() {
  return [h('h1', {}, 'Send feedback'),
    h('form', { class: 'card', onsubmit: onSubmit(async v => {
      await q(db.from('app_feedback').insert({ body: v.body.trim(), ...feedbackContext(), screen: state.feedbackFrom || 'feedback' }));
    }, 'Sent. Thank you.') },
      h('label', {}, 'What worked, what got in your way, or what you expected',
        h('textarea', { name: 'body', rows: 5, required: true, maxLength: 2000 })),
      h('p', { class: 'muted' }, 'Goes to Justin only, with your email, the screen you were on and your device type. No player names, please.'),
      h('button', { class: 'primary' }, 'Send'))];
}

async function inboxView() {
  if (!state.editor) return [h('h1', {}, 'Feedback'), h('p', { class: 'muted' }, 'Only the app owner reads feedback.')];
  const [rows, testers, canDemo, report] = await Promise.all([
    q(db.from('app_feedback').select('*').order('created_at', { ascending: false }).limit(100)),
    q(db.from('alpha_testers').select('email,added_at').order('added_at')),
    q(db.rpc('can_create_demo')),
    q(db.rpc('alpha_report'))]);
  const dayOf = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const name = k => TRIES[k][0].replace(/ and publish it$/, '');
  const testerRow = t => {
    const did = Object.entries(t.tries || {}).filter(([k]) => TRIES[k]).sort((a, b) => a[1].localeCompare(b[1])), not = triesFor(t.assistant).filter(k => !t.tries?.[k]), days = t.days || [];
    return h('div', { class: 'tester-row' }, h('strong', {}, t.email),
      h('div', { class: 'muted' }, !t.signed_in ? 'Hasn’t signed in yet.' : [t.assistant && 'Assistant', days.length ? 'Opened on ' + days.length + (days.length === 1 ? ' day' : ' days') + ', last ' + dayOf(days[0]) : 'No visits recorded',
        t.errors > 0 ? t.errors + (t.errors === 1 ? ' error' : ' errors') + ', see Messages' : 'No errors'].filter(Boolean).join(' · ')),
      t.signed_in && [did.length > 0 && h('div', {}, h('span', { class: 'muted' }, 'Tried: '), did.map(([k, d]) => name(k) + ' (' + dayOf(d) + ')').join(', ')),
        not.length > 0 && h('div', {}, h('span', { class: 'muted' }, 'Not yet: '), not.map(name).join(', '))]);
  };
  const card = f => h('div', { class: 'card' },
    h('p', {}, f.kind === 'error' && h('span', { class: 'badge' }, 'Crash'), ' ', f.body),
    h('p', { class: 'muted' }, [f.who, f.screen, f.role, 'v' + f.version, new Date(f.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')),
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
      h('p', { class: 'muted' }, 'Listed testers only: what they’ve tried, the days they opened the app, and errors. Never what they wrote. This is for the alpha and comes out before the beta.'),
      report.length ? report.map(testerRow) : h('p', { class: 'muted' }, 'No testers listed yet.'),
      removeBtn('all visit records', () => q(db.from('app_visits').delete().gte('day', '2000-01-01')))),
    h('h2', {}, 'Messages'),
    rows.length ? rows.map(card) : h('p', { class: 'muted' }, 'Nothing yet.')];
}

async function makeDemoTeam() {
  await q(db.rpc('create_demo_team'));
  await loadTeams();
}
