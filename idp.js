'use strict';
// Individual Development Plans (Dec 19). Team > IDPs lists the roster for a checkpoint; a player's page shows
// their plan; Rate walks block by block (simple or skill by skill), then character, then notes.
// "Sit down with" is the same walk with the player: a switch says who's tapping, and the player's own answers
// are kept beside the coach's. They never count toward a block being met.
// An assistant's IDP goes to the head coach for approval. Only approved IDPs count.

const IDP_BLOCKS = ['ball', 'teammates', 'defending', 'game', 'moment'];
const bname = b => BLOCKS[b].replace(/^B\d · /, '');
const playerName = p => p ? p.first_name + (p.last_name ? ' ' + p.last_name[0] + '.' : '') : 'Player';

// Typed words save quietly, with no redraw, so a save can't wipe what's being typed in the next box.
// They're kept in state.idpTyped too, and any redraw fills the box from there until a fresh read has them.
const idpTyped = () => state.idpTyped ||= new Map();
async function saveTyped(key) {
  const t = idpTyped().get(key);
  if (!t || t.saved === t.text) return;
  clearTimeout(t.timer);
  await queueSave('idp-words', async () => {
    const text = t.text;
    if (idpTyped().get(key) !== t || t.saved === text) return;
    const note = () => document.querySelector('[data-saved="' + CSS.escape(key) + '"]');
    try {
      await t.run(text);
      t.saved = text;
      t.failed = null;
      if (note()) note().textContent = 'Saved';
    } catch (e) {
      const said = sayProblem(e);
      if (note()) note().textContent = said.text + ' Your words are still here.';
      t.failed = e;
    }
  });
}
// Everything typed so far, saved. False if something didn't: the words stay, and the caller shouldn't move on.
async function saveAllTyped() {
  await Promise.all([...idpTyped().keys()].map(saveTyped));
  return [...idpTyped().values()].every(t => t.saved === t.text);
}
function wordsBox(key, value, props, run) {
  const typed = idpTyped().get(key);
  return [h('textarea', { ...props, value: typed ? typed.text : value || '', 'data-words': key,
    oninput: e => {
      const t = idpTyped().get(key) || { };
      clearTimeout(t.timer);
      Object.assign(t, { text: e.target.value, run, saved: undefined, timer: setTimeout(() => saveTyped(key), 1000) });
      idpTyped().set(key, t);
    },
    onblur: () => saveTyped(key) }),
  h('div', { class: 'muted', role: 'status', 'data-saved': key })];
}
// A redraw after a tap keeps the cursor in the box being typed in.
async function keepTyping(fn, done) {
  let at = null;
  const look = e => { if (e.target.dataset?.words) at = { key: e.target.dataset.words, el: e.target }; };
  document.addEventListener('focusin', look); document.addEventListener('input', look);
  try { await keepPlace(fn, done); }
  finally { document.removeEventListener('focusin', look); document.removeEventListener('input', look); }
  if (!at || at.el.isConnected || document.activeElement !== document.body) return;
  const box = document.querySelector('[data-words="' + CSS.escape(at.key) + '"]');
  if (box) { box.focus({ preventScroll: true }); box.setSelectionRange(box.value.length, box.value.length); }
}

async function loadIdp() {
  await saveAllTyped();
  for (const [key, t] of idpTyped()) if (t.saved === t.text) idpTyped().delete(key); // this read has them
  const [checkpoints, players, ratings, plans, names, notes] = await Promise.all([
    q(db.from('idp_checkpoints').select('*').eq('team_id', state.teamId).order('opened_on')),
    q(db.from('players').select('id,first_name,last_name,jersey,active').eq('home_team_id', state.teamId).order('first_name')),
    q(db.from('idp_ratings').select('*').eq('team_id', state.teamId)),
    q(db.from('idp_plans').select('*').eq('team_id', state.teamId)),
    coachNames(), loadPlayerNotes().catch(() => [])]);
  return { checkpoints, players: players.filter(p => p.active), allPlayers: players, ratings, plans, names, notes };
}
const openCheckpoint = cps => {
  if (state.idpCp && cps.some(c => c.id === state.idpCp)) return cps.find(c => c.id === state.idpCp);
  return [...cps].reverse().find(c => !c.closed_at) || cps[cps.length - 1] || null;
};
// Notes that count toward a checkpoint: written since the one before it opened.
const notesFor = (d, cp, pid, block) => {
  const from = prevCheckpoint(d.checkpoints, cp)?.opened_on || '0000';
  return d.notes.filter(n => n.player_id === pid && n.noted_on >= from && (block === undefined || n.block === block));
};
const prevCheckpoint = (cps, cp) => cp && [...cps].filter(c => c.opened_on < cp.opened_on || (c.opened_on === cp.opened_on && c.created_at < cp.created_at)).pop();

// The IDP that counts for a player at a checkpoint: an approved one (the head coach's own first), else none.
function countedPlan(d, cp, pid) {
  const ok = d.plans.filter(p => p.checkpoint_id === cp?.id && p.player_id === pid && p.status === 'approved');
  return ok.find(p => p.author_id === p.approved_by) || ok[0] || null;
}
const myPlan = (d, cp, pid) => d.plans.find(p => p.checkpoint_id === cp?.id && p.player_id === pid && p.author_id === state.user.id) || null;
const ratingsOf = (d, cp, pid, author, source = 'coach') => d.ratings.filter(r => r.checkpoint_id === cp?.id && r.player_id === pid
  && r.source === source && (source === 'player' || r.rater_id === author));

// A block's picture from one coach's ratings: simple (one rating) or deep (skill by skill).
function blockState(rs, block) {
  const skills = Object.keys(IDP_SKILL_LINES[block] || {});
  const deep = rs.filter(r => r.kind === 'skill' && r.block === block);
  const whole = rs.find(r => r.kind === 'block' && r.area === block);
  const levels = deep.map(r => r.level).filter(Boolean).sort((a, b) => a - b);
  const at = levels.filter(l => l >= IDP_BENCHMARK).length;
  const counts = { at, of: skills.length, need: Math.ceil(skills.length * 2 / 3), rated: levels.length };
  if (deep.length) return { mode: 'deep', level: levels.length ? levels[Math.floor((levels.length - 1) / 2)] : null, ...counts, met: at >= counts.need };
  return { mode: 'simple', level: whole?.level || null, met: !!whole?.level && whole.level >= IDP_BENCHMARK, note: whole?.note, ...counts };
}
// true met, false not yet, null not seen: a block nobody has rated is never called "not yet".
const metOf = (plan, rs, block) => { const s = blockState(rs, block);
  return !s.level ? null : typeof plan?.met?.[block] === 'boolean' ? plan.met[block] : s.met; };
