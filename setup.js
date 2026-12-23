'use strict';
// Guided setup for a head coach: one step per screen, saved as it goes, resumable.
// Order (Justin, Dec 14): team, season, block plan, phases and themes, roster, coaches.
// Season and schedule are one screen, the same one the simple setup uses (Dec 15).
// Coaches come last so the head coach gets through the setup before inviting anyone.

const SETUP_STEPS = [
  { key: 'team', title: 'Team', help: 'Name, motto and logo. You can change these any time on the Team tab.', optional: true },
  { key: 'quick', title: 'Season', help: 'Dates and practice days, then any breaks, part-season days or specialty sessions.' },
  { key: 'plan', title: 'Block plan', help: 'Choose where your team needs more or less work. Normal everywhere is a balanced season.' },
  { key: 'phases', title: 'Phases and themes', help: 'Optional. Group the season into phases and give weeks a theme. Easy to come back to on Season.', optional: true },
  { key: 'roster', title: 'Roster', help: 'Paste your roster from a spreadsheet or add players one at a time. Only names, number and a parent email are kept.' },
  { key: 'routine', title: 'Practice routine', help: 'Optional. What every practice starts and ends with, like a dynamic warm-up and a closing scrimmage. It fills each new practice, and you build the middle. Easy to change later on Season.', optional: true },
  { key: 'coaches', title: 'Coaches', help: 'Invite your assistants. They get a sign-in email and join the team.', optional: true },
];
// Simple by default (Dec 15): one screen builds the season, the app chooses the rest.
// The full steps stay one tap away under More details.
const QUICK_STEPS = [
  { key: 'quick', title: 'Season', help: 'Dates and practice days. The app builds the block plan for you.' },
  SETUP_STEPS.find(s => s.key === 'roster'),
  SETUP_STEPS.find(s => s.key === 'routine'),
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
  const [seasons, rules, sessions, phases, members, invites, routine] = await Promise.all([
    q(db.from('seasons').select('id,name,starts_on,ends_on,plan_mix').eq('team_id', state.teamId).order('starts_on', { ascending: false })),
    of('schedule_rules', 'id,season_id,kind,title,weekday,start_time,end_time,location,effective_from,effective_to'),
    of('planned_sessions', 'id,season_id,slot'),
    of('season_phases', 'id,season_id'),
    of('team_members', 'user_id'),
    q(db.from('team_invites').select('id').eq('team_id', state.teamId).is('claimed_at', null)), of('practice_routine')]);
  const players = await q(db.from('players').select('id').eq('home_team_id', state.teamId));
  const season = seasons.find(s => s.id === state.seasonId && seasonStatus(s) !== 'past') || defaultSeason(seasons.filter(s => seasonStatus(s) !== 'past'));
  const sid = season?.id;
  const marks = setupMarks();
  const t = team();
  const done = {
    team: marks.has('team') || !!(t.logo_path || t.motto),
    season: !!season,
    schedule: rules.some(r => r.season_id === sid && r.kind === 'practice'),
    plan: sessions.some(s => s.season_id === sid && (s.slot || 'team') === 'team'), // specialty sessions are not the block plan
    phases: marks.has('phases') || phases.some(p => p.season_id === sid),
    roster: players.length > 0,
    routine: marks.has('routine') || routine.length > 0,
    coaches: marks.has('coaches') || members.length > 1 || invites.length > 0,
  };
  done.quick = done.season && done.schedule && (fullSetup() || done.plan); // the detailed setup has its own Block plan step
  return { season, hadSeason: seasons.length > 0, rules: rules.filter(r => r.season_id === sid), done, count: setupSteps().filter(s => done[s.key]).length };
}

// Home shows this until the steps a team cannot run without are done.
async function setupBanner() {
  if (!isHead()) return null;
  const st = await setupStatus();
  const needed = ['season', 'schedule', 'plan', 'roster'];
  if (needed.every(k => st.done[k])) return null;
  const steps = setupSteps();
  const next = Math.max(0, steps.findIndex(s => !st.done[s.key]));
  const over = !st.done.season && st.hadSeason;
  return h('div', { class: 'card callout setup-banner' },
    h('h2', {}, over ? 'Set up your next season' : 'Set up your season'),
    h('p', {}, st.count + ' of ' + steps.length + ' steps done. Next: ' + steps[next].title + '.'),
    h('button', { type: 'button', class: 'primary', onclick: () => { state.setupStep = steps[next].key; goTo('guide'); } },
      st.count ? 'Keep going' : 'Start setup'));
}

