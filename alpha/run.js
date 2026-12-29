'use strict';
// Running a practice on the grass: the whole session at a glance, one activity open at a time.

const minutesNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const minutesAt = t => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null;
const timeAt = m => new Date(2000, 0, 1, 0, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]\.?M\.?$/i, '');

// When this practice starts and ends, from the team's schedule. Either can be unknown.
async function practiceTimes(s, items) {
  const rule = sessionRule(s, await q(db.from('schedule_rules').select('*').eq('season_id', s.season_id)));
  const from = minutesAt(rule?.start_time);
  const total = items.reduce((n, i) => n + minutesFor(i), 0);
  const to = minutesAt(rule?.end_time) ?? (from !== null && total ? from + total : null);
  return { from, to };
}

const practiceEnded = (s, times) => s.session_on < todayIso() || (s.session_on === todayIso() && times.to !== null && minutesNow() >= times.to);

// A block of text as short lines you can read at a glance. One sentence, one line.
// One sentence per line, but "1. Light Jog" stays one line: a number at the start of a line is not a sentence.
const glance = text => text.replace(/(?<!(?:^|\n)\s*\d{1,2})([.?!])\s+(?=[A-Z0-9"“])/g, '$1\n').split(/\n+/).map(l => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);

// Coaching points are lines of "cue. Ask: question?". Shown as the cue, with its question under it.
// asked: a question already showing under the diagram, not repeated here.
function coachIt(text, label, asked) {
  // Coaching points, numbered, each with its guided question under it in gray. A "Note:" line sits apart at the end.
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const notes = lines.filter(l => /^note:/i.test(l)).map(l => l.replace(/^note:\s*/i, ''));
  const pairs = lines.filter(l => !/^note:/i.test(l)).map(l => {
    const at = l.search(/\bAsk:\s*/i);
    return at < 0 ? [l, null] : [l.slice(0, at).trim(), l.slice(at).replace(/^Ask:\s*/i, '').trim()];
  });
  return h('div', { class: 'coachit points' }, label && h('div', { class: 'label' }, label),
    pairs.map(([cue, ask], n) => h('div', { class: 'cue' }, h('span', { class: 'n' }, String(n + 1)), h('span', {}, cue),
      ask && ask !== asked && h('span', { class: 'ask' }, ask))),
    notes.map(t => h('p', { class: 'coach-note' }, t)));
}

function runPanel(item, facts) {
  const a = item.activities;
  if (!a) return h('p', { class: 'muted' }, 'That activity is not there any more.');
  // A line that asks the players something is set apart from what the coach looks for.
  const list = (label, text, cls) => text && h('div', { class: cls || 'runpart' }, h('div', { class: 'label' }, label),
    h('ul', {}, glance(text).map(l => h('li', { class: /^\d{1,2}\.\s/.test(l) ? 'numbered' : /^ask\b|\?["”]?$/i.test(l) ? 'ask' : null }, l))));
  // Facts read as one plain line; chips are kept for equipment, the things to grab. Goals are in the equipment.
  const chips = facts.filter(Boolean);
  // The huddle is only its questions, big enough to read off the phone mid-circle. A chalk talk, only its points.
  if (a.kind === 'huddle' || a.kind === 'talk') {
    const talk = a.kind === 'talk';
    chips.splice(0, chips.length, ...facts.filter(f => f && !/players|field$/.test(f)));
    const qs = item.questions?.length ? item.questions : !talk && item.sessionAsk ? [item.sessionAsk] : [];
    return [h('div', { class: 'headline' }, a.name),
      chips.length > 0 && h('div', { class: 'chips facts' }, chips.map(c => h('span', { class: 'fact' }, c))),
      a.objective && h('p', { class: 'aim' }, a.objective),
      qs.length ? h('div', { class: 'coachit huddle' }, h('div', { class: 'label' }, talk ? 'Points to cover' : 'Ask them'),
        h('ol', {}, qs.map(x => h('li', {}, x))))
        : h('p', { class: 'muted' }, talk ? 'No points yet. Add them in Session Builder.' : 'No questions yet. Add them in Session Builder.'), creditLine(a)];
  }
  // The card follows the field: set it up first (gear, picture, setup), then how it runs (rules, scoring, coaching),
  // then easier and harder once it's been going a few minutes. Set it up starts open; the others open on a tap.
  state.runClosed ||= new Set();
  const stage = (key, title, hint, openFirst, ...kids) => {
    const k = 'stage-' + key + '-' + item.id;
    const open = openFirst ? !state.runClosed.has(k) : state.open.has(k);
    // One section open at a time: opening one closes the others in this card, and brings the opened one to the top.
    const remember = (key2, first, isOpen) => {
      if (first) { if (isOpen) state.runClosed.delete(key2); else state.runClosed.add(key2); }
      else if (isOpen) state.open.add(key2); else state.open.delete(key2);
    };
    return h('details', { class: 'run-stage', open, 'data-key': k, 'data-first': openFirst ? '1' : '', ontoggle: e => {
      const d = e.target;
      remember(k, openFirst, d.open);
      if (!d.open) return;
      d.parentElement.querySelectorAll(':scope > details.run-stage[open]').forEach(o => {
        if (o === d) return;
        o.open = false; remember(o.dataset.key, o.dataset.first === '1', false);
      });
      // The section that starts open fires this too, as the card is drawn. Only a coach's own tap may move the page.
      if (!d.dataset.tapped) return;
      delete d.dataset.tapped;
      // Show the section being opened: bring its header near the top when it's off screen or low on it.
      requestAnimationFrame(() => { const top = d.getBoundingClientRect().top; if (top < 60 || top > innerHeight * 0.5) window.scrollBy({ top: top - 70 }); });
    } }, h('summary', { onclick: e => { const d = e.currentTarget.parentElement; if (d.open) delete d.dataset.tapped; else d.dataset.tapped = '1'; } }, h('span', { class: 'stage-title' }, title), hint && h('span', { class: 'stage-hint' }, hint)), kids);
  };
  const second = !!(a.coaching_points_2 && item.sessionBlock && item.sessionBlock === a.block2);
  const points = ((second ? a.coaching_points_2 : a.coaching_points) || '').split(/\n+/).filter(l => l.trim() && !/^note:/i.test(l.trim())).length;
  const hasScoring = !!a.scoring && !/^\s*none\.?\s*$/i.test(a.scoring);
  const runHint = [a.rules && 'Rules', hasScoring && 'Scoring'].filter(Boolean).join(' · ');
  const adjustHint = [a.regressions || /easier:/i.test(a.progressions || '') ? 'Easier' : null, a.progressions && !/^\s*easier:[^\n]*$/i.test(a.progressions) ? 'Harder' : null].filter(Boolean).join(' · ');
  // The diagram card has the name in its header, and the first question under the picture.
  const lead = second ? a.coaching_points_2 : a.coaching_points;
  const asked = a.diagram ? firstAsk(lead) : '';
  return [h('div', { class: 'headline', hidden: !!a.diagram }, a.name),
    chips.length > 0 && h('p', { class: 'fact-line' }, chips.join(' · ')),
    item.note && h('div', { class: 'act-note run' }, h('div', { class: 'label' }, 'Today'), item.note),
    // The diagram and its words sit above the sections, so they stay in view whichever one is open.
    diagramCard(a, !String(item.id).startsWith('lib-'), lead),
    a.objective && h('p', { class: 'aim' }, a.objective),
    stage('setup', 'Set it up', null, true, gearPart(a.equipment), list('Setup', a.setup)),
    (a.rules || hasScoring) && stage('run', 'How it runs', runHint, false,
      rulesPart(a, list), list('Scoring', hasScoring ? a.scoring : null, 'runpart scoring')),
    // Coaching is for while it runs: its own section. In a practice of the activity's second block, its points for that block lead; the main block's follow, folded.
    points > 0 && stage('coach', second ? 'Coaching points for ' + blockShort(a.block2) : 'Coaching points', String(points), false,
      ...(second ? [coachIt(a.coaching_points_2, '', asked),
        a.coaching_points && fold('cp1-' + item.id, { class: 'coachit-more' }, 'Its ' + blockShort(a.block) + ' points', coachIt(a.coaching_points))]
        : [coachIt(a.coaching_points, '', asked)]), jobList(a)),
    (a.progressions || a.regressions) && stage('adjust', 'Adjust it', adjustHint || 'Easier or harder', false, adjustPart(a)), creditLine(a)];
}

// Easier and harder, side by side. Some activities keep both in one field as "Easier: ..." and "Harder: ..." lines.
function adjustPart(a) {
  const lines = [...glance(a.progressions || '').map(l => ['up', l]), ...glance(a.regressions || '').map(l => ['down', l])]
    .map(([way, l]) => /^easier:\s*/i.test(l) ? ['down', l.replace(/^easier:\s*/i, '')] : /^harder:\s*/i.test(l) ? ['up', l.replace(/^harder:\s*/i, '')] : [way, l]);
  const side = (way, label) => {
    const these = lines.filter(([w]) => w === way).map(([, l]) => l);
    return these.length > 0 && h('div', { class: 'adjust-side adjust-' + way }, h('div', { class: 'adjust-label' }, label), h('ul', {}, these.map(l => h('li', {}, l))));
  };
  return lines.length > 0 && h('div', { class: 'runpart adjust' }, h('div', { class: 'label' }, 'Adjust it'),
    h('div', { class: 'adjust-grid' }, side('down', '↓ Easier'), side('up', '↑ Harder')));
}

const gearPart = text => {
  const bits = (text || '').split(/[·\n]+/).map(t => t.trim().replace(/\.$/, '')).filter(t => t && !/^none$/i.test(t));
  return bits.length > 0 && h('div', { class: 'runpart gear' }, h('div', { class: 'label' }, 'Equipment'),
    h('div', { class: 'chips' }, bits.map(t => h('span', { class: 'fact' }, t))));
};

// Everything to pack for the practice. Balls, cones and pinnies are folded into one line each, since every
// activity names them its own way; goals come from the activity facts (the most needed at any one time); the rest as written.
function packList(items) {
  const bits = items.flatMap(i => (i.activities?.equipment || '').split(/[·\n]+/)).map(t => t.trim().replace(/\.$/, '')).filter(t => t && !/^none$/i.test(t));
  const has = re => bits.some(t => re.test(t));
  const colors = Math.max(0, ...bits.filter(t => /pinnie|bib/i.test(t)).map(t => Number((t.match(/(\d)\s*colou?rs?/i) || [])[1] || 0)));
  const common = [
    has(/\bballs?\b/i) && (has(/ball per player|per player/i) ? 'A ball per player' : 'Balls'),
    has(/cone/i) && 'Cones' + (has(/tall cone/i) ? ', some tall' : ''),
    has(/pinnie|bib/i) && 'Pinnies' + (colors ? ', ' + colors + ' colors' : '')];
  const seen = new Map();
  for (const t of bits) if (!/\bballs?\b|cone|pinnie|bib|goal|keeper|water/i.test(t) && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  // Stations run at once, so their goals add up; one after another, the biggest need counts.
  const most = key => Math.max(0, ...segmentsOf(items).map(u => (u.stations || [u.item]).reduce((n, i) => n + (i.activities?.[key] || 0), 0)));
  const full = most('full_goals'), small = most('small_goals');
  return { things: [...common.filter(Boolean), ...seen.values()], goals: [full && full + (full === 1 ? ' full-size goal' : ' full-size goals'),
    small && small + (small === 1 ? ' small goal' : ' small goals'), items.some(i => i.activities?.keeper) && 'Keeper gloves'].filter(Boolean) };
}

function packCard(s, items) {
  const { things, goals } = packList(items);
  if (!things.length && !goals.length) return null;
  return h('div', { class: 'card pack' }, h('div', { class: 'label' }, 'Equipment for this practice'),
    h('div', { class: 'chips' }, [...goals, ...things].map(t => h('span', { class: 'fact' }, t))));
}

// Long rules fold away at the field so setup, picture and cues come first. A list of named moves
// ("1. Light Jog: easy jog to get moving") becomes a tap list: the names to scan, each opening to its line.
function rulesPart(a, list) {
  if (!a.rules) return null;
  const lines = a.rules.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const header = l => /^[^:]{2,40}:$/.test(l);
  const moves = lines.filter(l => /^\d{1,2}[.)]\s/.test(l));
  if (moves.length > 5 && lines.every(l => header(l) || /^\d{1,2}[.)]\s/.test(l))) return h('div', { class: 'runpart run-moves' },
    h('div', { class: 'label' }, 'Rules · ' + moves.length + ' moves'),
    lines.map((l, n) => {
      if (header(l)) return h('div', { class: 'move-head' }, l.slice(0, -1));
      const body = l.replace(/^\d{1,2}[.)]\s*/, ''), at = body.indexOf(': ');
      const name = (at < 0 ? body : body.slice(0, at)).replace(/\.$/, ''), how = at < 0 ? null : body.slice(at + 2);
      return how ? fold('run-move-' + a.id + '-' + n, { class: 'move' }, name, h('div', { class: 'move-how' }, how))
        : h('div', { class: 'move plain' }, name);
    }));
  // Rules sit inside How it runs, which already opens on a tap: no second fold, however many there are.
  return list('Rules', a.rules);
}

// Marks what should be happening now. Rows carry their own start and end.
function markNow() {
  const now = minutesNow();
  document.querySelectorAll('.runrow[data-from]').forEach(row =>
    row.classList.toggle('now', now >= Number(row.dataset.from) && now < Number(row.dataset.to)));
}
setInterval(markNow, 30000);

// Field map for a station segment, drawn from the plan: a box per station, numbered, with its activity
// and coach, and arrows for the way the groups move. It's where things go in the plan, not a measured setup.
const svgNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs, ...kids) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return el;
}
// Cell positions in rotation order, so the groups go round the field clockwise.
const MAP_SPOTS = {
  2: [[0, 0], [1, 0]],
  3: [[0, 0], [1, 0], [0.5, 1]],
  4: [[0, 0], [1, 0], [1, 1], [0, 1]],
  5: [[0, 0], [1, 0], [2, 0], [1.5, 1], [0.5, 1]],
  6: [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1]]
};
function stationMap(u, names) {
  const n = u.stations.length;
  const spots = MAP_SPOTS[n] || u.stations.map((_, i) => [i % 3, Math.floor(i / 3)]);
  const cols = Math.max(...spots.map(p => p[0])) + 1, rows = Math.max(...spots.map(p => p[1])) + 1;
  const W = 320, cw = (W - 32) / cols, ch = 104, H = rows * ch + 32;
  const cut = (t, len) => t.length > len ? t.slice(0, len - 1) + '…' : t;
  const centers = spots.map(([c, r]) => [16 + c * cw + cw / 2, 16 + r * ch + ch / 2]);
  const boxes = u.stations.map((i, st) => {
    const [x, y] = centers[st];
    const big = i.activities?.space === 'half' || i.activities?.space === 'full';
    const bw = cw * (big ? 0.86 : 0.72), bh = ch * (big ? 0.82 : 0.7);
    const coach = i.owner_id === state.user.id ? 'You' : names.get(i.owner_id) || '';
    return sv('g', { class: 'bk-' + (i.activities?.block || 'flex') },
      sv('rect', { class: 'st-box', x: x - bw / 2, y: y - bh / 2, width: bw, height: bh, rx: 8 }),
      sv('text', { class: 'st-num', x, y: y - 8, 'text-anchor': 'middle' }, String(st + 1)),
      sv('text', { class: 'st-name', x, y: y + 10, 'text-anchor': 'middle' }, cut(i.activities?.name || 'Activity', Math.floor(bw / 6.2))),
      coach && sv('text', { class: 'st-coach', x, y: y + 24, 'text-anchor': 'middle' }, cut(coach, Math.floor(bw / 5.6))));
  });
  // One arrow from each station to the next; the last one back to the first.
  const arrows = n > 1 && centers.map(([x1, y1], st) => {
    const [x2, y2] = centers[(st + 1) % n];
    if (n === 2 && st === 1) return null; // two stations: one double-headed arrow is enough
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const gapX = cw * 0.38, gapY = ch * 0.37;
    const trim = Math.min(Math.abs(ux) > 1e-6 ? gapX / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? gapY / Math.abs(uy) : Infinity) + 4;
    return sv('line', { class: 'st-arrow', x1: x1 + ux * trim, y1: y1 + uy * trim, x2: x2 - ux * trim, y2: y2 - uy * trim,
      'marker-end': 'url(#st-head)', 'marker-start': n === 2 ? 'url(#st-head-back)' : null });
  });
  return sv('svg', { class: 'station-map', viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': 'Station layout: ' + u.stations.map((i, st) => (st + 1) + ' ' + (i.activities?.name || 'Activity')).join(', ') + '. Groups move clockwise from one station to the next.' },
    sv('defs', {},
      sv('marker', { id: 'st-head', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, sv('path', { class: 'st-head', d: 'M0,0 L10,5 L0,10 z' })),
      sv('marker', { id: 'st-head-back', viewBox: '0 0 10 10', refX: 2, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, sv('path', { class: 'st-head', d: 'M10,0 L0,5 L10,10 z' }))),
    sv('rect', { class: 'st-field', x: 4, y: 4, width: W - 8, height: H - 8, rx: 6 }),
    arrows || [], boxes);
}

// A station segment on the grass: when each rotation starts, where each group goes, then each station.
function stationsPanel(u, slot, names, facts) {
  const n = u.stations.length, per = minutesFor(u.stations[0]);
  const group = g => 'Group ' + String.fromCharCode(65 + g);
  // Group A starts at station 1, B at 2, and each rotation moves every group on one station.
  const rotations = Array.from({ length: n }, (_, r) => h('li', {},
    h('strong', {}, 'Rotation ' + (r + 1) + (slot && per ? ' · ' + timeAt(slot.from + r * per) : '')), h('br'),
    u.stations.map((_, st) => 'Station ' + (st + 1) + ': ' + group((st - r + n) % n)).join(' · ')));
  return [h('div', { class: 'headline' }, 'Stations'),
    h('div', { class: 'muted' }, facts),
    stationMap(u, names),
    h('div', { class: 'label' }, 'Rotations'), h('ol', { class: 'rotations' }, rotations),
    u.stations.map((i, st) => h('div', { class: 'station' },
      h('div', { class: 'station-tag' }, 'Station ' + (st + 1) + (names.get(i.owner_id) ? ' · ' + (i.owner_id === state.user.id ? 'Yours' : names.get(i.owner_id)) : '')),
      runPanel({ ...i, sessionBlock: state.runBlock }, [per && per + ' min', i.activities && playerText(i.activities)])))];
}

function runList(s, items, times, names, edit) {
  const live = s.session_on === todayIso();
  const units = segmentsOf(items);
  const key = u => u.stations ? 'st-' + u.stations[0].id : u.item.id;
  let at = times.from;
  const slots = units.map(u => {
    const length = segmentMinutes(u);
    const slot = at !== null && length ? { from: at, to: at + length } : null;
    at = slot ? slot.to : null; // without a length, later times are unknown
    return slot;
  });
  const current = live ? slots.findIndex(x => x && minutesNow() >= x.from && minutesNow() < x.to) : -1;
  if (state.runOpen[s.id] === undefined) state.runOpen[s.id] = units[Math.max(current, 0)] ? key(units[Math.max(current, 0)]) : '';

  if (window.matchMedia('(max-width:700px)').matches) tried('run'); // the checklist asks for the phone

  const rows = [], panels = [];
  const show = () => units.forEach((u, n) => {
    const on = state.runOpen[s.id] === key(u);
    rows[n].setAttribute('aria-expanded', on);
    panels[n].classList.toggle('on', on);
  });
  const parts = units.map((u, n) => {
    const slot = slots[n];
    const first = u.stations ? u.stations[0] : u.item, a = first.activities;
    const whoOf = i => i.owner_id === state.user.id ? 'Yours' : names.get(i.owner_id);
    const who = u.stations ? [...new Set(u.stations.map(whoOf).filter(Boolean))].join(', ') : whoOf(u.item);
    const length = segmentMinutes(u) && (u.stations ? u.stations.length + ' stations · ' + minutesFor(first) + ' min each' : segmentMinutes(u) + ' min');
    rows[n] = h('button', { type: 'button', class: 'runrow bk-' + (a?.block || s.block), onclick: () => {
        const closing = state.runOpen[s.id] === key(u) && !window.matchMedia('(min-width:1000px)').matches;
        state.runOpen[s.id] = closing ? '' : key(u);
        show();
        if (!closing && rows[n].getBoundingClientRect().top < 0) rows[n].scrollIntoView();
      } },
      h('span', { class: 'num' }, String(n + 1)),
      h('span', { class: 'grow' }, h('strong', {}, u.stations ? 'Stations: ' + u.stations.map(i => i.activities?.name || 'Activity').join(', ') : a?.name || 'Activity'),
        h('span', { class: 'muted block' }, [who, length].filter(Boolean).join(' · '))),
      h('span', { class: 'when' }, h('span', { class: 'nowtag' }, 'Now'), slot && h('span', {}, timeAt(slot.from) + ' to ' + timeAt(slot.to))));
    if (live && slot) { rows[n].dataset.from = slot.from; rows[n].dataset.to = slot.to; rows[n].classList.toggle('now', n === current); }
    const when = slot && timeAt(slot.from) + ' to ' + timeAt(slot.to);
    state.runBlock = s.block;
    panels[n] = h('div', { class: 'runpanel card bk-' + (a?.block || s.block) }, u.stations
      ? stationsPanel(u, slot, names, [when, length].filter(Boolean).join(' · '))
      : runPanel({ ...u.item, sessionAsk: s.ask, sessionBlock: s.block }, [who, when, length, a && playerText(a), a?.space && a.space + ' field']));
    return [rows[n], panels[n]];
  });
  show();

  const planned = items.reduce((n, i) => n + minutesFor(i), 0);
  const room = times.from !== null && times.to !== null ? times.to - times.from : null;
  const total = h('div', { class: 'runtotal muted' }, planned + (room ? ' of ' + room : '') + ' min planned',
    room > planned ? ' · ' + (room - planned) + ' min open' : '', edit ? [' · ', edit] : null);
  const box = h('div', { class: 'run' }, parts, total);
  box.style.setProperty('--rows', units.length + 1);
  return box;
}
