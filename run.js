'use strict';
// Running a practice on the grass: the whole session at a glance, one activity open at a time.

const minutesNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const minutesAt = t => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null;
const timeAt = m => new Date(2000, 0, 1, 0, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]\.?M\.?$/i, '');

// When this practice starts and ends, from the team's schedule. Either can be unknown.
async function practiceTimes(s, items) {
  const day = new Date(s.session_on + 'T12:00').getDay();
  const rule = (await q(db.from('schedule_rules').select('*').eq('season_id', s.season_id))).find(r =>
    r.kind === 'practice' && r.weekday === day && (!r.effective_from || r.effective_from <= s.session_on) && (!r.effective_to || r.effective_to >= s.session_on));
  const from = minutesAt(rule?.start_time);
  const total = items.reduce((n, i) => n + minutesFor(i), 0);
  const to = minutesAt(rule?.end_time) ?? (from !== null && total ? from + total : null);
  return { from, to };
}

const practiceEnded = (s, times) => s.session_on < todayIso() || (s.session_on === todayIso() && times.to !== null && minutesNow() >= times.to);

// A block of text as short lines you can read at a glance. One sentence, one line.
const glance = text => text.replace(/([.?!])\s+(?=[A-Z0-9"“])/g, '$1\n').split(/\n+/).map(l => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);

function runPanel(item, facts) {
  const a = item.activities;
  if (!a) return h('p', { class: 'muted' }, 'That activity is not there any more.');
  // A line that asks the players something is set apart from what the coach looks for.
  const list = (label, text, cls) => text && h('div', { class: cls || 'runpart' }, h('div', { class: 'label' }, label),
    h('ul', {}, glance(text).map(l => h('li', { class: /^ask\b|\?["”]?$/i.test(l) ? 'ask' : null }, l))));
  return [h('div', { class: 'headline' }, a.name),
    h('div', { class: 'muted' }, facts),
    a.objective && h('p', { class: 'aim' }, a.objective),
    picture(a),
    list('Setup', a.setup), list('Rules', a.rules), list('Scoring', a.scoring),
    list('Coach it: look for, then ask', a.coaching_points, 'runpart coachit'),
    list('Make it harder', a.progressions), list('Make it easier', a.regressions), list('Equipment', a.equipment)];
}

// Marks what should be happening now. Rows carry their own start and end.
function markNow() {
  const now = minutesNow();
  document.querySelectorAll('.runrow[data-from]').forEach(row =>
    row.classList.toggle('now', now >= Number(row.dataset.from) && now < Number(row.dataset.to)));
}
setInterval(markNow, 30000);

function runList(s, items, times, names) {
  const live = s.session_on === todayIso();
  let at = times.from;
  const slots = items.map(i => {
    const length = minutesFor(i);
    const slot = at !== null && length ? { from: at, to: at + length } : null;
    at = slot ? slot.to : null; // without a length, later times are unknown
    return slot;
  });
  const current = live ? slots.findIndex(x => x && minutesNow() >= x.from && minutesNow() < x.to) : -1;
  if (state.runOpen[s.id] === undefined) state.runOpen[s.id] = items[Math.max(current, 0)]?.id || '';

  const rows = [], panels = [];
  const show = () => items.forEach((i, n) => {
    const on = state.runOpen[s.id] === i.id;
    rows[n].setAttribute('aria-expanded', on);
    panels[n].classList.toggle('on', on);
  });
  const parts = items.map((i, n) => {
    const a = i.activities, slot = slots[n];
    const who = i.owner_id === state.user.id ? 'Yours' : names.get(i.owner_id);
    const length = minutesFor(i) && minutesFor(i) + ' min';
    rows[n] = h('button', { type: 'button', class: 'runrow bk-' + (a?.block || s.block), onclick: () => {
        const closing = state.runOpen[s.id] === i.id && !window.matchMedia('(min-width:1000px)').matches;
        state.runOpen[s.id] = closing ? '' : i.id;
        show();
        if (!closing && rows[n].getBoundingClientRect().top < 0) rows[n].scrollIntoView();
      } },
      h('span', { class: 'num' }, String(n + 1)),
      h('span', { class: 'grow' }, h('strong', {}, a?.name || 'Activity'), h('span', { class: 'muted block' }, [who, length].filter(Boolean).join(' · '))),
      h('span', { class: 'when' }, h('span', { class: 'nowtag' }, 'Now'), slot && h('span', {}, timeAt(slot.from) + ' to ' + timeAt(slot.to))));
    if (live && slot) { rows[n].dataset.from = slot.from; rows[n].dataset.to = slot.to; rows[n].classList.toggle('now', n === current); }
    const facts = [who, slot && timeAt(slot.from) + ' to ' + timeAt(slot.to), length, a && playerText(a), a?.space && a.space + ' field'].filter(Boolean).join(' · ');
    panels[n] = h('div', { class: 'runpanel card bk-' + (a?.block || s.block) }, runPanel(i, facts));
    return [rows[n], panels[n]];
  });
  show();

  const planned = items.reduce((n, i) => n + minutesFor(i), 0);
  const room = times.from !== null && times.to !== null ? times.to - times.from : null;
  const total = h('div', { class: 'runtotal muted' }, planned + (room ? ' of ' + room : '') + ' min planned',
    room > planned ? ' · ' + (room - planned) + ' min open' : '');
  const box = h('div', { class: 'run' }, parts, total);
  box.style.setProperty('--rows', items.length + 1);
  return box;
}