const metCount = (plan, rs) => IDP_BLOCKS.filter(b => metOf(plan, rs, b)).length;
const unseenCount = (plan, rs) => IDP_BLOCKS.filter(b => metOf(plan, rs, b) === null).length;
const metWord = m => m ? 'Met' : m === null ? 'Not seen yet' : 'Not yet';
// Since the last checkpoint, counting only blocks seen both times. Null when there are none.
function metChange(plan, rs, old, oldRs) {
  const both = IDP_BLOCKS.filter(b => metOf(plan, rs, b) !== null && metOf(old, oldRs, b) !== null);
  return both.length ? both.reduce((n, b) => n + metOf(plan, rs, b) - metOf(old, oldRs, b), 0) : null;
}
// A new rating moves a saved Met along with it, unless the coach had decided against the suggestion. Null: nothing to change.
function metAfter(plan, was, now, block) {
  const kept = plan?.met?.[block];
  const before = blockState(was, block), after = blockState(now, block), { [block]: _, ...rest } = plan?.met || {};
  // Not seen at Finish, rated since: save it now, so the DOC's count has it.
  if (typeof kept !== 'boolean') return plan && plan.status !== 'draft' && after.level ? { ...rest, [block]: after.met } : null;
  if (!after.level) return rest;
  if (before.level && kept !== before.met) return null;
  return after.met === kept ? null : { ...rest, [block]: after.met };
}
const charLevel = (rs, key) => rs.find(r => r.kind === 'character' && r.area === key)?.level || null;

// Small pictures: four bars, the third outlined (the benchmark).
function levelBars(n, cls = '') {
  return h('span', { class: 'lv ' + cls, title: n ? IDP_LEVELS[n - 1] : 'Not rated' },
    [1, 2, 3, 4].map(i => h('i', { class: (n && i <= n ? 'on' : '') + (i === IDP_BENCHMARK ? ' bench' : '') })));
}
const miniBars = n => h('span', { class: 'mini', title: n ? IDP_LEVELS[n - 1] : 'Not rated' }, [1, 2, 3, 4].map(i => h('i', { class: n && i <= n ? 'on' : '' })));
const changeMark = (now, before) => now == null || before == null ? h('span', { class: 'same' }, '–')
  : now > before ? h('span', { class: 'up' }, '↑') : now < before ? h('span', { class: 'down' }, '↓') : h('span', { class: 'same' }, '=');

// Player vs coach: how many places the player rated themself higher or lower.
function selfVsCoach(coach, mine) {
  let over = 0, under = 0, same = 0;
  for (const b of IDP_BLOCKS) {
    const c = blockState(coach, b).level, p = mine.find(r => r.kind === 'block' && r.area === b)?.level;
    if (!c || !p) continue;
    if (p > c) over++; else if (p < c) under++; else same++;
  }
  for (const t of IDP_CHARACTER) {
    const c = charLevel(coach, t.key), p = charLevel(mine, t.key);
    if (!c || !p) continue;
    if (p > c) over++; else if (p < c) under++; else same++;
  }
  return { over, under, same, any: over + under + same > 0 };
}
const selfText = s => !s.any ? '' : s.over > s.under + 1 ? 'Rates self higher (' + s.over + ' higher, ' + s.under + ' lower)'
  : s.under > s.over + 1 ? 'Rates self lower (' + s.under + ' lower, ' + s.over + ' higher)' : 'Close to the coach (' + s.over + ' higher, ' + s.under + ' lower)';

function checkpointChips(d, cp, onAdd) {
  return h('div', { class: 'chips cp' }, d.checkpoints.map(c => {
    const done = d.players.filter(p => countedPlan(d, c, p.id)).length;
    return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(c.id === cp?.id), onclick: () => { state.idpCp = c.id; render(); } },
      (c.closed_at ? '✓ ' : '') + c.name + (c.id === cp?.id && !c.closed_at ? ' · ' + done + ' of ' + d.players.length + ' done' : ''));
  }), isHead() && onAdd && h('button', { type: 'button', class: 'chip', onclick: onAdd }, '+ Checkpoint'));
}

function newCheckpointForm(d) {
  const n = d.checkpoints.length;
  const form = h('form', { class: 'card add', onsubmit: onSubmit(async v => {
      await q(db.from('idp_checkpoints').insert({ team_id: state.teamId, season_id: state.seasonId || null, name: v.name.trim(), due_on: v.due || null }));
      state.idpNew = false; state.idpCp = null;
    }, 'Checkpoint opened. Coaches can start rating.') },
    h('h2', {}, 'Open a checkpoint'),
    hint('A snapshot of every player, once or twice a season. Each one is kept, so you can see progress from one to the next.'),
    field('Name', { name: 'name', required: true, maxLength: 60, value: n % 2 === 0 ? 'Midseason' : 'End of season' }),
    field('Finish by (optional)', { name: 'due', type: 'date' }),
    h('button', { class: 'primary' }, 'Open it'),
    h('button', { type: 'button', class: 'link', onclick: () => { state.idpNew = false; render(); } }, 'Cancel'));
  return form;
}

// What the signed-in coach sees as this player's status at a checkpoint.
function idpStatus(d, cp, p) {
  const counted = countedPlan(d, cp, p.id), mine = myPlan(d, cp, p.id);
  if (isHead()) {
    if (counted) return { text: counted.talked ? 'Done · talked' : 'Done', cls: 'done' };
    const ready = d.plans.find(x => x.checkpoint_id === cp.id && x.player_id === p.id && x.status === 'ready');
    if (ready) return { text: (d.names.get(ready.author_id) || 'Assistant') + ' · ready for your OK', cls: 'flag' };
    if (mine) return { text: 'Started', cls: '' };
    const other = d.plans.find(x => x.checkpoint_id === cp.id && x.player_id === p.id);
    if (other) return { text: (d.names.get(other.author_id) || 'Assistant') + ' started', cls: '' };
    return { text: 'Not started', cls: '' };
  }
  if (!mine) return { text: 'Not started', cls: '' };
  return mine.status === 'approved' ? { text: 'Approved', cls: 'done' } : mine.status === 'ready' ? { text: 'Sent to head coach', cls: 'flag' } : { text: 'Started', cls: '' };
}

