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
// Simple by default (Dec 15): one screen builds the season, the app chooses the rest.
// The full steps stay one tap away under More details.
const QUICK_STEPS = [
  { key: 'quick', title: 'Season', help: 'Dates and practice days. The app builds the block plan for you.' },
  SETUP_STEPS.find(s => s.key === 'roster'),
  SETUP_STEPS.find(s => s.key === 'coaches'),
];
const fullSetup = () => { try { return localStorage.getItem('setup-full') === '1'; } catch (e) { return false; } };
function setFullSetup(on) { try { localStorage.setItem('setup-full', on ? '1' : '0'); } catch (e) { /* storage off */ } }
const setupSteps = () => fullSetup() ? SETUP_STEPS : QUICK_STEPS;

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
  done.quick = done.season && done.schedule && done.plan;
  return { season, rules: rules.filter(r => r.season_id === sid), done, count: setupSteps().filter(s => done[s.key]).length };
}

// Home shows this until the steps a team cannot run without are done.
async function setupBanner() {
  if (!isHead()) return null;
  const st = await setupStatus();
  const needed = ['season', 'schedule', 'plan', 'roster'];
  if (needed.every(k => st.done[k])) return null;
  const steps = setupSteps();
  const next = Math.max(0, steps.findIndex(s => !st.done[s.key]));
  return h('div', { class: 'card setup-banner' },
    h('h2', {}, 'Set up your season'),
    h('p', {}, st.count + ' of ' + steps.length + ' steps done. Next: ' + steps[next].title + '.'),
    h('button', { type: 'button', class: 'primary', onclick: () => { state.setupStep = steps[next].key; goTo('guide'); } },
      st.count ? 'Keep going' : 'Start setup'));
}

async function setupView() {
  if (!isHead()) return [h('h1', {}, 'Set up'), h('p', { class: 'muted' }, 'Only the head coach sets up the season.')];
  const st = await setupStatus();
  const SETUP = setupSteps();
  const n = Math.max(0, SETUP.findIndex(s => s.key === state.setupStep));
  const stepDef = SETUP[n];
  const go = k => { state.setupStep = SETUP[k].key; render(); window.scrollTo(0, 0); };
  const needsSeason = ['schedule', 'plan', 'phases'].includes(stepDef.key) && !st.season;
  const needsDays = ['plan', 'phases'].includes(stepDef.key) && !st.done.schedule;
  const needsPlan = stepDef.key === 'phases' && !st.done.plan;
  const switchMode = h('p', { class: 'mode-switch' }, h('button', { type: 'button', class: 'link', onclick: () => {
      setFullSetup(!fullSetup());
      state.setupStep = fullSetup() ? 'season' : 'quick';
      render(); window.scrollTo(0, 0);
    } }, fullSetup() ? 'Back to simple setup' : 'More details: block mix, levels, phases, breaks'));

  let body;
  if (needsSeason) body = h('p', { class: 'warn' }, 'Set up the season first.');
  else if (needsDays) body = h('p', { class: 'warn' }, 'Add at least one practice day in the schedule first.');
  else if (needsPlan) body = h('p', { class: 'warn' }, 'Build the block plan first.');
  else if (stepDef.key === 'quick') body = await quickSeason(st);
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

  const chips = h('ol', { class: 'setup-steps' }, SETUP.map((s, k) => h('li', {},
    h('button', { type: 'button', class: 'chip', 'aria-current': k === n ? 'step' : null, onclick: () => go(k) },
      (st.done[s.key] ? '✓ ' : (k + 1) + '. ') + s.title))));
  const last = n === SETUP.length - 1;
  const nav = h('div', { class: 'setup-nav' },
    n > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => go(n - 1) }, 'Back'),
    h('div', { class: 'grow' }),
    stepDef.optional && !st.done[stepDef.key] && h('button', { type: 'button', class: 'link', onclick: () => { markSetup(stepDef.key); last ? goTo('home') : go(n + 1); } }, 'Skip for now'),
    h('button', { type: 'button', class: 'primary', onclick: () => {
      if (stepDef.optional) markSetup(stepDef.key);
      if (last) { goTo('home'); state.flash = { text: 'Setup done. You can change any of it later.' }; } else go(n + 1);
    } }, last ? 'Finish' : 'Next'));

  state.head = { title: 'Set up your season', sub: 'Step ' + (n + 1) + ' of ' + SETUP.length + ' · ' + stepDef.title };
  return [chips, hint(stepDef.help), body, nav, switchMode];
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

