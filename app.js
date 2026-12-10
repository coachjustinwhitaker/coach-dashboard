'use strict';
const db = supabase.createClient(APP_CONFIG.url, APP_CONFIG.key);
const root = document.getElementById('app');
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const KINDS = { practice: 'Practice', specialty: 'Specialty', game: 'Game' };
const state = { user: null, name: '', teams: [], teamId: null, tab: 'roster', flash: null };

// Builds elements with text only, so names typed by users are never run as code.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}
const field = (label, props) => h('label', {}, label, h('input', props));
const pick = (label, name, options, selected) => h('label', {}, label,
  h('select', { name }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(selected) }, t))));
const fmt = d => d ? new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const team = () => state.teams.find(t => t.id === state.teamId);
const isHead = () => team()?.role === 'head';

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
// Runs a change, shows any problem, then redraws.
async function act(fn, done) {
  try { await fn(); state.flash = done ? { text: done } : null; }
  catch (e) { state.flash = { text: e.message, error: true }; }
  await render();
}
const onSubmit = (fn, done) => e => {
  e.preventDefault();
  const values = Object.fromEntries(new FormData(e.target));
  e.target.querySelector('button').disabled = true;
  act(() => fn(values), done);
};
const removeBtn = (what, fn) => h('button', { type: 'button', class: 'link danger', onclick: () => {
  if (confirm('Remove ' + what + '?')) act(fn);
} }, 'Remove');
const flash = () => state.flash && h('div', { class: 'msg' + (state.flash.error ? ' error' : ''), role: 'status' }, state.flash.text);

function signInScreen() {
  root.replaceChildren(h('div', { class: 'signin' },
    h('h1', {}, 'Coach Dashboard'),
    flash(),
    h('form', { class: 'card', onsubmit: onSubmit(async v => {
      await q(db.auth.signInWithOtp({ email: v.email.trim().toLowerCase(), options: { emailRedirectTo: location.origin + location.pathname } }));
    }, 'Check your email for the sign-in link.') },
      field('Email', { name: 'email', type: 'email', required: true, autocomplete: 'email' }),
      h('p', {}, h('button', { class: 'primary' }, 'Email me a sign-in link'))),
    h('p', { class: 'muted' }, APP_CONFIG.label)));
}

async function loadTeams() {
  const mine = await q(db.from('team_members').select('team_id,role').eq('user_id', state.user.id));
  const teams = await q(db.from('teams').select('id,name,age_group,club_id').order('name'));
  state.teams = teams.map(t => ({ ...t, role: mine.find(m => m.team_id === t.id)?.role || 'view' }));
  if (!team()) state.teamId = state.teams[0]?.id || null;
  const me = await q(db.from('profiles').select('display_name').eq('id', state.user.id).single());
  state.name = me.display_name;
}

async function rosterView() {
  const players = await q(db.from('players').select('id,first_name,last_name,jersey,active,player_contacts(parent_email)')
    .eq('home_team_id', state.teamId).order('first_name'));
  const active = players.filter(p => p.active).length;
  const emailOf = p => [].concat(p.player_contacts || [])[0]?.parent_email || '';

  const row = p => h('div', { class: 'row' },
    h('div', { class: 'grow' },
      h('strong', {}, [p.jersey !== null ? '#' + p.jersey : null, p.first_name, p.last_name].filter(Boolean).join(' ')),
      !p.active && h('span', { class: 'badge' }, 'Left'),
      isHead() && h('div', { class: 'muted' }, emailOf(p) || 'No parent email')),
    isHead() && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(editRow(p)) }, 'Edit'));

  // Autofill off: browser suggestion pop-ups can swallow the Tab key.
  const box = (label, props) => field(label, { autocomplete: 'off', ...props });
  const inputs = (p = {}, mail = '') => [
    box('First name', { name: 'first_name', required: true, value: p.first_name || '' }),
    box('Last name', { name: 'last_name', value: p.last_name || '' }),
    box('Number', { name: 'jersey', type: 'number', min: 0, max: 99, value: p.jersey ?? '' }),
    box('Parent email', { name: 'email', type: 'email', value: mail })];
  const record = v => ({ first_name: v.first_name.trim(), last_name: v.last_name.trim() || null, jersey: v.jersey === '' ? null : Number(v.jersey) });
  const saveEmail = async (id, mail) => mail.trim()
    ? q(db.from('player_contacts').upsert({ player_id: id, parent_email: mail.trim().toLowerCase() }))
    : q(db.from('player_contacts').delete().eq('player_id', id));

  const editRow = p => h('form', { class: 'row add', onsubmit: onSubmit(async v => {
      await q(db.from('players').update(record(v)).eq('id', p.id));
      await saveEmail(p.id, v.email);
    }, 'Saved.') },
    inputs(p, emailOf(p)),
    h('button', { class: 'primary' }, 'Save'),
    h('button', { type: 'button', class: 'link', onclick: () => act(async () => {
      await q(db.from('players').update({ active: !p.active }).eq('id', p.id));
    }) }, p.active ? 'Mark as left' : 'Bring back'),
    removeBtn(p.first_name + ' and their record', () => q(db.from('players').delete().eq('id', p.id))),
    h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'));

  return [h('h1', {}, 'Roster'),
    h('div', { class: 'card' },
      h('h2', {}, active + (active === 1 ? ' player' : ' players')),
      players.map(row)),
    isHead() && h('div', { class: 'card' }, h('h2', {}, 'Add a player'),
      h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const p = await q(db.from('players').insert({ ...record(v), club_id: team().club_id, home_team_id: state.teamId }).select('id').single());
        if (v.email.trim()) await saveEmail(p.id, v.email);
        state.focus = 'first_name'; // ready for the next player
      }, 'Player added.') }, inputs(), h('button', { class: 'primary' }, 'Add player')))];
}

