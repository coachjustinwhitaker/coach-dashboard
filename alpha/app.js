'use strict';
const db = supabase.createClient(APP_CONFIG.url, APP_CONFIG.key, { global: { fetch: offlineFetch } });
const root = document.getElementById('app');
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const KINDS = { practice: 'Practice', specialty: 'Specialty', game: 'Game' };
const state = { user: null, name: '', teams: [], teamId: null, tab: 'home', flash: null,
  docClubs: [], week: null, open: new Set(), openedSeasons: new Set(), drafts: new Map(), filters: {}, runOpen: {}, practiceMode: {},
  phaseTab: {}, openWeek: {} };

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

// "B2" from "B2 · Me & my Teammates"; non-block categories keep their full name.
const blockShort = b => (BLOCKS[b] || b || '').split(' · ')[0];

// Seasons: past (its last day has gone), current, or upcoming. Views open on the one you picked, else the
// current season, else the next one coming (so you can plan ahead), else the most recent past one.
const seasonStatus = s => { const t = todayIso(); return s.ends_on && s.ends_on < t ? 'past' : s.starts_on > t ? 'upcoming' : 'current'; };
function defaultSeason(seasons) {
  const picked = seasons.find(s => s.id === state.seasonId);
  if (picked) return picked;
  const current = seasons.filter(s => seasonStatus(s) === 'current').sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0];
  const next = seasons.filter(s => seasonStatus(s) === 'upcoming').sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
  return current || next || seasons[0];
}
// The Season picker: current and upcoming first, past ones last and marked.
const seasonChoices = seasons => [...seasons.filter(s => seasonStatus(s) !== 'past'), ...seasons.filter(s => seasonStatus(s) === 'past')]
  .map(s => [s.id, s.name + (seasonStatus(s) === 'past' && s.ends_on ? ' · ended ' + fmt(s.ends_on) : seasonStatus(s) === 'upcoming' ? ' · starts ' + fmt(s.starts_on) : '')]);
// A season that's over: say so, keep scores and reflections open, point at the next one.
function pastSeasonNote(season, seasons) {
  if (!season || seasonStatus(season) !== 'past') return null;
  const other = seasons.find(s => seasonStatus(s) !== 'past');
  return h('div', { class: 'card callout' },
    h('p', {}, h('strong', {}, season.name + ' ended ' + fmt(season.ends_on) + '. '), 'Scores and reflections stay open. Planning is closed.'),
    other ? h('button', { type: 'button', class: 'secondary', onclick: () => { state.seasonId = other.id; render(); } }, 'Go to ' + other.name)
      : isHead() && h('button', { type: 'button', class: 'primary', onclick: () => { state.seasonId = null; state.setupStep = null; goTo('guide'); } }, 'Set up the next season'));
}
const team = () => state.teams.find(t => t.id === state.teamId);
// A tester's made-up team. Its practices can be run and reflected on any day, so nobody waits for Monday. Real teams go by the date.
const onDemoTeam = (id = state.teamId) => !!state.teams.find(t => t.id === id)?.demo_for;
const isHead = () => team()?.role === 'head';

// Start a read now and use it further down: screens ask for everything at once instead of one thing after another.
// The empty catch only stops a warning if the screen returns early; awaiting it still throws.
const early = p => { p.catch(() => {}); return p; };

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
// Runs a change, shows any problem, then redraws.
async function act(fn, done) {
  try { await fn(); state.flash = done ? { text: done } : state.keepFlash || null; state.keepFlash = null; }
  catch (e) { state.flash = { text: String(e.message).replace(/^TypeError: /, ''), error: true }; reportRefused(e); }
  state.lastFlash = state.flash; // what the last action said, for a caller that moves on right after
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

// The email service limits how many sign-in links it sends in an hour.
const emailProblem = e => /rate limit|security purposes/i.test(e.message) ? 'Too many sign-in emails just now. Wait a while, then try once. An earlier link in your inbox may still work.' : e.message;

function signInScreen() {
  root.replaceChildren(h('div', { class: 'signin' },
    h('h1', { class: 'brand' }, h('img', { src: 'brand/fieldwork-soccer-navy.svg', alt: 'Fieldwork Soccer', width: 280 })),
    flash(),
    h('form', { class: 'card', onsubmit: onSubmit(async v => {
      await q(db.auth.signInWithOtp({ email: v.email.trim().toLowerCase(), options: { emailRedirectTo: location.origin + location.pathname } }))
        .catch(e => { throw new Error(emailProblem(e)); });
    }, 'Check your email for the sign-in link. Not there? Look in your spam folder.') },
      field('Email', { name: 'email', type: 'email', required: true, autocomplete: 'email' }),
      h('p', {}, h('button', { class: 'primary' }, 'Email me a sign-in link'))),
    h('p', { class: 'muted' }, APP_CONFIG.label, ' · ', h('a', { href: 'privacy.html', target: '_blank' }, 'Privacy notice'))));
}

async function loadTeams() {
  const uid = state.user.id;
  const [mine, teams, clubs, editors, me] = await Promise.all([
    q(db.from('team_members').select('team_id,role').eq('user_id', uid)),
    q(db.from('teams').select('id,name,age_group,club_id,logo_path,motto,color,features,plan,demo_for').order('name')),
    q(db.from('club_members').select('club_id').eq('user_id', uid)),
    state.editor === undefined ? q(db.from('standard_editors').select('user_id').eq('user_id', uid)).catch(() => []) : null,
    q(db.from('profiles').select('display_name,default_team_id').eq('id', uid).single())]);
  state.teams = teams.map(t => ({ ...t, role: mine.find(m => m.team_id === t.id)?.role || 'view' }));
  state.docClubs = clubs.map(c => c.club_id);
  if (editors) state.editor = editors.length > 0;
  state.name = me.display_name;
  state.defaultTeam = me.default_team_id;
  // Open on the team the coach chose, else the one they head, else the first.
  const coached = state.teams.filter(t => t.role !== 'view');
  if (!team()) state.teamId = (coached.find(t => t.id === me.default_team_id) || coached.find(t => t.role === 'head') || state.teams[0])?.id || null;
}

// The season positions belong to: the one picked, else the latest.
async function seasonPositions() {
  const seasons = await q(db.from('seasons').select('id,starts_on,ends_on').eq('team_id', state.teamId).order('starts_on', { ascending: false }));
  const seasonId = (seasons.length ? defaultSeason(seasons) : null)?.id || null;
  const rows = seasonId ? await q(db.from('player_positions').select('*').eq('season_id', seasonId)) : [];
  return { seasonId, of: new Map(rows.map(r => [r.player_id, r])) };
}

async function rosterView() {
  const [players, avail, positions] = await Promise.all([
    q(db.from('players').select('id,first_name,last_name,jersey,active,player_contacts(parent_email)')
      .eq('home_team_id', state.teamId).order('first_name')),
    loadAvailabilityMap(), isHead() ? seasonPositions() : null]);
  const active = players.filter(p => p.active).length;
  const emailOf = p => [].concat(p.player_contacts || [])[0]?.parent_email || '';

  const row = p => h('div', { class: 'row' },
    h('div', { class: 'grow' },
      h('button', { type: 'button', class: 'link player-link', onclick: () => { state.playerId = p.id; goTo('player'); } },
        h('strong', {}, [p.jersey !== null ? '#' + p.jersey : null, p.first_name, p.last_name].filter(Boolean).join(' '))),
      availPill(avail.get(p.id)),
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

  return [h('h1', {}, 'Team'),
    h('div', { class: 'card' },
      h('h2', {}, active + (active === 1 ? ' player' : ' players')),
      players.map(row)),
    isHead() && h('div', { class: 'card' }, h('h2', {}, 'Add a player'),
      h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const p = await q(db.from('players').insert({ ...record(v), club_id: team().club_id, home_team_id: state.teamId }).select('id').single());
        if (v.email.trim()) await saveEmail(p.id, v.email);
        state.focus = 'first_name'; // ready for the next player
      }, 'Player added.') }, inputs(), h('button', { class: 'primary' }, 'Add player'))),
    isHead() && (players.length || state.open.add('roster-import'), rosterImportCard(players, emailOf, positions))];
}

