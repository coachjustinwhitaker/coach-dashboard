'use strict';
// Session Builder: one practice at a time. Pick activities from the library, put them in order,
// give each one a coach and minutes, then publish.

// The order the head coach set. Anything not placed yet goes to the end, oldest first.
const inOrder = list => [...list].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || String(a.created_at).localeCompare(String(b.created_at)));
const minutesFor = item => item.minutes || item.activities?.minutes || 0;

// The publish check: a practice more than this many minutes short or over asks before it goes out.
const TIME_SLACK = 10;
// Warm-ups, water breaks, the huddle and stations keep their time; the rest can take or give minutes.
const flexible = i => !i.station_set && i.activities && i.activities.block !== 'warmup' && !['break', 'huddle', 'talk'].includes(i.activities.kind);
// The last game: the last scrimmage, or failing that the last activity that can stretch.
const lastGame = rows => [...rows].reverse().find(i => flexible(i) && i.activities.block === 'scrimmage') || [...rows].reverse().find(flexible);
// New minutes for each changed row, as [item, minutes]. Never below 3 minutes; null if it can't be done.
function fitTime(rows, gap, how) {
  if (how === 'last') {
    const g = lastGame(rows);
    return g && minutesFor(g) + gap >= 3 ? [[g, minutesFor(g) + gap]] : null;
  }
  const open = rows.filter(flexible);
  const pool = open.reduce((n, i) => n + minutesFor(i), 0);
  if (!open.length || !pool) return null;
  const shares = open.map(i => [i, Math.trunc(gap * minutesFor(i) / pool)]);
  let left = gap - shares.reduce((n, [, d]) => n + d, 0);
  for (const sh of [...shares].sort((a, b) => minutesFor(b[0]) - minutesFor(a[0]))) {
    if (!left) break;
    sh[1] += Math.sign(left); left -= Math.sign(left);
  }
  const out = shares.filter(([, d]) => d).map(([i, d]) => [i, minutesFor(i) + d]);
  return out.every(([, m]) => m >= 3) ? out : null;
}

// Neighbors that share a station_set run at the same time as one station segment, groups rotating.
// Each one's minutes is the time at that station, so the segment takes the sum.
const segmentsOf = list => {
  const out = [];
  for (const item of list) {
    const last = out[out.length - 1];
    if (item.station_set && last?.stations && last.set === item.station_set) last.stations.push(item);
    else out.push(item.station_set ? { set: item.station_set, stations: [item] } : { item });
  }
  return out.map(u => u.stations?.length === 1 ? { item: u.stations[0] } : u); // one station is just an activity
};
const segmentMinutes = u => u.stations ? u.stations.reduce((n, i) => n + minutesFor(i), 0) : minutesFor(u.item);
// Draft, In review (sent to the assistants with a deadline) or Published.
// Not started (nothing in it yet), Draft, In review (sent to the assistants with a deadline) or Published.
// Pass the activity rows you have; without them, an unpublished practice reads Draft.
// A day that has passed without publishing reads Not published: it may well have been run, so it still takes reflections.
const planState = (s, items) => s.published_at ? 'Published' : s.session_on < todayIso() ? 'Not published'
  : s.submitted_at ? 'Ready for review' : s.assigned_to ? 'Assigned' : s.review_until ? 'In review'
  : items && (!s.title || isSpecialty(s)) && !s.aim && !items.some(i => i.session_id === s.id && i.status === 'approved') ? 'Not started' : 'Draft';
const stateClass = state => 'st-' + state.toLowerCase().replace(/ /g, '-');

// Assigned practice: one assistant builds it, the head coach publishes. The name stays with it afterwards.
const assignedToMe = s => !!s.assigned_to && s.assigned_to === state.user.id;
const coachLabel = (id, names) => id === state.user.id ? 'you' : names.get(id) || 'Coach';
const builtLine = (s, names) => !s.assigned_to ? null : s.published_at || s.session_on < todayIso() ? 'Built by ' + coachLabel(s.assigned_to, names)
  : s.submitted_at ? 'Built by ' + coachLabel(s.assigned_to, names) + ' · with the head coach' : 'Assigned to ' + coachLabel(s.assigned_to, names);

// Reviewed practices publish at their deadline the next time anyone on the team opens the app.
// Gives back how many it published.
async function publishDueReviews() {
  const counts = await Promise.all(state.teams.map(t => q(db.rpc('publish_due_reviews', { p_team: t.id })).catch(() => 0)));
  return counts.reduce((n, c) => n + (c || 0), 0);
}
const unitItems = units => units.flatMap(u => u.stations || [u.item]);

// Words typed into the practice save as you go. Saves run one at a time, and the next redraw waits for them.
let saving = Promise.resolve();
// An assigned assistant saves through the database's own check, one field at a time.
const saveWords = (id, change, note, assigned) => {
  note.textContent = 'Saving…';
  const [column, value] = Object.entries(change)[0];
  saving = saving.then(() => q(assigned ? db.rpc('assigned_words', { p_session: id, p_column: column, p_value: value || '' })
    : db.from('planned_sessions').update(change).eq('id', id)))
    .then(() => { note.textContent = 'Saved'; }, e => { note.textContent = 'Not saved: ' + e.message; });
};

// The practice you last picked in Session Builder, so a reload or the menu brings you back to it while you plan
// ahead. Kept on this device for 12 hours, and only for a practice that hasn't passed.
const builderKey = () => 'cd_builder:' + state.user.id + ':' + state.teamId;
const rememberPractice = id => {
  try { localStorage.setItem(builderKey(), JSON.stringify({ id, at: Date.now() })); } catch (e) { /* storage can be off */ }
};
const rememberedPractice = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(builderKey()));
    return kept && Date.now() - kept.at < 12 * 36e5 ? kept.id : null;
  } catch (e) { return null; }
};

const openBuilder = session => {
  state.builder = session.id;
  rememberPractice(session.id);
  state.peek = null;
  goTo('builder');
};

// Puts one practice's plan (title, goal, question, activities) into another, replacing what's there.
async function copyPlanTo(from, to, items) {
  await q(db.from('session_activities').delete().eq('session_id', to.id));
  await q(db.from('planned_sessions').update({ title: from.title, aim: from.aim, ask: from.ask }).eq('id', to.id));
  const rows = inOrder(items.filter(i => i.status === 'approved'));
  await q(db.from('session_activities').insert(rows.map((i, n) => ({ session_id: to.id, team_id: state.teamId, activity_id: i.activity_id,
    status: 'approved', owner_id: i.owner_id, led_by: i.led_by, position: n + 1, minutes: i.minutes, station_set: i.station_set,
    progression_id: i.progression_id, progression_step: i.progression_step, questions: i.questions, note: i.note, slot: i.slot }))));
}

// Open a week in Session Builder, on its first practice.
async function openWeek(week, teamId = state.teamId) {
  const end = new Date(new Date(week + 'T12:00').getTime() + 6 * 864e5).toISOString().slice(0, 10);
  const [first] = await q(db.from('planned_sessions').select('id').eq('team_id', teamId).eq('cancelled', false).gte('session_on', week).lte('session_on', end).order('session_on').limit(1));
  state.teamId = teamId;
  if (first) openBuilder(first); else { state.builder = null; goTo('builder'); }
}

// What to carry into this practice: your own "Next time I'll" from the last practice you wrote one, and the head
// coach's takeaways from the last game. Takeaways follow the game report's rule: the head coach, or an assistant who
// has finished their own report for that game.
function lastTimeCard(s, myNotes, games, reports, members, gameLines, gameNotes) {
  const note = myNotes.filter(n => n.next_time && n.planned_sessions && n.planned_sessions.session_on < s.session_on)
    .sort((a, b) => b.planned_sessions.session_on.localeCompare(a.planned_sessions.session_on))[0];
  const today = todayIso();
  const game = games.filter(g => !g.cancelled && g.played_on < s.session_on && g.played_on <= today)
    .sort((a, b) => b.played_on.localeCompare(a.played_on))[0];
  const forGame = game ? reports.filter(r => r.game_id === game.id) : [];
  const mayRead = isHead() || forGame.some(r => r.author_id === state.user.id && r.done);
  const heads = new Set(members.filter(m => m.role === 'head').map(m => m.user_id));
  const report = mayRead && forGame.find(r => heads.has(r.author_id) && (r.takeaways || r.next_match));
  // Your private line from the last game, while it's fresh: a week, or until you've written a newer one after a practice.
  const line = game && dayNum(s.session_on) - dayNum(game.played_on) <= 7 && !(note && note.planned_sessions.session_on > game.played_on) && gameLines.find(e => e.game_id === game.id && e.body);
  // Keys you rated "Not yet" in the last game, for the week after it.
  const rated = game && dayNum(s.session_on) - dayNum(game.played_on) <= 7 && gameNotes.find(n => n.game_id === game.id);
  const missing = rated ? keysToWorkOn(game, rated.key_ratings).notYet : [];
  if (!note && !report && !line && !missing.length) return null;
  return h('div', { class: 'card last-time' },
    missing.length > 0 && h('div', { class: 'last-keys' }, h('div', { class: 'label' }, 'Not showing up yet · ' + gameName(game)), missing.map(k => h('p', {}, h('strong', {}, k))), h('a', { href: hrefOf('game', game.id) }, 'Open the game ›')),
    line && h('div', {}, h('div', { class: 'label' }, 'Next time I\'ll · only you see this'), h('p', {}, line.body), h('div', { class: 'muted' }, 'From the game ' + (game.opponent ? 'vs ' + game.opponent : 'on ' + shortDate(game.played_on)))),
    note && h('div', {}, h('div', { class: 'label' }, 'Next time I\'ll · only you see this'), h('p', {}, note.next_time),
      h('div', { class: 'muted' }, 'From ' + shortDate(note.planned_sessions.session_on))),
    report && h('div', {}, h('div', { class: 'label' }, 'Last game · ' + (game.opponent ? 'vs ' + game.opponent : shortDate(game.played_on))),
      report.takeaways && h('p', {}, report.takeaways),
      report.next_match && h('p', {}, h('span', { class: 'muted' }, 'For next match: '), report.next_match),
      h('a', { href: hrefOf('game', game.id) }, 'Open the report ›')));
}

