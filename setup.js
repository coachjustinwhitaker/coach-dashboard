'use strict';
// Guided setup for a head coach: one step per screen, saved as it goes, resumable.
// Order (Justin, Dec 14): team, season, schedule, block plan, phases and themes, roster, coaches.
// Coaches come last so the head coach gets through the setup before inviting anyone.

const SETUP_STEPS = [
  { key: 'team', title: 'Team', help: 'Name, motto and logo. You can change these any time on the Team tab.', optional: true },
  { key: 'season', title: 'Season', help: 'Name the season and set the first practice. The last day can wait.' },
  { key: 'schedule', title: 'Schedule', help: 'Add each day you practice, your usual game day, and any breaks.' },
  { key: 'plan', title: 'Block plan', help: 'How many practices each block gets. The default suits your age group; build it and change it later if you like.' },
  { key: 'phases', title: 'Phases and themes', help: 'Optional. Group the season into phases and give weeks a theme. Easy to come back to on Season.', optional: true },
  { key: 'roster', title: 'Roster', help: 'Paste your roster from a spreadsheet or add players one at a time. Only names, number and a parent email are kept.' },
  { key: 'coaches', title: 'Coaches', help: 'Invite your assistants. They get a sign-in email and join the team.', optional: true },
];

// Skipped or finished optional steps, remembered on this device only.
const skipKey = () => 'setup-done-' + state.teamId;
function setupMarks() { try { return new Set(JSON.parse(localStorage.getItem(skipKey()) || '[]')); } catch (e) { return new Set(); } }
function markSetup(key) { try { const s = setupMarks(); s.add(key); localStorage.setItem(skipKey(), JSON.stringify([...s])); } catch (e) { /* storage off: fine */ } }

// What is already done, read from the team's own data.
async function setupStatus() {
  const of = (table, cols = 'id') => q(db.from(table).select(cols).eq('team_id', state.teamId));
  const [seasons, rules, sessions, phases, members, invites] = await Promise.all([
    q(db.from('seasons').select('id,name,starts_on,ends_on,plan_mix').eq('team_id', state.teamId).order('starts_on', { ascending: false })),
    of('schedule_rules', 'id,season_id,kind,weekday,start_time,end_time,location,effective_from,effective_to'),
    of('planned_sessions', 'id,season_id'),
    of('season_phases', 'id,season_id'),
    of('team_members', 'user_id'),
    q(db.from('team_invites').select('id').eq('team_id', state.teamId).is('claimed_at', null))]);
  const players = await q(db.from('players').select('id').eq('home_team_id', state.teamId));
  const season = seasons.find(s => s.id === state.seasonId) || seasons[0];
  const sid = season?.id;
  const marks = setupMarks();
  const t = team();
  const done = {
    team: marks.has('team') || !!(t.logo_path || t.motto),
    season: !!season,
    schedule: rules.some(r => r.season_id === sid && r.kind === 'practice'),
    plan: sessions.some(s => s.season_id === sid),
    phases: marks.has('phases') || phases.some(p => p.season_id === sid),
    roster: players.length > 0,
    coaches: marks.has('coaches') || members.length > 1 || invites.length > 0,
  };
  return { season, rules: rules.filter(r => r.season_id === sid), done, count: SETUP_STEPS.filter(s => done[s.key]).length };
}

// Home shows this until the steps a team cannot run without are done.
async function setupBanner() {
  if (!isHead()) return null;
  const st = await setupStatus();
  const needed = ['season', 'schedule', 'plan', 'roster'];
  if (needed.every(k => st.done[k])) return null;
  const next = SETUP_STEPS.findIndex(s => !st.done[s.key]);
  return h('div', { class: 'card setup-banner' },
    h('h2', {}, 'Set up your season'),
    h('p', {}, st.count + ' of ' + SETUP_STEPS.length + ' steps done. Next: ' + SETUP_STEPS[next].title + '.'),
    h('button', { type: 'button', class: 'primary', onclick: () => { state.setupStep = SETUP_STEPS[next].key; goTo('guide'); } },
      st.count ? 'Keep going' : 'Start setup'));
}

