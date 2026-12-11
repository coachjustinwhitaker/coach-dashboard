'use strict';
// Session Builder: one practice at a time. Pick activities from the library, put them in order,
// give each one a coach and minutes, then publish.

// The order the head coach set. Anything not placed yet goes to the end, oldest first.
const inOrder = list => [...list].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || String(a.created_at).localeCompare(String(b.created_at)));
const minutesFor = item => item.minutes || item.activities?.minutes || 0;

// Words typed into the practice save as you go. Saves run one at a time, and the next redraw waits for them.
let saving = Promise.resolve();
const saveWords = (id, change, note) => {
  note.textContent = 'Saving…';
  saving = saving.then(() => q(db.from('planned_sessions').update(change).eq('id', id)))
    .then(() => { note.textContent = 'Saved'; }, e => { note.textContent = 'Not saved: ' + e.message; });
};

const openBuilder = session => {
  state.builder = session.id;
  state.peek = null;
  goTo('builder');
};

async function builderView() {
  await saving;
  const title = h('h1', {}, 'Session Builder');
  const today = todayIso();
  const sessions = await q(db.from('planned_sessions').select('*').eq('team_id', state.teamId).order('session_on'));
  if (!sessions.length) {
    return [title, h('div', { class: 'card' }, h('p', {}, 'No practices yet.'),
      isHead() ? linkTo('Build the season', 'season') : h('p', { class: 'muted' }, 'Your head coach builds the season first.'))];
  }
  const s = sessions.find(x => x.id === state.builder) || sessions.find(x => x.session_on >= today) || sessions[sessions.length - 1];
  state.builder = s.id;
  const week = mondayOf(s.session_on);
  const weeks = [...new Set(sessions.map(x => mondayOf(x.session_on)))];
  const at = weeks.indexOf(week);
  const mine = sessions.filter(x => mondayOf(x.session_on) === week);
  const go = id => { state.builder = id; state.peek = null; state.flash = null; render(); };

  const rules = await q(db.from('schedule_rules').select('*').eq('season_id', s.season_id));
  const focus = (await q(db.from('week_focus').select('*').eq('season_id', s.season_id))).find(f => f.week_of === week);
  const items = await q(db.from('session_activities').select('*,activities(*)').eq('team_id', state.teamId).order('created_at'));
  const names = await coachNames();
  const library = onTeam() ? await libraryRows() : [];
  const favorites = onTeam() ? await teamFavorites() : new Set();
  const players = isHead() ? await q(db.from('players').select('first_name,jersey,active').eq('home_team_id', state.teamId).order('first_name')) : [];
  const leaders = [LED_CAPTAINS, ...players.filter(p => p.active).map(p => p.first_name + (p.jersey === null ? '' : ' #' + p.jersey))];

  const standards = await loadStandards();
  const list = inOrder(items.filter(i => i.session_id === s.id));
  const approved = list.filter(i => i.status === 'approved');
  const used = new Set(list.map(i => i.activity_id));
  // Heads can always change a practice. Assistants can ask for activities while it is a draft.
  const mayAdd = onTeam() && (isHead() || !s.published_at);

  // How long this practice is, from the weekly schedule.
  const rule = rules.find(r => r.kind === 'practice' && r.weekday === new Date(s.session_on + 'T12:00').getDay()
    && r.end_time && s.session_on >= r.effective_from && (!r.effective_to || s.session_on <= r.effective_to));
  const length = rule ? minutes(rule) : 0;
  const total = approved.reduce((n, i) => n + minutesFor(i), 0);
  const untimed = approved.filter(i => !minutesFor(i)).length;

  const short = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  state.head = { title: 'Session Builder',
    sub: [weekLabel(weeks, week), focus?.focus, BLOCKS[s.block], s.block !== 'flex' && LEVELS[s.level]].filter(Boolean).join(' · '),
    action: h('div', { class: 'actions' },
      at > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => go(sessions.find(x => mondayOf(x.session_on) === weeks[at - 1]).id) }, 'Previous week'),
      at < weeks.length - 1 && h('button', { type: 'button', class: 'secondary', onclick: () => go(sessions.find(x => mondayOf(x.session_on) === weeks[at + 1]).id) }, 'Next week')) };

  const tabs = h('div', { class: 'practice-tabs' }, mine.map(x => h('button', { type: 'button', 'aria-pressed': String(x.id === s.id), onclick: () => go(x.id) },
    shortDate(x.session_on) + ' · ' + (x.published_at ? 'Published' : 'Draft'),
    blockTag(x.block))));

  // Title, goal and question.
  const note = h('span', { class: 'muted', role: 'status' });
  const words = (label, column, max, placeholder) => {
    if (!isHead()) return s[column] && h('div', {}, h('div', { class: 'label' }, label), h('div', {}, s[column]));
    const key = column + '-' + s.id;
    const input = h('input', { maxLength: max, value: s[column] || '', placeholder: placeholder || '',
      onchange: () => saveWords(s.id, { [column]: input.value.trim() || null }, note) });
    input.setAttribute('data-key', key);
    return h('label', {}, label, input);
  };
  const guide = weekWords(focus, s).developing;
  const header = h('div', { class: 'card words-card' },
    words('Title', 'title', 80, BLOCKS[s.block]),
    words('Session goal', 'aim', 200, guide),
    words('Question to ask the players', 'ask', 200),
    !isHead() && !s.title && !s.aim && h('div', {}, h('div', { class: 'label' }, 'Session goal'), h('div', {}, guide || 'Not set')),
    isHead() && note);

  // The side panel: the library, or one activity opened up. Drawn on its own so the plan does not move.
  const panel = h('aside', {});
  const attach = activityId => q(db.from('session_activities').insert({ session_id: s.id, team_id: state.teamId, activity_id: activityId,
    ...(isHead() ? { status: 'approved', position: list.length + 1 } : { status: 'requested', requested_by: state.user.id, owner_id: state.user.id }) }));
  const addButton = a => mayAdd && !used.has(a.id) && h('button', { type: 'button', class: 'secondary', 'aria-label': (isHead() ? 'Add ' : 'Request ') + a.name,
    onclick: () => keepPlace(async () => { await attach(a.id); state.peek = null; }) }, isHead() ? 'Add' : 'Request');
  const peek = id => { state.peek = id; drawPanel(); };

  const libraryPanel = () => {
    const band = AGE_BAND[(team().age_group || '').toLowerCase()];
    const fits = a => !band || !a.ages.length || a.ages.includes(band);
    const open = library.filter(a => !used.has(a.id) && !a.retired_at);
    const results = h('div', {});
    const row = a => h('div', { class: 'lib-row' },
      h('button', { type: 'button', class: 'name', onclick: () => peek(a.id) }, h('strong', {}, a.name + ' ›'),
        h('span', { class: 'muted block' }, [blockText(a), a.minutes && a.minutes + ' min'].filter(Boolean).join(' · '))),
      addButton(a));
    const group = (label, rows) => rows.length > 0 && [h('div', { class: 'label' }, label), rows.map(row)];
    const draw = () => {
      const text = (state.builderSearch || '').trim().toLowerCase();
      const found = open.filter(a => !text || (a.name + ' ' + a.objective).toLowerCase().includes(text));
      const star = found.filter(a => favorites.has(a.id));
      const block = found.filter(a => !favorites.has(a.id) && inBlock(a, s.block) && fits(a));
      const rest = found.filter(a => !favorites.has(a.id) && !(inBlock(a, s.block) && fits(a)));
      results.replaceChildren(...[group('Team favorites', star), group(s.block === 'flex' ? 'Flex' : 'Fits ' + BLOCKS[s.block].split(' ')[0], block),
        rest.length > 0 && (text ? group('Everything else', rest) : fold('builder-rest', {}, 'Everything else (' + rest.length + ')', rest.map(row))),
        !found.length && h('p', { class: 'muted' }, '0 activities.')].flat(3).filter(Boolean));
    };
    const search = h('input', { type: 'search', placeholder: 'Search activities', 'aria-label': 'Search activities', value: state.builderSearch || '',
      oninput: e => { state.builderSearch = e.target.value; draw(); } });
    draw();
    return [h('h2', {}, 'Library'), search, results,
      mayAdd && fold('write-' + s.id, {}, 'Write a new one', activityForm({ block: s.block, levels: [s.level] }, async (rec, file) => {
        const d = newActivityDefaults();
        const id = await saveActivity(rec, file, { teamId: d.team, clubId: d.club, extra: d.extra });
        await attach(id);
        state.open.delete('write-' + s.id);
      }, isHead() ? 'Add it' : 'Request it'))];
  };

  const activityPanel = (a, item) => {
    const led = item && isHead() && item.status === 'approved' && pick('Led by', 'led', [['', 'The coach'], ...leaders.map(l => [l, l])], item.led_by || '');
    if (led) led.querySelector('select').addEventListener('change', e => keepPlace(() => q(db.from('session_activities').update({ led_by: e.target.value || null }).eq('id', item.id))));
    return [h('div', { class: 'actions' }, h('button', { type: 'button', class: 'secondary', onclick: () => peek(null) }, item ? '‹ Close' : '‹ Library'), !item && addButton(a)),
      h('h2', {}, a.name), led, activityBody(a)];
  };

  function drawPanel() {
    const item = list.find(i => i.activity_id === state.peek);
    const a = item?.activities || library.find(x => x.id === state.peek);
    panel.className = a ? 'peek' : '';
    panel.replaceChildren(...(a ? activityPanel(a, item) : onTeam() ? libraryPanel() : []).flat(3).filter(Boolean));
    if (a) panel.scrollTop = 0;
  }

  const set = (item, change) => keepPlace(() => q(db.from('session_activities').update(change).eq('id', item.id)));
  const move = (i, by) => keepPlace(async () => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    for (const [n, item] of next.entries()) {
      if (item.position !== n + 1) await q(db.from('session_activities').update({ position: n + 1 }).eq('id', item.id));
    }
  });

  const row = (item, i) => {
    const a = item.activities;
    const name = a?.name || 'Activity';
    const requested = item.status === 'requested';
    const coach = names.get(item.owner_id);
    const owner = isHead() && h('select', { 'aria-label': 'Coach for ' + name, onchange: e => set(item, { owner_id: e.target.value || null }) },
      h('option', { value: '', selected: !item.owner_id }, 'No coach'),
      [...names.entries()].map(([id, n]) => h('option', { value: id, selected: id === item.owner_id }, n)));
    const time = isHead() && h('label', { class: 'mins' }, h('input', { type: 'number', min: 1, max: 240, inputMode: 'numeric', 'aria-label': 'Minutes for ' + name,
      value: item.minutes ?? a?.minutes ?? '', onchange: e => set(item, { minutes: Number(e.target.value) || null }) }), 'min');
    const icon = (text, label, fn, off) => h('button', { type: 'button', class: 'icon', 'aria-label': label + ' ' + name, disabled: off, onclick: fn }, text);
    const mayRemove = isHead() || (requested && item.requested_by === state.user.id);
    return h('div', { class: requested ? 'part requested' : 'part' },
      h('span', { class: 'num' }, String(i + 1)),
      h('button', { type: 'button', class: 'name', onclick: () => peek(item.activity_id) }, h('strong', {}, name + ' ›'),
        h('span', { class: 'muted block' }, [requested && 'Asked for by ' + (names.get(item.requested_by) || 'a coach'),
          !isHead() && coach, !isHead() && minutesFor(item) && minutesFor(item) + ' min',
          item.led_by && 'led by ' + (item.led_by === LED_CAPTAINS ? 'captains' : item.led_by),
          a?.objective].filter(Boolean).join(' · '))),
      h('div', { class: 'tools' }, requested && isHead() && h('button', { type: 'button', class: 'primary', onclick: () => set(item, { status: 'approved' }) }, 'Approve'),
        owner, time,
        isHead() && icon('↑', 'Move up', () => move(i, -1), i === 0),
        isHead() && icon('↓', 'Move down', () => move(i, 1), i === list.length - 1),
        mayRemove && icon('×', 'Remove', () => { if (confirm('Remove ' + name + ' from this practice?')) keepPlace(() => q(db.from('session_activities').delete().eq('id', item.id))); })));
  };

  const publish = (rows, when) => keepPlace(() => q(db.from('planned_sessions').update({ published_at: when }).in('id', rows.map(r => r.id))),
    when ? 'Published. Coaches can see their activities.' : 'Back to draft.');
  const drafts = mine.filter(x => !x.published_at);
  const timeLine = h('div', { class: 'grow' },
    h('strong', { class: 'big' }, length ? total + ' of ' + length + ' min' : total + ' min'), ' ',
    h('span', { class: 'muted' }, [length && total < length && (length - total) + ' min open', length && total > length && (total - length) + ' min over',
      untimed && untimed + (untimed === 1 ? ' activity has' : ' activities have') + ' no time'].filter(Boolean).join(' · ')));

  drawPanel();
  return h('div', { class: 'builder' },
    h('div', { class: 'plan' },
      tabs, header, focusCard(s, sessions, standards),
      list.map(row),
      !list.length && h('p', { class: 'muted' }, '0 activities picked.'),
      mayAdd && h('button', { type: 'button', class: 'add-activity', onclick: () => {
        peek(null);
        panel.querySelector('input[type=search]')?.focus();
        panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } }, isHead() ? '+ Add activity' : '+ Request an activity'),
      h('div', { class: 'foot' }, timeLine,
        s.session_on <= today && h('a', { class: 'open', href: hrefOf('practice', s.id), onclick: () => { state.practiceMode[s.id] = 'reflect'; } }, 'Reflect on this practice ›'),
        isHead() && s.published_at && h('button', { type: 'button', class: 'link', onclick: () => publish([s], null) }, 'Back to draft'),
        isHead() && drafts.length > 1 && h('button', { type: 'button', class: 'secondary', onclick: () => publish(drafts, new Date().toISOString()) }, 'Publish week'),
        isHead() && !s.published_at && h('button', { type: 'button', class: 'primary', onclick: () => publish([s], new Date().toISOString()) }, 'Publish practice'))),
    panel);
}