async function coachesView() {
  const members = await q(db.from('team_members').select('user_id,role,profiles(display_name)').eq('team_id', state.teamId));
  const invites = isHead() ? await q(db.from('team_invites').select('id,email,role').eq('team_id', state.teamId).is('claimed_at', null)) : [];
  const roleName = r => r === 'head' ? 'Head coach' : 'Assistant';
  const where = (query, m) => query.eq('team_id', state.teamId).eq('user_id', m.user_id);

  return [h('h1', {}, 'Team'),
    teamCard(),
    isHead() && teamLogoCard(),
    featuresCard(),
    h('div', { class: 'card' }, h('h2', {}, 'Coaches'), members.map(m => h('div', { class: 'row' },
      avatar(m.user_id, m.profiles?.display_name),
      h('div', { class: 'grow' }, h('strong', {}, m.profiles?.display_name || 'Coach'), h('div', { class: 'muted' }, roleName(m.role)),
        state.people.get(m.user_id)?.about && h('div', {}, state.people.get(m.user_id).about)),
      isHead() && h('button', { class: 'link', onclick: () => act(async () => {
        await q(where(db.from('team_members').update({ role: m.role === 'head' ? 'assistant' : 'head' }), m));
        await loadTeams();
      }) }, m.role === 'head' ? 'Make assistant' : 'Make head coach'),
      isHead() && removeBtn(m.profiles?.display_name || 'this coach', async () => {
        await q(where(db.from('team_members').delete(), m));
        await loadTeams();
      })))),
    isHead() && h('div', { class: 'card' }, h('h2', {}, 'Invite a coach'),
      h('p', { class: 'muted' }, 'They get a sign-in email right away and join the team when they use it.'),
      invites.map(i => h('div', { class: 'row' },
        h('div', { class: 'grow' }, i.email, h('div', { class: 'muted' }, roleName(i.role) + ', not signed in yet')),
        removeBtn('the invite for ' + i.email, () => q(db.from('team_invites').delete().eq('id', i.id))))),
      h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const email = v.email.trim().toLowerCase();
        // Clear an old invite for this address so a returning coach can be invited again.
        await q(db.from('team_invites').delete().eq('team_id', state.teamId).eq('email', email));
        await q(db.from('team_invites').insert({ team_id: state.teamId, email, role: v.role }));
        const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) throw new Error('Invite saved, but the email did not send (' + emailProblem(error) + '). Send them the app link instead.');
      }, 'Invite sent.') },
        field('Email', { name: 'email', type: 'email', required: true }),
        pick('Role', 'role', [['assistant', 'Assistant'], ['head', 'Head coach']]),
        h('p', { class: 'muted wide' }, 'Assistants see every plan, run their activities, reflect and suggest changes. Only a head coach approves requests and publishes.'),
        h('button', { class: 'primary' }, 'Invite')))];
}

