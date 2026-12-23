'use strict';
const todayIso = () => { const now = new Date(); return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const shortDate = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

async function planView() {
  const seasons = await q(db.from('seasons').select('id,name,starts_on,ends_on,plan_mix').eq('team_id', state.teamId).order('starts_on', { ascending: false }));
  const title = h('h1', {}, 'This Week');
  if (!seasons.length) return [title, h('p', { class: 'muted' }, 'Set up a season first.')];
  const season = defaultSeason(seasons);
  const ids = { season_id: season.id, team_id: state.teamId };
  const rules = await q(db.from('schedule_rules').select('*').eq('season_id', season.id));
  const breaks = await q(db.from('season_breaks').select('*').eq('season_id', season.id));
  const sessions = await q(db.from('planned_sessions').select('*').eq('season_id', season.id).order('session_on'));
  const focus = await q(db.from('week_focus').select('*').eq('season_id', season.id));
  const today = todayIso();
  const picker = seasons.length > 1 && pick('Season', 'season', seasonChoices(seasons), season.id);
  if (picker) picker.addEventListener('change', e => { state.seasonId = e.target.value; render(); });

  const names = await coachNames();
  const avail = await loadAvailability(sessions.filter(x => x.session_on >= todayIso()).map(x => x.id));
  const standards = await loadStandards();
  const res = await loadResources(season.id);
  const phases = await q(db.from('season_phases').select('*').eq('season_id', season.id));
  const posts = onTeam() ? await q(db.from('posts').select('*,profiles(display_name),post_comments(*,profiles(display_name)),post_reactions(*)')
    .eq('team_id', state.teamId).order('created_at')) : [];
  const items = await q(db.from('session_activities').select('*,activities(*)').eq('team_id', state.teamId).order('created_at'));
  const fb = await q(db.from('feedback').select('*').eq('team_id', state.teamId));
  const library = onTeam() ? await libraryRows() : [];
  const favorites = onTeam() ? await teamFavorites() : new Set();
  const players = isHead() ? await q(db.from('players').select('first_name,jersey,active').eq('home_team_id', state.teamId).order('first_name')) : [];
  const leaders = [LED_CAPTAINS, ...players.filter(p => p.active).map(p => p.first_name + (p.jersey === null ? '' : ' #' + p.jersey))];
  const band = AGE_BAND[(team().age_group || '').toLowerCase()];

  // Choose from the library, the session's block first.
  const chooser = (s, used) => {
    const open = library.filter(a => !used.has(a.id) && !a.retired_at);
    const fits = a => !band || !a.ages.length || a.ages.includes(band);
    const group = (label, list) => list.length > 0 && h('optgroup', { label }, list.map(a => h('option', { value: a.id }, a.name)));
    return h('label', {}, 'From the library', h('select', { name: 'activity', required: true },
      h('option', { value: '' }, 'Choose one'),
      group('Team favorites', open.filter(a => favorites.has(a.id))),
      group(BLOCKS[s.block], open.filter(a => !favorites.has(a.id) && inBlock(a, s.block) && fits(a))),
      ACTIVITY_BLOCKS.map(([k]) => k).filter(k => k !== s.block).map(k => group(BLOCKS[k],
        open.filter(a => !favorites.has(a.id) && a.block === k && a.block2 !== s.block && fits(a)))),
      group('Other age groups', open.filter(a => !favorites.has(a.id) && !fits(a)))));
  };
  const attach = (s, activityId) => q(db.from('session_activities').insert({ session_id: s.id, team_id: state.teamId, activity_id: activityId,
    ...(isHead() ? { status: 'approved' } : { status: 'requested', requested_by: state.user.id, owner_id: state.user.id }) }));

  const addTools = (s, used) => {
    const draft = !s.published_at;
    if (!onTeam() || (!isHead() && !draft)) return null;
    const verb = isHead() ? 'Add' : 'Request';
    return [
      h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const id = e.target.elements.activity.value; keepPlace(() => attach(s, id)); } },
        chooser(s, used), h('button', { class: 'primary' }, verb)),
      fold('write-' + s.id, {}, 'Or write a new one', activityForm({ block: s.block, levels: [s.level] }, async (rec, file) => {
        const d = newActivityDefaults();
        const id = await saveActivity(rec, file, { teamId: d.team, clubId: d.club, extra: d.extra });
        await attach(s, id);
        state.open.delete('write-' + s.id);
      }, verb + ' it'))];
  };

  const itemRow = (s, item) => {
    const a = item.activities;
    const requested = item.status === 'requested';
    const from = item.requested_by && (names.get(item.requested_by) || 'a coach');
    const set = change => keepPlace(() => q(db.from('session_activities').update(change).eq('id', item.id)));
    const owner = isHead() && pick('Owner', 'owner', [...names.entries()], item.owner_id);
    if (owner) owner.querySelector('select').addEventListener('change', e => set({ owner_id: e.target.value }));
    const led = isHead() && !requested && pick('Led by', 'led', [['', 'The coach'], ...leaders.map(l => [l, l])], item.led_by || '');
    if (led) led.querySelector('select').addEventListener('change', e => set({ led_by: e.target.value || null }));
    // After publishing, ideas that were not used are tucked away on desktop only.
    const kind = requested ? (s.published_at ? 'item requested desktop-only' : 'item requested') : 'item';
    return h('div', { class: kind },
      fold('item-' + item.id, {}, h('span', {}, h('strong', {}, a?.name || 'Activity'),
          requested && from && h('span', { class: 'tag' }, 'from ' + from),
          h('span', { class: 'muted block' }, ['Owner: ' + (names.get(item.owner_id) || 'not set'),
            item.led_by && 'led by ' + (item.led_by === LED_CAPTAINS ? 'captains' : item.led_by)].filter(Boolean).join(', '))),
        a && activityBody(a),
        h('div', { class: 'add' }, owner, led)),
      h('div', { class: 'actions' },
        requested && isHead() && h('button', { class: 'primary', onclick: () => set({ status: 'approved' }) }, 'Approve'),
        (isHead() || (requested && item.requested_by === state.user.id)) && removeBtn(a?.name || 'this activity',
          () => q(db.from('session_activities').delete().eq('id', item.id)))),
      !requested && s.session_on <= today && h('div', {}, h('div', { class: 'label' }, 'Activity reflection'), feedbackBlock(s, item, fb, names, a?.team_id)));
  };

  const activitiesFold = s => {
    const mine = inOrder(items.filter(i => i.session_id === s.id));
    const approved = mine.filter(i => i.status === 'approved').length;
    const ideas = mine.length - approved;
    return fold('s-' + s.id, { class: 'wide' }, [h('span', {}, 'Activities (' + approved + ')'),
        ideas > 0 && h('span', { class: s.published_at ? 'tag desktop-only' : 'tag' }, ideas + ' requested')],
      mine.map(i => itemRow(s, i)),
      addTools(s, new Set(mine.map(i => i.activity_id))));
  };

  const sessionRow = s => h('div', { class: 'session' },
    h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('a', { class: 'open', href: hrefOf('practice', s.id) }, h('strong', {}, shortDate(s.session_on)), ' ', blockTag(s.block, isSpecialty(s) ? s.title || BLOCKS.specialty : undefined), ' ›'),
        h('div', { class: 'muted' }, [isBlock(s.block) && LEVELS[s.level], planState(s, items)].filter(Boolean).join(' · '))),
      isHead() && !isSpecialty(s) && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(
        h('form', { class: 'add row', onsubmit: onSubmit(v => q(db.from('planned_sessions').update({ block: v.block, level: v.level, pinned: true,
          ...(v.block !== s.block && { title: null, aim: null, ask: null }) }).eq('id', s.id)), 'Saved.') },
          h('strong', {}, shortDate(s.session_on)),
          pick('Block', 'block', practiceTypes(team().age_group, s.block), s.block),
          pick('Level', 'level', Object.entries(LEVELS), s.level),
          h('button', { class: 'primary' }, 'Save'),
          h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'))) }, 'Edit')),
    s.session_on >= todayIso() && h('div', { class: 'session-coaches' }, h('span', { class: 'muted' }, 'Coaches · ' + availabilityNames(s, avail, names)), rsvpPill(s, avail, names)),
    activitiesFold(s),
    s.session_on <= today && fold('after-' + s.id, {}, 'Session reflection', feedbackBlock(s, null, fb, names, false)));

  const publish = (list, when) => keepPlace(() => q(db.from('planned_sessions').update({ published_at: when }).in('id', list.map(s => s.id))),
    when ? 'Published. Coaches can see their activities.' : 'Back to draft.');

  const weeks = [...new Set(sessions.map(s => mondayOf(s.session_on)))];
  // The week you are in (or the next one with practice) starts open. After that it stays how you left it.
  const past = weeks.filter(w => dayNum(w) + 7 <= dayNum(today));
  const current = weeks.find(w => !past.includes(w));
  if (current && !state.openedSeasons.has(season.id)) { state.open.add('week-' + season.id + current); state.openedSeasons.add(season.id); }
  const themeOf = week => focus.find(f => f.week_of === week)?.focus || '';
  const seasonLine = () => {
    if (!current) return 'All ' + weeks.length + ' weeks done';
    const n = weeks.indexOf(current) + 1;
    const lead = dayNum(current) <= dayNum(today) ? 'Week ' + n + ' of ' + weeks.length
      : n === 1 ? 'Starts ' + shortDate(sessions[0].session_on) + ' · ' + weeks.length + ' weeks'
      : 'Next up: week ' + n + ' of ' + weeks.length;
    return lead + (themeOf(current) ? ' · Theme: ' + themeOf(current) : '');
  };

  const weekCard = (week, i) => {
    const text = themeOf(week);
    const inWeek = sessions.filter(s => mondayOf(s.session_on) === week);
    // An assistant's practice publishes once they've sent it for review.
    const unpublished = inWeek.filter(s => !s.published_at);
    const drafts = unpublished.filter(s => !(s.assigned_to && !s.submitted_at));
    const editFocus = () => h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const span = weeks.slice(i, i + (Number(v.span) || 1));
        const value = v.focus.trim();
        if (value) await q(db.from('week_focus').upsert(span.map(w => ({ ...ids, week_of: w, focus: value })), { onConflict: 'season_id,week_of' }));
        else await q(db.from('week_focus').update({ focus: null }).eq('season_id', season.id).in('week_of', span));
      }, 'Saved.') },
      field('Weekly theme', { name: 'focus', value: text }),
      field('For how many weeks', { name: 'span', type: 'number', min: 1, max: 12, value: 1 }),
      h('button', { class: 'primary' }, 'Save'),
      h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'));
    const status = !unpublished.length ? 'Published' : unpublished.length === inWeek.length ? 'Draft' : 'Part published';
    return fold('week-' + season.id + week, { class: 'card week' },
      h('span', {}, h('strong', {}, 'Week ' + (i + 1) + ', ' + fmt(week)), ' ',
        h('span', { class: 'muted' }, [text, inWeek.length + (inWeek.length === 1 ? ' session' : ' sessions'), status].filter(Boolean).join(' · '))),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('span', { class: 'muted' }, 'Theme: '), text || 'not set'),
        isHead() && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(editFocus()) }, text ? 'Change' : 'Add theme')),
      focusFold(week, sessions, standards, 'focus-phone-' + week),
      h('div', { class: 'label' }, 'Resources'),
      weekResources(res, week, phaseOf(phases, week), text, 'phone-week-' + week),
      onTeam() && fold('talk-' + week, {}, 'Talk about this week (' + posts.filter(p => p.week_of === week).length + ')',
        weekTalk(week, posts.filter(p => p.week_of === week), names)),
      inWeek.map(sessionRow),
      isHead() && h('div', { class: 'row' },
        drafts.length ? h('button', { class: 'primary', onclick: () => publish(drafts, new Date().toISOString()) }, 'Publish week ' + (i + 1))
          : h('button', { class: 'link', onclick: () => publish(inWeek, null) }, 'Back to draft')));
  };

  const addOne = isHead() && sessions.length > 0 && addPracticeCard(season, rules);
  const pastNote = pastSeasonNote(season, seasons);
  if (sessions.length && bigScreen.matches) return [].concat(pastNote || [], await weekStory({ season, sessions, focus, items, fb, names, weeks, current, rules, picker }), addOne);

  return [title, sessions.length > 0 && h('p', { class: 'seasonline' }, seasonLine()), picker, pastNote,
    sessions.length === 0 && h('div', { class: 'card' }, h('p', {}, 'No plan yet.'), isHead() && linkTo('Build the season', 'season')),
    weeks.map((w, i) => past.includes(w) ? null : weekCard(w, i)),
    past.length > 0 && fold('past-' + season.id, { class: 'card' }, 'Past weeks', past.map(w => weekCard(w, weeks.indexOf(w)))), addOne];
}