async function setupView() {
  if (!isHead()) return [h('h1', {}, 'Set up'), h('p', { class: 'muted' }, 'Only the head coach sets up the season.')];
  state.pendingImport = null; // a preview from another screen never counts
  const st = await setupStatus();
  const SETUP = setupSteps();
  const n = Math.max(0, SETUP.findIndex(s => s.key === state.setupStep));
  const stepDef = SETUP[n];
  const go = k => { state.setupStep = SETUP[k].key; if (state.keepFlash) { state.flash = state.keepFlash; state.keepFlash = null; } render(); window.scrollTo(0, 0); };
  const needsSeason = ['plan', 'phases'].includes(stepDef.key) && !st.season;
  const needsDays = ['plan', 'phases'].includes(stepDef.key) && !st.done.schedule;
  const needsPlan = stepDef.key === 'phases' && !st.done.plan;
  const switchMode = h('p', { class: 'mode-switch' }, h('button', { type: 'button', class: 'link', onclick: () => {
      setFullSetup(!fullSetup());
      state.setupStep = 'quick';
      render(); window.scrollTo(0, 0);
    } }, fullSetup() ? 'Back to simple setup' : 'More details: block mix, levels, phases, breaks'));

  let body;
  if (needsSeason) body = h('p', { class: 'warn' }, 'Set up the season first.');
  else if (needsDays) body = h('p', { class: 'warn' }, 'Add at least one practice day in the schedule first.');
  else if (needsPlan) body = h('p', { class: 'warn' }, 'Build the block plan first.');
  else if (stepDef.key === 'quick') body = [await quickSeason(st), fullSetup() && st.season && await seasonExtras(st)];
  else if (stepDef.key === 'team') body = [teamCard(), teamLogoCard()];
  else if (stepDef.key === 'plan' || stepDef.key === 'phases') {
    const breaks = await q(db.from('season_breaks').select('*').eq('season_id', st.season.id));
    const p = await planTools(st.season, st.rules, breaks, stepDef.key === 'plan', stepDef.key === 'plan');
    body = stepDef.key === 'plan' ? [st.done.plan && h('p', { class: 'ok' }, 'Your plan is built with a balanced season. Change the emphasis and rebuild if your team needs it.'), p.tools]
      : [p.rebalance, phaseSetup(st.season, await q(db.from('season_phases').select('*').eq('season_id', st.season.id)), await loadMilestones()), p.phases];
  } else if (stepDef.key === 'roster') body = (await rosterView()).slice(1);
  else if (stepDef.key === 'routine') body = await routineCard();
  else body = (await coachesView()).filter(el => el?.querySelector?.('h2')?.textContent?.match(/Coaches|Invite/));

  const chips = h('ol', { class: 'setup-steps' }, SETUP.map((s, k) => h('li', {},
    h('button', { type: 'button', class: 'chip', 'aria-current': k === n ? 'step' : null, onclick: () => go(k) },
      (st.done[s.key] ? '✓ ' : (k + 1) + '. ') + s.title))));
  const last = n === SETUP.length - 1;
  const nav = h('div', { class: 'setup-nav' },
    n > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => go(n - 1) }, 'Back'),
    h('div', { class: 'grow' }),
    stepDef.optional && !st.done[stepDef.key] && h('button', { type: 'button', class: 'link', onclick: () => { markSetup(stepDef.key); last ? goTo('home') : go(n + 1); } }, 'Skip for now'),
    h('button', { type: 'button', class: 'primary', onclick: async () => {
      const waiting = stepDef.key === 'roster' && state.pendingImport;
      if (waiting) {
        state.pendingImport = null;
        if (confirm(waiting.count + (waiting.count === 1 ? ' player in the preview isn\'t' : ' players in the preview aren\'t') + ' added yet. Add them now?\n\nOK adds them. Cancel moves on without them.')) {
          await waiting.save();
          if (state.lastFlash?.error) return; // stay put so the problem shows
          state.keepFlash = state.lastFlash;
        }
      }
      if (stepDef.optional) markSetup(stepDef.key);
      if (last) { goTo('home'); state.flash = { text: 'Setup done. You can change any of it later.' }; } else go(n + 1);
    } }, last ? 'Finish' : 'Next'));

  state.head = { title: 'Set up your season', sub: 'Step ' + (n + 1) + ' of ' + SETUP.length + ' · ' + stepDef.title };
  return [chips, hint(stepDef.help), body, nav, switchMode];
}