const clock = t => t ? new Date('2000-01-01T' + t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
const minutes = r => (Date.parse('2000-01-01T' + r.end_time) - Date.parse('2000-01-01T' + r.start_time)) / 60000;
const hint = text => h('p', { class: 'muted hint' }, text);
const step = (title, help, ...kids) => h('section', {}, h('h3', {}, title), help && hint(help), kids);

async function seasonView(setup, only, mode) {
  const [seasons, rules, breaks] = await Promise.all([
    q(db.from('seasons').select('id,name,starts_on,ends_on').eq('team_id', state.teamId).order('starts_on', { ascending: false })),
    q(db.from('schedule_rules').select('*').eq('team_id', state.teamId).order('effective_from')),
    q(db.from('season_breaks').select('*').eq('team_id', state.teamId).order('starts_on'))]);
  const mondayFirst = (a, b) => (a.weekday + 6) % 7 - (b.weekday + 6) % 7;

  const seasonFields = (s = {}) => [
    field('Season name', { name: 'name', required: true, placeholder: 'Spring', value: s.name || '' }),
    field('First practice', { name: 'from', type: 'date', required: true, value: s.starts_on || '' }),
    field('Last day (optional)', { name: 'to', type: 'date', value: s.ends_on || '' })];
  const seasonRecord = v => ({ name: v.name.trim(), starts_on: v.from, ends_on: v.to || null });

  const card = s => {
    const ids = { season_id: s.id, team_id: state.teamId };
    const mine = rules.filter(r => r.season_id === s.id).sort(mondayFirst);
    const training = mine.filter(r => r.kind !== 'game' && r.end_time && !r.effective_to);
    const total = training.reduce((n, r) => n + minutes(r), 0);
    const last = [...mine].reverse().find(r => r.end_time);

    const when = r => [
      r.kind === 'game' ? null : r.end_time ? clock(r.start_time) + ' to ' + clock(r.end_time) + ' (' + minutes(r) + ' min)' : 'Time not set',
      r.location,
      r.effective_from !== s.starts_on ? 'from ' + fmt(r.effective_from) : null,
      r.effective_to ? 'until ' + fmt(r.effective_to) : null].filter(Boolean).join(', ');
    const ruleRow = (r, editable) => h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('strong', {}, DAYS[r.weekday]), r.kind === 'game' ? ' · Usual game day' : ' ' + KINDS[r.kind],
        h('div', { class: 'muted' }, when(r) || (r.kind === 'game' ? 'Add each game and its time under Games.' : ''))),
      editable && isHead() && removeBtn(DAYS[r.weekday] + ' ' + KINDS[r.kind], () => q(db.from('schedule_rules').delete().eq('id', r.id))));
    const myBreaks = breaks.filter(b => b.season_id === s.id);
    const breakRow = (b, editable) => h('div', { class: 'row' },
      h('div', { class: 'grow' }, b.note || 'Break', h('div', { class: 'muted' }, fmt(b.starts_on) + ' to ' + fmt(b.ends_on))),
      editable && isHead() && removeBtn('this break', () => q(db.from('season_breaks').delete().eq('id', b.id))));
    const dates = fmt(s.starts_on) + (s.ends_on ? ' to ' + fmt(s.ends_on) : ', no last day yet');

    // What is set up, at a glance. No forms here.
    const summary = h('div', { class: 'card' },
      h('h2', {}, s.name),
      h('div', { class: 'muted' }, dates),
      step('Weekly schedule', total > 0 ? training.length + (training.length === 1 ? ' session' : ' sessions') + ' a week, ' + total + ' minutes' : null,
        mine.length ? mine.map(r => ruleRow(r)) : h('p', { class: 'muted' }, '0 days added.')),
      step('Breaks', null, myBreaks.length ? myBreaks.map(b => breakRow(b)) : h('p', { class: 'muted' }, '0 breaks.')));

    const addDay = () => {
      const times = h('div', { class: 'pair' },
        field('Start time', { name: 'start', type: 'time', required: true, value: last?.start_time.slice(0, 5) || '17:30' }),
        field('End time', { name: 'end', type: 'time', required: true, value: last?.end_time.slice(0, 5) || '19:00' }));
      const place = field('Location (optional)', { name: 'location', value: last?.location || '' });
      const type = pick('Type', 'kind', Object.entries(KINDS));
      type.addEventListener('change', e => {
        const game = e.target.value === 'game';
        times.hidden = game;
        place.hidden = game;
        [place, times].forEach(el => el.querySelectorAll('input').forEach(i => { i.disabled = game; }));
      });
      return h('form', { class: 'add', onsubmit: onSubmit(v => {
          if (v.start && v.end <= v.start) throw new Error('End time needs to be after start time.');
          return q(db.from('schedule_rules').insert({ ...ids, kind: v.kind, weekday: Number(v.weekday),
            start_time: v.start || null, end_time: v.end || null, location: v.location?.trim() || null,
            effective_from: v.from || s.starts_on, effective_to: v.to || null }));
        }, 'Day added.') },
        pick('Day', 'weekday', [1, 2, 3, 4, 5, 6, 0].map(i => [i, DAYS[i]]), 1),
        type, times, place,
        h('details', {}, h('summary', {}, 'Only part of the season?'),
          h('div', { class: 'add' },
            field('Starting', { name: 'from', type: 'date' }),
            field('Until', { name: 'to', type: 'date' }))),
        h('button', { class: 'primary' }, 'Add day'));
    };

    if (!isHead()) return summary;
    // Stays open while a new season has no days yet, or while you are working in it.
    const tools = h('details', { class: 'card', open: state.editSeason === s.id || mine.length === 0,
        ontoggle: e => { if (e.target.open) state.editSeason = s.id; else if (state.editSeason === s.id) state.editSeason = null; } },
      h('summary', {}, 'Edit ' + s.name),
      step('1. Name and dates', !s.ends_on && seasons.some(x => x.starts_on > s.starts_on && seasonStatus(x) === 'current')
          ? seasons.find(x => x.starts_on > s.starts_on && seasonStatus(x) === 'current').name + ' has started. Set ' + s.name + '\'s last day so it moves to past seasons.'
          : 'When practice starts. The last day can wait.',
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, s.name), ' · ' + fmt(s.starts_on) + (s.ends_on ? ' to ' + fmt(s.ends_on) : ', no last day yet')),
          isHead() && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(
            h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('seasons').update(seasonRecord(v)).eq('id', s.id)), 'Saved.') },
              seasonFields(s), h('button', { class: 'primary' }, 'Save'),
              removeBtn(s.name + ' and its whole schedule', () => q(db.from('seasons').delete().eq('id', s.id))))) }, 'Edit'))),
      step('2. Weekly schedule', 'Add each day you meet. Times set how long a session is. For your usual game day, just pick the day.',
        mine.map(r => ruleRow(r, true)),
        isHead() && addDay()),
      step('3. Breaks (optional)', 'Weeks or days with no practice.',
        myBreaks.map(b => breakRow(b, true)),
        isHead() && h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('season_breaks').insert({
          ...ids, starts_on: v.from, ends_on: v.to, note: v.note.trim() || null })), 'Break added.') },
          field('Name', { name: 'note', placeholder: 'Spring break' }),
          field('First day off', { name: 'from', type: 'date', required: true }),
          field('Last day off', { name: 'to', type: 'date', required: true }),
          h('button', { class: 'primary' }, 'Add break'))));
    return [summary, tools];
  };

  const newForm = h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('seasons').insert({ team_id: state.teamId, ...seasonRecord(v) }))) },
    seasonFields(), h('button', { class: 'primary' }, 'Add season'));

  const addSeason = isHead() && (seasons.length === 0
    ? h('div', { class: 'card' }, h('h2', {}, 'New season'), newForm)
    : h('details', { class: 'card' }, h('summary', {}, 'Add another season'), newForm));
  const chosen = seasons.length ? defaultSeason(seasons) : undefined;
  const picker = seasons.length > 1 && pick('Season', 'season', seasonChoices(seasons), chosen.id);
  if (picker) picker.addEventListener('change', e => { state.seasonId = e.target.value; render(); });
  if (only === 'schedule') return chosen ? card(chosen) : h('p', { class: 'warn' }, 'Set up the season first.'); // the guided setup's schedule step
  const planFor = async (s, forSetup) => {
    const mine = rules.filter(r => r.season_id === s.id);
    if (!mine.some(r => r.kind === 'practice')) return null;
    return planTools(s, mine, breaks.filter(b => b.season_id === s.id), forSetup);
  };

  // Planning lives on Season. Dates, days, breaks and rebuilding live on Season setup.
  if (!setup && chosen) {
    const routineRead = isHead() && mode !== 'phase' && early(routineCard());
    const plan = await planFor(chosen);
    if (plan?.built) {
      // Phase: the weeks of one phase, themes and focus. Season: the block map, setup and adding a practice.
      if (mode === 'phase') return [h('h1', {}, 'Phase'), picker && h('div', { class: 'toolbar' }, picker), pastSeasonNote(chosen, seasons), plan.phases];
      return [h('h1', {}, 'Season'),
        h('div', { class: 'toolbar' }, picker || h('strong', {}, chosen.name),
          h('button', { type: 'button', class: 'secondary', onclick: () => goTo('setup') }, isHead() ? 'Season setup' : 'Schedule and breaks')),
        pastSeasonNote(chosen, seasons), plan.rebalance, plan.map, isHead() && addPracticeCard(chosen, rules.filter(r => r.season_id === chosen.id)), await routineRead];
    }
  }

  // Until a season has a plan, Season shows the setup steps.
  const blocks = [];
  for (const s of seasons) blocks.push(card(s), (await planFor(s, true))?.tools);

  return [h('h1', {}, setup ? 'Season setup' : 'Season'),
    setup && h('div', { class: 'toolbar' }, linkTo('‹ Back to season', 'season')),
    !setup && picker && h('div', { class: 'toolbar' }, picker),
    !setup && pastSeasonNote(chosen, seasons),
    seasons.length === 0 && h('p', { class: 'muted' }, '0 seasons set up.'),
    blocks, addSeason];
}

