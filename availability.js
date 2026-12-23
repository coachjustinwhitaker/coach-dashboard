'use strict';
// Coach availability: each coach answers In, Maybe or Out for each practice, with an optional short note.

const AVAIL = { in: 'In', maybe: 'Maybe', out: 'Out' };
const AVAIL_DAYS = 28; // unanswered practices this close show up in the coach's reminders

const loadAvailability = ids => ids.length
  ? q(db.from('coach_availability').select('*').in('session_id', ids))
  : Promise.resolve([]);

// Coaches who said Out but still lead activities in this practice: [{ id, name, items }].
function outLeaders(s, items, rows, names) {
  const out = new Set(rows.filter(r => r.session_id === s.id && r.status === 'out').map(r => r.user_id));
  const mine = items.filter(i => i.session_id === s.id && i.status === 'approved' && i.owner_id && out.has(i.owner_id));
  return [...new Set(mine.map(i => i.owner_id))].map(id => ({ id, name: id === state.user.id ? 'You' : names.get(id) || 'A coach',
    items: mine.filter(i => i.owner_id === id).map(i => i.activities?.name || 'an activity') }));
}
// A callout on the practice screens: who is out but still leads something.
function outLeadersCard(s, items, rows, names) {
  const list = outLeaders(s, items, rows, names);
  return list.length > 0 && h('div', { class: 'card callout out-leaders' }, list.map(o =>
    h('p', {}, h('strong', {}, o.name + (o.name === 'You' ? ' are' : ' is') + ' out '), 'but still ' + (o.name === 'You' ? 'lead ' : 'leads ') + o.items.join(', ') + '.')),
    isHead() && h('p', { class: 'muted' }, 'Reassign in Session Builder.'));
}

// Who answered what for one practice. names is the team's coaches (id -> name).
function availabilityOf(s, rows, names) {
  const mine = rows.filter(r => r.session_id === s.id);
  const by = st => mine.filter(r => r.status === st && names.has(r.user_id));
  return { in: by('in'), maybe: by('maybe'), out: by('out'),
    none: [...names.keys()].filter(id => !mine.some(r => r.user_id === id)),
    of: id => mine.find(r => r.user_id === id) };
}

// One line for a card: "3 in · 1 out · 1 no answer".
function availabilityLine(s, rows, names) {
  const a = availabilityOf(s, rows, names);
  return [a.in.length && a.in.length + ' in', a.maybe.length && a.maybe.length + ' maybe',
    a.out.length && a.out.length + ' out', a.none.length && a.none.length + ' no answer'].filter(Boolean).join(' · ');
}

// Names, for a read-only line: "In: You, Sam · Out: Jim · No answer: Alex".
function availabilityNames(s, rows, names) {
  const a = availabilityOf(s, rows, names);
  const nameOf = id => id === state.user.id ? 'You' : names.get(id) || 'Coach';
  const who = list => list.map(x => nameOf(x.user_id || x)).join(', ');
  return [a.in.length && 'In: ' + who(a.in), a.maybe.length && 'Maybe: ' + who(a.maybe), a.out.length && 'Out: ' + who(a.out),
    a.none.length && 'No answer: ' + who(a.none)].filter(Boolean).join(' · ');
}

// Save my answer. Saying Out while leading something: tell them it's seen, so nobody texts around it.
async function saveAnswer(s, me, change) {
  await q(db.from('coach_availability').upsert({
    session_id: s.id, team_id: s.team_id, user_id: state.user.id, status: me?.status || 'in', note: me?.note ?? null,
    ...change, updated_at: new Date().toISOString() }));
  if (change.status !== 'out') return;
  const lead = await q(db.from('session_activities').select('id').eq('session_id', s.id).eq('owner_id', state.user.id).eq('status', 'approved'));
  if (lead.length) state.keepFlash = { text: 'Got it. You lead ' + lead.length + (lead.length === 1 ? ' activity' : ' activities') + ' that day. Your head coach will see it and can reassign.' };
}

// My In · Maybe · Out for one practice, for This Week and Home.
function rsvpPill(s, rows, names) {
  if (!names.has(state.user.id) || s.cancelled) return null;
  const me = rows.find(r => r.session_id === s.id && r.user_id === state.user.id);
  return h('div', { class: 'rsvp' }, h('span', { class: 'muted' }, 'You:'),
    h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Are you coming ' + new Date(s.session_on + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + '?' },
      Object.entries(AVAIL).map(([st, label]) => h('label', { class: 'seg-opt' },
        h('input', { type: 'radio', name: 'rsvp-' + s.id, value: st, checked: me?.status === st, onchange: () => keepPlace(() => saveAnswer(s, me, { status: st })) }), label))));
}