async function builderView() {
  await saving;
  const title = h('h1', {}, 'Session Builder');
  const today = todayIso();
  const sessions = await q(db.from('planned_sessions').select('*').eq('team_id', state.teamId).order('session_on'));
  if (!sessions.length) {
    return [title, h('div', { class: 'card' }, h('p', {}, 'No practices yet.'),
      isHead() ? linkTo('Build the season', 'season') : h('p', { class: 'muted' }, 'Your head coach builds the season first.'))];
  }
  // Opened fresh: the next practice still being planned (draft or in review); if every upcoming one is published, the next one.
  const ahead = sessions.filter(x => x.session_on >= today && !x.cancelled);
  const kept = rememberedPractice();
  const s = sessions.find(x => x.id === state.builder) || ahead.find(x => x.id === kept) || ahead.find(x => !x.published_at && !x.submitted_at && assignedToMe(x)) || ahead.find(x => !x.published_at) || ahead[0] || sessions[sessions.length - 1];
  state.builder = s.id;
  const week = mondayOf(s.session_on);
  const weeks = [...new Set(sessions.map(x => mondayOf(x.session_on)))];
  const at = weeks.indexOf(week);
  const mine = sessions.filter(x => mondayOf(x.session_on) === week);
  const go = id => { rememberPractice(id); state.builder = id; state.peek = null; state.flash = null; render(); };

  // Everything the screen needs is asked for at once.
  const read = table => q(db.from(table).select('*').eq('season_id', s.season_id));
  const [rules, focusRows, res, phaseRows, items, names, members, reviews, pastNotes, avail, library, favorites, approvedRows, players, standards, link, routine, progs, myNotes, games, reports, gameLines, gameNotes] = await Promise.all([
    read('schedule_rules'), read('week_focus'),
    loadResources(s.season_id), // the week's reading and videos (and the phase's), shown while planning
    read('season_phases'),
    q(db.from('session_activities').select('*,activities(*)').eq('team_id', state.teamId).order('created_at')),
    coachNames(),
    q(db.from('team_members').select('user_id,role').eq('team_id', state.teamId)),
    q(db.from('plan_reviews').select('*').eq('session_id', s.id).order('created_at')),
    activityNotes(s.id),
    loadAvailability([s.id]),
    onTeam() ? libraryRows() : [],
    onTeam() ? teamFavorites() : new Set(),
    q(db.from('session_activities').select('activity_id').eq('team_id', state.teamId).eq('status', 'approved')),
    q(db.from('players').select('first_name,jersey,active').eq('home_team_id', state.teamId).order('first_name')),
    loadStandards(),
    loadLink(s),
    q(db.from('practice_routine').select('*').eq('team_id', state.teamId).order('position')),
    q(db.from('progressions').select('*,progression_steps(position,activity_id)').eq('club_id', team().club_id).order('name')),
    // Your own "Next time I'll" lines. The database only ever returns yours; neither read is worth blocking the screen.
    q(db.from('coach_session_notes').select('next_time,planned_sessions(session_on)').eq('team_id', state.teamId).eq('author_id', state.user.id)).catch(() => []),
    q(db.from('games').select('id,played_on,opponent,cancelled,keys,game_type,milestone').eq('team_id', state.teamId)).catch(() => []),
    featureOn('game_reports') ? q(db.from('game_reports').select('game_id,author_id,takeaways,next_match,done').eq('team_id', state.teamId)).catch(() => []) : [],
    q(db.from('journal_entries').select('game_id,body').eq('team_id', state.teamId)).catch(() => []),
    q(db.from('game_notes').select('game_id,key_ratings').eq('team_id', state.teamId).eq('author_id', state.user.id)).catch(() => [])]);
  const lastTime = lastTimeCard(s, myNotes, games, reports, members, gameLines, gameNotes);
  const focus = focusRows.find(f => f.week_of === week);
  const weekPhase = phaseOf(phaseRows, week);
  const assistants = members.filter(m => m.role === 'assistant');
  const builder = s.assigned_to && coachLabel(s.assigned_to, names);
  const here = availabilityOf(s, avail, names);
  // What this team has added most across its practices: the go-tos, without starring them.
  const usedCount = new Map();
  for (const r of approvedRows) usedCount.set(r.activity_id, (usedCount.get(r.activity_id) || 0) + 1);
  const leaders = [LED_CAPTAINS, ...players.filter(p => p.active).map(p => p.first_name + (p.jersey === null ? '' : ' #' + p.jersey))];
  // A scrimmage has no activities. Any it had stay saved and come back if it changes back.
  const scrim = s.block === 'scrimmage';
  const guest = !!linkedItems(link);
  // A guest sees the lead team's review comments, to add theirs.
  const guestReviews = guest && link.info.other?.review_until ? await q(db.from('plan_reviews').select('*').eq('session_id', link.info.other_session_id).order('created_at')) : [];
  const askers = withLinkedNames(names, link); // a combined practice: the other staff can suggest too
  // The routine fills an empty practice once, the first time the head coach opens it.
  // Not while the routine itself is open for editing: that would fill the practice with half a routine.
  if (isHead() && !scrim && !guest && routine.length && !s.routine_added && !items.some(i => i.session_id === s.id)) {
    const order = [...routine.filter(r => r.place === 'start'), ...routine.filter(r => r.place === 'end')];
    await q(db.from('session_activities').insert(order.map((r, n) => ({ session_id: s.id, team_id: state.teamId, activity_id: r.activity_id,
      status: 'approved', owner_id: state.user.id, position: n + 1, minutes: r.minutes, led_by: r.led_by }))));
    await q(db.from('planned_sessions').update({ routine_added: true }).eq('id', s.id));
    state.flash = { text: 'Added your practice routine. Build the middle.' };
    return builderView();
  }
  const list = scrim || guest ? [] : inOrder(items.filter(i => i.session_id === s.id));
  // New activities go in before the closing run (the routine's closing activities, or the huddle), not after it.
  const closers = new Set(routine.filter(r => r.place === 'end').map(r => r.activity_id));
  const closing = (() => { let n = list.length; while (n > 0 && (closers.has(list[n - 1].activity_id) || list[n - 1].activities?.kind === 'huddle')) n--; return list.slice(n); })();
  const makeRoom = async count => {
    await Promise.all(closing.map((i, n) => change(i.id, { position: list.length - closing.length + count + n + 1 })));
    return list.length - closing.length + 1;
  };
  const approved = list.filter(i => i.status === 'approved');
  // Breaks can go in more than once; anything else once per practice.
  const repeatable = id => ['break', 'talk'].includes(library.find(a => a.id === id)?.kind);
  const used = new Set(list.map(i => i.activity_id).filter(id => !repeatable(id)));
  // Heads can always change a practice. Assistants can ask for activities while it is a draft.
  // The assistant it's assigned to builds it until they hand it over; the head coach can always change it.
  const toBuild = assignedToMe(s) && !isHead() && !s.published_at;
  const building = toBuild && !s.submitted_at && !scrim && !guest && !s.cancelled;
  const canBuild = isHead() || building;
  // While an assistant is building, the head coach's picks from the library are suggestions.
  const suggesting = isHead() && s.assigned_to && !s.published_at && !s.submitted_at;
  const adds = canBuild && !suggesting;
  const mayAdd = !scrim && !guest && onTeam() && (isHead() || (!s.published_at && !(toBuild && s.submitted_at)));
  // Progressions: saved sequences of activities, club wide.
  const progOf = id => progs.find(p => p.id === id);
  const stepsOf = p => [...(p.progression_steps || [])].sort((a, b) => a.position - b.position);
  const actName = id => library.find(a => a.id === id)?.name || 'Activity';
  const picking = state.progPick?.session === s.id ? state.progPick : null;

  // How long this practice is, from the weekly schedule.
  const rule = [sessionRule(s, rules)].find(r => r?.end_time);
  const length = rule ? minutes(rule) : 0;
  const total = approved.reduce((n, i) => n + minutesFor(i), 0);
  const waitingMins = list.filter(i => i.status === 'requested').reduce((n, i) => n + minutesFor(i), 0);
  const untimed = approved.filter(i => !minutesFor(i)).length;

  const short = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  state.head = { title: 'Session Builder',
    sub: [weekPhase && h('button', { type: 'button', class: 'link phase-link', onclick: () => { state.phaseTab[s.season_id] = weekPhase.id; state.openWeek[s.season_id] = week; goTo('phase'); } }, weekPhase.name + ' ›'),
      [weekLabel(weeks, week), focus?.focus, BLOCKS[s.block], isBlock(s.block) && LEVELS[s.level]].filter(Boolean).join(' · '),
      builtLine(s, names) && h('div', { class: 'coming' }, builtLine(s, names)),
      !s.cancelled && names.size > 0 && h('div', { class: 'coming' }, 'Coaches · ' + availabilityNames(s, avail, names)),
      // A combined practice says so up top, with who plans it and the other staff's answers.
      link.info && !s.cancelled && h('div', { class: 'coming combined-line' }, h('strong', {}, 'Combined with ' + link.info.other_team),
        link.info.role === 'guest' ? ' · they plan it' : ' · you plan it',
        (() => { const o = linkedStaff(link); return o && o.names.size ? ' · Their coaches · ' + availabilityNames({ id: o.sessionId }, o.rows, o.names) : ''; })())],
    action: h('div', { class: 'actions' },
      at > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => go(sessions.find(x => mondayOf(x.session_on) === weeks[at - 1]).id) }, 'Previous week'),
      at < weeks.length - 1 && h('button', { type: 'button', class: 'secondary', onclick: () => go(sessions.find(x => mondayOf(x.session_on) === weeks[at + 1]).id) }, 'Next week')) };

  // Each tab carries its state as a colored pill: gray Not started, amber Draft, blue In review, green Published.
  const tabs = h('div', { class: 'practice-tabs' }, mine.map(x => {
    const st = planState(x, items);
    return h('button', { type: 'button', class: stateClass(st), 'aria-pressed': String(x.id === s.id), onclick: () => go(x.id) },
      h('span', { class: 'tab-day' }, shortDate(x.session_on)), h('span', { class: 'state-pill' }, (st === 'Published' ? '✓ ' : '') + st),
      blockTag(x.block));
  }));

  // Title, goal and question.
  const note = h('span', { class: 'muted', role: 'status' });
  const words = (label, column, max, placeholder) => {
    if (!canBuild) return s[column] && h('div', {}, h('div', { class: 'label' }, label), h('div', {}, s[column]));
    const key = column + '-' + s.id;
    const input = h('input', { maxLength: max, value: s[column] || '', placeholder: placeholder || '',
      onchange: () => saveWords(s.id, { [column]: input.value.trim() || null }, note, !isHead()) });
    input.setAttribute('data-key', key);
    return h('label', {}, label, input);
  };
  const guide = weekWords(focus, s).developing;
  const header = h('div', { class: 'card words-card' },
    words('Title', 'title', 80, BLOCKS[s.block]),
    scrim ? words('Note', 'aim', 200, 'Teams, rules, anything the staff should know') : words('Session goal', 'aim', 200, guide),
    words('Question to ask the players', 'ask', 200),
    !scrim && !canBuild && !s.title && !s.aim && h('div', {}, h('div', { class: 'label' }, 'Session goal'), h('div', {}, guide || 'Not set')),
    canBuild && note);

  // The side panel: the library, or one activity opened up. Drawn on its own so the plan does not move.
  const panel = h('aside', {});
  const attach = async activityId => {
    const at = adds ? await makeRoom(1) : 0;
    return q(db.from('session_activities').insert({ session_id: s.id, team_id: state.teamId, activity_id: activityId,
      ...(adds ? { status: 'approved', position: at } : { status: 'requested', requested_by: state.user.id, owner_id: isHead() ? null : state.user.id }) })).then(r => { if (!adds) tried('suggest'); return r; });
  };
  const addButton = a => mayAdd && !used.has(a.id) && h('button', { type: 'button', class: 'secondary', 'aria-label': (adds ? 'Add ' : suggesting ? 'Suggest ' : 'Request ') + a.name,
    onclick: () => keepPlace(async () => { await attach(a.id); state.peek = null; }) }, adds ? 'Add' : suggesting ? 'Suggest' : 'Request');
  const peek = id => { state.peek = id; drawPanel(); };
  // Head coaches can drag a library card into the plan, at the spot they drop it.
  const mayDrop = mayAdd && adds;
  const attachAt = (activityId, k) => keepPlace(async () => {
    const [row] = await q(db.from('session_activities').insert({ session_id: s.id, team_id: state.teamId, activity_id: activityId,
      status: 'approved', position: list.length + 1 }).select('id,position'));
    await writeOrder([...unitItems(units.slice(0, k)), row, ...unitItems(units.slice(k))]);
    state.peek = null;
  }, (library.find(a => a.id === activityId)?.name || 'Activity') + ' added.');

  const libraryPanel = () => {
    const band = AGE_BAND[(team().age_group || '').toLowerCase()];
    const fits = a => !band || !a.ages?.length || a.ages.includes(band);
    const open = library.filter(a => !used.has(a.id) && !a.retired_at);
    const results = h('div', {});
    const row = (a, reason) => h('div', { class: 'lib-row with-thumb', 'data-act': mayDrop && !used.has(a.id) ? a.id : null }, thumb(a, () => peek(a.id)),
      h('button', { type: 'button', class: 'name', onclick: () => peek(a.id) }, h('strong', {}, a.name + ' ›'),
        typeof reason === 'string' && h('span', { class: 'why' }, reason),
        shapeText(a) && h('span', { class: 'shape' }, shapeText(a)),
        h('span', { class: 'muted block' }, [blockText(a), a.minutes && a.minutes + ' min'].filter(Boolean).join(' · ')),
        a.skills?.length > 0 && h('span', { class: 'muted block skills-line' }, a.skills.join(', '))),
      addButton(a));
    const group = (label, rows) => rows.length > 0 && [h('div', { class: 'label' }, label), rows.map(a => row(a))];
    const draw = () => {
      const text = (state.builderSearch || '').trim().toLowerCase();
      const found = open.filter(a => activityMatches(a, text));
      // This week's focus skills first: activities in the block that train them, most matches first, then this level.
      const focusAreas = focusFor(s, sessions, standards).map(r => r.area);
      const hits = a => (a.skills || []).filter(k => focusAreas.includes(k)).length;
      const onFocus = focusAreas.length ? found.filter(a => inBlock(a, s.block) && fits(a) && hits(a) > 0)
        .sort((x, y) => hits(y) - hits(x) || Number((y.levels || []).includes(s.level)) - Number((x.levels || []).includes(s.level))) : [];
      const shown = new Set(onFocus.map(a => a.id));
      const star = found.filter(a => favorites.has(a.id) && !shown.has(a.id));
      const block = found.filter(a => !favorites.has(a.id) && !shown.has(a.id) && inBlock(a, s.block) && fits(a));
      const rest = found.filter(a => !favorites.has(a.id) && !shown.has(a.id) && !(inBlock(a, s.block) && fits(a)));
      // Filters: Suggested is the groups below; the others are one list.
      const view = state.builderFilter || 'suggested';
      // Searching looks across the whole library, best match first, whatever filter is on.
      if (text && view !== 'progressions') {
        const best = open.map(a => [a, activityScore(a, text)]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1] || x[0].name.localeCompare(y[0].name)).map(([a]) => a);
        return results.replaceChildren(...(best.length ? [group('Matches', best)].flat(3).filter(Boolean) : [h('p', { class: 'muted' }, 'Nothing matches "' + text + '".')]));
      }
      if (view === 'progressions') {
        const shown = progs.filter(p => !p.hidden_at && (!text || (p.name + ' ' + stepsOf(p).map(x => actName(x.activity_id))
          .join(' ')).toLowerCase().includes(text)));
        const addAll = p => keepPlace(async () => {
          const steps = stepsOf(p);
          const at = adds ? await makeRoom(steps.length) : 0;
          await q(db.from('session_activities').insert(steps.map((x, n) => ({ session_id: s.id, team_id: state.teamId, activity_id: x.activity_id,
            progression_id: p.id, progression_step: x.position,
            ...(adds ? { status: 'approved', position: at + n } : { status: 'requested', requested_by: state.user.id, owner_id: isHead() ? null : state.user.id }) }))));
        }, p.name + ' added.');
        const mins = p => stepsOf(p).reduce((t, x) => t + (library.find(a => a.id === x.activity_id)?.minutes || 0), 0);
        return results.replaceChildren(...(shown.length ? shown.map(p => h('div', { class: 'lib-row' },
            h('div', { class: 'name' }, h('strong', {}, p.name),
              h('span', { class: 'muted block' }, stepsOf(p).map(x => actName(x.activity_id)).join(' → ')),
              mins(p) > 0 && h('span', { class: 'muted block skills-line' }, stepsOf(p).length + ' steps · about ' + mins(p) + ' min'),
              h('span', { class: 'muted block skills-line' }, stepLevels(stepsOf(p).map(x => library.find(a => a.id === x.activity_id) || {}))),
              aboveLevel(stepsOf(p).map(x => library.find(a => a.id === x.activity_id) || {}), s) && h('span', { class: 'block level-note' },
                aboveLevel(stepsOf(p).map(x => library.find(a => a.id === x.activity_id) || {}), s))),
            mayAdd && h('button', { type: 'button', class: 'secondary', onclick: () => addAll(p) }, adds ? 'Add' : suggesting ? 'Suggest' : 'Request')))
          : [h('p', { class: 'muted' }, 'No progressions yet. Build a sequence you like, then use "Save activities as a progression" under the plan.')]));
      }
      if (view === 'opening') {
        // Play, practice, play: the first Play. Opening SSGs for this practice's block first, then the rest, then plain SSGs.
        const opener = a => a.kind === 'opening SSG';
        const plain = a => a.kind === 'SSG' && !isBlock(a.block);
        const byName = list => [...list].sort((x, y) => x.name.localeCompare(y.name));
        const fits = byName(found.filter(a => opener(a) && inBlock(a, s.block)));
        const others = byName(found.filter(a => opener(a) && !inBlock(a, s.block)));
        return results.replaceChildren(...[isBlock(s.block) && group('Fits ' + BLOCKS[s.block].split(' ')[0], fits),
          group(isBlock(s.block) ? 'Other opening SSGs' : 'Opening SSGs', others), group('Open play', byName(found.filter(plain))),
          !fits.length && !others.length && emptyNote('Nothing here for this practice. Try Suggested or All.')].flat(3).filter(Boolean));
      }
      if (view !== 'suggested') {
        // Warm-ups open a practice; Closing holds the scrimmages and the huddle.
        const closing = a => inBlock(a, 'scrimmage') || a.kind === 'huddle';
        const pickOut = view === 'warmup' ? found.filter(a => inBlock(a, 'warmup')) : view === 'closing' ? found.filter(closing) : view === 'favorites' ? found.filter(a => favorites.has(a.id)) : found;
        const sorted = [...pickOut].sort((x, y) => (view === 'closing' ? Number(x.kind === 'huddle') - Number(y.kind === 'huddle') : 0) || x.name.localeCompare(y.name));
        const most = view === 'favorites' ? found.filter(a => !favorites.has(a.id) && (usedCount.get(a.id) || 0) >= 2)
          .sort((x, y) => usedCount.get(y.id) - usedCount.get(x.id)).slice(0, 8) : [];
        const byBlock = view === 'all' ? ACTIVITY_BLOCKS.map(([k, label]) => group(label, sorted.filter(a => a.block === k)))
          : [group(view === 'favorites' ? 'Starred' : FILTERS[view], sorted), group('Your team uses most', most)];
        if (view === 'favorites' && !pickOut.length && most.length) return results.replaceChildren(...[byBlock].flat(3).filter(Boolean));
        return results.replaceChildren(...[byBlock, !pickOut.length && h('p', { class: 'muted' }, view === 'favorites' ? 'No team favorites yet. Star one in the Library.' : '0 activities.')].flat(3).filter(Boolean));
      }
      // The guided path: what this practice needs next, from what's already in it. Search and the filters still cover everything.
      const isWarm = a => inBlock(a, 'warmup');
      const isOpener = a => a.kind === 'opening SSG';
      const isClose = a => inBlock(a, 'scrimmage') || a.kind === 'huddle';
      const isMain = a => a && !isWarm(a) && !isOpener(a) && !isClose(a) && !['break', 'talk', 'huddle'].includes(a.kind);
      const planActs = inOrder(approved).map(i => i.activities).filter(Boolean);
      const mains = planActs.filter(isMain);
      const left = length ? length - total : null;
      const RANK = { intro: 0, dev: 1, app: 2 }, SHORT = { intro: 'Intro', dev: 'Dev', app: 'App' };
      const atLevel = a => (a.levels || []).includes(s.level);
      const lv = a => (a.levels || []).includes(s.level) ? SHORT[s.level] : (a.levels || []).map(l => SHORT[l]).join('/');
      const loveWhy = a => [favorites.has(a.id) && 'Team favorite', (usedCount.get(a.id) || 0) >= 2 && 'Used ' + usedCount.get(a.id) + ' times', blockShort(a.block)].filter(Boolean).join(' · ');
      const fitWhy = a => { const k = (a.skills || []).filter(x => focusAreas.includes(x)); return (k.length ? 'Fits ' + k.join(', ') : blockShort(a.block)) + ' · ' + lv(a); };
      // A Flex practice has no block to follow: the team's favorites and what it uses most lead, from any block.
      const flexDay = s.block === 'flex';
      const loved = a => favorites.has(a.id) || (usedCount.get(a.id) || 0) >= 2;
      const blockOk = a => flexDay ? loved(a) : inBlock(a, s.block);
      const byLove = (x, y) => favorites.has(y.id) - favorites.has(x.id) || (usedCount.get(y.id) || 0) - (usedCount.get(x.id) || 0);
      let guide = null;
      if (!planActs.some(a => isWarm(a) || isOpener(a))) {
        const warm = found.filter(a => isWarm(a) && fits(a)).slice(0, 3), open = found.filter(a => isOpener(a) && (flexDay || inBlock(a, s.block)) && fits(a)).sort(flexDay ? byLove : () => 0).slice(0, 3);
        guide = ['Start: warm up, or open with a game', [...warm.map(a => [a, 'Warm-up' + (a.minutes ? ' · ' + a.minutes + ' min' : '')]), ...open.map(a => [a, 'Opening SSG · ' + (flexDay ? loveWhy(a) : 'fits ' + blockShort(s.block))])]];
      } else if (!mains.length) {
        const main = flexDay ? found.filter(a => isMain(a) && loved(a) && fits(a)).sort((x, y) => byLove(x, y) || x.name.localeCompare(y.name)).slice(0, 6)
          : found.filter(a => isMain(a) && inBlock(a, s.block) && fits(a) && atLevel(a)).sort((x, y) => hits(y) - hits(x) || x.name.localeCompare(y.name)).slice(0, 5);
        guide = [flexDay ? 'Next: the team\'s favorites' : 'Next: your first main activity', main.map(a => [a, flexDay ? loveWhy(a) : fitWhy(a)])];
      } else if (!planActs.some(isClose) && ((left !== null && left <= 25) || mains.length >= 3)) {
        const close = found.filter(isClose).sort((x, y) => Number(x.kind === 'huddle') - Number(y.kind === 'huddle') || x.name.localeCompare(y.name)).slice(0, 4);
        guide = ['Next: finish close to the real game' + (left > 0 ? ' (' + left + ' min left)' : ''), close.map(a => [a, a.kind === 'huddle' ? 'Huddle' : 'Scrimmage' + (a.minutes ? ' · ' + a.minutes + ' min' : '')])];
      } else if (!planActs.some(isClose)) {
        const last = mains[mains.length - 1];
        const lastItem = inOrder(approved).filter(i => i.activities === last).pop();
        // The next step of a progression it came from comes first.
        const prog = lastItem?.progression_id && progs.find(p => p.id === lastItem.progression_id);
        const nextStep = prog && stepsOf(prog).find(x => x.position === (lastItem.progression_step || 0) + 1);
        const stepAct = nextStep && found.find(a => a.id === nextStep.activity_id);
        const shared = a => (a.skills || []).filter(k => (last.skills || []).includes(k)).length;
        const rank = a => Math.min(...(a.levels || ['intro']).map(l => RANK[l]));
        const build = flexDay ? found.filter(a => a !== stepAct && a !== last && isMain(a) && loved(a) && fits(a) && !planActs.includes(a)).sort(byLove).slice(0, 4)
          : found.filter(a => a !== stepAct && isMain(a) && inBlock(a, s.block) && fits(a) && shared(a) > 0
            && rank(a) >= RANK[s.level] && rank(a) <= RANK[s.level] + 1)
          .sort((x, y) => shared(y) - shared(x) || hits(y) - hits(x) || rank(y) - rank(x) || x.name.localeCompare(y.name)).slice(0, 4);
        guide = ['Next: build on ' + last.name, [...(stepAct ? [[stepAct, 'Step ' + nextStep.position + ' of ' + prog.name]] : []),
          ...build.map(a => [a, flexDay ? loveWhy(a) : (a.skills || []).filter(k => (last.skills || []).includes(k)).join(', ') + ' · ' + lv(a)])]];
      } else guide = ['Looks complete', []];
      const guided = guide && (guide[1].length ? [h('div', { class: 'label guide' }, guide[0]), guide[1].map(([a, why]) => row(a, why))]
        : guide[0] === 'Looks complete' ? [h('div', { class: 'label guide' }, 'Looks complete'), h('p', { class: 'muted' }, 'A start, main work and a finish are in. Search or browse below to add more.')] : null);
      // Anything already offered above is not listed again below.
      const offered = new Set((guide?.[1] || []).map(([a]) => a.id));
      const fresh = list => list.filter(a => !offered.has(a.id));
      const others = fresh(rest);
      results.replaceChildren(...[guided, group('Fits this week\'s focus: ' + focusAreas.join(', '), fresh(onFocus)), group('Team favorites', fresh(star)), group(!isBlock(s.block) ? (s.block === 'flex' ? 'Fits any practice' : BLOCKS[s.block]) : 'Fits ' + BLOCKS[s.block].split(' ')[0], fresh(block)),
        others.length > 0 && (text ? group('Everything else', others) : fold('builder-rest', {}, 'Everything else (' + others.length + ')', others.map(row))),
        !found.length && emptyNote('No activities match. Try another chip or clear the search.')].flat(3).filter(Boolean));
    };
    const search = h('input', { type: 'search', placeholder: 'Search activities', 'aria-label': 'Search activities', value: state.builderSearch || '',
      oninput: e => { state.builderSearch = e.target.value; draw(); } });
    const FILTERS = { suggested: 'Suggested', warmup: 'Warm-ups', opening: 'Opening', progressions: 'Progressions', closing: 'Closing', favorites: 'Favorites', all: 'All' };
    const filterRow = h('div', { class: 'chips lib-filters', role: 'group', 'aria-label': 'Show' });
    const drawFilters = () => filterRow.replaceChildren(...Object.entries(FILTERS).map(([k, label]) => h('button', { type: 'button', class: 'chip',
      'aria-pressed': String((state.builderFilter || 'suggested') === k), onclick: () => { state.builderFilter = k; drawFilters(); draw(); } }, label)));
    drawFilters();
    draw();
    return [h('h2', {}, 'Activity library'), search, filterRow, results,
      mayAdd && fold('write-' + s.id, {}, 'Write a new one', activityForm({ block: s.block, levels: [s.level] }, async (rec, file) => {
        const d = newActivityDefaults();
        const id = await saveActivity(rec, file, { teamId: d.team, clubId: d.club, extra: d.extra });
        await attach(id);
        state.open.delete('write-' + s.id);
      }, adds ? 'Add it' : suggesting ? 'Suggest it' : 'Request it'))];
  };

  const activityPanel = (a, item) => {
    const led = item && canBuild && item.status === 'approved' && pick('Led by', 'led', [['', 'The coach'], ...leaders.map(l => [l, l])], item.led_by || '');
    if (led) led.querySelector('select').addEventListener('change', e => keepPlace(() => q(db.from('session_activities').update({ led_by: e.target.value || null }).eq('id', item.id))));
    return [h('div', { class: 'actions' }, h('button', { type: 'button', class: 'secondary', onclick: () => peek(null) }, item ? '‹ Close' : '‹ Library'), !item && addButton(a)),
      h('h2', {}, a.name), activityPeek(a, led)];
  };

  function drawPanel() {
    const item = list.find(i => i.activity_id === state.peek);
    const a = item?.activities || library.find(x => x.id === state.peek);
    panel.className = a ? 'peek' : '';
    panel.replaceChildren(...(a ? activityPanel(a, item) : guest ? [h('h2', {}, 'Combined'), h('p', { class: 'muted' }, link.info.other_team + ' plans this practice. Ask their head coach for changes.')] : scrim ? [h('h2', {}, 'Scrimmage'), h('p', { class: 'muted' }, 'No activities. Put the teams and any rules in the note.')] : onTeam() ? libraryPanel() : []).flat(3).filter(Boolean));
    if (a) panel.scrollTop = 0;
  }

  const set = (item, change) => keepPlace(() => q(db.from('session_activities').update(change).eq('id', item.id)));
  const change = (id, values) => q(db.from('session_activities').update(values).eq('id', id));
  const units = segmentsOf(list);
  const writeOrder = async rows => {
    // All at once, not one after another: a long practice saved row by row felt stuck after a drag.
    await Promise.all(rows.map((item, n) => item.position !== n + 1 ? change(item.id, { position: n + 1 }) : null));
  };
  // Moving a station segment moves all of its stations.
  // Drag to reorder: a grip on each card, mouse or finger. The arrows stay for keyboards.
  const grip = what => h('button', { type: 'button', class: 'grip', 'aria-label': 'Drag to reorder ' + what, title: 'Drag to reorder' }, '⠿');
  const dragOrder = order => keepPlace(() => writeOrder(unitItems(order.map(k => units[k]))));
  const move = (k, by) => keepPlace(async () => {
    const next = [...units];
    [next[k], next[k + by]] = [next[k + by], next[k]];
    await writeOrder(unitItems(next));
  });
  const approvedUnit = u => (u.stations || [u.item]).every(i => i.status === 'approved');
  // Run this activity at the same time as the one above it (or join the stations above it).
  const join = k => keepPlace(async () => {
    const prev = units[k - 1], item = units[k].item;
    const setNo = prev.stations ? prev.set : Math.max(0, ...list.map(i => i.station_set || 0)) + 1;
    const mins = minutesFor(prev.stations ? prev.stations[0] : prev.item) || 10;
    if (!prev.stations) await change(prev.item.id, { station_set: setNo, minutes: mins });
    await change(item.id, { station_set: setNo, minutes: mins });
    await writeOrder(unitItems(units));
  }, 'Running as stations. Set the minutes at each station.');
  // Back to an activity of its own, placed just after the stations it left.
  const leave = (u, item) => keepPlace(async () => {
    const rest = u.stations.filter(x => x !== item);
    await change(item.id, { station_set: null });
    if (rest.length === 1) await change(rest[0].id, { station_set: null });
    const next = [...units];
    next.splice(units.indexOf(u), 1, { stations: rest }, { item });
    await writeOrder(unitItems(next));
  });
  const icon = (text, label, fn, off) => h('button', { type: 'button', class: 'icon', 'aria-label': label, disabled: off, onclick: fn }, text);

  const row = (item, k, label, u) => {
    const a = item.activities;
    const name = a?.name || 'Activity';
    const requested = item.status === 'requested';
    const coach = names.get(item.owner_id);
    // Who runs it: a coach, or captains or a player (the coach who owns it still oversees).
    const owner = canBuild && h('select', { 'aria-label': 'Who runs ' + name, onchange: e => {
        const [kind, value] = [e.target.value.slice(0, 2), e.target.value.slice(2)];
        set(item, kind === 'p:' ? { led_by: value } : { owner_id: value || null, led_by: null });
      } },
      h('option', { value: 'c:', selected: !item.owner_id && !item.led_by }, 'No coach'),
      h('optgroup', { label: 'Coaches' }, [...names.entries()].map(([id, n]) => h('option', { value: 'c:' + id, selected: !item.led_by && id === item.owner_id }, withAvailability(n, id, here)))),
      // Combined: the other team's coaches can lead too.
      link.info && h('optgroup', { label: link.info.other_team + ' coaches' }, [...askers.entries()].filter(([id]) => !names.has(id))
        .map(([id, n]) => h('option', { value: 'c:' + id, selected: !item.led_by && id === item.owner_id }, n))),
      item.status === 'approved' && h('optgroup', { label: 'Players lead' }, leaders.map(l => h('option', { value: 'p:' + l, selected: item.led_by === l }, l))));
    const lead = owner && h('label', { class: 'lead' }, h('span', {}, 'Activity lead'), owner);
    const time = canBuild && !u && h('label', { class: 'mins' }, h('input', { type: 'number', min: 1, max: 240, inputMode: 'numeric', 'aria-label': 'Minutes for ' + name,
      value: item.minutes ?? a?.minutes ?? '', onchange: e => set(item, { minutes: Number(e.target.value) || null }) }), 'min');
    const mayRemove = canBuild || (requested && item.requested_by === state.user.id);
    const remove = () => {
      if (!confirm('Remove ' + name + ' from this practice?')) return;
      keepPlace(async () => {
        await q(db.from('session_activities').delete().eq('id', item.id));
        const rest = u ? u.stations.filter(x => x !== item) : [];
        if (rest.length === 1) await change(rest[0].id, { station_set: null });
      });
    };
    const mayJoin = canBuild && !u && k > 0 && !requested && approvedUnit(units[k - 1]);
    const draggable = canBuild && !u && !requested && units.length > 1 && !picking;
    const prog = item.progression_id && progOf(item.progression_id);
    const pickBox = picking && !u && !requested && h('input', { type: 'checkbox', class: 'prog-pick', 'aria-label': 'Use ' + name + ' in the progression',
      checked: picking.ids.has(item.id), onchange: e => { e.target.checked ? picking.ids.add(item.id) : picking.ids.delete(item.id); } });
    return h('div', { class: ['part', requested && 'requested', a?.block && 'bk-' + a.block].filter(Boolean).join(' '), 'data-unit': u ? null : k },
      draggable ? grip(name) : null, pickBox || null,
      h('span', { class: 'num' }, label),
      h('button', { type: 'button', class: 'name', onclick: () => peek(item.activity_id) }, h('strong', {}, name + ' ›'),
        prog && h('span', { class: 'prog-tag' }, prog.name + ' · step ' + item.progression_step + ' of ' + stepsOf(prog).length),
        h('span', { class: 'muted block' }, [requested && (members.some(m => m.user_id === item.requested_by && m.role === 'head') ? 'Suggested by ' : 'Asked for by ') + (askers.get(item.requested_by) || 'a coach'),
          !canBuild && coach, !canBuild && minutesFor(item) && minutesFor(item) + ' min',
          item.led_by && 'led by ' + (item.led_by === LED_CAPTAINS ? 'captains' : item.led_by),
          a?.objective].filter(Boolean).join(' · ')),
        item.owner_id && here.of(item.owner_id)?.status === 'out' && h('span', { class: 'warn block' }, (names.get(item.owner_id) || 'This coach') + ' is out for this practice')),
      requested && h('span', { class: 'await' }, 'Awaiting approval'),
      notesLine(pastNotes.get(item.activity_id), names, 'b-notes-' + item.id),
      (a?.kind === 'huddle' || a?.kind === 'talk') && huddleBox(item, a.kind === 'talk'),
      !['huddle', 'break', 'talk'].includes(a?.kind) && noteBox(item, name),
      // Links that only some rows have go first, so the controls line up on the right in every row.
      h('div', { class: 'tools' }, requested && canBuild && h('button', { type: 'button', class: 'primary', onclick: () => set(item, { status: 'approved' }) }, 'Approve'),
        mayJoin && h('button', { type: 'button', class: 'link', 'aria-label': 'Run ' + name + ' as a station with the one above',
          onclick: () => join(k) }, 'Station with above'),
        canBuild && u && h('button', { type: 'button', class: 'link', onclick: () => leave(u, item) }, 'Take out of stations'),
        canBuild && !requested && !item.note && !state.open.has('note-' + item.id) && !['huddle', 'break', 'talk'].includes(a?.kind)
          && h('button', { type: 'button', class: 'link', 'aria-label': 'Add a note to ' + name, onclick: () => { state.open.add('note-' + item.id); render(); } }, 'Add note'),
        lead, time,
        canBuild && !u && icon('↑', 'Move up ' + name, () => move(k, -1), k === 0),
        canBuild && !u && icon('↓', 'Move down ' + name, () => move(k, 1), k === units.length - 1),
        mayRemove && icon('×', 'Remove ' + name, remove)));
  };

  // Copy this plan into another upcoming practice: title, goal, question and every activity with its minutes,
  // leader, stations, notes and huddle questions. A practice that already has a plan is asked about first, then replaced.
  function copyPlanBox() {
    const targets = sessions.filter(x => x.id !== s.id && x.session_on >= today && !x.cancelled && (x.slot || 'team') === 'team' && x.block !== 'scrimmage');
    if (!targets.length) return null;
    const day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const sel = h('select', { 'aria-label': 'Practice to copy this plan to' },
      targets.map(x => h('option', { value: x.id }, day(x.session_on) + ' · ' + (x.title || BLOCKS[x.block]))));
    return fold('copy-plan-' + s.id, { class: 'card copy-plan' }, 'Copy this plan to another practice',
      h('div', { class: 'row' }, sel, h('button', { type: 'button', class: 'secondary', onclick: () => {
        const t = targets.find(x => x.id === sel.value);
        const has = items.some(i => i.session_id === t.id) || t.title || t.aim;
        const asks = [t.assigned_to && !t.published_at && day(t.session_on) + ' is assigned to ' + coachLabel(t.assigned_to, names) + '. This replaces what they built.',
          has && day(t.session_on) + ' already has a plan. Replace it with this one?',
          t.block !== s.block && day(t.session_on) + ' is ' + BLOCKS[t.block] + ' and this plan is ' + BLOCKS[s.block] + '. The practice keeps its type.'].filter(Boolean);
        if (asks.length && !confirm(asks.join('\n\n') + (has ? '' : '\n\nCopy anyway?'))) return;
        keepPlace(async () => {
          await copyPlanTo(s, t, list);
          state.open.delete('copy-plan-' + s.id);
        }, 'Copied to ' + day(t.session_on) + '.');
      } }, 'Copy')),
      h('p', { class: 'muted' }, 'Copies the title, goal, question and activities with their minutes and leaders.'));
  }

  // This week's resources (a chapter to read, a clip to watch), with the head coach able to add one here.
  // This week, folded at the top: the theme and what it develops, focus skills, resources and the staff's talk.
  // Open the first time you reach a week; after that it stays how you left it.
  async function weekFold() {
    const key = 'sb-week-' + s.season_id + week;
    const first = mine.find(x => isBlock(x.block) && !x.cancelled) || s;
    const words = themeWords(focus, mine.filter(x => !x.cancelled), first);
    const posts = onTeam() ? await loadPosts({ week }) : [];
    const skills = isBlock(s.block) ? focusFor(s, sessions, standards) : [];
    const area = (label, name, value, max) => h('label', { class: 'wide' }, label, h('textarea', { name, rows: 2, maxLength: max, value }));
    const edit = () => h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const clean = (value, same) => { const t = value.trim(); return t && t !== same ? t : null; };
        // Words left as the guide wrote them are not saved, so they keep following the block and level.
        await q(db.from('week_focus').upsert({ season_id: s.season_id, team_id: state.teamId, week_of: week, focus: v.focus.trim() || null,
          developing: clean(v.developing, words.auto), why: clean(v.why, words.guide.why), watch: v.watch.trim() || null }, { onConflict: 'season_id,week_of' }));
      }, 'Saved.') },
      field('Theme for the week', { name: 'focus', maxLength: 80, value: focus?.focus || '', placeholder: BLOCKS[first.block] }),
      area('What we are developing', 'developing', words.developing, 200),
      area('Why', 'why', words.why, 500),
      area('One thing to watch in the game (optional)', 'watch', focus?.watch || '', 200),
      h('button', { class: 'primary' }, 'Save'),
      h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'));
    // Three flat sections, styled like the Run it card: a small label (with Edit on the right), then the content.
    const section = (label, action, ...kids) => h('div', { class: 'wk-sec' }, h('div', { class: 'wk-head' }, h('span', { class: 'label' }, label), action), ...kids);
    const story = section('The week', isHead() && h('button', { type: 'button', class: 'link small-link', onclick: e => e.target.closest('.wk-sec').replaceWith(h('div', { class: 'wk-sec' }, edit())) }, 'Edit'),
      h('p', { class: 'wk-line' }, h('span', { class: 'muted' }, 'Developing: '), words.developing || 'Not set.'),
      words.why && h('p', { class: 'wk-line' }, h('span', { class: 'muted' }, 'Why: '), words.why),
      focus?.watch && h('p', { class: 'wk-line' }, h('span', { class: 'muted' }, 'Watch in the game: '), focus.watch));
    // Closed, it's one line with the essentials. Open it to change the theme, focus skills or resources.
    const talk = posts.length > 0 && h('span', { class: 'muted' }, 'Talk (' + posts.length + ')');
    // Talk about this week: the team's posts tagged to this week. Posting here tags it; it shows in the Feed and on Home too.
    const talkSec = onTeam() && section('Talk about this week', null,
      [...posts].reverse().map(p => postCard(p, { names, inWeek: true })),
      postComposer({ key: 'week-' + state.teamId + week, week, lockWeek: true }));
    return fold(key, { class: 'card week-fold plus' },
      h('span', { class: 'week-line' }, h('span', {}, h('strong', {}, 'This week: '), focus?.focus || h('span', { class: 'muted' }, 'no theme yet')),
        isBlock(s.block) && h('span', { class: 'muted' }, 'Focus: ' + (skills.length ? skills.map(r => r.area).join(', ') : 'not picked')), talk),
      h('div', { class: 'wk-body' }, story, focusCard(s, sessions, standards), weekResourcesCard(res, week, weekPhase), talkSec));
  }

  function weekResourcesCard(res, week, phase) {
    const own = weekUses(res, week), all = phaseUses(res, phase);
    if (!own.length && !all.length && !isHead()) return null;
    return h('div', { class: 'card week-res' }, h('div', { class: 'label' }, 'Resources this week'),
      resourceRows(own, null, true), resourceRows(all, 'All phase', true),
      !own.length && !all.length && h('p', { class: 'muted' }, 'Nothing yet. Add a chapter to read or a clip to watch.'),
      isHead() && addResource(res, { week_of: week }, 'builder-res-' + week));
  }

  // A note on this activity in this practice, like how it ties to the rest of the session. Optional.
  const noteBox = (item, name) => {
    if (!canBuild) return item.note && h('p', { class: 'act-note read' }, item.note);
    if (!item.note && !state.open.has('note-' + item.id)) return null;
    return h('div', { class: 'act-note' }, h('input', { type: 'text', maxLength: 300, value: item.note || '', 'aria-label': 'Note on ' + name,
      placeholder: 'How it ties to the rest of the session', onchange: e => {
        const v = e.target.value.trim();
        if (!v) state.open.delete('note-' + item.id);
        set(item, { note: v || null });
      } }));
  };

  // The closing huddle: up to three questions to end on, written for this practice.
  // A chalk talk works the same way: up to three points to cover at the whiteboard.
  const huddleBox = (item, talk) => {
    const qs = item.questions || [];
    if (!canBuild) return qs.length > 0 && h('ol', { class: 'huddle-qs read' }, qs.map(x => h('li', {}, x)));
    const save = () => {
      const vals = [...box.querySelectorAll('input')].map(i => i.value.trim()).filter(Boolean);
      set(item, { questions: vals.length ? vals : null });
    };
    const first = talk ? 'What to draw up, e.g. where the third player runs from' : (s.ask || 'What did you see today that matched our focus?');
    const box = h('div', { class: 'huddle-qs' }, h('div', { class: 'label' }, talk ? 'Points to cover' : 'Questions to end on'),
      [0, 1, 2].map(n => h('input', { type: 'text', maxLength: 200, value: qs[n] || '', 'aria-label': (talk ? 'Chalk talk point ' : 'Huddle question ') + (n + 1),
        placeholder: n === 0 ? first : n === 1 ? (talk ? 'Second point (optional)' : 'Second question (optional)') : (talk ? 'Third point (optional)' : 'Third question (optional)'),
        onchange: save })));
    return box;
  };

  // A station segment: its stations run at once and the groups rotate through all of them.
  const stationCard = (u, k) => {
    const per = minutesFor(u.stations[0]), n = u.stations.length;
    const time = canBuild && h('label', { class: 'mins' }, h('input', { type: 'number', min: 1, max: 60, inputMode: 'numeric',
      'aria-label': 'Minutes at each station', value: per || '',
      onchange: e => keepPlace(async () => { for (const i of u.stations) await change(i.id, { minutes: Number(e.target.value) || null }); }) }), 'min each');
    return h('div', { class: 'stations', 'data-unit': k },
      h('div', { class: 'stations-head' },
        canBuild && units.length > 1 ? grip('the stations') : null,
        h('span', { class: 'num' }, String(k + 1)),
        h('div', { class: 'grow' }, h('strong', {}, 'Stations'),
          h('span', { class: 'muted block' }, [n + ' stations, groups rotate', per && per + ' min each', per && n * per + ' min in all'].filter(Boolean).join(' · '))),
        h('div', { class: 'tools' }, time,
          canBuild && icon('↑', 'Move up the stations', () => move(k, -1), k === 0),
          canBuild && icon('↓', 'Move down the stations', () => move(k, 1), k === units.length - 1))),
      u.stations.map((item, j) => row(item, k, 'S' + (j + 1), u)),
      stationMap(u, names));
  };

  const publish = (rows, when) => keepPlace(() => q(db.from('planned_sessions').update(when ? { published_at: when } : { published_at: null, review_until: null }).in('id', rows.map(r => r.id))).then(() => { if (when) tried('plan'); }),
    when ? 'Published. Coaches can see their activities.' : 'Back to draft.');
  // Before publishing: any practice more than TIME_SLACK minutes short or over gets asked about first.
  const timing = x => {
    const r = [sessionRule(x, rules)].find(r => r?.end_time);
    const rows = inOrder(items.filter(i => i.session_id === x.id && i.status === 'approved'));
    const gap = r && rows.length ? minutes(r) - rows.reduce((n, i) => n + minutesFor(i), 0) : 0;
    return { x, rows, gap };
  };
  const tryPublish = rows => {
    const early = rows.filter(x => x.assigned_to && !x.submitted_at && !x.published_at);
    if (early.length && !confirm(coachLabel(early[0].assigned_to, names) + ' is still building ' + shortDate(early[0].session_on) + '. Publish it anyway?')) return;
    const off = rows.filter(x => x.block !== 'scrimmage').map(timing).filter(t => Math.abs(t.gap) > TIME_SLACK);
    if (!off.length) return publish(rows, new Date().toISOString());
    state.publishCheck = { ids: rows.map(r => r.id), session: s.id };
    render();
  };
  const checking = state.publishCheck?.session === s.id ? state.publishCheck : null;
  const fixAndPublish = how => keepPlace(async () => {
    const rows = mine.filter(x => checking.ids.includes(x.id));
    for (const t of rows.map(timing).filter(t => Math.abs(t.gap) > TIME_SLACK)) {
      const plan = fitTime(t.rows, t.gap, how);
      if (!plan) throw new Error(shortDate(t.x.session_on) + ": there isn't an activity that can take " + (t.gap > 0 ? 'the extra time.' : 'that much off.'));
      await Promise.all(plan.map(([i, m]) => q(db.from('session_activities').update({ minutes: m }).eq('id', i.id))));
    }
    await q(db.from('planned_sessions').update({ published_at: new Date().toISOString() }).in('id', rows.map(r => r.id)));
    state.publishCheck = null; tried('plan');
  }, 'Times fixed and published. Coaches can see their activities.');
  function publishCheckCard() {
    const rows = mine.filter(x => checking.ids.includes(x.id));
    const off = rows.map(timing).filter(t => Math.abs(t.gap) > TIME_SLACK);
    const one = off.length === 1 && off[0];
    const say = t => Math.abs(t.gap) + ' min ' + (t.gap > 0 ? 'short' : 'over');
    const g = one && lastGame(one.rows);
    return h('div', { class: 'card callout gold publish-check' },
      h('p', {}, h('strong', {}, one ? (rows.length > 1 ? shortDate(one.x.session_on) + ' is ' : 'This practice is ') + say(one) + '. '
        : off.length + ' practices are off: ' + off.map(t => shortDate(t.x.session_on) + ' ' + say(t)).join(', ') + '. '),
        'What do you want to do?'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => fixAndPublish('last') },
          one && g ? (one.gap > 0 ? 'Give it to ' : 'Take it from ') + g.activities.name : (off.some(t => t.gap > 0) ? 'Give it to the last game' : 'Take it from the last game')),
        h('button', { type: 'button', class: 'secondary', onclick: () => fixAndPublish('spread') }, 'Spread it out'),
        h('button', { type: 'button', class: 'secondary', onclick: () => { state.publishCheck = null; publish(rows, new Date().toISOString()); } }, 'Publish as is'),
        h('button', { type: 'button', class: 'link', onclick: () => { state.publishCheck = null; render(); } }, 'Cancel')),
      h('p', { class: 'muted' }, 'Spread it out leaves warm-ups, water breaks, stations and the huddle alone.'));
  }
  // Publish week leaves out practices an assistant is still building.
  const drafts = mine.filter(x => !x.published_at && !(x.assigned_to && !x.submitted_at));
  const timeLine = h('div', { class: 'grow' },
    h('strong', { class: 'big' }, length ? total + ' of ' + length + ' min' : total + ' min'), ' ',
    h('span', { class: 'muted' }, [length && total < length && (length - total) + ' min open', length && total > length && (total - length) + ' min over',
      waitingMins && waitingMins + ' min awaiting approval',
      untimed && untimed + (untimed === 1 ? ' activity has' : ' activities have') + ' no time'].filter(Boolean).join(' · ')));

  // Tick the activities, name it, save. Steps keep the order they have in this practice.
  function progressionBar() {
    const name = h('input', { maxLength: 100, placeholder: 'Name it, like "Combination play: pattern to end zones"', 'aria-label': 'Progression name' });
    return h('div', { class: 'card callout prog-bar' },
      h('p', {}, h('strong', {}, 'New progression. '), 'Tick the activities, in the order they run here, then name it.'),
      name,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => keepPlace(async () => {
          const chosen = approved.filter(i => picking.ids.has(i.id));
          if (chosen.length < 2) throw new Error('Tick at least 2 activities.');
          if (!name.value.trim()) throw new Error('Give it a name.');
          const p = await q(db.from('progressions').insert({ club_id: team().club_id, team_id: state.teamId, name: name.value.trim() }).select('id').single());
          await q(db.from('progression_steps').insert(chosen.map((i, n) => ({ progression_id: p.id, position: n + 1, activity_id: i.activity_id }))));
          for (const [n, i] of chosen.entries()) await q(db.from('session_activities').update({ progression_id: p.id, progression_step: n + 1 }).eq('id', i.id));
          state.progPick = null;
        }, 'Progression saved. Find it under Progressions in the library.') }, 'Save progression'),
        h('button', { type: 'button', class: 'link', onclick: () => { state.progPick = null; render(); } }, 'Cancel')));
  }

  // Review window. The head coach picks a deadline; at the deadline it publishes unless a concern is open.
  function sendReviewBox() {
    const at = (day, hour) => { const d = new Date(day + 'T00:00'); d.setHours(hour, 0, 0, 0); return d; };
    const prev = isoDay(dayNum(s.session_on) - 1);
    // Feedback has to land before the practice starts (or by noon that day when there's no start time).
    const start = sessionRule(s, rules)?.start_time;
    const end = start ? new Date(s.session_on + 'T' + start) : at(s.session_on, 12);
    end.setHours(end.getHours() - 1);
    const options = [['Night before, 8 pm', at(prev, 20)], ['In 24 hours', new Date(Date.now() + 864e5)], ['Morning of, 8 am', at(s.session_on, 8)],
      ['In 2 days, 8 pm', at(isoDay(dayNum(todayIso()) + 2), 20)]].filter((o, k, all) => all.findIndex(x => +x[1] === +o[1]) === k)
      .filter(([, d]) => d > new Date(Date.now() + 36e5) && d < end);
    if (!options.length) return h('div', { class: 'card callout' }, h('p', {}, 'Too close to the practice for a review window. Publish it, or talk it through with your staff.'));
    const sel = h('select', { 'aria-label': 'Feedback by' }, options.map(([label, d]) => h('option', { value: d.toISOString() },
      label + ' · ' + d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }))));
    return h('div', { class: 'card callout review-ask' },
      h('p', {}, h('strong', {}, 'Send to your assistants. '), 'They can say it looks good, suggest a change, or raise a concern. At the deadline it publishes, unless a concern is still open.'),
      h('label', {}, 'Feedback by', sel),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => keepPlace(async () => {
          await q(db.from('planned_sessions').update({ review_until: sel.value }).eq('id', s.id));
          state.reviewAsk = null;
        }, 'Sent for review.') }, 'Send for review'),
        h('button', { type: 'button', class: 'link', onclick: () => { state.reviewAsk = null; render(); } }, 'Cancel')));
  }
  // The review card. On a combined practice the guest team's coaches review the lead team's plan too.
  function reviewCard(t) {
    const reviews = t.reviews, list = t.items, lead = t.lead;
    const until = t.until && new Date(t.until);
    const open = reviews.filter(r => r.kind === 'concern' && !r.handled_at);
    const KIND = { good: 'Looks good', suggestion: 'Suggestion', concern: 'Concern' };
    const about = r => r.session_activity_id && (list.find(i => i.id === r.session_activity_id)?.activities?.name || 'An activity');
    const sorted = [...reviews].sort((a, b) => (b.kind === 'concern' && !b.handled_at) - (a.kind === 'concern' && !a.handled_at));
    const comment = r => h('div', { class: 'review-item' + (r.kind === 'concern' && !r.handled_at ? ' open' : '') },
      h('div', {}, h('span', { class: 'tag review-' + r.kind }, KIND[r.kind]), ' ', h('strong', {}, askers.get(r.author_id) || 'Coach'),
        about(r) && h('span', { class: 'muted' }, ' · ' + about(r)), r.handled_at && h('span', { class: 'muted' }, ' · handled')),
      r.comment && h('div', {}, r.comment),
      h('div', { class: 'row' },
        r.kind === 'concern' && !r.handled_at && (lead || r.author_id === state.user.id) && h('button', { type: 'button', class: 'link',
          onclick: () => keepPlace(() => q(db.from('plan_reviews').update({ handled_at: new Date().toISOString() }).eq('id', r.id)), 'Marked handled.') }, 'Mark handled'),
        (r.author_id === state.user.id || lead) && h('button', { type: 'button', class: 'link',
          onclick: () => keepPlace(() => q(db.from('plan_reviews').delete().eq('id', r.id))) }, 'Remove')));
    // An assistant's three ways to answer. Looks good saves at once; the other two need a line.
    const form = () => {
      const pick = state.reviewKind?.session === t.sid ? state.reviewKind.kind : null;
      const send = (kind, text, target) => keepPlace(async () => {
        await q(db.from('plan_reviews').insert({ session_id: t.sid, team_id: t.teamId, kind, comment: text || null, session_activity_id: target || null }));
        state.reviewKind = null;
      }, 'Sent to the head coach.');
      const choose = kind => { state.reviewKind = { session: t.sid, kind }; render(); };
      if (!pick) return h('div', { class: 'row review-kinds' },
        h('button', { type: 'button', class: 'secondary', onclick: () => send('good') }, 'Looks good'),
        h('button', { type: 'button', class: 'secondary', onclick: () => choose('suggestion') }, 'Suggestion'),
        h('button', { type: 'button', class: 'secondary', onclick: () => choose('concern') }, 'Concern'));
      const text = h('textarea', { rows: 2, maxLength: 500, 'aria-label': KIND[pick],
        placeholder: pick === 'concern' ? 'What won\'t work, and why' : 'What you\'d change' });
      const target = h('select', { 'aria-label': 'About' }, h('option', { value: '' }, 'The whole practice'),
        list.filter(i => i.status === 'approved').map(i => h('option', { value: i.id }, i.activities?.name || 'Activity')));
      return h('div', { class: 'review-form' },
        h('p', { class: 'muted' }, pick === 'concern' ? 'A concern holds the practice back from publishing until the head coach handles it.'
          : 'A suggestion goes to the head coach. It doesn\'t hold anything up. To swap an activity, you can also request one from the library.'),
        h('label', {}, 'About', target), text,
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'primary', onclick: () => {
            if (!text.value.trim()) { state.flash = { text: 'Say a line about it first.', error: true }; return render(); }
            send(pick, text.value.trim(), target.value);
          } }, 'Send'),
          h('button', { type: 'button', class: 'link', onclick: () => { state.reviewKind = null; render(); } }, 'Cancel')));
    };
    const waiting = t.waitingIds.filter(id => !reviews.some(r => r.author_id === id)).map(id => askers.get(id) || 'Coach');
    return h('div', { class: 'card review-card' },
      h('h2', {}, t.published ? 'Review' : t.guest ? 'In review · ' + t.guest + '\'s plan' : 'In review'),
      until && !t.published && h('p', { class: 'muted' }, 'Publishes ' + until.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        + (open.length ? ', once ' + (open.length === 1 ? 'the concern is' : 'the ' + open.length + ' concerns are') + ' handled.' : ', unless someone raises a concern.')),
      lead && !t.published && waiting.length > 0 && h('p', { class: 'muted' }, 'Not heard from: ' + waiting.join(', ')),
      sorted.map(comment),
      !lead && t.until && !t.published && form(),
      lead && t.until && !t.published && h('button', { type: 'button', class: 'link', onclick: () => keepPlace(() =>
        q(db.from('planned_sessions').update({ review_until: null }).eq('id', t.sid)), 'Review ended. Back to draft.') }, 'End review'));
  }

  // Assign, build, submit, review, publish: one card says where it is and what you can do.
  function assignCard() {
    if (scrim || guest || s.cancelled) return null;
    if (s.published_at || s.session_on < today) return null; // the name stays in the heading
    const when = shortDate(s.session_on);
    const send = submit => keepPlace(() => q(db.rpc('submit_practice', { p_session: s.id, p_submit: submit })),
      submit ? 'Sent to your head coach.' : 'Back with you.');
    if (isHead()) {
      if (!assistants.length) return null;
      const pick = h('select', { 'aria-label': 'Assign this practice to', onchange: e => {
          const to = e.target.value || null;
          if (s.assigned_to && !confirm((to ? 'Give this practice to ' + names.get(to) : 'Take this practice back') + '? What ' + builder + ' added stays.')) { e.target.value = s.assigned_to; return; }
          keepPlace(() => q(db.from('planned_sessions').update({ assigned_to: to }).eq('id', s.id)), to ? 'Assigned to ' + names.get(to) + '.' : 'No longer assigned.');
        } }, h('option', { value: '' }, 'No one, I\'m building it'),
        assistants.map(m => h('option', { value: m.user_id, selected: m.user_id === s.assigned_to }, names.get(m.user_id) || 'Coach')));
      const back = () => {
        const why = h('textarea', { rows: 2, maxLength: 500, 'aria-label': 'What to change', placeholder: 'What to change (optional)' });
        const box = h('div', { class: 'send-back' }, why, h('button', { type: 'button', class: 'secondary', onclick: () => keepPlace(() =>
          q(db.from('planned_sessions').update({ submitted_at: null, return_note: why.value.trim() || null }).eq('id', s.id)), 'Sent back to ' + builder + '.') }, 'Send back'));
        return box;
      };
      return h('div', { class: 'card assign-card' + (s.submitted_at ? ' callout gold' : '') },
        h('label', {}, 'Assign to', pick),
        s.assigned_to && h('p', {}, h('strong', {}, s.submitted_at ? builder + ' sent this for your review.' : builder + ' is building this.'),
          ' ', h('span', { class: 'muted' }, s.submitted_at ? 'Change anything you like, then publish, or send it back.' : 'You publish it once they send it to you.')),
        s.submitted_at && back(),
        !s.submitted_at && s.return_note && h('p', { class: 'muted' }, 'You asked: ' + s.return_note));
    }
    if (!toBuild) return s.assigned_to ? h('div', { class: 'card assign-card' }, h('p', {}, builder + (s.submitted_at ? ' sent this to the head coach.' : ' is building this practice.'), ' You can request activities.')) : null;
    const stage = isBlock(s.block) && LEVELS[s.level];
    const skills = isBlock(s.block) ? focusFor(s, sessions, standards).map(r => r.area) : [];
    const words = weekWords(focus, s);
    const fact = (label, value) => value && h('div', {}, h('div', { class: 'label' }, label), h('div', {}, value));
    return h('div', { class: 'card assign-card brief' },
      h('h2', {}, s.submitted_at ? 'Sent to your head coach' : 'Your practice to build'),
      !s.submitted_at && s.return_note && h('p', { class: 'msg' }, h('strong', {}, 'Sent back: '), s.return_note),
      h('div', { class: 'brief-grid' },
        fact('Block', blockTag(s.block)), fact('Development stage', stage),
        fact('This week\'s theme', focus?.focus || 'No theme set'),
        fact('Team objective', weekPhase?.aim && weekPhase.name + ': ' + weekPhase.aim),
        fact('Developing', words.developing), fact('Why it matters', words.why),
        fact('Focus skills', skills.join(', ')), fact('Watch in the game', focus?.watch)),
      s.submitted_at
        ? h('div', {}, h('p', { class: 'muted' }, 'Your head coach reviews and publishes it.'),
          h('button', { type: 'button', class: 'secondary', onclick: () => send(false) }, 'Take it back'))
        : h('p', { class: 'muted' }, 'Add activities, set times and leads, then send it for review.'));
  }
  const submitButton = building && approved.length > 0 && h('button', { type: 'button', class: 'primary', onclick: async () => {
    await saving; // the last words typed
    keepPlace(() => q(db.rpc('submit_practice', { p_session: s.id, p_submit: true })), 'Sent to your head coach.');
  } }, 'Ready for review');

  drawPanel();
  const plan = h('div', { class: 'plan' },
      // Who's coming sits at the top: it shapes who leads what. Then focus, words, the activities. Rare changes at the bottom.
      !sessions.some(x => x.session_on >= today && !x.cancelled) && h('div', { class: 'card callout' },
        h('p', {}, h('strong', {}, 'No practices coming up. '), 'This is the last practice of the season. Scores and reflections stay open.'),
        isHead() && h('button', { type: 'button', class: 'primary', onclick: () => { state.seasonId = null; state.setupStep = null; goTo('guide'); } }, 'Set up the next season')),
      tabs, assignCard(), guest ? linkedPlanCard(link, library) : await weekFold(), lastTime, header,
      units.map((u, k) => u.stations ? stationCard(u, k) : row(u.item, k, String(k + 1))),
      !scrim && !guest && !list.length && emptyNote(bigScreen.matches ? 'Nothing planned yet. Start with a warm-up or an opening game from the library on the right, or drag one in.' : 'Nothing planned yet. Start with a warm-up or an opening game.'),
      picking && progressionBar(),
      h('div', { class: 'card publish-card' },
        h('div', { class: 'publish-top' }, scrim || guest ? h('div', { class: 'grow' }) : timeLine,
      mayAdd && h('button', { type: 'button', class: 'add-activity', onclick: () => {
        peek(null);
        panel.querySelector('input[type=search]')?.focus();
        panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } }, adds ? '+ Add activity' : suggesting ? '+ Suggest an activity' : '+ Request an activity')),
      isHead() && !picking && approved.length >= 2 && h('button', { type: 'button', class: 'link save-prog', onclick: () => {
        state.progPick = { session: s.id, ids: new Set() }; render();
      } }, 'Save activities as a progression'),
      h('div', { class: 'foot' },
        submitButton,
        s.session_on <= today && h('a', { class: 'open', href: hrefOf('practice', s.id), onclick: () => { state.practiceMode[s.id] = 'reflect'; } }, 'Reflect on this practice ›'),
        s.session_on > today && s.published_at && !s.cancelled && onDemoTeam() && h('a', { class: 'open', href: hrefOf('practice', s.id), onclick: () => { state.practiceMode[s.id] = 'run'; } }, 'Run it ›'),
        isHead() && s.published_at && h('button', { type: 'button', class: 'link', onclick: () => publish([s], null) }, 'Back to draft'),
        isHead() && drafts.length > 1 && h('button', { type: 'button', class: 'secondary', onclick: () => tryPublish(drafts) }, 'Publish week'),
        isHead() && !s.published_at && !s.assigned_to && !scrim && !guest && (assistants.length > 0 || (link.info?.role === 'host' && link.info.coaches?.length > 0)) && !s.review_until && list.length > 0 && h('button', { type: 'button', class: 'secondary',
          onclick: () => { state.reviewAsk = state.reviewAsk === s.id ? null : s.id; render(); } }, 'Send for review'),
        isHead() && !s.published_at && h('button', { type: 'button', class: 'primary', onclick: () => tryPublish([s]) }, s.review_until ? 'Publish now' : 'Publish practice'))),
      state.reviewAsk === s.id && !s.review_until && isHead() && sendReviewBox(),
      (s.review_until || reviews.length > 0) && !scrim && !guest && reviewCard({ sid: s.id, teamId: state.teamId, until: s.review_until,
        published: s.published_at, items: list, reviews, lead: isHead(),
        waitingIds: [...assistants.map(m => m.user_id), ...(link.info?.coaches || []).map(c => c.user_id)] }),
      guest && link.info.other?.review_until && !link.info.other.published_at && reviewCard({ sid: link.info.other_session_id, teamId: link.info.other_team_id,
        until: link.info.other.review_until, published: null, items: link.info.items || [], reviews: guestReviews, lead: false, waitingIds: [], guest: link.info.other_team }),
      checking && publishCheckCard(),
      isHead() && !scrim && !guest && list.length > 0 && copyPlanBox(),
      isHead() && routine.length > 0 && list.length === 0 && !scrim && !guest && h('div', { class: 'row routine-add' },
        h('button', { type: 'button', class: 'secondary', onclick: () => keepPlace(() => q(db.from('planned_sessions').update({ routine_added: false }).eq('id', s.id))) }, 'Add the practice routine'),
        h('button', { type: 'button', class: 'link', onclick: () => goTo('season') }, 'Edit the routine on Season ›')),
      combineCard(s, link), practiceControls(s, sessions));
  enableDrag(plan, dragOrder);
  if (mayDrop) enableLibraryDrag(panel, plan, attachAt);
  return h('div', { class: 'builder' }, plan,
    panel);
}