// The ratings shown for a player: the counted IDP, else your own draft.
function shownRatings(d, cp, pid) {
  const waiting = isHead() && d.plans.find(x => x.checkpoint_id === cp?.id && x.player_id === pid && x.status === 'ready' && x.author_id !== state.user.id);
  const plan = countedPlan(d, cp, pid) || waiting || myPlan(d, cp, pid);
  return { plan, coach: plan ? ratingsOf(d, cp, pid, plan.author_id) : [], self: ratingsOf(d, cp, pid, null, 'player') };
}

async function idpsView() {
  const d = await loadIdp();
  const cp = openCheckpoint(d.checkpoints);
  state.head = { title: 'IDPs', sub: cp ? cp.name + ' checkpoint · opened ' + shortDate(cp.opened_on) + (cp.due_on ? ' · finish by ' + shortDate(cp.due_on) : '') : 'Individual Development Plans' };
  const title = null;
  if (!cp) return [title, state.idpNew || isHead() ? newCheckpointForm(d) : emptyNote('No checkpoint yet. Your head coach opens one when it\'s time to rate players.')];
  const before = prevCheckpoint(d.checkpoints, cp);
  const order = st => st.text === 'Not started' ? 0 : st.cls === 'done' ? 3 : st.cls === 'flag' ? 1 : 2;
  const rows = d.players.map(p => ({ p, st: idpStatus(d, cp, p) })).sort((a, b) => order(a.st) - order(b.st) || (a.p.first_name).localeCompare(b.p.first_name));
  const next = rows.find(r => r.st.text === 'Not started' || r.st.text === 'Started');
  const table = h('table', { class: 'tbl idp-table' },
    h('tr', {}, h('th', {}, 'Player'), IDP_BLOCKS.map(b => h('th', {}, blockShort(b))), h('th', {}, 'Met'), h('th', {}, 'Change'), h('th', {}, 'Self vs coach'), h('th', {}, 'Status')),
    rows.map(({ p, st }) => {
      const { plan, coach, self } = shownRatings(d, cp, p.id);
      const old = before && countedPlan(d, before, p.id);
      const oldRs = old ? ratingsOf(d, before, p.id, old.author_id) : [];
      const met = coach.length ? metCount(plan, coach) : null;
      const sv = selfVsCoach(coach, self);
      return h('tr', { class: 'clicky', onclick: () => { state.playerId = p.id; goTo('player'); } },
        h('td', {}, h('strong', {}, playerName(p)), p.jersey != null && h('span', { class: 'muted' }, ' #' + p.jersey)),
        IDP_BLOCKS.map(b => h('td', {}, coach.length ? miniBars(blockState(coach, b).level) : h('span', { class: 'muted' }, '–'))),
        h('td', {}, met == null ? '–' : unseenCount(plan, coach) ? met + ' · ' + unseenCount(plan, coach) + ' not seen' : met + ' of 5'),
        h('td', {}, met == null || !old || metChange(plan, coach, old, oldRs) === null ? h('span', { class: 'same' }, '–') : (() => { const dlt = metChange(plan, coach, old, oldRs);
          return h('span', { class: dlt > 0 ? 'up' : dlt < 0 ? 'down' : 'same' }, dlt > 0 ? '↑ ' + dlt : dlt < 0 ? '↓ ' + -dlt : '='); })()),
        h('td', { class: 'muted' }, sv.any ? (sv.over > sv.under ? '↑ ' + sv.over + ' higher' : sv.under > sv.over ? '↓ ' + sv.under + ' lower' : 'Close') : '–'),
        h('td', {}, h('span', { class: 'st ' + st.cls }, st.text)));
    }));
  state.head.action = next && !cp.closed_at && h('button', { type: 'button', class: 'primary', onclick: () => startRating(cp, next.p, false) }, 'Rate next player ›');
  return [
    checkpointChips(d, cp, () => { state.idpNew = true; render(); }),
    state.idpNew && newCheckpointForm(d),
    (() => { const none = d.players.filter(p => !notesFor(d, cp, p.id).length);
      return d.players.length > 0 && none.length > 0 && h('p', { class: 'muted pn-none' }, none.length + (none.length === 1 ? ' player has' : ' players have') + ' no notes ' + (before ? 'since ' + before.name : 'yet') + ': '
        + none.slice(0, 6).map(playerName).join(', ') + (none.length > 6 ? ', …' : '') + ' · Add notes after a practice or game.'); })(),
    d.players.length ? h('div', { class: 'card' }, table,
      hint(isHead() ? 'Not started first. An assistant can fill out a whole IDP and send it to you to approve. Compare a player only to their own last checkpoint.'
        : 'Rate players you know well. When you finish, it goes to the head coach to approve.'))
      : emptyNote('Add players on the Players page first.', 'Players', () => goTo('roster')),
    isHead() && !cp.closed_at && h('button', { type: 'button', class: 'link', onclick: () => { if (confirm('Close ' + cp.name + '? It stays as a snapshot. You can still open it to look.')) act(() => q(db.from('idp_checkpoints').update({ closed_at: new Date().toISOString() }).eq('id', cp.id)), 'Closed.'); } }, 'Close this checkpoint')];
}

function startRating(cp, p, talk) {
  state.idpRate = { cp: cp.id, player: p.id, step: 0, talk, who: talk ? 'player' : 'coach' };
  goTo('idprate');
}