// The simple season step: name, dates, practice days and times, game day. One button builds it all.
// The block mix, levels (all Introduction) and the Me & the Ball opening are chosen for the coach.
async function quickSeason(st) {
  const s = st.season;
  const practice = st.rules.filter(r => isRegular(r, s));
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
      // Only the weekly days this screen owns. Part-season days and specialty sessions stay.
      const mine = st.rules.filter(r => isRegular(r, s) || r.kind === 'game').map(r => r.id);
      if (mine.length) await q(db.from('schedule_rules').delete().in('id', mine));
    } else {
      season = await q(db.from('seasons').insert({ team_id: state.teamId, ...rec }).select('*').single());
      state.seasonId = season.id;
    }
    const ids = { season_id: season.id, team_id: state.teamId, effective_from: season.starts_on, effective_to: null };
    const rows = picked.map(i => ({ ...ids, kind: 'practice', weekday: i, start_time: times(i).start, end_time: times(i).end, location: v.location.trim() || null }));
    if (v.game !== '') rows.push({ ...ids, kind: 'game', weekday: Number(v.game), start_time: null, end_time: null, location: null });
    await q(db.from('schedule_rules').insert(rows));
    const rules = await q(db.from('schedule_rules').select('*').eq('season_id', season.id));
    const breaks = await q(db.from('season_breaks').select('*').eq('season_id', season.id));
    const sessions = await q(db.from('planned_sessions').select('*').eq('season_id', season.id));
    await buildPlan(season, rules, breaks, sessions, { mix: season.plan_mix || DEFAULT_MIX });
    state.setupStep = fullSetup() ? 'quick' : 'roster';
  };
  const form = h('form', { class: 'add', onsubmit: e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.target));
      if (st.done.plan && !confirm('Rebuild ' + s.name + '? This replaces the practice days and upcoming practices. Plans on practices that keep the same block stay.')) return;
      e.target.querySelector('button.primary').disabled = true;
      act(() => save(v), fullSetup() ? 'Season built. Add breaks or extra days below, or move on.' : 'Season built. Next: your roster.');
    } },
    field('Season name', { name: 'name', required: true, placeholder: 'Spring', value: s?.name || '' }),
    field('First practice', { name: 'from', type: 'date', required: true, value: s?.starts_on || '' }),
    field('Last day (blank plans 16 weeks)', { name: 'to', type: 'date', value: s?.ends_on || '' }),
    days,
    h('div', { class: 'pair' },
      field('Start time', { name: 'start', type: 'time', required: true, value: first?.start_time?.slice(0, 5) || '17:30' }),
      field('End time', { name: 'end', type: 'time', required: true, value: first?.end_time?.slice(0, 5) || '19:00' })),
    h('details', { class: 'wide', open: order.some(differs) }, h('summary', {}, 'Different times on some days?'),
      hint('Leave a day blank to use the times above.'), perDay),
    h('div', { class: 'wide quick-line' }, field('Location (optional)', { name: 'location', value: first?.location || '' })),
    h('div', { class: 'wide quick-line' }, pick('Usual game day', 'game', [['', 'None'], ...order.map(i => [i, DAYS[i]])], game ? game.weekday : 6)),
    h('div', { class: 'wide build-row' },
      h('button', { class: 'primary' }, s ? 'Rebuild my season' : 'Build my season')));
  return h('div', { class: 'card' }, h('h2', {}, s ? s.name : 'New season'),
    st.done.quick && h('p', { class: 'ok' }, 'Built. Change anything here and rebuild, or move on.'),
    form);
}

// A weekly practice for the whole season: what the season screen sets. Anything else is an extra.
const isRegular = (r, s) => r.kind === 'practice' && !r.effective_to && (!s || r.effective_from <= s.starts_on);

// Rebuild the plan after a break or day changes, if there is one. Same-block plans stay.
async function rebuildPlan(seasonId) {
  const season = await q(db.from('seasons').select('*').eq('id', seasonId).single());
  const sessions = await q(db.from('planned_sessions').select('*').eq('season_id', seasonId));
  if (!sessions.length) return;
  const rules = await q(db.from('schedule_rules').select('*').eq('season_id', seasonId));
  const breaks = await q(db.from('season_breaks').select('*').eq('season_id', seasonId));
  await buildPlan(season, rules, breaks, sessions, { mix: season.plan_mix || DEFAULT_MIX });
}