// Pointer drag for cards marked data-unit inside a container. Works with mouse, pen and touch.
// The card moves with the pointer and swaps past its neighbours; on release onDrop gets the new order of unit numbers.
function enableDrag(root, onDrop) {
  let active = null;
  root.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.grip');
    if (!handle || active || root.classList.contains('saving')) return;
    const card = handle.closest('[data-unit]');
    if (!card) return;
    e.preventDefault();
    const cards = () => [...root.querySelectorAll(':scope > [data-unit]')];
    const start = cards().map(c => c.dataset.unit).join(',');
    let lastY = e.clientY;
    card.classList.add('dragging');
    const shift = y => card.style.setProperty('transform', 'translateY(' + (y - lastY) + 'px)');
    const moveTo = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const y = ev.clientY;
      shift(y);
      const list = cards(), at = list.indexOf(card);
      const prev = list[at - 1], next = list[at + 1];
      const mid = el => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; };
      if (next && y > mid(next)) { lastY += next.getBoundingClientRect().height; next.after(card); shift(y); }
      else if (prev && y < mid(prev)) { lastY -= prev.getBoundingClientRect().height; prev.before(card); shift(y); }
    };
    // Listen on the window, not the handle: moving the card in the page can drop the browser's hold on the
    // pointer, and then the release never reached the handle and the drag froze.
    const end = ev => {
      if (ev && ev.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', moveTo);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      card.classList.remove('dragging');
      card.style.removeProperty('transform');
      active = null;
      const order = cards().map(c => c.dataset.unit);
      if (order.join(',') !== start) { root.classList.add('saving'); onDrop(order.map(Number)); }
    };
    active = end;
    window.addEventListener('pointermove', moveTo);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
  });
}