// Marks a coach's name in a picker: "Sam (out)".
function withAvailability(name, id, a) {
  const st = a.of(id)?.status;
  return st && st !== 'in' ? name + ' (' + AVAIL[st].toLowerCase() + ')' : name;
}

// The Coaches panel: your answer if you coach this team, then everyone grouped.
function availabilityBox(s, rows, names, other, compact = false) {
  const a = availabilityOf(s, rows, names);
  const me = a.of(state.user.id);
  const canAnswer = names.has(state.user.id);
  const save = change => keepPlace(() => saveAnswer(s, me, change));
  const nameOf = id => id === state.user.id ? 'You' : names.get(id) || 'Coach';
  const entry = r => h('li', {}, h('strong', {}, nameOf(r.user_id)), r.note && h('span', { class: 'muted' }, ' · ' + r.note));
  const group = (label, list, cls) => h('div', { class: 'avail-group ' + cls },
    h('div', { class: 'label' }, label + ' · ' + list.length),
    list.length ? h('ul', {}, list) : h('div', { class: 'muted' }, 'Nobody'));
  if (compact === 'line') {
    // At the field: who's coming in one line. Your answer and the details open on a tap.
    const who = list => list.map(x => nameOf(x.user_id || x)).join(', ');
    const line = ['In: ' + (who(a.in) || 'nobody'), a.maybe.length && 'Maybe: ' + who(a.maybe), 'Out: ' + (who(a.out) || 'nobody'),
      a.none.length && 'No answer: ' + who(a.none)].filter(Boolean).join(' · ');
    return h('div', { class: 'card avail avail-line-card' },
      fold('avail-line-' + s.id, {}, h('span', {}, h('strong', {}, 'Coaches '), h('span', { class: 'muted' }, line)),
        canAnswer && h('div', { class: 'avail-me' },
          h('span', { class: 'grow' }, me ? 'Your answer' : 'Are you coming?'),
          Object.entries(AVAIL).map(([st, label]) => h('button', { type: 'button', class: 'avail-btn avail-' + st, 'aria-pressed': me?.status === st,
            onclick: () => save({ status: st }) }, label)),
          me && h('input', { type: 'text', maxLength: 120, placeholder: 'Add a note, like "late, there by 6"', 'aria-label': 'Note with your answer',
            value: me.note || '', onchange: e => save({ note: e.target.value.trim() || null }) })),
        h('div', { class: 'avail-groups' },
          group('In', a.in.map(entry), 'in'), group('Maybe', a.maybe.map(entry), 'maybe'),
          group('Out', a.out.map(entry), 'out'), group('No answer', a.none.map(id => h('li', {}, h('strong', {}, nameOf(id)))), 'none')),
        other && otherStaff(other, entry => entry, group)));
  }
  if (compact) {
    // One line: your answer and the count. Who said what opens on a tap.
    const who = list => list.map(x => nameOf(x.user_id || x)).join(', ');
    const count = [a.in.length && 'In: ' + who(a.in), a.maybe.length && 'Maybe: ' + who(a.maybe), a.out.length && 'Out: ' + who(a.out),
      a.none.length && 'No answer: ' + who(a.none)].filter(Boolean).join(' · ');
    return h('div', { class: 'card avail avail-compact' },
      h('div', { class: 'avail-line' }, h('strong', {}, 'Coaches'),
        canAnswer && h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Are you coming?' }, Object.entries(AVAIL).map(([st, label]) =>
          h('label', { class: 'seg-opt' }, h('input', { type: 'radio', name: 'avail-' + s.id, value: st, checked: me?.status === st, onchange: () => save({ status: st }) }), label))),
        h('span', { class: 'muted' }, count)),
      fold('avail-' + s.id, {}, 'Notes and details',
        me && h('input', { type: 'text', maxLength: 120, placeholder: 'Add a note, like "late, there by 6"', 'aria-label': 'Note with your answer',
          value: me.note || '', onchange: e => save({ note: e.target.value.trim() || null }) }),
        h('div', { class: 'avail-groups' },
          group('In', a.in.map(entry), 'in'), group('Maybe', a.maybe.map(entry), 'maybe'),
          group('Out', a.out.map(entry), 'out'), group('No answer', a.none.map(id => h('li', {}, h('strong', {}, nameOf(id)))), 'none')),
        other && otherStaff(other, entry => entry, group)));
  }
  return h('div', { class: 'card avail' },
    h('h3', {}, 'Coaches'),
    canAnswer && h('div', { class: 'avail-me' },
      h('span', { class: 'grow' }, me ? 'Your answer' : 'Are you coming?'),
      Object.entries(AVAIL).map(([st, label]) => h('button', { type: 'button', class: 'avail-btn avail-' + st, 'aria-pressed': me?.status === st,
        onclick: () => save({ status: st }) }, label)),
      me && h('input', { type: 'text', maxLength: 120, placeholder: 'Add a note, like "late, there by 6"', 'aria-label': 'Note with your answer',
        value: me.note || '', onchange: e => save({ note: e.target.value.trim() || null }) })),
    h('div', { class: 'avail-groups' },
      group('In', a.in.map(entry), 'in'),
      group('Maybe', a.maybe.map(entry), 'maybe'),
      group('Out', a.out.map(entry), 'out'),
      group('No answer', a.none.map(id => h('li', {}, h('strong', {}, nameOf(id)))), 'none')),
    other && otherStaff(other, entry => entry, group));
}