// The simple season step: name, dates, practice days and times, game day. One button builds it all.
// The block mix, levels (all Introduction) and the Me & the Ball opening are chosen for the coach.
async function quickSeason(st) {
  const s = st.season;
  const practice = st.rules.filter(r => r.kind === 'practice');
  const game = st.rules.find(r => r.kind === 'game');
  const first = practice[0];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const days = h('fieldset', { class: 'wide days' }, h('legend', {}, 'Practice days'),
    order.map(i => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'day' + i, checked: practice.some(r => r.weekday === i) }), DAYS[i].slice(0, 3))));
  // Most teams practice at one time. A day that differs gets its own times under the fold.
  const timeOf = i => practice.find(r => r.weekday === i);
  const differs = i => { const r = timeOf(i); return r && first && (r.start_time !== first.start_time || r.end_time !== first.end_time); };
  const perDay = order.map(i => h('div', { class: 'pair day-time', 'data-day': i, hidden: !practice.some(r => r.weekday === i) },
    h('strong', {}, DAYS[i]),
    field('Start', { name: 'start' + i, type: 'time', value: differs(i) ? timeOf(i).start_time.slice(0, 5) : '' }),
    field('End', { name: 'end' + i, type: 'time', value: differs(i) ? timeOf(i).end_time.slice(0, 5) : '' })));
  const showDays = () => perDay.forEach(row => { row.hidden = !days.querySelector('input[name=day' + row.dataset.day + ']').checked; });
  days.addEventListener('change', showDays);
  const save = async v => {
    const picked = order.filter(i => v['day' + i] === 'on');
    if (!picked.length) throw new Error('Pick at least one practice day.');
    const times = i => ({ start: v['start' + i] || v.start, end: v['end' + i] || v.end });
    if (picked.some(i => times(i).end <= times(i).start)) throw new Error('End time needs to be after start time.');
    if (v.to && v.to < v.from) throw new Error('The last day needs to be after the first practice.');
    const rec = { name: v.name.trim(), starts_on: v.from, ends_on: v.to || null };
    let season;
    if (s) {
      await q(db.from('seasons').update(rec).eq('id', s.id));
      season = await q(db.from('seasons').select('*').eq('id', s.id).single());
      await q(db.from('schedule_rules').delete().eq('season_id', s.id).in('kind', ['practice', 'game']));
    } else {
      season = await q(db.from('seasons').insert({ team_id: state.teamId, ...rec }).select('*').single());
      state.seasonId = season.id;
    }
    const ids = { season_id: season.id, team_id: state.teamId, effective_from: season.starts_on, effective_to: null };
    const rows = picked.map(i => ({ ...ids, kind: 'practice', weekday: i, start_time: times(i).start, end_time: times(i).end, location: v.location.trim() || null }));
    if (v.game !== '') rows.push({ ...ids, kind: 'game', weekday: Number(v.game), start_time: null, end_time: null, location: null });
    const rules = await q(db.from('schedule_rules').insert(rows).select('*'));
    const breaks = await q(db.from('season_breaks').select('*').eq('season_id', season.id));
    const sessions = await q(db.from('planned_sessions').select('*').eq('season_id', season.id));
    await buildPlan(season, rules, breaks, sessions, { mix: season.plan_mix || DEFAULT_MIX });
    state.setupStep = 'roster';
  };
  const form = h('form', { class: 'add', onsubmit: e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.target));
      if (st.done.plan && !confirm('Rebuild ' + s.name + '? This replaces the practice days and upcoming practices. Plans on practices that keep the same block stay.')) return;
      e.target.querySelector('button.primary').disabled = true;
      act(() => save(v), 'Season built. Next: your roster.');
    } },
    field('Season name', { name: 'name', required: true, placeholder: 'Spring', value: s?.name || '' }),
    field('First practice', { name: 'from', type: 'date', required: true, value: s?.starts_on || '' }),
    field('Last day (optional)', { name: 'to', type: 'date', value: s?.ends_on || '' }),
    days,
    h('div', { class: 'pair' },
      field('Start time', { name: 'start', type: 'time', required: true, value: first?.start_time?.slice(0, 5) || '17:30' }),
      field('End time', { name: 'end', type: 'time', required: true, value: first?.end_time?.slice(0, 5) || '19:00' })),
    h('details', { class: 'wide', open: order.some(differs) }, h('summary', {}, 'Different times on some days?'),
      hint('Leave a day blank to use the times above.'), perDay),
    h('div', { class: 'wide quick-line' }, field('Location (optional)', { name: 'location', value: first?.location || '' })),
    h('div', { class: 'wide quick-line' }, pick('Usual game day', 'game', [['', 'None'], ...order.map(i => [i, DAYS[i]])], game ? game.weekday : 6)),
    h('div', { class: 'wide build-row' },
      h('button', { class: 'primary' }, s ? 'Rebuild my season' : 'Build my season'),
      h('p', { class: 'muted small' }, 'The app picks the block mix and opens with Me & the Ball. Every block starts at Introduction. No last day plans 16 weeks.')));
  return h('div', { class: 'card' }, h('h2', {}, s ? s.name : 'New season'),
    st.done.quick && h('p', { class: 'ok' }, 'Built. Change anything here and rebuild, or move on.'),
    form);
}
