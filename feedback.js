'use strict';
// Alpha (Dec 22): Send feedback, a quiet crash report, and the app owner's inbox and tester list.

const APP_VERSION = document.currentScript?.src.split('?v=')[1] || '';
const feedbackContext = () => ({ version: APP_VERSION,
  screen: (location.hash.replace(/^#/, '').split('/')[0] || state.tab).slice(0, 80),
  role: team()?.role || null,
  device: (window.innerWidth + 'x' + window.innerHeight + ' · ' + navigator.userAgent).slice(0, 200) });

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
  const [rows, testers, canDemo] = await Promise.all([
    q(db.from('app_feedback').select('*').order('created_at', { ascending: false }).limit(100)),
    q(db.from('alpha_testers').select('email,added_at').order('added_at')),
    q(db.rpc('can_create_demo'))]);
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
    h('h2', {}, 'Messages'),
    rows.length ? rows.map(card) : h('p', { class: 'muted' }, 'Nothing yet.')];
}

async function makeDemoTeam() {
  await q(db.rpc('create_demo_team'));
  await loadTeams();
}