// Build or rebuild a season's practices and set block levels. Shown on the Season screen.
// Lay the blocks over the practice dates. Past sessions stay as they were; each block keeps its level.
// The plan form's emphasis choices and the plain line under each block. Justin edits the lines.
const PLAN_BLOCKS = ['ball', 'teammates', 'defending', 'game', 'moment'];
const EMPHASIS = { less: 0.6, normal: 1, more: 1.4 };
const EMPHASIS_LABEL = { less: 'Less', normal: 'Normal', more: 'More' };
// Matched to each age's skill areas. U13-14 is the default.
const BLOCK_TRAINS = { ball: 'Scanning, first touch, dribbling, shooting', teammates: 'Support, passing and moving, combining',
  defending: 'Cover, team shape, denying the finish', game: 'Reacting when the ball changes hands', moment: 'Seeing the chance and finishing it' };
const U12_TRAINS = { ball: 'Scanning, footwork, feints, passing, shooting', defending: 'Pressure, support, defensive decisions' };
const blockTrains = (age, k) => (['u11', 'u12'].includes((age || '').toLowerCase()) && U12_TRAINS[k]) || BLOCK_TRAINS[k];
const emphasisOf = (mix, k) => { const r = (mix?.[k] ?? DEFAULT_MIX[k]) / DEFAULT_MIX[k]; return r < 0.8 ? 'less' : r > 1.2 ? 'more' : 'normal'; };