async function gamesView(only, mode) {
  const [seasons, games, notes, videos, pregame, library] = await Promise.all([
    q(db.from('seasons').select('id,name').eq('team_id', state.teamId).order('starts_on', { ascending: false })),
    q(db.from('games').select('*').eq('team_id', state.teamId).order('played_on')),
    q(db.from('game_notes').select('*,profiles(display_name)').eq('team_id', state.teamId).order('created_at')),
    q(db.from('game_videos').select('*,profiles(display_name)').eq('team_id', state.teamId).order('created_at')),
    loadPregame(state.teamId), isHead() ? libraryRows() : []]);
  const VENUES = { home: 'Home', away: 'Away', neutral: 'Neutral' };
  const TYPES = { league: 'League', friendly: 'Friendly', state_cup: 'State Cup', tournament: 'Tournament', other: 'Other' };
  const now = new Date();
  const today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const gameFields = (g = {}) => [
    field('Date', { name: 'on', type: 'date', required: true, value: g.played_on || '' }),
    pick('Home or away', 'venue', [['', 'Not set'], ...Object.entries(VENUES)], g.venue || ''),
    pick('Type', 'game_type', [['', 'Not set'], ...Object.entries(TYPES)], g.game_type || ''),
    field('Opponent', { name: 'opponent', value: g.opponent || '' }),
    field('Kickoff', { name: 'kickoff', type: 'time', value: g.kickoff?.slice(0, 5) || '' }),
    field('Location', { name: 'location', value: g.location || '' })];
  const gameRecord = v => ({ played_on: v.on, game_type: v.game_type || null, venue: v.venue || null, opponent: v.opponent.trim() || null,
    kickoff: v.kickoff || null, location: v.location.trim() || null });

  const onTeam = team().role !== 'view';
  const SHOWED = { yes: 'Yes', some: 'Some', no: 'No' };
  const area = (label, name, value) => h('label', { class: 'wide' }, label, h('textarea', { name, rows: 2, maxLength: 2000, value: value || '' }));

  const noteForm = (g, n = {}) => h('form', { class: 'add', onsubmit: onSubmit(v => {
      const rec = { went_well: v.went_well.trim() || null, needs_work: v.needs_work.trim() || null,
        note: v.note.trim() || null, focus_showed: v.focus_showed || null, key_ratings: keyRatingsFrom(g, v) };
      if (!Object.values(rec).some(x => Array.isArray(x) ? x.some(Boolean) : x)) throw new Error('Write something first.');
      return q(n.id ? db.from('game_notes').update(rec).eq('id', n.id)
        : db.from('game_notes').insert({ ...rec, game_id: g.id, team_id: state.teamId }));
    }, 'Notes saved.') },
    area('What went well', 'went_well', n.went_well),
    area('What needs work', 'needs_work', n.needs_work),
    h('fieldset', {}, h('legend', {}, 'Did our focus show up?'), Object.entries(SHOWED).map(([k, v]) =>
      h('label', { class: 'check' }, h('input', { type: 'radio', name: 'focus_showed', value: k, checked: n.focus_showed === k }), v))),
    keyRatingFields(g, n),
    area('Anything else', 'note', n.note),
    h('button', { class: 'primary' }, n.id ? 'Save changes' : 'Add my notes'));

  const noteList = g => {
    const mine = notes.filter(n => n.game_id === g.id);
    return h('details', { class: 'notes', open: state.openGame === g.id,
        ontoggle: e => { if (e.target.open) state.openGame = g.id; else if (state.openGame === g.id) state.openGame = null; } },
      h('summary', {}, 'Game notes (' + mine.length + ')'),
      mine.map(n => h('div', { class: 'note' },
        h('strong', {}, n.profiles?.display_name || 'Coach'),
        [['Went well', n.went_well], ['Needs work', n.needs_work], ['Focus showed up', SHOWED[n.focus_showed]], ...keyRatingLines(g, n), ['Also', n.note]]
          .filter(([, v]) => v).map(([k, v]) => h('div', {}, h('span', { class: 'muted' }, k + ': '), v)),
        n.author_id === state.user.id && h('button', { class: 'link', onclick: e => e.target.closest('.note').replaceWith(noteForm(g, n)) }, 'Edit'),
        (n.author_id === state.user.id || isHead()) && removeBtn('these notes', () => q(db.from('game_notes').delete().eq('id', n.id))))),
      h('p', { class: 'muted' }, 'Coaches on this team can read these. No medical info.'),
      // One set of notes per coach: once yours are in, use Edit.
      !mine.some(n => n.author_id === state.user.id) && noteForm(g));
  };

  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const result = g => g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D';
  const kickedOff = g => g.played_on < today || (g.played_on === today && g.kickoff && g.kickoff.slice(0, 5) <= now.toTimeString().slice(0, 5));

  const knockout = g => g.game_type === 'state_cup' || g.game_type === 'tournament';
  const hasPens = g => g.pens_us !== null && g.pens_us !== undefined;
  const pensFields = g => {
    if (!knockout(g)) return null;
    const asked = h('label', { class: 'check wide' }, h('input', { type: 'checkbox', name: 'pens', checked: hasPens(g) }), 'It went to penalties');
    const kicks = h('div', { class: 'pair' },
      field('Our penalties', { name: 'pus', type: 'number', min: 0, max: 99, inputMode: 'numeric', value: g.pens_us ?? '' }),
      field('Their penalties', { name: 'pthem', type: 'number', min: 0, max: 99, inputMode: 'numeric', value: g.pens_them ?? '' }));
    const wrap = h('div', { class: 'pens wide', hidden: true }, h('strong', {}, 'Level. Did this go to penalties?'), asked, kicks);
    const update = form => {
      const level = form.elements.us.value !== '' && form.elements.us.value === form.elements.them.value;
      wrap.hidden = !level;
      kicks.hidden = !form.elements.pens.checked;
      for (const i of [form.elements.pus, form.elements.pthem]) { i.disabled = !level || !form.elements.pens.checked; i.required = !i.disabled; }
    };
    wrap.sync = update;
    return wrap;
  };
  const scoreForm = g => {
    const pens = pensFields(g);
    const form = h('form', { class: 'add row', onsubmit: onSubmit(v => {
        if (v.pus !== undefined && v.pus === v.pthem) throw new Error('A shootout needs a winner. Check the penalty score.');
        return q(db.from('games').update({ our_score: Number(v.us), their_score: Number(v.them), summary: v.summary.trim() || null,
          pens_us: v.pus === undefined ? null : Number(v.pus), pens_them: v.pthem === undefined ? null : Number(v.pthem) }).eq('id', g.id));
      }, 'Score saved.') },
    h('div', { class: 'grow' }, h('strong', {}, fmt(g.played_on)), g.opponent ? ' vs ' + g.opponent : ''),
    field('Us', { name: 'us', type: 'number', min: 0, max: 99, required: true, inputMode: 'numeric', value: g.our_score ?? '' }),
    field('Them', { name: 'them', type: 'number', min: 0, max: 99, required: true, inputMode: 'numeric', value: g.their_score ?? '' }),
    field('Quick summary (optional)', { name: 'summary', maxLength: 280, value: g.summary || '' }),
    pens,
    h('button', { class: 'primary' }, 'Save score'),
    !scored(g) && h('button', { type: 'button', class: 'link', onclick: () => {
      if (confirm('Mark this game as cancelled?')) act(() => q(db.from('games').update({ cancelled: true }).eq('id', g.id)));
    } }, 'Not played'));
    if (pens) { form.addEventListener('input', () => pens.sync(form)); pens.sync(form); }
    return form;
  };

  // Game film: links to Veo, Hudl, YouTube and the like. Any coach on the team can add one.
  const videoList = g => {
    const mine = videos.filter(v => v.game_id === g.id);
    const url = draftBox('video-' + g.id, 'input', { maxLength: 500, inputMode: 'url', autocapitalize: 'none', placeholder: 'Veo, Hudl or YouTube link' });
    return fold('film-' + g.id, { class: 'notes' }, 'Game video (' + mine.length + ')',
      mine.map(v => h('div', { class: 'note' },
        linkBlock(v.url),
        h('div', { class: 'muted' }, 'Added by ' + (v.profiles?.display_name || 'Coach')),
        (v.added_by === state.user.id || isHead()) && removeBtn('this video link', () => q(db.from('game_videos').delete().eq('id', v.id))))),
      // One video per game for now: remove it to add a different one.
      mine.length === 0 && h('form', { class: 'add', onsubmit: e => {
          e.preventDefault();
          keepPlace(async () => {
            const link = webLink(url.value);
            if (!link) throw new Error('Paste a video link first.');
            await q(db.from('game_videos').insert({ game_id: g.id, team_id: state.teamId, url: link }));
            state.drafts.delete('video-' + g.id);
          }, 'Video link added.');
        } },
        h('label', { class: 'wide' }, 'Link', url),
        h('button', { class: 'primary' }, 'Add video')),
      h('p', { class: 'muted' }, 'Coaches on this team can see these links. The video site may ask them to sign in.'));
  };

  const played = g => onTeam && !g.cancelled && (scored(g) || kickedOff(g));
  const withNotes = g => played(g) && [videoList(g), noteList(g)];

  const row = g => h('div', { class: 'game' }, h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('strong', {}, fmt(g.played_on)), g.opponent ? ' vs ' + g.opponent : '',
      scored(g) && h('span', { class: 'badge score ' + result(g) }, result(g) + ' ' + g.our_score + ' to ' + g.their_score),
      hasPens(g) && h('span', { class: 'badge' }, (g.pens_us > g.pens_them ? 'Won ' : 'Lost ') + g.pens_us + ' to ' + g.pens_them + ' on penalties'),
      g.cancelled && h('span', { class: 'badge' }, 'Cancelled'),
      g.milestone && h('span', { class: 'badge milestone' }, '★ Building toward this'),
      g.summary && h('div', {}, g.summary),
      !scored(g) && !g.cancelled && g.keys?.length > 0 && h('div', {}, h('span', { class: 'muted' }, 'Keys: '), g.keys.join(' · ')),
      h('div', { class: 'muted' }, [TYPES[g.game_type], VENUES[g.venue] || 'Home or away not set', g.kickoff && clock(g.kickoff), g.location].filter(Boolean).join(', '))),
    isHead() && scored(g) && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(scoreForm(g)) }, 'Score'),
    isHead() && g.cancelled && h('button', { class: 'link', onclick: () => act(() => q(db.from('games').update({ cancelled: false }).eq('id', g.id))) }, 'Restore'),
    isHead() && !g.cancelled && !scored(g) && h('button', { class: 'link', 'aria-pressed': String(!!g.milestone),
      onclick: () => keepPlace(() => q(db.from('games').update({ milestone: !g.milestone }).eq('id', g.id)), g.milestone ? 'No longer building toward this game.' : 'Building toward this game. It shows on Home and the season map.') },
      g.milestone ? 'Unstar' : '★ Build toward this'),
    isHead() && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(
      h('form', { class: 'add row', onsubmit: onSubmit(v => q(db.from('games').update(gameRecord(v)).eq('id', g.id)), 'Saved.') },
        gameFields(g), h('button', { class: 'primary' }, 'Save'),
        removeBtn('the game on ' + fmt(g.played_on), () => q(db.from('games').delete().eq('id', g.id))),
        h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'))) }, 'Edit')), withNotes(g));

  if (only) {
    const g = games.find(x => x.id === only);
    const before = !g.cancelled && !scored(g);
    const keys = !g.cancelled && keysCard(g);
    return [before && keys, before && pregameCard(pregame, g, library), h('div', { class: 'card' }, !scored(g) && !g.cancelled && kickedOff(g) && isHead()
      ? h('div', { class: 'game' }, scoreForm(g), withNotes(g)) : row(g)), !before && keys];
  }

  const needsScore = games.filter(g => !g.cancelled && !scored(g) && kickedOff(g));
  const upcoming = games.filter(g => !g.cancelled && !scored(g) && !kickedOff(g));
  const past = games.filter(g => g.cancelled || scored(g)).reverse();
  const lastFive = games.filter(g => !g.cancelled && scored(g)).slice(-5);
  const form = lastFive.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Last ' + lastFive.length),
    h('div', { class: 'pair' }, lastFive.map(g => h('span', { class: 'result ' + result(g),
      title: fmt(g.played_on) + (g.opponent ? ' vs ' + g.opponent : '') }, result(g)))));
  const list = (title, items) => h('div', { class: 'card' }, h('h2', {}, title),
    items.length ? items.map(row) : emptyNote(title === 'Coming up' || /upcoming|next/i.test(title) ? 'No games on the schedule yet.' : 'Played games show here with their scores.'));

  if (mode === 'pregame') return [h('h1', {}, 'Pregame routine'),
    hint('What the team does before every game. Change it for one game from that game\'s page.'),
    isHead() || teamRoutine(pregame).length > 0 ? pregameCard(pregame, null, library) : emptyNote('No pregame routine yet. Your head coach sets it here.')];
  return [h('h1', {}, 'Games'),
    seasons.length === 0 && h('p', { class: 'muted' }, 'Set up a season first, then add games.'),
    form,
    needsScore.length > 0 && h('div', { class: 'card' }, h('h2', {}, needsScore.length === 1 ? 'How did it go?' : needsScore.length + ' games need a score'),
      needsScore.map(g => isHead() ? h('div', { class: 'game' }, scoreForm(g), withNotes(g)) : row(g))),
    list('Upcoming', upcoming),
    isHead() && seasons.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Add a game'),
      h('p', { class: 'muted' }, 'Only the date is required.'),
      h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('games').insert({
          season_id: v.season || seasons[0].id, team_id: state.teamId, ...gameRecord(v) })), 'Game added.') },
        seasons.length > 1 && pick('Season', 'season', seasons.map(x => [x.id, x.name])),
        gameFields(), h('button', { class: 'primary' }, 'Add game'))),
    past.length > 0 && list('Played', past)];
}