// A combined practice: the other team's coaches, read only. They answer on their own practice.
function otherStaff(other, _, group) {
  const a = availabilityOf({ id: other.sessionId }, other.rows, other.names);
  const nameOf = id => id === state.user.id ? 'You' : other.names.get(id) || 'Coach';
  const entry = r => h('li', {}, h('strong', {}, nameOf(r.user_id)), r.note && h('span', { class: 'muted' }, ' · ' + r.note));
  return [h('div', { class: 'label other-staff' }, other.team + ' coaches'),
    h('div', { class: 'avail-groups' },
      group('In', a.in.map(entry), 'in'),
      group('Maybe', a.maybe.map(entry), 'maybe'),
      group('Out', a.out.map(entry), 'out'),
      group('No answer', a.none.map(id => h('li', {}, h('strong', {}, nameOf(id)))), 'none'))];
}

// Every practice in the next four weeks on one screen, to answer one after another. Answered ones stay listed so a
// tap can be changed. Home's "Answer" comes here.
async function rsvpView() {
  const today = todayIso();
  const until = isoDay(dayNum(today) + AVAIL_DAYS);
  const sessions = (await q(db.from('planned_sessions').select('*').eq('team_id', state.teamId).order('session_on')))
    .filter(s => !s.cancelled && s.session_on >= today && s.session_on <= until);
  const rows = await loadAvailability(sessions.map(s => s.id));
  const mine = s => rows.find(r => r.session_id === s.id && r.user_id === state.user.id);
  const left = sessions.filter(s => !mine(s)).length;
  const answer = (s, st) => {
    const key = 'rsvp-' + s.id;
    (state.pendingRsvp ||= {})[s.id] = st;
    delete state.tapFailed?.[key];
    queueSave(key, () => keepPlace(async () => {
      // Read the row as it is now, so a note saved on the practice screen is kept.
      const now = (await loadAvailability([s.id])).find(r => r.user_id === state.user.id);
      await saveAnswer(s, now, { status: st });
    })).then(() => {
      const failed = state.lastFlash?.error;
      if (failed) (state.tapFailed ||= {})[key] = true;
      if (!state.saveQueue[key].waiting) { delete state.pendingRsvp[s.id]; if (failed) return render(); }
    });
  };
  const row = s => {
    const chosen = state.pendingRsvp?.[s.id] ?? mine(s)?.status;
    const day = new Date(s.session_on + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return h('div', { class: 'card rsvp-row' },
      h('a', { href: hrefOf('practice', s.id) }, h('strong', {}, day)),
      h('div', { class: 'muted' }, [s.title, BLOCKS[s.block]].filter(Boolean).join(' · ')),
      h('div', { class: 'avail-me', role: 'group', 'aria-label': 'Are you coming ' + day + '?' },
        Object.entries(AVAIL).map(([st, label]) => h('button', { type: 'button', class: 'avail-btn avail-' + st, 'aria-pressed': String(chosen === st),
          onclick: e => { markTap(e.currentTarget, true); answer(s, st); } }, label))),
      state.tapFailed?.['rsvp-' + s.id] && h('div', { class: 'msg error', role: 'alert' }, 'That answer did not save. Tap it again.'));
  };
  return [h('h1', {}, 'Are you coming?'),
    h('p', { class: 'muted' }, !sessions.length ? 'No practices in the next 4 weeks.' : left ? left + ' of ' + sessions.length + ' still to answer.' : 'All answered. Thanks.'),
    sessions.map(row)];
}

// Practices in the next four weeks this coach hasn't answered.
function unanswered(sessions, rows, today = todayIso()) {
  const until = isoDay(dayNum(today) + AVAIL_DAYS);
  return sessions.filter(s => !s.cancelled && s.session_on >= today && s.session_on <= until
    && !rows.some(r => r.session_id === s.id && r.user_id === state.user.id));
}

// Cancel or move a practice (head coaches). Moving takes the whole plan with it and asks coaches again.
function practiceControls(s, sessions) {
  if (!isHead() || s.team_id !== state.teamId) return s.cancelled ? h('div', { class: 'card cancelled-note' }, h('strong', {}, 'Cancelled.'), ' This practice is off.') : null;
  const set = (change, done) => keepPlace(() => q(db.from('planned_sessions').update(change).eq('id', s.id)), done);
  if (s.cancelled) return h('div', { class: 'card cancelled-note' }, h('strong', {}, 'Cancelled. '), 'This practice is off. Its plan is kept.',
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'secondary', onclick: () => set({ cancelled: false }, 'Practice restored.') }, 'Restore practice')));
  const day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const when = h('input', { type: 'date', 'aria-label': 'Move to', value: s.session_on });
  const move = () => {
    const to = when.value;
    if (!to || to === s.session_on) return;
    if (sessions.some(x => x.id !== s.id && x.season_id === s.season_id && x.session_on === to && (x.slot || 'team') === (s.slot || 'team'))) {
      state.flash = { text: 'There is already a practice on ' + day(to) + '. Move or cancel that one first.', error: true };
      return render();
    }
    if (!confirm('Move this practice and its plan to ' + day(to) + '? Coaches will be asked again if they can make it.')) return;
    set({ session_on: to, pinned: true }, 'Moved to ' + day(to) + '. Coaches were asked again.');
  };
  // A specialty session comes from its own schedule day: it can be cancelled or restored, nothing else.
  if (isSpecialty(s)) return h('details', { class: 'card practice-ctl' }, h('summary', {}, 'Cancel this session'),
    hint('To change the day or time, edit the specialty session in season setup.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'link danger', onclick: () => {
      if (confirm('Cancel this session? It stays marked cancelled, and you can restore it.')) set({ cancelled: true }, 'Session cancelled.');
    } }, 'Cancel session')));
  // Change what kind of practice it is: a block, Flex or a Scrimmage.
  const kind = pick('Practice type', 'block', practiceTypes(team().age_group, s.block), s.block);
  const level = pick('Level', 'level', Object.entries(LEVELS), s.level);
  const showLevel = () => { level.hidden = !isBlock(kind.querySelector('select').value); };
  kind.querySelector('select').addEventListener('change', showLevel);
  showLevel();
  const retype = () => {
    const block = kind.querySelector('select').value, lv = level.querySelector('select').value;
    if (block === s.block && lv === s.level) return;
    const toScrim = block === 'scrimmage' && s.block !== 'scrimmage';
    if (block !== s.block && (s.title || s.aim || s.ask) && !confirm('Change the type? The title, goal and question are cleared.' + (toScrim ? ' Its activities are kept and come back if you change it back.' : ''))) return;
    set({ block, level: lv, pinned: true, ...(block !== s.block && { title: null, aim: null, ask: null }) }, (block === 'scrimmage' ? 'Now a scrimmage.' : 'Changed to ' + BLOCKS[block] + '.') + ' To even out the season, use Rebalance on Season.');
  };
  return h('details', { class: 'card practice-ctl' }, h('summary', {}, 'Change, move or cancel this practice'),
    h('div', { class: 'row' }, kind, level, h('button', { type: 'button', class: 'secondary', onclick: retype }, 'Change type')),
    h('div', { class: 'row' },
      h('label', {}, 'Move to ', when), h('button', { type: 'button', class: 'secondary', onclick: move }, 'Move practice')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'link danger', onclick: () => {
      if (confirm('Cancel this practice? It stays in the season, marked cancelled, and you can restore it.')) set({ cancelled: true }, 'Practice cancelled.');
    } }, 'Cancel practice')));
}