async function buildPlan(season, rules, breaks, allSessions, { mix, weeks = 16, ballFirst = true }) {
  const ids = { season_id: season.id, team_id: state.teamId };
  mix = ageMix(team().age_group, mix);
  const sessions = allSessions.filter(x => !isSpecialty(x)); // the block plan never touches specialty sessions
  const today = todayIso();
  if (!Object.values(mix).some(Boolean)) throw new Error('Give at least one block a number.');
  const end = season.ends_on || isoDay(dayNum(mondayOf(season.starts_on)) + weeks * 7 - 1);
  const dates = practiceDates(season.starts_on, end, rules, breaks);
  if (!dates.length) throw new Error('No practice days found. Add them under Season first.');
  // Planned practices stay as they are: past ones, anything with a plan, and anything set by hand.
  const upcoming = sessions.filter(s => s.session_on >= today);
  const withItems = new Set(upcoming.length ? (await q(db.from('session_activities').select('session_id').in('session_id', upcoming.map(s => s.id)))).map(i => i.session_id) : []);
  const planned = s => s.session_on < today || s.pinned || s.cancelled || s.published_at || s.assigned_to || s.title || s.aim || s.ask || s.skills?.length
    || s.block === 'scrimmage' || withItems.has(s.id);
  const onDay = new Map(sessions.map(s => [s.session_on, s]));
  const fixed = {};
  dates.forEach((d, i) => { const s = onDay.get(d); if (s && planned(s)) fixed[i] = s.block; });
  const blocks = spiral(dates, mix, ballFirst, fixed);
  const levelOf = b => upcoming.find(s => s.block === b)?.level || 'intro';
  const rows = dates.map((d, i) => ({ ...ids, slot: 'team', session_on: d, block: blocks[i], level: levelOf(blocks[i]), title: null, aim: null, ask: null, skills: null }))
    .filter((r, i) => r.session_on >= today && !(i in fixed));
  await q(db.from('seasons').update({ plan_mix: mix }).eq('id', season.id));
  if (rows.length) await q(db.from('planned_sessions').upsert(rows, { onConflict: 'season_id,session_on,slot' }));
  // Upcoming practices on a day that is no longer a practice day: planned ones in a break are cancelled (plan kept),
  // other planned ones stay where they are (a move or a one-off), the rest go.
  const keep = new Set(dates);
  const off = upcoming.filter(s => !keep.has(s.session_on));
  const inBreak = s => breaks.some(b => s.session_on >= b.starts_on && s.session_on <= b.ends_on);
  const cancel = off.filter(s => planned(s) && inBreak(s) && !s.cancelled).map(s => s.id);
  const drop = off.filter(s => !planned(s)).map(s => s.id);
  if (cancel.length) await q(db.from('planned_sessions').update({ cancelled: true }).in('id', cancel));
  if (drop.length) await q(db.from('planned_sessions').delete().in('id', drop));
  await syncSpecialty({ ...season, ends_on: end }, rules, breaks, allSessions.filter(isSpecialty));
}