async function playerView() {
  const d = await loadIdp();
  const p = d.allPlayers.find(x => x.id === state.playerId);
  if (!p) return [h('h1', {}, 'Player'), emptyNote('Pick a player from the roster.', 'Players', () => goTo('roster'))];
  const cp = openCheckpoint(d.checkpoints);
  state.head = { title: playerName(p) + (p.jersey != null ? ' #' + p.jersey : ''),
    sub: h('button', { type: 'button', class: 'link crumb', onclick: () => goTo('roster') }, '‹ Players'),
    action: cp && !cp.closed_at && h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'secondary', onclick: () => startRating(cp, p, false) }, myPlan(d, cp, p.id) ? 'Keep rating' : 'Rate on my own'),
      h('button', { type: 'button', class: 'primary', onclick: () => startRating(cp, p, true) }, 'Sit down with ' + p.first_name)) };
  const handoutLink = cp && countedPlan(d, cp, p.id) && h('button', { type: 'button', class: 'secondary', onclick: () => { state.idpCp = cp.id; goTo('handout'); } }, 'Player handout');
  const head = null;
  const avail = (await loadAvailabilityMap()).get(p.id);
  const availCard = h('div', { class: 'card' }, h('h2', {}, 'Availability ', availPill(avail)), availControl(p, avail));
  if (!cp) return [head, availCard, emptyNote('No IDP checkpoint yet.', isHead() ? 'Open one on IDPs' : null, isHead() ? () => goTo('idps') : null)];

  const { plan, coach, self } = shownRatings(d, cp, p.id);
  const before = prevCheckpoint(d.checkpoints, cp);
  const old = before && countedPlan(d, before, p.id);
  const oldRs = old ? ratingsOf(d, before, p.id, old.author_id) : [];
  const met = coach.length ? metCount(plan, coach) : 0;
  const sv = selfVsCoach(coach, self);
  const author = plan && plan.author_id !== state.user.id ? d.names.get(plan.author_id) : 'you';
  const legend = h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'bench-key' }), 'Proficient is the U13 benchmark'),
    !self.length && h('span', {}, p.first_name + ' hasn\'t rated yet'));

  // Coach and player one under the other: same place, same scale, so a gap shows at a glance.
  const compare = (c, me) => h('div', { class: 'cmp' },
    h('span', { class: 'who' }, 'Coach'), levelBars(c), h('span', { class: 'lvname' }, c ? IDP_LEVELS[c - 1] : 'Not rated'),
    self.length > 0 && [h('span', { class: 'who' }, p.first_name), levelBars(me, 'me'), h('span', { class: 'lvname' }, me ? IDP_LEVELS[me - 1] : 'Not rated',
      me && c && me !== c && h('span', { class: 'gap ' + (me > c ? 'over' : 'under') }, me > c ? '+' + (me - c) : '−' + (c - me)))]);
  const row = (name, c, me, was, under, met) => h('div', { class: 'brow' },
    h('div', { class: 'nm' }, name), h('div', { class: 'end' }, was != null && changeMark(c, was), met),
    compare(c, me), under && h('span', { class: 'mode' }, under));
  const blockRows = IDP_BLOCKS.map(b => {
    const s = blockState(coach, b), me = self.find(r => r.kind === 'block' && r.area === b)?.level;
    return row([shortTag(b), h('span', {}, bname(b))], s.level, me, old ? blockState(oldRs, b).level : null,
      s.mode === 'deep' && 'Skill by skill · ' + s.at + ' of ' + s.of + ' at Proficient',
      coach.length > 0 && h('span', { class: 'met' + (metOf(plan, coach, b) ? ' yes' : metOf(plan, coach, b) === null ? ' unseen' : '') }, metWord(metOf(plan, coach, b))));
  });
  const charRows = IDP_CHARACTER.map(t => row(t.name, charLevel(coach, t.key), charLevel(self, t.key), old ? charLevel(oldRs, t.key) : null));
  const charAt = IDP_CHARACTER.filter(t => (charLevel(coach, t.key) || 0) >= IDP_BENCHMARK).length;

  // Waiting on the head coach: an assistant's IDP to approve or send back.
  const waiting = isHead() && d.plans.filter(x => x.checkpoint_id === cp.id && x.player_id === p.id && x.status === 'ready' && x.author_id !== state.user.id);
  const approveCard = waiting?.length > 0 && h('div', { class: 'card needs-card' }, waiting.map(w => h('div', { class: 'row' },
    h('span', { class: 'grow' }, h('strong', {}, (d.names.get(w.author_id) || 'Assistant') + ' finished ' + p.first_name + '\'s IDP.'), ' Shown below. Approve it, or send it back with a note in person.'),
    h('button', { type: 'button', class: 'primary', onclick: () => act(() => q(db.from('idp_plans').update({ status: 'approved' }).eq('checkpoint_id', cp.id).eq('player_id', p.id).eq('author_id', w.author_id)), 'Approved. It counts now.') }, 'Approve'),
    h('button', { type: 'button', class: 'link', onclick: () => act(() => q(db.from('idp_plans').update({ status: 'draft' }).eq('checkpoint_id', cp.id).eq('player_id', p.id).eq('author_id', w.author_id)), 'Sent back.') }, 'Send back'))));
  // Where the head coach and an assistant both rated, the different picks.
  const others = isHead() && d.plans.filter(x => x.checkpoint_id === cp.id && x.player_id === p.id && x.author_id !== (plan?.author_id));
  const diffs = (others || []).flatMap(o => {
    const rs = ratingsOf(d, cp, p.id, o.author_id);
    return IDP_BLOCKS.filter(b => { const a = blockState(rs, b).level, c = blockState(coach, b).level; return a && c && a !== c; })
      .map(b => (o.author_id === state.user.id ? 'You' : d.names.get(o.author_id) || 'Assistant') + ' picked ' + IDP_LEVELS[blockState(rs, b).level - 1] + ' on ' + blockShort(b));
  });
  // A preview of someone else's IDP when it's the one waiting (the counted one is shown otherwise).
  const shownPlan = plan || (waiting?.[0]);

  const notes = shownPlan && h('div', { class: 'card tp' }, h('h2', {}, 'Talking points'),
    [['Going well', shownPlan.going_well], ['Working on', shownPlan.working_on], [p.first_name + ' is good at', shownPlan.player_good_at],
      [p.first_name + '\'s own goal', shownPlan.player_goal], ['What supports it', shownPlan.supports]]
      .filter(([, v]) => v).map(([k, v]) => [h('div', { class: 'sec-label' }, k), h('p', {}, v)]),
    ![shownPlan.going_well, shownPlan.working_on, shownPlan.supports, shownPlan.player_goal].some(Boolean) && h('p', { class: 'muted' }, 'No notes yet.'));

  const mineNotes = notesFor(d, cp, p.id);
  const notesCard = h('div', { class: 'card' }, h('h2', {}, 'Notes'),
    h('p', { class: 'muted' }, before ? 'Since ' + before.name + '.' : 'This season.'),
    fold('pn-add-' + p.id, { class: 'plus' }, 'Add a note', noteForm(p, { key: 'pp', onSaved: () => state.open.delete('pn-add-' + p.id) })),
    mineNotes.length ? mineNotes.slice(0, state.notesAll ? 999 : 8).map(n => noteRow(n, { players: d.allPlayers, names: d.names, showPlayer: false }))
      : h('p', { class: 'muted' }, 'No notes yet. Add them from a practice\'s or game\'s Reflect page.'),
    mineNotes.length > 8 && !state.notesAll && h('button', { type: 'button', class: 'link', onclick: () => { state.notesAll = true; render(); } }, 'See all ' + mineNotes.length));
  const history = d.checkpoints.filter(c => countedPlan(d, c, p.id));
  const overTime = history.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Over time'),
    h('div', { class: 'trend' }, history.map(c => { const pl = countedPlan(d, c, p.id), rs = ratingsOf(d, c, p.id, pl.author_id);
      return h('div', {}, h('span', { class: 'muted' }, c.name), h('span', { class: 'trend-bars' }, IDP_BLOCKS.map(b => miniBars(blockState(rs, b).level)), h('span', { class: 'muted' }, ' ' + metCount(pl, rs) + ' met'))); })),
    h('p', { class: 'muted' }, 'B1 to B5, approved ratings. Compared only to ' + p.first_name + '\'s own earlier checkpoints.'));

  return [head, h('div', { class: 'row cp-row' }, checkpointChips(d, cp), handoutLink), approveCard,
    h('div', { class: 'cols idp-cols' }, h('div', {},
      h('div', { class: 'card summary' }, h('div', {}, h('div', { class: 'big' }, coach.length && unseenCount(plan, coach) ? String(met) : met + ' of 5'), h('div', { class: 'muted' }, (coach.length && unseenCount(plan, coach) && met === 1 ? 'block' : 'blocks') + ' met'),
          coach.length > 0 && unseenCount(plan, coach) > 0 && h('div', { class: 'muted' }, unseenCount(plan, coach) + ' not seen yet')),
        h('div', {}, old && coach.length && metChange(plan, coach, old, oldRs) !== null ? (() => { const dlt = metChange(plan, coach, old, oldRs); return h('div', {}, h('span', { class: dlt > 0 ? 'up' : dlt < 0 ? 'down' : 'same' }, dlt > 0 ? '↑ ' + dlt : dlt < 0 ? '↓ ' + -dlt : '='), ' since ' + before.name); })()
          : h('div', { class: 'muted' }, coach.length ? (old ? 'Nothing rated both times yet' : 'First checkpoint') : 'Not rated yet at this checkpoint.'),
          coach.length > 0 && h('div', { class: 'muted' }, IDP_CHARACTER.some(t => charLevel(coach, t.key)) ? 'Character: ' + charAt + ' of 5 at Proficient or above' : 'Character not rated yet'),
          sv.any && h('div', { class: 'muted' }, p.first_name + ': ' + selfText(sv).toLowerCase())),
        h('div', { class: 'muted right' }, plan ? (plan.status === 'approved' ? 'Approved' : plan.status === 'ready' ? 'Waiting for ' + (isHead() ? 'your OK' : 'the head coach') : 'Draft') + ' · rated by ' + author : '',
          self.length > 0 && h('div', {}, p.first_name + ' rated their own'))),
      diffs.length > 0 && h('div', { class: 'card' }, h('div', { class: 'sec-label' }, 'Different picks'), diffs.map(t => h('p', { class: 'muted' }, t))),
      h('div', { class: 'card' }, h('h2', {}, 'Blocks'), legend, blockRows),
      h('div', { class: 'card' }, h('h2', {}, 'Character'), charRows)),
    h('div', {}, availCard, notes, notesCard, overTime))];
}