// An empty spot says what goes there and offers the next step, in one quiet line.
const emptyNote = (text, label, go) => h('p', { class: 'empty-note' }, text, label && go && [' ', h('button', { type: 'button', class: 'link', onclick: go }, label + ' ›')]);

// The menu: six tabs, each a job. Related screens share a tab and a switch at the top (see GROUPS).
const VIEWS = { home: ['Home', homeEntry], builder: ['Session Builder', builderView], phase: ['Phase', () => seasonView(false, null, 'phase')], season: ['Season', () => seasonView(false, null, 'season')],
  plan: ['This Week', planView], library: ['Library', libraryView], resources: ['Resources', resourcesView], reflections: ['Reflect', reflectionsView],
  roster: ['Players', rosterView], games: ['Games', () => gamesView()], pregame: ['Pregame routine', () => gamesView(null, 'pregame')], coaches: ['Staff', coachesView], feed: ['Feed', feedView], me: ['My profile', () => [h('h1', {}, 'My profile'), profileCard(), docSeesLink(), h('p', {}, h('a', { href: 'privacy.html', target: '_blank' }, 'Privacy notice'))]],
  rsvp: ['Are you coming?', rsvpView], docsees: ['What your DOC sees', docSeesView], activity: ['Activity', activityPage], help: ['How it works', helpView], news: ['What’s new', newsView], method: ['Methodology', methodView], idps: ['IDPs', idpsView], player: ['Player', playerView], idprate: ['IDP', idpRateView], handout: ['Player handout', handoutView], requests: ['Team requests', requestsView], feedback: ['Send feedback', feedbackView], inbox: ['Feedback', inboxView], standards: ['Standards', standardsView], guide: ['Set up', setupView], setup: ['Season setup', () => seasonView(true)], review: ['Review', reviewView] };