async function coachesView() {
  const members = await q(db.from('team_members').select('user_id,role,profiles(display_name)').eq('team_id', state.teamId));
  const invites = isHead() ? await q(db.from('team_invites').select('id,email,role').eq('team_id', state.teamId).is('claimed_at', null)) : [];
  const roleName = r => r === 'head' ? 'Head coach' : 'Assistant';
  const where = (query, m) => query.eq('team_id', state.teamId).eq('user_id', m.user_id);

  return [h('h1', {}, 'Coaches'),
    h('div', { class: 'card' }, members.map(m => h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('strong', {}, m.profiles?.display_name || 'Coach'), h('div', { class: 'muted' }, roleName(m.role))),
      isHead() && h('button', { class: 'link', onclick: () => act(async () => {
        await q(where(db.from('team_members').update({ role: m.role === 'head' ? 'assistant' : 'head' }), m));
        await loadTeams();
      }) }, m.role === 'head' ? 'Make assistant' : 'Make head coach'),
      isHead() && removeBtn(m.profiles?.display_name || 'this coach', async () => {
        await q(where(db.from('team_members').delete(), m));
        await loadTeams();
      })))),
    isHead() && h('div', { class: 'card' }, h('h2', {}, 'Invite a coach'),
      h('p', { class: 'muted' }, 'No email is sent yet. Send them the app link; they sign in with this address and join the team.'),
      invites.map(i => h('div', { class: 'row' },
        h('div', { class: 'grow' }, i.email, h('div', { class: 'muted' }, roleName(i.role) + ', not signed in yet')),
        removeBtn('the invite for ' + i.email, () => q(db.from('team_invites').delete().eq('id', i.id))))),
      h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const email = v.email.trim().toLowerCase();
        // Clear an old invite for this address so a returning coach can be invited again.
        await q(db.from('team_invites').delete().eq('team_id', state.teamId).eq('email', email));
        await q(db.from('team_invites').insert({ team_id: state.teamId, email, role: v.role }));
      }, 'Invite saved.') },
        field('Email', { name: 'email', type: 'email', required: true }),
        pick('Role', 'role', [['assistant', 'Assistant'], ['head', 'Head coach']]),
        h('button', { class: 'primary' }, 'Invite'))),
    h('div', { class: 'card' }, h('h2', {}, 'Your name'),
      h('form', { class: 'add', onsubmit: onSubmit(async v => {
        await q(db.from('profiles').update({ display_name: v.display_name.trim() }).eq('id', state.user.id));
        await loadTeams();
      }, 'Saved.') },
        field('Shown to other coaches', { name: 'display_name', required: true, value: state.name }),
        h('button', { class: 'primary' }, 'Save')))];
}