// More details only: breaks and part-season practice days, then specialty sessions. Each change rebuilds the plan.
async function seasonExtras(st) {
  const s = st.season;
  const ids = { season_id: s.id, team_id: state.teamId };
  const breaks = await q(db.from('season_breaks').select('*').eq('season_id', s.id).order('starts_on'));
  const today = todayIso();
  const running = r => !r.effective_to || r.effective_to >= today; // an ended day stays saved for the sessions it already had
  const partDays = st.rules.filter(r => r.kind === 'practice' && !isRegular(r, s) && running(r));
  const specials = st.rules.filter(r => r.kind === 'specialty' && running(r));
  const save = (fn, done) => onSubmit(async v => { await fn(v); await rebuildPlan(s.id); }, done);
  const drop = (what, fn) => removeBtn(what, async () => { await fn(); await rebuildPlan(s.id); });
  const when = r => [r.end_time && clock(r.start_time) + ' to ' + clock(r.end_time), r.location,
    r.effective_from > s.starts_on && 'from ' + fmt(r.effective_from), r.effective_to && 'until ' + fmt(r.effective_to)].filter(Boolean).join(', ');
  // Removing a day that has already run ends it yesterday: sessions that happened stay with the team, upcoming ones go.
  const endDay = r => r.effective_from < today
    ? q(db.from('schedule_rules').update({ effective_to: isoDay(dayNum(today) - 1) }).eq('id', r.id))
    : q(db.from('schedule_rules').delete().eq('id', r.id));
  const dayRow = (r, label) => h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, label), h('div', { class: 'muted' }, when(r))),
    drop(label + (r.effective_from < today ? ' from today on (sessions that already happened stay)' : ''), () => endDay(r)));
  const wholeSeason = r => r.effective_from <= s.starts_on && s.ends_on && r.effective_to >= s.ends_on;
  const dayFields = () => [
    pick('Day', 'weekday', [1, 2, 3, 4, 5, 6, 0].map(i => [i, DAYS[i]]), 5),
    h('div', { class: 'pair' },
      field('Start time', { name: 'start', type: 'time', required: true, value: '17:30' }),
      field('End time', { name: 'end', type: 'time', required: true, value: '19:00' })),
    field('Location (optional)', { name: 'location' })];
  const dayRecord = (v, extra) => {
    if (v.end <= v.start) throw new Error('End time needs to be after start time.');
    if (v.until && v.until < (v.from || s.starts_on)) throw new Error('Until needs to be after Starting.');
    return { ...ids, weekday: Number(v.weekday), start_time: v.start, end_time: v.end, location: v.location.trim() || null,
      effective_from: v.from || s.starts_on, effective_to: v.until || null, ...extra };
  };

  const part = h('div', { class: 'card' }, h('h2', {}, 'Part-season practices'),
    hint('A practice day for only part of the season, like Fridays from March on.'),
      partDays.map(r => [dayRow(r, DAYS[r.weekday] + ' practice'), wholeSeason(r) && h('p', { class: 'warn' },
        'Covers the whole season, same as a regular practice day. Remove it here, or untick ' + DAYS[r.weekday] + ' in Practice days if you meant this one.')]),
      h('form', { class: 'add', onsubmit: save(v => {
          if (!v.from && !v.until) throw new Error('A practice for the whole season goes in the practice days above. Set Starting or Until.');
          if ((v.from || s.starts_on) <= s.starts_on && s.ends_on && v.until && v.until >= s.ends_on) throw new Error('That covers the whole season. Tick the day in Practice days instead.');
          return q(db.from('schedule_rules').insert(dayRecord(v, { kind: 'practice' })));
        }, 'Practice day added.') },
        dayFields(),
        field('Starting', { name: 'from', type: 'date' }),
        field('Until', { name: 'until', type: 'date' }),
        h('button', { class: 'primary' }, 'Add practice day')));

  const special = h('div', { class: 'card' }, h('h2', {}, 'Specialty sessions'),
    hint('Extra trainings outside your regular schedule, like keeper training or speed work. They show on Home and the week but don\'t change your season plan.'),
    specials.map(r => dayRow(r, 'Specialty · ' + (r.title || 'Session') + ' · ' + DAYS[r.weekday])),
    h('form', { class: 'add', onsubmit: save(v => q(db.from('schedule_rules').insert(dayRecord(v, { kind: 'specialty', title: v.title.trim() }))), 'Specialty session added.') },
      field('Name', { name: 'title', required: true, maxLength: 80, placeholder: 'Keeper training' }),
      dayFields(),
      field('Starting (optional)', { name: 'from', type: 'date' }),
      field('Until (optional)', { name: 'until', type: 'date' }),
      h('button', { class: 'primary' }, 'Add specialty session')));
  const breakCard = h('div', { class: 'card' }, h('h2', {}, 'Breaks'),
    hint('No practices or specialty sessions on these days. Your season plan updates when you add or remove one.'),
      breaks.map(b => h('div', { class: 'row' }, h('div', { class: 'grow' }, b.note || 'Break',
        h('div', { class: 'muted' }, fmt(b.starts_on) + ' to ' + fmt(b.ends_on))), drop('this break', () => q(db.from('season_breaks').delete().eq('id', b.id))))),
      h('form', { class: 'add', onsubmit: save(v => {
          if (v.to < v.from) throw new Error('The last day off needs to be after the first.');
          return q(db.from('season_breaks').insert({ ...ids, starts_on: v.from, ends_on: v.to, note: v.note.trim() || null }));
        }, 'Break added.') },
        field('Name', { name: 'note', placeholder: 'Spring break' }),
        field('First day off', { name: 'from', type: 'date', required: true }),
        field('Last day off', { name: 'to', type: 'date', required: true }),
        h('button', { class: 'primary' }, 'Add break')));
  return [part, special, breakCard];
}