// ---- Rating: block by block, then character, then notes ----
const IDP_STEPS = [...IDP_BLOCKS, 'character', 'notes'];

async function idpRateView() {
  const r = state.idpRate;
  if (!r) return [h('h1', {}, 'IDP'), emptyNote('Pick a player to rate.', 'IDPs', () => goTo('idps'))];
  const d = await loadIdp();
  const cp = d.checkpoints.find(c => c.id === r.cp), p = d.allPlayers.find(x => x.id === r.player);
  if (!cp || !p) return [h('h1', {}, 'IDP'), emptyNote('That checkpoint or player is gone.', 'IDPs', () => goTo('idps'))];
  const plan = myPlan(d, cp, p.id);
  const mine = ratingsOf(d, cp, p.id, state.user.id), self = ratingsOf(d, cp, p.id, null, 'player');
  const before = prevCheckpoint(d.checkpoints, cp), old = before && countedPlan(d, before, p.id);
  const oldRs = old ? ratingsOf(d, before, p.id, old.author_id) : [];
  const step = IDP_STEPS[r.step];
  const talking = r.talk, whoPlayer = talking && r.who === 'player';
  const locked = plan?.status === 'approved' && !isHead() || cp.closed_at;

  const ensurePlan = () => plan ? null : q(db.from('idp_plans').upsert({ checkpoint_id: cp.id, player_id: p.id, team_id: state.teamId },
    { onConflict: 'checkpoint_id,player_id,author_id', ignoreDuplicates: true }));
  const changePlan = change => q(db.from('idp_plans').update(change).eq('checkpoint_id', cp.id).eq('player_id', p.id).eq('author_id', state.user.id));
  const moveMet = async (b, now) => { const met = metAfter(plan, mine, now, b); if (met) await changePlan({ met }); };
  const save = (kind, block, area, level, source = whoPlayer ? 'player' : 'coach') => keepTyping(async () => {
    await ensurePlan();
    await q(db.from('idp_ratings').upsert({ checkpoint_id: cp.id, player_id: p.id, team_id: state.teamId, source, kind, block, area, level, updated_at: new Date().toISOString() },
      { onConflict: 'checkpoint_id,player_id,rater_id,source,kind,block,area' }));
    if (source === 'coach' && kind !== 'character') await moveMet(block || area, [...mine.filter(x => !(x.kind === kind && x.block === block && x.area === area)), { kind, block, area, level }]);
  });
  // The level is left out, so a note can't undo a level tapped a moment before.
  const saveNote = async (kind, block, area, note) => {
    await ensurePlan();
    await q(db.from('idp_ratings').upsert({ checkpoint_id: cp.id, player_id: p.id, team_id: state.teamId, source: 'coach', kind, block, area, note: note.trim() || null, updated_at: new Date().toISOString() },
      { onConflict: 'checkpoint_id,player_id,rater_id,source,kind,block,area' }));
  };
  const savePlan = change => keepTyping(async () => { await ensurePlan(); await changePlan(change); });
  const wordsKey = name => [cp.id, p.id, name].join('/');
  const seenNot = (b, skill) => mine.some(x => x.kind === 'skill' && x.block === b && x.area === skill && x.level == null);
  const go = n => { state.idpRate = { ...r, step: n }; window.scrollTo(0, 0); render(); };

  const whoSwitch = talking && h('div', { class: 'who-row' }, h('span', { class: 'muted' }, 'Who\'s tapping?'),
    h('div', { class: 'mode-switch', role: 'group', 'aria-label': 'Who is tapping' }, [['player', p.first_name], ['coach', 'Coach']].map(([k, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(r.who === k), onclick: () => { state.idpRate = { ...r, who: k }; render(); } }, label))));
  const tags = (coachL, selfL, level) => h('span', { class: 'tags' }, coachL === level && h('span', { class: 'tg c' }, 'Coach'), selfL === level && h('span', { class: 'tg p' }, p.first_name));

  // On the player's turn, the coach's pick stays hidden until the player has picked, so their answer is their own.
  const coachSeen = (coachL, selfL) => whoPlayer && !selfL ? null : coachL;

  // The evidence: notes on this block (character on the character step) since the last checkpoint.
  const stepNotes = IDP_STEPS[r.step] === 'notes' ? [] : notesFor(d, cp, p.id, IDP_BLOCKS.includes(step) ? step : 'character')
    .filter(n => !talking || n.shareable);
  const evidence = stepNotes.length > 0 && h('div', { class: 'card pn-evidence' },
    h('div', { class: 'sec-label' }, talking ? 'Coach noticed' : 'Your notes on this ' + (step === 'character' ? 'area' : 'block') + ' (' + stepNotes.length + ')'),
    stepNotes.slice(0, 6).map(n => noteRow(n, { players: d.allPlayers, names: d.names, showPlayer: false })));
  let body;
  if (IDP_BLOCKS.includes(step)) {
    const b = step, s = blockState(mine, b);
    const deepOn = state.idpDeep?.[b] ?? s.mode === 'deep';
    const whole = mine.find(x => x.kind === 'block' && x.area === b);
    const selfL = self.find(x => x.kind === 'block' && x.area === b)?.level || null;
    const prev = old ? blockState(oldRs, b).level : null;
    if (talking) {
      const lines = IDP_BLOCK_LINES[b][whoPlayer ? 'player' : 'coach'];
      body = h('div', { class: 'card' }, h('div', { class: 'muted' }, whoPlayer ? p.first_name + ', which sounds most like you?' : 'Coach, which fits what you\'ve seen?'),
        h('div', { class: 'talk' }, lines.map((t, i) => h('button', { type: 'button', class: (whoPlayer ? selfL : s.level) === i + 1 ? 'picked' : '', disabled: locked,
          onclick: () => save('block', '', b, i + 1) }, h('b', {}, IDP_LEVELS[i]), h('span', {}, t), tags(coachSeen(s.level, selfL), selfL, i + 1)))),
        s.level && selfL && s.level !== selfL && h('p', { class: 'muted' }, 'You picked different lines. Worth asking: "Show me a time you did that."'));
    } else {
      body = [h('div', { class: 'card bk-' + b + ' rate-card' },
        h('div', { class: 'muted' }, 'Pick the line that fits what you\'ve seen.' + (prev ? ' The gold edge is the last checkpoint.' : '')),
        h('div', { class: 'ans' }, IDP_BLOCK_LINES[b].coach.map((t, i) => h('button', { type: 'button', disabled: locked || deepOn,
          class: (s.mode === 'simple' && s.level === i + 1 ? 'pick' : '') + (deepOn && whole?.level === i + 1 ? ' was' : '') + (prev === i + 1 ? ' prev' : ''), onclick: () => save('block', '', b, i + 1) },
          h('b', {}, IDP_LEVELS[i]), h('span', {}, t)))),
        deepOn && h('p', { class: 'muted' }, 'Rated skill by skill below. The skills count, not the line above.'),
        // A whole-block pick that the skills disagree with: say so, so the coach can check what they're thinking.
        deepOn && whole?.level && s.mode === 'deep' && s.level && whole.level !== s.level && h('div', { class: 'idp-mismatch' },
          h('strong', {}, 'Your skills and your first pick don\'t match. '),
          'You picked ' + IDP_LEVELS[whole.level - 1] + ' for the whole block; the skills you\'ve rated land at ' + IDP_LEVELS[s.level - 1] + ' (' + s.at + ' of ' + s.of + ' at Proficient). ',
          whole.level > s.level ? 'Maybe one skill is pulling the block down, or the first pick was generous. ' : 'Maybe the first pick was too tough, or one skill stands out. ',
          'The skills count. Go back to the whole block to use your first pick instead.'),
        !deepOn && h('button', { type: 'button', class: 'link', onclick: () => save('block', '', b, null) }, 'Not seen enough yet'),
        h('div', { class: 'sec-label' }, 'What you saw (optional)'),
        wordsBox(wordsKey(b), whole?.note, { rows: 2, maxLength: 1000, placeholder: 'The behavior, not the opinion: "Scanned before receiving in 4 of 6 reps."' }, text => saveNote('block', '', b, text))),
      h('div', { class: 'card' }, h('div', { class: 'row deep-head' }, h('h2', { class: 'grow' }, 'Go deep: the ' + Object.keys(IDP_SKILL_LINES[b]).length + ' skills in this block'),
          h('button', { type: 'button', class: 'secondary', disabled: locked && deepOn, onclick: () => {
            const rated = mine.filter(x => x.kind === 'skill' && x.block === b);
            state.idpDeep = { ...(state.idpDeep || {}), [b]: !deepOn };
            if (deepOn && rated.length) {
              if (!confirm('Clear your ' + rated.length + ' skill rating' + (rated.length === 1 ? '' : 's') + ' and use the whole-block pick?')) { state.idpDeep[b] = true; return; }
              return keepPlace(async () => { await q(db.from('idp_ratings').delete().in('id', rated.map(x => x.id))); await moveMet(b, mine.filter(x => !rated.includes(x))); }, 'Back to the whole block.');
            }
            render();
          } }, deepOn ? 'Back to whole block' : 'Rate skill by skill')),
        deepOn ? [h('p', { class: 'muted' }, 'Met is suggested at about two thirds at Proficient (here ' + s.need + ' of ' + s.of + '). You decide.'),
          Object.entries(IDP_SKILL_LINES[b]).map(([skill, lines]) => {
            const lvl = mine.find(x => x.kind === 'skill' && x.block === b && x.area === skill)?.level || null;
            const key = 'idp-skill-' + b + skill;
            return h('div', { class: 'skill-block' }, h('div', { class: 'skill' }, h('div', {}, skill),
                h('div', { class: 'seg-row' }, h('div', { class: 'seg' }, IDP_LEVELS.map((l, j) => h('button', { type: 'button', disabled: locked, class: lvl === j + 1 ? 'pick' : '', onclick: () => save('skill', b, skill, j + 1) }, l))),
                  h('button', { type: 'button', class: 'ns' + (seenNot(b, skill) ? ' pick' : ''), disabled: locked, onclick: () => save('skill', b, skill, null) }, 'Not seen'))),
              fold(key, { class: 'lvfold' }, 'What each level looks like', h('div', { class: 'lvdesc' }, lines.map((t, j) => h('div', { class: lvl === j + 1 ? 'on' : '' }, h('b', {}, IDP_LEVELS[j]), h('span', {}, t))))));
          }),
          h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, s.at + ' of ' + s.of + ' at Proficient or above.'), !s.rated ? ' None rated yet.' : ' Suggested: ' + (s.met ? 'Met.' : 'Not yet.')))]
          : h('p', { class: 'muted' }, 'Optional. Rate each skill when you want more detail, or when the whole block doesn\'t fit one line.')),
      h('div', { class: 'card row' }, h('span', { class: 'grow' }, 'Block met? ', h('span', { class: 'muted' }, s.level ? 'Suggested from your rating. Tap to decide.' : 'Not seen yet. Rate it first.')),
        ['Met', 'Not yet'].map(t => { const val = t === 'Met', cur = metOf(plan, mine, b);
          return h('button', { type: 'button', class: 'chip', disabled: locked || !s.level, 'aria-pressed': String(cur === val), onclick: () => savePlan({ met: { ...(plan?.met || {}), [b]: val } }) }, t); }))];
    }
  } else if (step === 'character') {
    body = h('div', { class: 'card' }, h('p', { class: 'muted' }, talking ? (whoPlayer ? p.first_name + ', pick what sounds most like you for each.' : 'Coach, pick what fits for each.') : 'Rated one by one. Never counted in the blocks.'),
      IDP_CHARACTER.map(t => {
        const c = charLevel(mine, t.key), me = charLevel(self, t.key);
        if (talking) {
          return h('div', { class: 'char-talk' }, h('div', { class: 'sec-label' }, t.name),
            h('div', { class: 'talk' }, t[whoPlayer ? 'player' : 'coach'].map((line, i) => h('button', { type: 'button', disabled: locked, class: (whoPlayer ? me : c) === i + 1 ? 'picked' : '',
              onclick: () => save('character', '', t.key, i + 1) }, h('b', {}, IDP_LEVELS[i]), h('span', {}, line), tags(coachSeen(c, me), me, i + 1)))));
        }
        return h('div', { class: 'skill-block' }, h('div', { class: 'skill' }, h('div', {}, t.name, me && h('span', { class: 'muted' }, ' · ' + p.first_name + ': ' + IDP_LEVELS[me - 1])),
            h('div', { class: 'seg' }, IDP_LEVELS.map((l, j) => h('button', { type: 'button', disabled: locked, class: c === j + 1 ? 'pick' : '', onclick: () => save('character', '', t.key, j + 1) }, l)))),
          fold('idp-char-' + t.key, { class: 'lvfold' }, 'What each level looks like', h('div', { class: 'lvdesc' }, t.coach.map((line, j) => h('div', { class: c === j + 1 ? 'on' : '' }, h('b', {}, IDP_LEVELS[j]), h('span', {}, line))))));
      }));
  } else {
    // The same lengths the database takes.
    const box = (label, key, rows, ph) => [h('div', { class: 'sec-label' }, label),
      wordsBox(wordsKey(key), plan?.[key], { rows, maxLength: ['going_well', 'working_on'].includes(key) ? 1500 : 1000, placeholder: ph, disabled: locked },
        async text => { await ensurePlan(); await changePlan({ [key]: text.trim() || null }); })];
    body = h('div', { class: 'card' },
      talking && box(whoPlayer ? 'I\'m good at' : p.first_name + ' is good at', 'player_good_at', 2, ''),
      talking && box(whoPlayer ? 'I\'d like to get better at' : p.first_name + ' would like to get better at', 'player_goal', 2, ''),
      (!talking || !whoPlayer) && [box('Going well', 'going_well', 3, 'What you see them do well.'),
        box('Working on (2 or 3)', 'working_on', 3, '1. …\n2. …'),
        box('What supports it', 'supports', 2, 'Role, position, minutes, extra reps.')],
      !talking && plan?.player_goal && [h('div', { class: 'sec-label' }, p.first_name + '\'s own goal'), h('p', {}, plan.player_goal)]);
  }

  const lastStep = r.step === IDP_STEPS.length - 1;
  const stepName = n => IDP_BLOCKS.includes(IDP_STEPS[n]) ? bname(IDP_STEPS[n]) : IDP_STEPS[n] === 'character' ? 'Character' : 'Notes';
  const finish = async () => {
    if (!await saveAllTyped()) throw [...idpTyped().values()].find(t => t.failed)?.failed || new Error('Your notes didn\'t save. Try again.');
    await ensurePlan();
    // Only blocks that were rated. One not seen yet stays open.
    const met = Object.fromEntries(IDP_BLOCKS.map(b => [b, metOf(plan, mine, b)]).filter(([, m]) => m !== null));
    await q(db.from('idp_plans').update({ met, talked: plan?.talked || !!talking, status: isHead() ? 'approved' : 'ready' }).eq('checkpoint_id', cp.id).eq('player_id', p.id).eq('author_id', state.user.id));
    tried('idp');
    state.idpRate = null; state.idpDeep = null; state.playerId = p.id;
    goTo('player');
  };
  const nav = h('div', { class: 'setup-nav' },
    r.step > 0 ? h('button', { type: 'button', class: 'secondary', onclick: () => go(r.step - 1) }, '‹ ' + (bigScreen.matches ? stepName(r.step - 1) : 'Back')) : h('button', { type: 'button', class: 'secondary', onclick: () => { state.playerId = p.id; goTo('player'); } }, '‹ ' + p.first_name),
    h('div', { class: 'grow' }),
    lastStep ? !locked && h('button', { type: 'button', class: 'primary', onclick: () => act(finish, isHead() ? 'Done. This IDP counts now.' : 'Sent to the head coach to approve.') }, isHead() ? 'Finish' : 'Send to head coach')
      : h('button', { type: 'button', class: 'primary', onclick: () => go(r.step + 1) }, bigScreen.matches ? 'Next: ' + stepName(r.step + 1) + ' ›' : 'Next ›'));
  const steps = h('ol', { class: 'setup-steps' }, IDP_STEPS.map((s, n) => h('li', {}, h('button', { type: 'button', class: 'chip', 'aria-current': n === r.step ? 'step' : null, onclick: () => go(n) },
    (IDP_BLOCKS.includes(s) ? blockShort(s) : stepName(n))))));
  state.head = { title: step === 'notes' ? 'Notes' : step === 'character' ? 'Character' : bname(step),
    sub: (talking ? 'Talking with ' : '') + playerName(p) + ' · ' + cp.name + ' · ' + (r.step + 1) + ' of ' + IDP_STEPS.length };
  return [steps, locked && h('p', { class: 'muted' }, cp.closed_at ? 'This checkpoint is closed.' : 'Approved. Only the head coach can change it now.'), whoSwitch, body, evidence, nav];
}