// Drag a library card (marked data-act) out of the side panel and drop it between the plan's cards.
// Mouse: grab anywhere on the card. Touch and pen: grab the diagram, so the list still scrolls.
// A short move starts the drag, so a tap still opens the card or presses Add.
function enableLibraryDrag(panel, plan, onDrop) {
  panel.addEventListener('pointerdown', e => {
    const card = e.target.closest('[data-act]');
    if (!card || e.button > 0) return;
    if (e.pointerType !== 'mouse' && !e.target.closest('.thumb')) return;
    if (e.pointerType === 'mouse' && e.target.closest('input, select, textarea, button.secondary')) return;
    const x0 = e.clientX, y0 = e.clientY;
    let ghost = null, line = null, at = -1;
    const cards = () => [...plan.querySelectorAll(':scope > [data-unit]')];
    const spot = (x, y) => {
      const b = plan.getBoundingClientRect();
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) return -1;
      const list = cards();
      const k = list.findIndex(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
      return k < 0 ? list.length : k;
    };
    const showLine = k => {
      const list = cards();
      if (k < 0) { line.hidden = true; return; }
      const anchor = list[k] || list[list.length - 1];
      const r = anchor ? anchor.getBoundingClientRect() : plan.getBoundingClientRect();
      const top = !anchor ? r.top + 20 : list[k] ? r.top - 6 : r.bottom + 4;
      Object.assign(line.style, { top: top + 'px', left: r.left + 'px', width: r.width + 'px' });
      line.hidden = false;
    };
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        ghost = h('div', { class: 'lib-ghost' }, card.querySelector('.name strong')?.textContent.replace(' ›', '') || 'Activity');
        line = h('div', { class: 'drop-line', hidden: true });
        document.body.append(ghost, line);
        card.classList.add('lifted');
      }
      ev.preventDefault();
      Object.assign(ghost.style, { left: ev.clientX + 12 + 'px', top: ev.clientY + 12 + 'px' });
      // Near the top or bottom of the window, scroll so a long plan can be reached.
      if (ev.clientY < 60) window.scrollBy(0, -16); else if (ev.clientY > innerHeight - 60) window.scrollBy(0, 16);
      at = spot(ev.clientX, ev.clientY);
      ghost.classList.toggle('over', at >= 0);
      showLine(at);
    };
    const end = ev => {
      if (ev && ev.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!ghost) return;
      ghost.remove(); line.remove(); card.classList.remove('lifted');
      // The release would also count as a click on the card: swallow it.
      window.addEventListener('click', stop => { stop.stopPropagation(); stop.preventDefault(); }, { capture: true, once: true });
      setTimeout(() => window.dispatchEvent(new Event('click')), 0);
      if (ev?.type === 'pointerup' && at >= 0) onDrop(card.dataset.act, at);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}

// The practice routine: what every practice starts and ends with. Fills each empty practice once.
// Set once a season, so it lives on Season and in setup, not in Session Builder (Justin, Dec 19).
async function routineCard() {
  const [routine, library] = await Promise.all([
    q(db.from('practice_routine').select('*').eq('team_id', state.teamId).order('position')), libraryRows()]);
  const pickable = [...library].filter(a => !a.retired_at).sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = id => library.find(a => a.id === id)?.name || 'Activity';
  const part = (place, label) => {
    const these = routine.filter(r => r.place === place);
    const sel = h('select', { 'aria-label': 'Add to ' + label.toLowerCase() }, h('option', { value: '' }, 'Pick an activity…'),
      pickable.map(a => h('option', { value: a.id }, a.name)));
    return h('div', { class: 'routine-part' }, h('div', { class: 'label' }, label),
      these.length ? h('ol', {}, these.map(r => h('li', {},
        h('span', { class: 'grow' }, nameOf(r.activity_id)),
        h('label', { class: 'mins' }, h('input', { type: 'number', min: 1, max: 90, value: r.minutes || library.find(a => a.id === r.activity_id)?.minutes || '',
          'aria-label': 'Minutes for ' + nameOf(r.activity_id), onchange: e => keepPlace(() => q(db.from('practice_routine').update({ minutes: Number(e.target.value) || null }).eq('id', r.id))) }), 'min'),
        removeBtn(nameOf(r.activity_id) + ' from the routine', () => q(db.from('practice_routine').delete().eq('id', r.id)))))) : h('p', { class: 'muted' }, 'Nothing yet.'),
      h('div', { class: 'row' }, sel, h('button', { type: 'button', class: 'secondary', onclick: () => sel.value && keepPlace(() =>
        q(db.from('practice_routine').insert({ team_id: state.teamId, activity_id: sel.value, place, position: these.length + 1,
          minutes: library.find(a => a.id === sel.value)?.minutes || null }))) }, 'Add')));
  };
  return h('div', { class: 'card routine' }, h('h2', {}, 'Practice routine'),
    hint('What every practice starts and ends with. It fills each empty practice the first time you open it in Session Builder, and you build the middle.'),
    part('start', 'Every practice starts with'), part('end', 'Every practice ends with'));
}
