'use strict';
// Coach availability: each coach answers In, Maybe or Out for each practice, with an optional short note.

const AVAIL = { in: 'In', maybe: 'Maybe', out: 'Out' };
const AVAIL_DAYS = 28; // unanswered practices this close show up in the coach's reminders

const loadAvailability = ids => ids.length
  ? q(db.from('coach_availability').select('*').in('session_id', ids))
  : Promise.resolve([]);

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

// Marks a coach's name in a picker: "Sam (out)".
function withAvailability(name, id, a) {
  const st = a.of(id)?.status;
  return st && st !== 'in' ? name + ' (' + AVAIL[st].toLowerCase() + ')' : name;
}

// The Coaches panel: your answer if you coach this team, then everyone grouped.
function availabilityBox(s, rows, names) {
  const a = availabilityOf(s, rows, names);
  const me = a.of(state.user.id);
  const canAnswer = names.has(state.user.id);
  const save = change => keepPlace(() => q(db.from('coach_availability').upsert({
    session_id: s.id, team_id: s.team_id, user_id: state.user.id, status: me?.status || 'in', note: me?.note ?? null,
    ...change, updated_at: new Date().toISOString() })));
  const nameOf = id => id === state.user.id ? 'You' : names.get(id) || 'Coach';
  const entry = r => h('li', {}, h('strong', {}, nameOf(r.user_id)), r.note && h('span', { class: 'muted' }, ' · ' + r.note));
  const group = (label, list, cls) => h('div', { class: 'avail-group ' + cls },
    h('div', { class: 'label' }, label + ' · ' + list.length),
    list.length ? h('ul', {}, list) : h('div', { class: 'muted' }, 'Nobody'));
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
      group('No answer', a.none.map(id => h('li', {}, h('strong', {}, nameOf(id)))), 'none')));
}

// Practices in the next four weeks this coach hasn't answered.
function unanswered(sessions, rows, today = todayIso()) {
  const until = isoDay(dayNum(today) + AVAIL_DAYS);
  return sessions.filter(s => !s.cancelled && s.session_on >= today && s.session_on <= until
    && !rows.some(r => r.session_id === s.id && r.user_id === state.user.id));
}