// A menu tab and the screens behind its switch. The tab opens the screen you last used there.
const GROUPS = [
  { tab: 'Home', keys: ['home'], also: ['rsvp', 'docsees'] },
  { tab: 'Plan', keys: ['builder', 'phase', 'season'], also: ['setup', 'plan'], labels: { builder: 'Practice' } },
  { tab: 'Library', keys: ['library', 'resources', 'method'], also: ['activity'], labels: { library: 'Activities' } },
  { tab: 'Games', keys: ['games', 'pregame'], labels: { games: 'Schedule' } },
  { tab: 'Reflect', keys: ['reflections'] },
  { tab: 'Team', keys: ['roster', 'idps', 'coaches'], also: ['player', 'idprate', 'handout'] },
  { tab: 'Feed', keys: ['feed'] }];
const groupOf = key => GROUPS.find(g => g.keys.includes(key) || g.also?.includes(key));
state.lastIn ||= {};
// The Practice button: today's practice or the next one, across every team you coach.
async function upcomingPractices() {
  const mine = new Set(state.teams.filter(t => t.role !== 'view').map(t => t.id));
  const today = todayIso();
  return (await q(db.from('planned_sessions').select('id,team_id,season_id,session_on,cancelled').in('team_id', [...mine]).gte('session_on', today)
    .order('session_on').limit(40))).filter(s => mine.has(s.team_id) && s.session_on >= today && !s.cancelled)
    .sort((a, b) => a.session_on.localeCompare(b.session_on));
}

