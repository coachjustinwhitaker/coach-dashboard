'use strict';
// The methodology's standards, and the focus skills a head coach picks from them.

// Two focus skills, with room for an optional third.
const FOCUS_USUAL = 2;
const FOCUS_MAX = 3;

const ageBand = () => AGE_BAND[(team()?.age_group || '').toLowerCase()];
// The first time the standards editor opens the app, the written standards go into the database.
async function loadStandards() {
  const band = ageBand();
  if (!band) return [];
  const read = () => q(db.from('standards').select('*').eq('age', band).order('position'));
  const rows = await read();
  if (rows.length || !(await q(db.from('standard_editors').select('user_id').eq('user_id', state.user.id))).length) return rows;
  const file = await fetch('standards.json?v=51');
  if (!file.ok) return rows;
  const add = (await file.json()).filter(r => r.age === band);
  if (!add.length) return rows;
  await q(db.from('standards').insert(add));
  return read();
}

// The standards that apply to one practice: its block at its level.
// Moving is coached in the warm-up, so from U8 up it isn't offered as a week's focus (Justin, Dec 29).
const rowsFor = (standards, s) => standards.filter(r => r.block === s.block && r.level === s.level && (r.area !== 'Moving' || r.age === 'u6'));
// "Week 4 · Dec 7": where it falls in the plan, and the date it starts.
const weekLabel = (weeks, w) => [weeks.includes(w) && 'Week ' + (weeks.indexOf(w) + 1),
  new Date(w + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })].filter(Boolean).join(' · ');
const sameWork = (a, b) => a.block === b.block && a.level === b.level && mondayOf(a.session_on) === mondayOf(b.session_on);

// Focus picked for this practice, or for another one that week doing the same work.
function focusFor(s, sessions, standards) {
  const rows = rowsFor(standards, s);
  const of = x => rows.filter(r => (x.skills || []).includes(r.id));
  const own = of(s);
  if (own.length) return own;
  return sessions.filter(x => sameWork(x, s)).map(of).find(f => f.length) || [];
}

// When nothing is picked: the skills this team has gone longest without.
function suggestFocus(s, sessions, standards) {
  const rows = rowsFor(standards, s);
  const week = mondayOf(s.session_on);
  const earlier = sessions.filter(x => x.block === s.block && mondayOf(x.session_on) < week);
  const last = area => earlier.reduce((at, x) => (x.skills || []).some(id => standards.find(r => r.id === id)?.area === area) && x.session_on > at
    ? x.session_on : at, '');
  return [...rows].sort((a, b) => last(a.area).localeCompare(last(b.area)) || a.position - b.position).slice(0, FOCUS_USUAL);
}

// A block's name in its own color. The color is the same on every screen.
const blockTag = (block, text) => h('span', { class: 'bk bk-' + block }, text || BLOCKS[block]);
// One panel per skill area, edged in its block's color, so several read as separate things.
const standardList = rows => rows.map(r => h('div', { class: 'standard bk-' + r.block },
  h('div', { class: 'std-head' }, h('strong', {}, r.area), h('span', { class: 'std-level' }, LEVELS[r.level] || '')),
  h('ul', {}, r.bullets.map(b => h('li', {}, b)))));

// Read only: the focus for a practice, with the standards behind a tap.
function focusLine(s, sessions, standards, key) {
  const focus = focusFor(s, sessions, standards);
  if (!focus.length) return null;
  return fold(key, { class: 'focusline' }, h('span', {}, h('strong', {}, 'Focus: '), focus.map(r => r.area).join(' and ')), standardList(focus));
}

// A week's focus skills, opened in place. One picker for each block the week works on.
function focusFold(week, sessions, standards, key) {
  const mine = sessions.filter(s => mondayOf(s.session_on) === week && isBlock(s.block));
  const work = mine.filter((s, i) => mine.findIndex(x => sameWork(x, s)) === i);
  if (!work.length) return null;
  const names = [...new Set(work.flatMap(s => focusFor(s, sessions, standards).map(r => r.area)))];
  return fold(key, { class: 'focusline' }, names.length ? 'Focus: ' + names.join(', ') : isHead() ? 'Pick focus skills' : 'No focus picked',
    work.map(s => focusCard(s, sessions, standards)));
}

// Session Builder and the week folds: the head coach picks, everyone else reads.
// bare leaves the written standards out, for screens that keep them behind their own tap.
function focusCard(s, sessions, standards, bare) {
  if (!isBlock(s.block)) return null;
  const rows = rowsFor(standards, s);
  const title = h('h2', {}, bare ? blockTag(s.block) : 'Focus skills');
  if (!rows.length) {
    return h('div', { class: 'card focus' }, title, h('p', { class: 'muted' }, !ageBand() ? 'Set your team\'s age group to see focus skills.'
      : 'Standards for ' + (team()?.age_group || 'this age') + ' aren\'t in the app yet, so there are no focus skills to pick.'));
  }
  const picked = focusFor(s, sessions, standards);
  const shown = picked.length ? picked : isHead() ? suggestFocus(s, sessions, standards) : [];
  const save = ids => keepPlace(() => q(db.from('planned_sessions').update({ skills: ids }).in('id', sessions.filter(x => sameWork(x, s)).map(x => x.id))));
  const toggle = r => {
    const ids = picked.map(x => x.id);
    save(ids.includes(r.id) ? ids.filter(id => id !== r.id) : [...ids, r.id].slice(-FOCUS_MAX));
  };
  return h('div', { class: 'card focus' }, title,
    h('div', { class: 'muted' }, [LEVELS[s.level], isHead() ? 'Pick ' + FOCUS_USUAL + ', plus a third if you want. Applies to this week’s ' + BLOCKS[s.block].split(' ')[0] + ' practices.' : null]
      .filter(Boolean).join(' · ')),
    isHead() && h('div', { class: 'chips' }, rows.map(r => h('button', { type: 'button', class: !picked.length && shown.includes(r) ? 'chip suggested' : 'chip',
      'aria-pressed': String(picked.includes(r)), onclick: () => toggle(r) }, r.area))),
    isHead() && !picked.length && h('div', { class: 'actions' }, h('span', { class: 'muted' }, 'Suggested, not saved yet.'),
      h('button', { type: 'button', class: 'secondary', onclick: () => save(shown.map(r => r.id)) }, 'Use suggested')),
    bare ? null : shown.length ? fold('std-focus-' + s.id, {}, 'See standards', standardList(shown)) : h('p', { class: 'muted' }, 'Not picked yet.'));
}