async function seasonView() {
  const seasons = await q(db.from('seasons').select('id,name,starts_on,ends_on').eq('team_id', state.teamId).order('starts_on', { ascending: false }));
  const rules = await q(db.from('schedule_rules').select('*').eq('team_id', state.teamId).order('effective_from').order('weekday'));
  const breaks = await q(db.from('season_breaks').select('*').eq('team_id', state.teamId).order('starts_on'));

  const card = s => {
    const ids = { season_id: s.id, team_id: state.teamId };
    return h('div', { class: 'card' },
      h('h2', {}, s.name),
      h('div', { class: 'row' }, h('div', { class: 'grow muted' }, fmt(s.starts_on) + (s.ends_on ? ' to ' + fmt(s.ends_on) : ', no end date yet')),
        isHead() && removeBtn(s.name + ' and its schedule', () => q(db.from('seasons').delete().eq('id', s.id)))),
      h('h2', {}, 'Weekly days'),
      rules.filter(r => r.season_id === s.id).map(r => h('div', { class: 'row' },
        h('div', { class: 'grow' }, DAYS[r.weekday] + ': ' + KINDS[r.kind],
          h('div', { class: 'muted' }, 'From ' + fmt(r.effective_from) + (r.effective_to ? ' to ' + fmt(r.effective_to) : ''))),
        isHead() && removeBtn(DAYS[r.weekday] + ' ' + KINDS[r.kind], () => q(db.from('schedule_rules').delete().eq('id', r.id))))),
      isHead() && h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('schedule_rules').insert({
        ...ids, kind: v.kind, weekday: Number(v.weekday), effective_from: v.from, effective_to: v.to || null }))) },
        pick('Day', 'weekday', DAYS.map((d, i) => [i, d]), 1),
        pick('Type', 'kind', Object.entries(KINDS)),
        field('Starting', { name: 'from', type: 'date', required: true, value: s.starts_on }),
        field('Until (optional)', { name: 'to', type: 'date' }),
        h('button', { class: 'primary' }, 'Add day')),
      h('h2', {}, 'Breaks'),
      breaks.filter(b => b.season_id === s.id).map(b => h('div', { class: 'row' },
        h('div', { class: 'grow' }, b.note || 'Break', h('div', { class: 'muted' }, fmt(b.starts_on) + ' to ' + fmt(b.ends_on))),
        isHead() && removeBtn('this break', () => q(db.from('season_breaks').delete().eq('id', b.id))))),
      isHead() && h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('season_breaks').insert({
        ...ids, starts_on: v.from, ends_on: v.to, note: v.note.trim() || null }))) },
        field('What', { name: 'note', placeholder: 'Spring break' }),
        field('From', { name: 'from', type: 'date', required: true }),
        field('To', { name: 'to', type: 'date', required: true }),
        h('button', { class: 'primary' }, 'Add break')));
  };

  return [h('h1', {}, 'Season'),
    seasons.length === 0 && h('p', { class: 'muted' }, '0 seasons set up.'),
    seasons.map(card),
    isHead() && h('div', { class: 'card' }, h('h2', {}, 'New season'),
      h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('seasons').insert({
        team_id: state.teamId, name: v.name.trim(), starts_on: v.from, ends_on: v.to || null }))) },
        field('Name', { name: 'name', required: true, placeholder: 'Spring' }),
        field('First practice', { name: 'from', type: 'date', required: true }),
        field('Ends (optional)', { name: 'to', type: 'date' }),
        h('button', { class: 'primary' }, 'Add season')))];
}

const VIEWS = { roster: ['Roster', rosterView], coaches: ['Coaches', coachesView], season: ['Season', seasonView] };

async function render() {
  if (!state.user) return signInScreen();
  const signOut = h('button', { onclick: () => db.auth.signOut() }, 'Sign out');
  if (!team()) {
    root.replaceChildren(h('div', { class: 'signin' }, flash(), h('div', { class: 'card' },
      h('h2', {}, 'No team yet'),
      h('p', {}, 'Ask your head coach to invite ' + state.user.email + ', then reload.'),
      h('button', { class: 'link', onclick: () => db.auth.signOut() }, 'Sign out'))));
    return;
  }
  let body;
  try { body = await VIEWS[state.tab][1](); }
  catch (e) { body = [h('div', { class: 'msg error' }, 'Could not load: ' + e.message)]; }
  root.replaceChildren(h('div', { class: 'shell' },
    h('nav', {},
      h('div', { class: 'team' }, team().name),
      state.teams.length > 1 && h('select', { 'aria-label': 'Team', onchange: e => { state.teamId = e.target.value; state.flash = null; render(); } },
        state.teams.map(t => h('option', { value: t.id, selected: t.id === state.teamId }, t.name))),
      h('hr'),
      Object.entries(VIEWS).map(([key, [label]]) => h('button', { 'aria-current': key === state.tab ? 'page' : null,
        onclick: () => { state.tab = key; state.flash = null; render(); } }, label)),
      h('div', { class: 'me' }, state.name, h('br'), signOut)),
    h('main', {}, h('p', { class: 'muted' }, APP_CONFIG.label), flash(), body)));
  if (state.focus) root.querySelector('form.add:not(.row) [name=' + state.focus + ']')?.focus();
  state.focus = null;
  state.flash = null;
}

async function start(session) {
  state.user = session?.user || null;
  if (state.user) {
    try { await q(db.rpc('claim_invites')); await loadTeams(); }
    catch (e) { state.flash = { text: e.message, error: true }; }
  } else { state.teams = []; state.teamId = null; }
  await render();
}

let current;
db.auth.onAuthStateChange((_event, session) => {
  const id = session?.user?.id || null;
  if (id === current) return; // token refreshes should not redraw a half-typed form
  current = id;
  setTimeout(() => start(session), 0);
});
// A bad or expired link comes back with the reason in the address.
const problem = new URLSearchParams(location.hash.slice(1)).get('error_description');
if (problem) state.flash = { text: problem, error: true };