async function openPractice() {
  const today = todayIso();
  let rows = await upcomingPractices();
  // A team picked from the team menu (or This team on Home) means that team's practice; it falls back to the
  // other teams only when this one has nothing coming up. Otherwise whichever team practices first.
  const ownTeam = state.teamPicked || state.homeScope === 'team';
  if (ownTeam && rows.some(s => s.team_id === state.teamId)) rows = rows.filter(s => s.team_id === state.teamId);
  if (!rows.length) { goTo('plan'); state.flash = { text: 'No practice coming up yet.' }; return render(); }
  let next = rows.filter(s => s.session_on === rows[0].session_on);
  if (next.length > 1) { // two teams the same day: earliest start first, then the team you are looking at
    const starts = await Promise.all(next.map(s => practiceTimes(s, [])));
    const order = next.map((s, n) => ({ s, at: starts[n].from ?? 1440, here: s.team_id === state.teamId ? 0 : 1 }));
    next = order.sort((a, b) => a.at - b.at || a.here - b.here).map(x => x.s);
  }
  const hash = hrefOf('practice', next[0].id);
  if (location.hash === hash) render(); else location.hash = hash;
}

let renderCount = 0;
async function render() {
  // A thin bar across the top while a screen loads (app.css shows it only if the wait is noticeable).
  const mine = ++renderCount;
  document.body.classList.add('loading');
  if (state.user && team()) { reopenPlace(); recordPlace(); }
  try {
    await renderScreen(() => mine !== renderCount);
    if (mine === renderCount && state.user && team()) settlePlace();
  }
  finally { if (mine === renderCount) document.body.classList.remove('loading'); }
}