// One session per date of each specialty schedule day, skipping breaks. Past ones and any you planned stay.
async function syncSpecialty(season, rules, breaks, existing) {
  const today = todayIso();
  const want = [];
  for (const r of rules.filter(x => x.kind === 'specialty')) {
    const dates = practiceDates(r.effective_from > season.starts_on ? r.effective_from : season.starts_on,
      r.effective_to && r.effective_to < season.ends_on ? r.effective_to : season.ends_on, [{ ...r, kind: 'practice' }], breaks);
    for (const d of dates) if (d >= today) want.push({ season_id: season.id, team_id: state.teamId, session_on: d, block: 'specialty', level: 'intro',
      rule_id: r.id, slot: r.id, title: r.title || null }); // planned like any practice: Not started until something is in it
  }
  const key = x => x.slot + x.session_on;
  const have = new Set(existing.map(key));
  const add = want.filter(w => !have.has(key(w)));
  if (add.length) await q(db.from('planned_sessions').insert(add));
  const keep = new Set(want.map(key));
  const stale = existing.filter(x => x.session_on >= today && !keep.has(key(x))).map(x => x.id);
  if (stale.length) await q(db.from('planned_sessions').delete().in('id', stale));
}

async function planTools(season, rules, breaks, setup, mixStep = false) {
  const ids = { season_id: season.id, team_id: state.teamId };
  // Ask for the practices, phases, themes and milestone games together.
  const phaseRead = early(q(db.from('season_phases').select('*').eq('season_id', season.id)));
  const focusRead = early(q(db.from('week_focus').select('*').eq('season_id', season.id)));
  const milestoneRead = early(loadMilestones());
  const everything = await q(db.from('planned_sessions').select('*').eq('season_id', season.id).order('session_on'));
  const sessions = everything.filter(x => !isSpecialty(x)); // the season map and levels are the block plan only
  const mix = ageMix(team().age_group, season.plan_mix || DEFAULT_MIX);
  const planBlocks = PLAN_BLOCKS.filter(k => ageHasBlock(team().age_group, k));
  const today = todayIso();
  // Emphasis, not numbers: Less, Normal or More per block, worked out from the default mix.
  // The exact numbers sit under a fold for coaches who want them; open, they win.
  const build = v => {
    const exact = v.exact === 'on';
    const mixOut = exact ? Object.fromEntries(Object.keys(ageMix(team().age_group, DEFAULT_MIX)).map(k => [k, Number(v[k]) || 0]))
      : { ...Object.fromEntries(planBlocks.map(k => [k, Math.round(DEFAULT_MIX[k] * EMPHASIS[v['em_' + k]] * 10) / 10])), flex: v.keepFlex === 'on' ? DEFAULT_MIX.flex : 0 };
    state.justBuilt = season.id; // the season map deals its blocks in once, right after a build
    return buildPlan(season, rules, breaks, everything, { mix: mixOut, weeks: Number(v.weeks) || 16, ballFirst: v.ballFirst === 'on' });
  };

  const buildForm = () => {
    const end = () => season.ends_on || isoDay(dayNum(mondayOf(season.starts_on)) + (Number(form.elements.weeks?.value) || 16) * 7 - 1);
    const counts = planBlocks.map(() => h('span', { class: 'muted em-count' }));
    const exactBox = h('input', { type: 'checkbox', name: 'exact', hidden: true });
    const exactFold = h('details', { class: 'wide exact-fold', ontoggle: e => { exactBox.checked = e.target.open; update(); } },
      h('summary', {}, 'More options: exact numbers and the opening weeks'),
      hint('Share of practices per block, scaled to however many practices you have.'),
      h('div', { class: 'grid' }, Object.keys(ageMix(team().age_group, DEFAULT_MIX)).map(k => field(BLOCKS[k], { name: k, type: 'number', min: 0, max: 99, step: 0.1, value: mix[k] ?? 0 }))),
      // On by default and applied either way: B1 opens each of the first two weeks, B2 and B3 fill the other slots.
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'ballFirst', checked: true }), 'Open each of the first two weeks with Me & the Ball'));
    const update = () => {
      if (exactBox.checked) return counts.forEach(c => { c.textContent = ''; });
      const v = Object.fromEntries(new FormData(form));
      const m = { ...Object.fromEntries(planBlocks.map(k => [k, DEFAULT_MIX[k] * EMPHASIS[v['em_' + k]]])), flex: v.keepFlex === 'on' ? DEFAULT_MIX.flex : 0 };
      const share = scaleMix(m, practiceDates(season.starts_on, end(), rules, breaks).length);
      planBlocks.forEach((k, i) => { counts[i].textContent = 'About ' + (share[k] || 0) + ' practices'; });
    };
    const rows = planBlocks.map((k, i) => h('div', { class: 'em-row', role: 'radiogroup', 'aria-label': BLOCKS[k] },
      h('div', { class: 'em-name' }, blockTag(k)), h('span', { class: 'muted em-what' }, blockTrains(team().age_group, k)),
      h('div', { class: 'em-pick segmented' }, Object.keys(EMPHASIS).map(e => h('label', { class: 'seg-opt' },
        h('input', { type: 'radio', name: 'em_' + k, value: e, checked: emphasisOf(mix, k) === e }), EMPHASIS_LABEL[e]))),
      counts[i]));
    const form = h('form', { onsubmit: e => {
        if (sessions.length && !confirm('Rebuild? Practices you have planned or changed stay as they are. The rest are rearranged.')) { e.preventDefault(); return; }
        onSubmit(build, 'Plan built.')(e);
      }, oninput: () => update() },
      h('p', { class: 'muted' }, 'Where does your team need the most work? Normal everywhere is a balanced season.'),
      rows,
      !season.ends_on && h('div', { class: 'grid' }, field('Weeks to plan (no last day set)', { name: 'weeks', type: 'number', min: 1, max: 52, value: 16, required: true })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'keepFlex', checked: (mix.flex ?? DEFAULT_MIX.flex) > 0 }), 'Save the last 2 practices for players to choose'),
      exactFold, exactBox,
      h('button', { class: 'primary' }, sessions.length ? 'Rebuild plan' : 'Build plan'));
    update();
    return form;
  };

  const upcoming = sessions.filter(s => s.session_on >= today);
  const levelCard = upcoming.length > 0 && h('details', { class: 'card', open: state.levelsOpen, ontoggle: e => { state.levelsOpen = e.target.open; } }, h('summary', {}, 'Block levels: Introduction, Development, Application'),
    h('p', { class: 'muted' }, 'Move a block up when the team is ready. It changes that block’s upcoming sessions.'),
    h('div', { class: 'grid' }, Object.keys(BLOCKS).filter(k => isBlock(k) && upcoming.some(s => s.block === k)).map(k => {
      const box = pick(BLOCKS[k], k, Object.entries(LEVELS), upcoming.find(s => s.block === k).level);
      if (!isHead()) box.querySelector('select').disabled = true;
      box.addEventListener('change', e => act(() => q(db.from('planned_sessions').update({ level: e.target.value })
        .eq('season_id', season.id).eq('block', k).gte('session_on', today))));
      return box;
    })));

  if (!sessions.length) return { tools: isHead() ? h('div', { class: 'card' }, h('h2', {}, 'Build ' + season.name + ': where should the work go?'), buildForm())
    : h('p', { class: 'muted' }, 'No plan yet.') };
  const phases = await phaseRead;
  const focus = await focusRead;
  // A week opens its first practice in Session Builder.
  const open = week => {
    const first = sessions.filter(x => mondayOf(x.session_on) === week && !x.cancelled).sort((a, b) => a.session_on.localeCompare(b.session_on))[0];
    state.seasonId = season.id; state.week = week;
    if (first) openBuilder(first); else goTo('builder');
  };
  // The guided setup's Block plan step: the emphasis form up front, then levels.
  const milestones = await milestoneRead;
  // Practices changed by hand pull the season off its mix. Say by how much, and offer to rebalance the empty upcoming ones.
  const inMix = sessions.filter(x => x.block in mix && !x.cancelled);
  const target = scaleMix(mix, inMix.length);
  const actual = Object.fromEntries(Object.keys(mix).map(k => [k, inMix.filter(x => x.block === k).length]));
  const off = Object.keys(mix).filter(k => Math.abs((actual[k] || 0) - (target[k] || 0)) >= 1);
  const sig = JSON.stringify(actual);
  const rebalanceCard = isHead() && off.length > 0 && state.rebalanced?.[season.id] !== sig && h('div', { class: 'card callout rebalance' },
    h('p', {}, h('strong', {}, 'Off your mix. '), off.map(k => BLOCKS[k].split(' · ')[0] + ' has ' + (actual[k] || 0) + ', plan ' + (target[k] || 0)).join(' · ')),
    h('p', { class: 'muted' }, 'Rebalancing changes only empty upcoming practices. Anything you planned or set by hand stays.'),
    h('button', { type: 'button', class: 'secondary', onclick: () => keepPlace(async () => {
      state.justBuilt = season.id;
      await rebuildPlan(season.id);
      const after = await q(db.from('planned_sessions').select('block,cancelled,slot').eq('season_id', season.id));
      const now = after.filter(x => (x.slot || 'team') === 'team' && x.block in mix && !x.cancelled);
      (state.rebalanced ||= {})[season.id] = JSON.stringify(Object.fromEntries(Object.keys(mix).map(k => [k, now.filter(x => x.block === k).length])));
    }, 'Rebalanced around what you set.') }, 'Rebalance the rest'));
  if (mixStep) return { tools: [isHead() && h('div', { class: 'card' }, h('h2', {}, 'Where should the work go?'), buildForm()),
    rebalanceCard, spiralMap(season, sessions, phases, open, milestones), levelCard] };
  if (setup) return { tools: [isHead() && phaseSetup(season, phases, milestones), levelCard,
    isHead() && h('details', { class: 'card' }, h('summary', {}, 'Change the mix or rebuild ' + season.name), buildForm())] };
  return { built: true, rebalance: rebalanceCard, map: spiralMap(season, sessions, phases, open, milestones),
    phases: phaseCard({ season, sessions, phases, focus, standards: await loadStandards(), res: await loadResources(season.id), open, own: await teamThemes(),
      games: await q(db.from('games').select('id,played_on,game_type,opponent,kickoff,milestone,cancelled').eq('season_id', season.id).eq('cancelled', false).order('played_on')),
      items: await q(db.from('session_activities').select('id,session_id,status,activity_id').eq('team_id', state.teamId)) }) };
}