// A one-off practice on any day: saved as a one-day schedule entry so it survives rebuilds.
// "Let the plan choose" leaves the type to the spiral; any other type is locked.
function addPracticeCard(season, rules) {
  const last = rules.find(r => r.kind === 'practice' && r.end_time);
  const today = todayIso();
  const span = fmt(season.starts_on) + (season.ends_on ? ' to ' + fmt(season.ends_on) : ' on');
  // A season that's over can't take new practices: say so, and point at the next step.
  if (season.ends_on && season.ends_on < today) return h('div', { class: 'card' }, h('h2', {}, 'Add a practice'),
    h('p', { class: 'muted' }, season.name + ' ended ' + fmt(season.ends_on) + '. To add practices, set up the next season.'),
    h('button', { type: 'button', class: 'secondary', onclick: () => goTo('setup') }, 'Season setup'));
  return fold('add-practice-' + season.id, { class: 'card' }, h('h2', {}, 'Add a practice'),
    hint('A one-off on a day you don\'t usually practice. ' + season.name + ' runs ' + span + '.'),
    h('form', { class: 'add', onsubmit: onSubmit(async v => {
        if (v.on < season.starts_on || (season.ends_on && v.on > season.ends_on)) throw new Error('Pick a day inside ' + season.name + ' (' + span + ').');
        if (v.on < todayIso()) throw new Error('Pick today or a day coming up.');
        if (v.end <= v.start) throw new Error('End time needs to be after start time.');
        const there = await q(db.from('planned_sessions').select('id').eq('season_id', season.id).eq('session_on', v.on).eq('slot', 'team'));
        if (there.length) throw new Error('There is already a practice that day.');
        await q(db.from('schedule_rules').insert({ season_id: season.id, team_id: state.teamId, kind: 'practice',
          weekday: new Date(v.on + 'T12:00').getDay(), start_time: v.start, end_time: v.end, location: v.location.trim() || null,
          effective_from: v.on, effective_to: v.on }));
        await rebuildPlan(season.id);
        if (v.type) await q(db.from('planned_sessions').update({ block: v.type, pinned: true })
          .eq('season_id', season.id).eq('session_on', v.on).eq('slot', 'team'));
      }, 'Practice added.') },
      field('Day', { name: 'on', type: 'date', required: true, min: season.starts_on > today ? season.starts_on : today, max: season.ends_on || undefined }),
      h('div', { class: 'pair' },
        field('Start time', { name: 'start', type: 'time', required: true, value: last?.start_time?.slice(0, 5) || '17:30' }),
        field('End time', { name: 'end', type: 'time', required: true, value: last?.end_time?.slice(0, 5) || '19:00' })),
      field('Location (optional)', { name: 'location', value: last?.location || '' }),
      pick('Type', 'type', [['', 'Let the plan choose'], ...practiceTypes(team().age_group)]),
      h('button', { class: 'primary' }, 'Add practice')));
}