// stale(): a newer tap has started another screen, so this one is dropped instead of drawing over it.
async function renderScreen(stale) {
  if (!state.user) return signInScreen();
  const signOut = h('button', { onclick: () => db.auth.signOut() }, 'Sign out');
  if (!team()) return noTeamScreen(); // invited, or asking to start a team
  if (team().plan === 'essentials') return essentialsScreen(stale).catch(e => { reportCrash(e); root.replaceChildren(h('div', { class: 'msg error' }, 'Could not load: ' + e.message)); });
  let body;
  state.head = null; // a screen can give its own title, subtitle and button
  const people = loadPeople().catch(() => { state.people = new Map(); }); // faces are never worth blocking a screen
  if (state.peopleTeam !== state.teamId) await people; // first time for a team: the screen needs them as it draws
  const route = detailRoute();
  try { body = [await (route ? detailView(route) : VIEWS[state.tab][1]())].flat(); }
  catch (e) { reportCrash(e); body = [h('div', { class: 'msg error' }, 'Could not load: ' + e.message)]; }
  await people;
  state.peopleTeam = state.teamId;
  await splashDone;
  if (stale()) return;
  const heading = body[0]?.tagName === 'H1' ? body.shift() : null;
  const head = state.head || { title: heading?.textContent || VIEWS[state.tab][0] };
  const teamSelect = () => state.teams.length > 1 && h('select', { 'aria-label': 'Team', onchange: e => { closeDetail(); state.teamId = e.target.value; state.teamPicked = true; state.flash = null; render(); } },
    state.teams.map(t => h('option', { value: t.id, selected: t.id === state.teamId }, t.name)));
  const group = groupOf(state.tab);
  if (group) state.lastIn[group.tab] = group.keys.includes(state.tab) ? state.tab : state.lastIn[group.tab];
  const tabs = GROUPS.filter(g => g.tab !== 'Feed' || onTeam() || state.docClubs.length)
    .map(g => [g.tab === 'Plan' ? 'builder' : state.lastIn[g.tab] || g.keys[0], [g.tab], g]);
  const admin = [state.editor && ['requests', 'Team requests'], state.editor && ['inbox', 'Feedback'], state.editor && ['standards', 'Standards'], state.docClubs.length && ['review', 'Review']].filter(Boolean);
  const main = ['home', 'feed']; // on a phone these sit in the bottom bar with Practice, the rest under More
  const running = !bigScreen.matches && route?.[1] === 'practice'; // the phone bar lights Practice, not the tab behind it
  const nav = h('nav', {},
    h('img', { class: 'nav-brand', src: 'brand/fieldwork-soccer-menu-chalk.svg', alt: 'Fieldwork Soccer' }),
    state.teams.length > 1 ? null : h('div', { class: 'team' }, teamLogo(team(), 'nav-logo'), team().name, team().motto && h('div', { class: 'motto' }, team().motto)),
    teamSelect(),
    h('hr'),
    tabs.map(([key, [label], g]) => [h('button', { class: (main.includes(key) ? 'main-tab' : 'extra') + (g === group && g.keys.length > 1 ? ' has-subs' : ''),
      'aria-current': g === group && !route && !running && g.keys.length < 2 ? 'page' : null,
      onclick: () => { if (key === 'builder') state.builder = null; goTo(key); } }, label), // from the menu, Session Builder opens the next practice to plan
      // The screens behind a tab, listed under it: on a Mac or iPad only under the tab you're in; on a phone, all of them under More.
      g.keys.length > 1 && g.keys.map(k => h('button', { class: 'extra subnav' + (g === group ? ' sub-here' : ''),
        'aria-current': !route && (state.tab === k || (k === 'season' && state.tab === 'setup') || (k === 'library' && state.tab === 'activity') || (k === 'roster' && (state.tab === 'player' || state.tab === 'handout')) || (k === 'idps' && state.tab === 'idprate')) ? 'page' : null,
        onclick: () => { if (k === 'builder') state.builder = null; goTo(k); } }, g.labels?.[k] || VIEWS[k][0])),
      key === 'home' && h('button', { class: 'phone-only', 'aria-current': running ? 'page' : null, onclick: openPractice }, 'Practice')]),
    admin.length > 0 && h('div', { class: 'admin-tabs' }, h('div', { class: 'extra admin-label' }, 'Admin'), admin.map(([key, label]) =>
      h('button', { class: 'extra', 'aria-current': state.tab === key ? 'page' : null, onclick: () => goTo(key) }, label))),
    h('button', { class: 'more', 'aria-current': running || main.includes(state.tab) || state.tab === 'rsvp' || state.tab === 'docsees' || route ? null : 'page', 'aria-expanded': 'false',
      onclick: e => e.target.setAttribute('aria-expanded', String(nav.classList.toggle('open'))) }, 'More'),
    h('div', { class: 'me' }, h('button', { type: 'button', class: 'myself', onclick: () => goTo('me'), title: 'My profile' }, avatar(state.user.id, state.name, 'small'), state.name),
      h('button', { type: 'button', class: 'help-link', 'aria-current': state.tab === 'help' ? 'page' : null, onclick: () => goTo('help') }, 'How it works'),
      h('button', { type: 'button', class: 'help-link', 'aria-current': state.tab === 'feedback' ? 'page' : null, onclick: openFeedback }, 'Send feedback'),
      h('button', { type: 'button', class: 'help-link', 'aria-current': state.tab === 'news' ? 'page' : null, onclick: () => goTo('news') }, 'What’s new'),
      h('button', { type: 'button', class: 'help-link', onclick: () => window.open('alpha.html', '_blank', 'noopener') }, 'Alpha guide'), signOut));
  const atHome = state.tab === 'home' && !route;
  root.replaceChildren(h('div', { class: 'shell' + (atHome && head.menu ? ' on-home' : '') }, nav,
    h('main', { class: !route && (['home', 'builder', 'season', 'phase', 'idps', 'player', 'idprate'].includes(state.tab) || (state.tab === 'plan' && bigScreen.matches)) ? 'wide' : null },
      h('header', { class: 'pagehead' + (atHome ? ' branded' : '') }, atHome && h('img', { class: 'head-brand', src: 'brand/fieldwork-soccer-horizontal-chalk.svg?v=2', alt: 'Fieldwork Soccer' }), teamLogo(team(), 'head-logo'), atHome && head.menu, h('div', { class: 'grow' }, !(atHome && head.menu) && teamSelect(), atHome && state.teams.length < 2 && h('div', { class: 'head-team' }, team().name),
        h('div', { class: 'eyebrow' }, state.teams.length > 1 && h('span', { class: 'who' }, team().name + ' · '), APP_CONFIG.label),
        h('h1', {}, head.title),
        head.sub && h('div', { class: 'sub' }, head.sub)), !atHome && head.action),
      offlineBanner(), flash(), body), !route && sketchFloat()));
  settleSketch();
  if (state.focus) root.querySelector('form.add:not(.row) [name=' + state.focus + ']')?.focus();
  state.focus = null;
  state.flash = null;
  warmOffline();
}

// The launch animation gets to finish once per visit; a slow load has already used up its time.
const splashDone = new Promise(done => {
  let seen = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { seen ||= !!sessionStorage.getItem('splash'); sessionStorage.setItem('splash', '1'); } catch (e) { /* no storage: play it */ }
  setTimeout(done, seen ? 0 : Math.max(0, 1500 - performance.now()));
});

async function start(session) {
  state.user = session?.user || null;
  if (state.user) {
    try {
      // Joining by invite needs a signal. Teams load alongside, and once more if an invite was just used.
      const claimed = navigator.onLine ? q(db.rpc('claim_invites')).catch(() => 0) : 0;
      const teamsRead = early(loadTeams());
      if (await claimed) { await teamsRead.catch(() => {}); await loadTeams(); } else await teamsRead;
      if (navigator.onLine) {
        // Home doesn't wait for these. Screens that show the library wait for the sync themselves (libraryRows).
        state.syncing = loadStarter().then(syncLibraries).catch(() => {});
        publishDueReviews().then(n => { if (n && !document.activeElement?.closest?.('form, textarea')) render(); });
      }
    } catch (e) { state.flash = { text: e.message, error: true }; }
  } else { state.teams = []; state.teamId = null; }
  recordVisit();
  if (!state.user || !team()) await splashDone; // other screens load behind the animation
  await render();
}

let current;
db.auth.onAuthStateChange((event, session) => {
  if (!session && event === 'INITIAL_SESSION' && !navigator.onLine) session = storedSession();
  const id = session?.user?.id || null;
  checkOwner(id);
  if (id === current) return; // token refreshes should not redraw a half-typed form
  current = id;
  setTimeout(() => start(session), 0);
});
// A bad or expired link comes back with the reason in the address.
const problem = new URLSearchParams(location.hash.slice(1)).get('error_description');
if (problem) state.flash = { text: problem, error: true };

// Safari does not always move on Tab (seen on iPad), so move between form fields ourselves.
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  const form = e.target.closest?.('form');
  if (!form) return;
  const stops = [...form.querySelectorAll('input,select,textarea,button.primary')].filter(el => !el.disabled && el.offsetParent);
  const next = stops[stops.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
  if (next) { e.preventDefault(); next.focus(); }
});

// The tapped menu button lights up at once, before its screen has loaded.
document.addEventListener('click', e => {
  const hit = e.target.closest?.('.shell > nav button:not(.more):not(.help-link):not(.myself)');
  if (!hit || hit.closest('.me')) return;
  hit.parentElement.closest('nav').querySelectorAll('[aria-current]').forEach(b => b.removeAttribute('aria-current'));
  hit.setAttribute('aria-current', 'page');
}, true);