// Phase names across the weeks they cover.
function bandRow(weeks, phases) {
  const runs = [];
  for (const w of weeks) {
    const p = phaseOf(phases, w);
    if (runs.length && runs[runs.length - 1].p === p) runs[runs.length - 1].n++;
    else runs.push({ p, n: 1 });
  }
  // A phase name opens that phase.
  return h('tr', { class: 'band' }, h('th', {}), runs.map(r => h('th', { colSpan: r.n, class: r.p ? 'named' : null }, r.p ? h('button', { type: 'button', class: 'link',
    onclick: () => { state.phaseTab[r.p.season_id] = r.p.id; delete state.openWeek[r.p.season_id]; goTo('phase'); } }, r.p.name + ' ›') : '')));
}

// The whole season at once: a row for each block, a column for each week.
function spiralMap(season, sessions, phases, open, milestones = []) {
  const weeks = [...new Set(sessions.map(s => mondayOf(s.session_on)))];
  const now = mondayOf(todayIso());
  const short = w => new Date(w + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  // Right after a build, the squares drop in week by week: the spiral, shown rather than explained.
  const deal = state.justBuilt === season.id;
  if (deal) state.justBuilt = null;
  const cell = (block, week) => {
    const here = sessions.filter(s => s.block === block && mondayOf(s.session_on) === week);
    const levels = [...new Set(here.map(s => s.level))];
    const text = !isBlock(block) ? '' : levels.map(l => LEVELS[l][0]).join('');
    if (!here.length) return h('td', { class: week === now ? 'now' : null });
    const tile = h('button', { type: 'button', class: (here.length > 1 ? 'full' : 'one') + ' bk-' + block,
      'aria-label': [BLOCKS[block], 'week of ' + short(week), here.length + (here.length === 1 ? ' practice' : ' practices'),
        isBlock(block) && levels.map(l => LEVELS[l]).join(' and ')].filter(Boolean).join(', '), onclick: () => open(week) }, text);
    if (deal) tile.style.setProperty('--i', weeks.indexOf(week)); // CSSOM, allowed under the page's content rules
    return h('td', { class: week === now ? 'now' : null }, tile);
  };
  const table = h('table', {},
    h('thead', {}, phases.length > 0 && bandRow(weeks, phases), h('tr', {}, h('th', { scope: 'col' }, 'Block'), weeks.map(w => {
      const [month, day] = short(w).split(' ');
      const flag = milestones.find(g => mondayOf(g.played_on) === w);
      return h('th', { scope: 'col', class: [w === now && 'now', flag && 'flagged'].filter(Boolean).join(' ') || null, title: flag ? milestoneName(flag) + ', ' + shortDay(flag.played_on) : null },
        flag && h('span', { class: 'flag', 'aria-label': 'Building toward ' + milestoneName(flag) }, '★'), month, h('span', {}, day));
    }))),
    h('tbody', {}, Object.keys(BLOCKS).filter(k => sessions.some(s => s.block === k)).map(k => h('tr', {},
      h('th', { scope: 'row' }, blockTag(k), h('span', {}, String(sessions.filter(s => s.block === k).length))),
      weeks.map(w => cell(k, w))))));
  const scroll = h('div', { class: 'spiral-scroll' }, table);
  // Start with this week in view when the season is wider than the screen.
  requestAnimationFrame(() => {
    const col = table.querySelector('thead th.now');
    if (col) scroll.scrollLeft = Math.max(0, col.offsetLeft - scroll.clientWidth / 2);
  });
  return h('div', { class: 'card spiral' + (deal ? ' deal' : '') }, h('h2', {}, 'Block spiral · ' + season.name), scroll,
    h('p', { class: 'muted' }, 'I Introduction, D Development, A Application. A heavier outline means two or more practices that week. Tap a square to see that week.'));
}