// ---- The player handout: development notes for the player and family, printable or saved as a PDF ----
// Plain words, full block names, no codes. Only approved IDPs.
async function handoutView() {
  const d = await loadIdp();
  const p = d.allPlayers.find(x => x.id === state.playerId);
  const cp = d.checkpoints.find(c => c.id === state.idpCp) || openCheckpoint(d.checkpoints);
  const plan = p && cp && countedPlan(d, cp, p.id);
  if (!plan) return [h('h1', {}, 'Player handout'), emptyNote('A handout is ready once this player\'s IDP is approved.', 'Back', () => goTo('player'))];
  const coach = ratingsOf(d, cp, p.id, plan.author_id), self = ratingsOf(d, cp, p.id, null, 'player');
  const before = prevCheckpoint(d.checkpoints, cp), old = before && countedPlan(d, before, p.id);
  const oldRs = old ? ratingsOf(d, before, p.id, old.author_id) : [];
  const word = n => n ? IDP_LEVELS[n - 1] : 'Not rated yet';
  const levels = (c, me, was) => h('div', { class: 'ho-levels' },
    h('span', {}, h('span', { class: 'muted' }, 'Coach: '), h('strong', {}, word(c))),
    me && h('span', {}, h('span', { class: 'muted' }, p.first_name + ': '), h('strong', {}, word(me))),
    was && h('span', {}, h('span', { class: 'muted' }, 'Last time: '), word(was)));
  state.head = { title: 'Player handout', sub: playerName(p) + ' · ' + cp.name,
    action: h('div', { class: 'actions no-print' }, h('button', { type: 'button', class: 'secondary', onclick: () => goTo('player') }, '‹ Back'),
      h('button', { type: 'button', class: 'primary', onclick: () => window.print() }, 'Print or save as PDF')) };
  const team = state.teams.find(t => t.id === state.teamId);
  return [h('div', { class: 'handout' },
    h('div', { class: 'ho-top' }, h('div', {}, h('div', { class: 'ho-kicker' }, (team?.name || '') + ' · ' + cp.name),
      h('div', { class: 'ho-name' }, p.first_name + ' ' + (p.last_name || '')), h('div', { class: 'muted' }, 'Development notes from ' + (d.names.get(plan.author_id) || 'your coach') + (plan.approved_at ? ' · ' + new Date(plan.approved_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : ''))),
      h('div', { class: 'ho-count' }, h('strong', {}, unseenCount(plan, coach) ? String(metCount(plan, coach)) : metCount(plan, coach) + ' of 5'), h('span', {}, (unseenCount(plan, coach) && metCount(plan, coach) === 1 ? 'area' : 'areas') + ' at the U13 target' + (unseenCount(plan, coach) ? ', ' + unseenCount(plan, coach) + ' not seen yet' : '')))),
    h('div', { class: 'ho-how' }, h('strong', {}, 'How to read this. '),
      'Each area has four levels: Emerging, Developing, Proficient and Advanced. Proficient is the target for a U13 player. ',
      'These are notes on where ' + p.first_name + ' is right now, not a grade. We compare ' + p.first_name + ' only to their own earlier notes, never to teammates. ',
      self.length ? p.first_name + '\'s own rating is shown next to the coach\'s; where they differ is a good conversation to have.' : ''),
    h('h2', {}, 'Talking points'),
    [['Going well', plan.going_well], ['Working on next', plan.working_on], [p.first_name + ' says they\'re good at', plan.player_good_at], [p.first_name + '\'s own goal', plan.player_goal], ['How we\'ll support it', plan.supports]]
      .filter(([, v]) => v).map(([k, v]) => h('div', { class: 'ho-note' }, h('div', { class: 'sec-label' }, k), h('p', {}, v)))),
    h('h2', {}, 'The five areas of the game'),
    IDP_BLOCKS.map(b => {
      const s = blockState(coach, b), me = self.find(r => r.kind === 'block' && r.area === b)?.level, a = IDP_BLOCK_ABOUT[b];
      return h('div', { class: 'ho-block bk-' + b }, h('div', { class: 'ho-head' }, h('h3', {}, bname(b)), h('span', { class: 'ho-met' }, metOf(plan, coach, b) ? 'At the U13 target' : metOf(plan, coach, b) === null ? 'Not seen yet' : 'Working toward it')),
        h('p', { class: 'ho-tag' }, a.tag), h('p', {}, a.about),
        levels(s.level, me, old ? blockState(oldRs, b).level : null),
        s.level && h('p', { class: 'ho-line' }, h('span', { class: 'muted' }, 'What we see now: '), IDP_BLOCK_LINES[b].coach[s.level - 1]),
        h('p', { class: 'ho-ask' }, h('span', { class: 'muted' }, 'Ask at home: '), '"' + a.ask + '"'));
    }),
    h('h2', {}, 'Character'), h('p', { class: 'muted' }, IDP_CHARACTER_ABOUT),
    h('div', { class: 'ho-chars' }, IDP_CHARACTER.map(t => h('div', {}, h('strong', {}, t.name), levels(charLevel(coach, t.key), charLevel(self, t.key), old ? charLevel(oldRs, t.key) : null))))];
}