async function setupView() {
  if (!isHead()) return [h('h1', {}, 'Set up'), h('p', { class: 'muted' }, 'Only the head coach sets up the season.')];
  const st = await setupStatus();
  const n = Math.max(0, SETUP_STEPS.findIndex(s => s.key === state.setupStep));
  const stepDef = SETUP_STEPS[n];
  const go = k => { state.setupStep = SETUP_STEPS[k].key; render(); window.scrollTo(0, 0); };
  const needsSeason = ['schedule', 'plan', 'phases'].includes(stepDef.key) && !st.season;
  const needsDays = ['plan', 'phases'].includes(stepDef.key) && !st.done.schedule;
  const needsPlan = stepDef.key === 'phases' && !st.done.plan;

  let body;
  if (needsSeason) body = h('p', { class: 'warn' }, 'Set up the season first.');
  else if (needsDays) body = h('p', { class: 'warn' }, 'Add at least one practice day in the schedule first.');
  else if (needsPlan) body = h('p', { class: 'warn' }, 'Build the block plan first.');
  else if (stepDef.key === 'team') body = [teamCard(), teamLogoCard()];
  else if (stepDef.key === 'season') body = seasonStep(st.season);
  else if (stepDef.key === 'schedule') body = await seasonView(true, 'schedule');
  else if (stepDef.key === 'plan' || stepDef.key === 'phases') {
    const breaks = await q(db.from('season_breaks').select('*').eq('season_id', st.season.id));
    const p = await planTools(st.season, st.rules, breaks, stepDef.key === 'plan');
    body = stepDef.key === 'plan' ? [st.done.plan && h('p', { class: 'ok' }, 'Plan built. You can change the levels or rebuild below.'), p.tools]
      : [phaseSetup(st.season, await q(db.from('season_phases').select('*').eq('season_id', st.season.id))), p.phases];
  } else if (stepDef.key === 'roster') body = (await rosterView()).slice(1);
  else body = (await coachesView()).filter(el => el?.querySelector?.('h2')?.textContent?.match(/Coaches|Invite/));

  const chips = h('ol', { class: 'setup-steps' }, SETUP_STEPS.map((s, k) => h('li', {},
    h('button', { type: 'button', class: 'chip', 'aria-current': k === n ? 'step' : null, onclick: () => go(k) },
      (st.done[s.key] ? '✓ ' : (k + 1) + '. ') + s.title))));
  const last = n === SETUP_STEPS.length - 1;
  const nav = h('div', { class: 'setup-nav' },
    n > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => go(n - 1) }, 'Back'),
    h('div', { class: 'grow' }),
    stepDef.optional && !st.done[stepDef.key] && h('button', { type: 'button', class: 'link', onclick: () => { markSetup(stepDef.key); last ? goTo('home') : go(n + 1); } }, 'Skip for now'),
    h('button', { type: 'button', class: 'primary', onclick: () => {
      if (stepDef.optional) markSetup(stepDef.key);
      if (last) { goTo('home'); state.flash = { text: 'Setup done. You can change any of it later.' }; } else go(n + 1);
    } }, last ? 'Finish' : 'Next'));

  state.head = { title: 'Set up your season', sub: 'Step ' + (n + 1) + ' of ' + SETUP_STEPS.length + ' · ' + stepDef.title };
  return [chips, hint(stepDef.help), body, nav];
}

// Create the season, or change its name and dates.
function seasonStep(s) {
  const f = (label, props) => field(label, props);
  return h('div', { class: 'card' }, h('h2', {}, s ? s.name : 'New season'),
    h('form', { class: 'add', onsubmit: onSubmit(async v => {
        if (v.to && v.to < v.from) throw new Error('The last day needs to be after the first practice.');
        const rec = { name: v.name.trim(), starts_on: v.from, ends_on: v.to || null };
        if (s) await q(db.from('seasons').update(rec).eq('id', s.id));
        else { const row = await q(db.from('seasons').insert({ team_id: state.teamId, ...rec }).select('id').single()); state.seasonId = row.id; }
      }, s ? 'Season saved.' : 'Season added. Next: the schedule.') },
      f('Season name', { name: 'name', required: true, placeholder: 'Spring', value: s?.name || '' }),
      f('First practice', { name: 'from', type: 'date', required: true, value: s?.starts_on || '' }),
      f('Last day (optional)', { name: 'to', type: 'date', value: s?.ends_on || '' }),
      h('button', { class: 'primary' }, s ? 'Save season' : 'Add season')));
}
