// Fieldwork diagram builder. The page only edits plain data; diagram-engine.js draws it.
import { render, layout, check, FIELDS, STYLE } from './diagram-engine.js';
import { EXAMPLES } from './examples.js';
import * as facts from './facts.js';
import { toPng } from './picture.js';

const $ = id => document.getElementById(id), copy = v => JSON.parse(JSON.stringify(v));
const uid = () => Math.random().toString(36).slice(2, 8), r1 = v => Math.round(v * 10) / 10;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// Inside Fieldwork (drawings.js opens this page in a frame) the app keeps the drawing: this page only hands it over after every change.
const inApp = parent !== window && new URLSearchParams(location.search).has('app');
const tell = m => parent.postMessage({ fw: 'draw', ...m }, location.origin);

// ---------- saving: this device first, on every change, then the account
const KEY = 'fw-diagrams', store = {
  read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  write(all) { try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; } },
};
let docs = inApp ? {} : store.read(), db = null, dbState = 'waiting', pending = new Set(), busy = false, timer = 0, localOK = true;
const wait = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);

function status() {
  if (inApp) return;
  const s = $('status');
  const [mark, text] = !localOK && dbState !== 'on' ? ['!', 'Not saved'] : dbState === 'on' ? (pending.size ? ['…', 'Saving'] : ['✓', 'Saved']) : ['✓', dbState === 'waiting' ? 'Saved here' : 'Saved on this device'];
  s.replaceChildren(mark + ' ', el('span', { textContent: text })); s.title = text;
}
function save(doc) {
  if (inApp) { doc.updated = Date.now(); docs[doc.id] = doc; return tell({ type: 'change', doc: copy(doc) }); }
  doc.updated = Date.now(); docs[doc.id] = doc; localOK = store.write(docs);
  pending.add(doc.id); status(); clearTimeout(timer); timer = setTimeout(sync, 700);
}
async function sync() {
  if (!db || busy || !pending.size) return;
  busy = true; clearTimeout(timer);
  const id = [...pending][0], sent = docs[id].updated;
  try {
    await wait(db.doc('diagrams/' + id).set({ json: JSON.stringify(docs[id]), updated: sent, name: docs[id].name }), 15000);
    if (docs[id].updated === sent) pending.delete(id);
    dbState = 'on'; busy = false; status(); if (pending.size) timer = setTimeout(sync, 50);
  } catch { dbState = 'off'; busy = false; status(); timer = setTimeout(sync, 8000); }
}
async function connect() {
  try { db = window.claude?.use ? await window.claude.use('db') : null; } catch { db = null; }
  if (!db) { dbState = 'off'; status(); return; }
  try {
    db.collection('diagrams').onSnapshot(snap => {
      if (snap.metadata?.fromCache) return;
      const seen = new Set();
      for (const s of snap.docs) {
        let d; try { d = JSON.parse(s.data().json); } catch { continue; }
        if (!d?.id || !Array.isArray(d.stages)) continue;
        seen.add(d.id);
        const mine = docs[d.id];
        if (!mine || d.updated > mine.updated) {            // newer copy from another device wins
          docs[d.id] = d; pending.delete(d.id);
          if (doc?.id === d.id && !drag) { doc = docs[d.id]; si = Math.min(si, doc.stages.length - 1); sel = null; undo = []; redo = []; stagesUI(); draw(); }
        } else if (mine.updated > d.updated) pending.add(d.id);
      }
      for (const id in docs) if (!seen.has(id)) pending.add(id);
      localOK = store.write(docs); dbState = 'on'; status(); if (!$('home').hidden) home(); sync();
    }, () => { dbState = 'off'; status(); });
  } catch { dbState = 'off'; status(); }
}
addEventListener('online', sync); addEventListener('pagehide', sync);
document.addEventListener('visibilitychange', () => { if (document.hidden) sync(); });

// Earlier versions: a copy when a diagram is opened and every 10 minutes of work. The last 12 are kept.
const vkey = id => 'fw-versions-' + id;
const versions = id => { try { return JSON.parse(localStorage.getItem(vkey(id))) || []; } catch { return []; } };
let lastVersion = 0;
function keepVersion() {
  const v = versions(doc.id), json = JSON.stringify(doc.stages);
  lastVersion = Date.now();
  if (v[0]?.json === json) return;
  const list = [{ at: doc.updated || Date.now(), json }, ...v].slice(0, 12);
  try { localStorage.setItem(vkey(doc.id), JSON.stringify(list)); } catch {}
  if (db) db.doc('versions/' + doc.id).set({ json: JSON.stringify(list) }).catch(() => {});
}

// ---------- state
let doc = null, si = 0, tool = 'select', sel = null, undo = [], redo = [], drag = null, view = { s: 1, x: 0, y: 0 }, pen = false;
// si -1 is Setup: the first drawing with the movement taken out. It is worked out each time, never stored, so it can't go stale.
const D = () => si < 0 ? { ...doc.stages[0].d, lines: [] } : doc.stages[si].d, L = () => layout(D().view);
const PEOPLE = ['us', 'them', 'neutral', 'coach', 'server'], LINES = ['pass', 'run', 'dribble', 'shot'];
const NAMES = { select: 'Select', erase: 'Erase', us: 'Us', them: 'Them', neutral: 'Neutral', keeper: 'Keeper', coach: 'Coach', ball: 'Ball', pass: 'Pass', run: 'Run', dribble: 'Dribble', shot: 'Shot', cone: 'Cone', minigoal: 'Small goal', goal: 'Goal', zone: 'Zone', pole: 'Pole', dummy: 'Mannequin' };
const arrow = (c, dash, d = 'M4 25L23 9') => `<path d="${d}" stroke="${c}" stroke-width="2.5" fill="none"${dash ? ' stroke-dasharray="5 3.5"' : ''}/><path d="M28 5l-4 9-5-6z" fill="${c}"/>`;
const S = STYLE, ICON = {
  select: `<path d="M9 5l14 11-7 1 4 8-3 1.500-4-8-4 5z" fill="${S.line}"/>`, erase: `<path d="M12 26L5 19 18 6l9 9-11 11z" fill="#fff" stroke="${S.line}" stroke-width="2" stroke-linejoin="round"/><path d="M11 13l9 9" stroke="${S.line}" stroke-width="2"/>`,
  us: `<path d="M16 5l11 20H5z" fill="${S.us}"/>`, them: `<circle cx="16" cy="16" r="10.500" fill="${S.them}"/>`, neutral: `<path d="M16 5l11 20H5z" fill="${S.neutral}" stroke="${S.line}" stroke-width="1.300"/>`,
  keeper: `<path d="M16 3l13 23H3z" fill="${S.us}"/><text x="16" y="22.500" font-size="8.500" font-weight="800" fill="#fff" text-anchor="middle">GK</text>`,
  coach: `<rect x="6" y="6" width="20" height="20" rx="5" fill="${S.line}"/><text x="16" y="20.500" font-size="13" font-weight="800" fill="#fff" text-anchor="middle">C</text>`,
  ball: `<circle cx="16" cy="16" r="7" fill="#fff" stroke="${S.line}" stroke-width="2.200"/>`,
  pass: arrow(S.line), run: arrow(S.line, 1), dribble: arrow(S.line, 0, 'M4 25c0-6 5-1 6-5s4-1 5-5 4-1 7-5'), shot: arrow(S.shot),
  cone: `<ellipse cx="16" cy="21" rx="12" ry="3" fill="${S.cone}"/><path d="M7 21l5.500-9h7l5.500 9z" fill="${S.cone}"/><ellipse cx="16" cy="12" rx="3.500" ry="1.200" fill="${S.coneHole}"/>`,
  minigoal: `<path d="M8 13h16v8H8zM13.300 13v8M18.700 13v8M8 17h16" fill="#fff" stroke="${S.net}" stroke-width="1.200"/><path d="M7 21.500h18" stroke="${S.line}" stroke-width="3" stroke-linecap="round"/>`,
  goal: `<path d="M4 8h24v14H4zM10 8v14M16 8v14M22 8v14M4 15h24" fill="#fff" stroke="${S.net}" stroke-width="1.200"/><path d="M4 8v14M28 8v14" stroke="${S.line}" stroke-width="2"/><path d="M3 23h26" stroke="${S.line}" stroke-width="3.500" stroke-linecap="round"/>`,
  zone: `<rect x="5" y="8" width="22" height="16" fill="${S.area}" stroke="${S.line}" stroke-width="1.600" stroke-dasharray="4 3"/>`,
  pole: `<path d="M16 5v19" stroke="${S.line}" stroke-width="3" stroke-linecap="round"/><ellipse cx="16" cy="25" rx="6" ry="2" fill="${S.line}"/>`,
  dummy: `<circle cx="16" cy="8" r="3.500" fill="#8992A1"/><path d="M9 13h14l-3 11h-8zM12 26h8" fill="#8992A1" stroke="#8992A1" stroke-width="2"/>`,
};
const icon = k => `<svg viewBox="0 0 32 32" aria-hidden="true">${ICON[k]}</svg>`;

for (const group of [['select', 'erase'], ['us', 'them', 'neutral', 'keeper', 'coach', 'ball'], ['pass', 'run', 'dribble', 'shot'], ['cone', 'minigoal', 'goal', 'zone', 'pole', 'dummy']]) {
  $('tools').append(el('div', { className: 'g' }, ...group.map(k => { const b = el('button', { id: 'tool-' + k, onclick: () => pick(k) }); b.innerHTML = icon(k) + `<span>${NAMES[k]}</span>`; return b; })));
}
$('tools').append(el('button', { id: 'flip', textContent: '⇄ Switch side', onclick: () => { const on = $('edit').classList.toggle('right'); try { localStorage.setItem('fw-side', on ? 'right' : ''); } catch {} } }));
try { if (localStorage.getItem('fw-side')) $('edit').classList.add('right'); } catch {}
function pick(k) {
  tool = k; if (k !== 'select') { sel = null; }
  for (const n in NAMES) $('tool-' + n).setAttribute('aria-pressed', n === k);
  draw();
}

// ---------- history
const commit = before => { if (JSON.stringify(doc.stages) === before) return; undo.push(before); if (undo.length > 100) undo.shift(); redo = []; if (Date.now() - lastVersion > 6e5) keepVersion(); save(doc); stagesUI(); draw(); };
const change = fn => { const b = JSON.stringify(doc.stages); fn(); commit(b); };
function step(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(doc.stages)); doc.stages = JSON.parse(from.pop()); si = Math.min(si, doc.stages.length - 1); sel = null; save(doc); stagesUI(); draw();
}
$('undo').onclick = () => step(undo, redo); $('redo').onclick = () => step(redo, undo);

// ---------- drawing the screen
let box = { w: 1, h: 1, left: 0, top: 0 }, scale = 1, vb = [0, 0, 1, 1];
const inner = (d, id) => render(d, STYLE, id).replace(/^<svg[^>]*>|<\/svg>$/g, '');
function camera() {
  const l = L(), r = $('stage').getBoundingClientRect(); if (!r.width || !r.height) return; box = r; // out of sight (closing): it draws again as soon as it has a size
  scale = Math.min(r.width / l.w, r.height / l.h) * 0.98 * view.s;
  const w = r.width / scale, h = r.height / scale;
  const cx = w >= l.w ? l.w / 2 : Math.max(w / 2, Math.min(l.w - w / 2, l.w / 2 + view.x)), cy = h >= l.h ? l.h / 2 : Math.max(h / 2, Math.min(l.h - h / 2, l.h / 2 + view.y));
  view.x = cx - l.w / 2; view.y = cy - l.h / 2; vb = [cx - w / 2, cy - h / 2, w, h];
}
let queued = 0;
const draw = () => { if (!queued) queued = requestAnimationFrame(paint); };
function paint() {
  queued = 0; if (!doc) return;
  camera(); const l = L();
  $('canvas').setAttribute('viewBox', vb.map(v => v.toFixed(2)).join(' '));
  $('art').innerHTML = inner(D(), 'main'); $('art').setAttribute('font-family', 'Inter,sans-serif');
  $('over').innerHTML = overlay();
  $('pct').textContent = Math.round(view.s * 100) + '%';
  $('field').textContent = fieldName(D().view) + ' ▾'; $('field').setAttribute('aria-label', 'Change the field. Now ' + fieldName(D().view));
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
  $('map').hidden = view.s <= 1.02;
  if (view.s > 1.02) {
    if (!drag || drag.kind !== 'pan') $('mapart').innerHTML = render(D(), STYLE, 'map');
    const i = $('map').lastElementChild.style, p = (v, t) => Math.max(0, Math.min(100, v / t * 100));
    i.left = p(vb[0], l.w) + '%'; i.top = p(vb[1], l.h) + '%'; i.width = p(vb[2], l.w) + '%'; i.height = p(vb[3], l.h) + '%';
  }
  bar();
}
const U = (x, y) => { const l = L(); return [l.ox + x * l.k, l.oy + y * l.k]; };
const endOf = p => Array.isArray(p) ? p : (i => i ? [i.x, i.y] : [0, 0])(D().items.find(i => i.id === p));
const midOf = l => { const a = endOf(l.from), b = endOf(l.to), c = l.bend || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [(a[0] + 2 * c[0] + b[0]) / 4, (a[1] + 2 * c[1] + b[1]) / 4]; };
function overlay() {
  const px = 1 / scale, dot = p => { const [x, y] = U(...p); return `<circle cx="${x}" cy="${y}" r="${8 * px}" fill="#fff" stroke="#1759AD" stroke-width="${2.5 * px}"/>`; };
  let o = '';
  if (drag?.kind === 'line' && drag.ink.length > 1) o += `<polyline points="${drag.ink.map(p => U(...p).join(',')).join(' ')}" fill="none" stroke="#1759AD" stroke-opacity=".45" stroke-width="${5 * px}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (drag?.kind === 'lasso' && drag.ink.length > 1) o += `<polygon points="${drag.ink.map(p => U(...p).join(',')).join(' ')}" fill="#1759AD" fill-opacity=".1" stroke="#1759AD" stroke-width="${2.5 * px}" stroke-dasharray="${7 * px} ${5 * px}" stroke-linejoin="round"/>`;
  for (const [a, b] of drag?.guides || []) { const [x1, y1] = U(...a), [x2, y2] = U(...b); o += `<path class="guide" d="M${x1},${y1} L${x2},${y2}" stroke="#B0127B" stroke-width="${1.5 * px}" stroke-dasharray="${5 * px} ${4 * px}"/>`; }
  if (!sel) return o;
  const t = target(); if (!t) return o;
  if (sel.type === 'many') {
    for (const i of picked()) { const [x, y] = U(i.x, i.y); o += `<circle cx="${x}" cy="${y}" r="${Math.max(L().player * .72, 16 * px)}" fill="#1759AD" fill-opacity=".12" stroke="#1759AD" stroke-width="${2.5 * px}"/>`; }
    for (const n of sel.zones) { const z = D().zones[n], [x, y] = U(z.x, z.y), k = L().k; o += `<rect x="${x}" y="${y}" width="${z.w * k}" height="${z.h * k}" fill="none" stroke="#1759AD" stroke-width="${2.5 * px}"/>`; }
  }
  if (sel.type === 'item') { const [x, y] = U(t.x, t.y); o += `<circle cx="${x}" cy="${y}" r="${Math.max(L().player * .78, 20 * px)}" fill="none" stroke="#1759AD" stroke-width="${2.5 * px}"/>`; }
  if (sel.type === 'line') o += dot(endOf(t.from)) + dot(midOf(t)) + dot(endOf(t.to));
  if (sel.type === 'zone') { const [x, y] = U(t.x, t.y), k = L().k; o += `<rect x="${x}" y="${y}" width="${t.w * k}" height="${t.h * k}" fill="none" stroke="#1759AD" stroke-width="${2.5 * px}"/>` + dot([t.x, t.y]) + dot([t.x + t.w, t.y + t.h]); }
  return o;
}
const target = () => sel && (sel.type === 'many' ? { t: 'many' } : (sel.type === 'item' ? D().items : sel.type === 'line' ? D().lines : D().zones)[sel.i]);
const picked = () => sel.items.map(n => D().items[n]);
const bounds = () => { const P = [...picked().map(i => [i.x, i.y]), ...sel.zones.flatMap(n => { const z = D().zones[n]; return [[z.x, z.y], [z.x + z.w, z.y + z.h]]; })], X = P.map(p => p[0]), Y = P.map(p => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };

const starts = i => facts.starts(doc, i), labelOf = i => facts.labelOf(doc, i), needs = () => facts.needs(doc);
function stagesUI() {
  if (si < 0 && !doc.setup) si = 0;
  const all = [...(doc.setup ? [-1] : []), ...doc.stages.keys()];
  $('stages').replaceChildren(...all.map(i => {
    const b = el('button', { className: 'st', onclick: () => { si = i; sel = null; $('toast').hidden = true; view = { s: 1, x: 0, y: 0 }; stagesUI(); draw(); } }), d = i < 0 ? { ...doc.stages[0].d, lines: [] } : doc.stages[i].d;
    b.setAttribute('aria-pressed', i === si); b.innerHTML = render(d, STYLE, 'st' + (i + 1)); b.append(labelOf(i)); return b;
  }));
  $('tools').inert = si < 0; $('note').hidden = si >= 0; if (si < 0) $('note').textContent = counts();
  $('needs').replaceChildren(el('b', { textContent: 'Equipment: ' }), needs() || 'none drawn yet');
  const notes = si < 0 ? [] : check(D()); $('check').textContent = notes.length ? 'Check: ' + notes.join('. ') : '';
}
function counts() {
  const d = D(), c = (t, n) => { const k = d.items.filter(i => i.t === t).length; return k ? `${k} ${n}` : ''; };
  return [fieldName(d.view), c('us', 'blue'), c('them', 'red'), c('neutral', 'yellow'), needs().replaceAll(', ', ' · ')].filter(Boolean).join(' · ');
}

// Next phase: play the drawing forward in the order it was drawn, then clear the lines.
function playOn(d) {
  d = copy(d); d.items.forEach(i => { i.id ||= uid(); });
  const l = layout(d.view), size = l.player / l.k, near = Math.max(2.5, size * .8), by = id => d.items.find(i => i.id === id), folk = d.items.filter(i => PEOPLE.includes(i.t));
  const spot = i => [i.x, i.y], close = (p, list, max) => list.map(i => [dist(p, spot(i)), i]).filter(([q]) => q <= max).sort((a, b) => a[0] - b[0])[0]?.[1];
  const has = new Map(d.items.filter(i => i.t === 'ball').map(b => [b, close(spot(b), folk, size)?.id || null]));      // who has each ball
  for (const n of d.lines) {
    const whoTo = Array.isArray(n.to) ? null : by(n.to), start = Array.isArray(n.from) ? n.from : spot(by(n.from));
    const who = Array.isArray(n.from) ? (n.t === 'run' || n.t === 'dribble' ? by(n.by) : null) || close(start, folk, near) || by(n.by) : by(n.from);
    if (n.t === 'run' || n.t === 'dribble') {
      if (!who) continue;
      let p = n.to; if (whoTo) { const t = spot(whoTo), q = dist(t, start) || 1; p = t.map((v, j) => v - (v - start[j]) / q * size * 1.15); }
      const was = spot(who); p = p.map((v, j) => {                       // a slide along a grid line stays on the line, even with the arrow drawn beside it
        const end = d.view.kind === 'grid' ? [d.view.width, d.view.length][j] : null;
        for (const e of [0, end]) if (end && Math.abs(was[j] - e) < .3 && Math.abs(v - e) < size) return e;
        return v;
      });
      [who.x, who.y] = p.map(r1);
    } else {
      const balls = [...has.keys()];
      let b = balls.find(x => who && has.get(x) === who.id) || close(start, balls.filter(x => !has.get(x)), near) || (balls.length === 1 && !(who && ['coach', 'server'].includes(who.t)) ? balls[0] : null);
      if (!b) { b = { t: 'ball', id: uid(), x: 0, y: 0 }; d.items.push(b); }
      has.set(b, whoTo ? whoTo.id : null); if (!whoTo) [b.x, b.y] = n.to.map(r1);
      if (n.t === 'shot') b.shot = true;
    }
  }
  for (let k = 0; k < 4; k++) folk.forEach((a, i) => folk.slice(i + 1).forEach(b => {                                  // nobody on top of anybody
    const q = dist(spot(a), spot(b)); if (q < size) { const dx = q ? (b.x - a.x) / q : 1, dy = q ? (b.y - a.y) / q : 0; b.x = r1(b.x + dx * (size - q + .1)); b.y = r1(b.y + dy * (size - q + .1)); }
  }));
  for (const [b, id] of has) { const h = by(id) || (b.shot ? null : close(spot(b), folk, near)); if (h) { const l2 = size; b.x = r1(h.x + l2 * (h.t === 'them' ? .52 : .58)); b.y = r1(h.y + l2 * .32); } delete b.shot; }
  d.lines = []; return d;
}

// ---------- the bar under the field for whatever is selected
let barKey = '';
function bar() {
  const t = target(), b = $('bar'), key = t && !drag ? JSON.stringify([sel, t.t, t.label, t.t === 'us' && t.label && !!facts.jobOf(doc, t.label), t.num, !!t.bend, t.fill, sel.type === 'many' && bounds()]) : '';
  if (key === barKey) return; barKey = key; b.hidden = !key; if (!key) return;
  const at = sel.type === 'many' ? bounds().slice(2) : sel.type === 'item' ? [t.x, t.y] : sel.type === 'line' ? midOf(t) : [t.x, t.y + t.h];
  b.classList.toggle('up', (U(...at)[1] - vb[1]) / vb[3] > 0.6);   // never on top of what you picked
  const btn = (text, fn, on, cls = '') => { const x = el('button', { textContent: text, className: cls, onclick: fn }); if (on !== undefined) x.setAttribute('aria-pressed', !!on); return x; };
  const rows = [], last = [];
  if (sel.type === 'many') {
    rows.push(el('div', { textContent: sel.items.length + sel.zones.length + ' picked. Drag any of them to move them all.', className: 'hint' }));
    if (sel.items.length > 1) last.push(btn('Line up', () => change(() => tidyRow(false))));
    if (sel.items.length > 2) last.push(btn('Space evenly', () => change(() => tidyRow(true))));
    last.push(btn('Copy', () => change(copyMany)));
  }
  if (sel.type === 'item') {
    if (['us', 'them', 'neutral'].includes(t.t)) {
      rows.push(el('div', {}, ...['None', ...Array.from({ length: 11 }, (_, i) => String(i + 1)), 'GK'].map(n => btn(n, () => change(() => { if (n === 'None') delete t.label; else t.label = n; }), (t.label || 'None') === n))));
      if (t.t === 'us' && t.label) rows.push(el('div', {}, btn((facts.jobOf(doc, t.label) ? '✓ ' : '') + `What does ${facts.theOne(t.label)} do?`, () => job(t.label), undefined, 'job')));
      last.push(...['us', 'them', 'neutral'].filter(x => x !== t.t).map(x => btn('Make ' + NAMES[x].toLowerCase(), () => change(() => { t.t = x; }))));
    }
    if (t.t === 'coach' || t.t === 'server') last.push(btn(t.t === 'coach' ? 'Make server' : 'Make coach', () => change(() => { t.t = t.t === 'coach' ? 'server' : 'coach'; })));
    if (t.t === 'ball' || t.t === 'balls') last.push(btn(t.t === 'ball' ? 'Ball pile' : 'One ball', () => change(() => { t.t = t.t === 'ball' ? 'balls' : 'ball'; })));
    if (t.t === 'goal' || t.t === 'minigoal') last.push(btn('Turn', () => change(() => { t.rot = ((t.rot ?? (t.t === 'goal' ? 0 : 180)) + 90) % 360; })));
    last.push(btn('Copy', () => change(() => { D().items.push({ ...copy(t), id: uid(), x: r1(t.x + 3), y: r1(t.y + 2) }); sel = { type: 'item', i: D().items.length - 1 }; })));
  }
  if (sel.type === 'line') {
    rows.push(el('div', {}, ...LINES.map(x => btn(NAMES[x], () => change(() => { t.t = x; }), t.t === x))));
    if (t.bend) last.push(btn('Straighten', () => change(() => { delete t.bend; })));
    last.push(btn(t.num ? 'Remove number' : 'Add number', () => change(() => { if (t.num) delete t.num; else t.num = 1 + Math.max(0, ...D().lines.map(l => l.num || 0)); })));
  }
  if (sel.type === 'zone') rows.push(el('div', {}, ...[['area', 'Light'], ['dark', 'Green'], ['neutral', 'Yellow']].map(([v, n]) => btn(n, () => change(() => { t.fill = v; }), t.fill === v))));
  last.push(btn('Delete', () => { change(() => remove(sel)); }, undefined, 'del'));
  rows.push(el('div', {}, ...last)); b.replaceChildren(...rows);
}
function remove(h) {
  const d = D();
  if (h.type === 'many') { const its = h.items.map(n => d.items[n]), ls = h.lines.map(n => d.lines[n]), zs = h.zones.map(n => d.zones[n]); d.lines = d.lines.filter(l => !ls.includes(l)); d.zones = d.zones.filter(z => !zs.includes(z)); its.forEach(i => { sel = null; remove({ type: 'item', i: d.items.indexOf(i) }); }); sel = null; return; }
  if (h.type === 'item') { const [it] = d.items.splice(h.i, 1); if (it.id) d.lines = d.lines.filter(l => l.from !== it.id && l.to !== it.id && l.by !== it.id); }
  else (h.type === 'line' ? d.lines : d.zones).splice(h.i, 1);
  sel = null;
}

// ---------- several at once
const holders = list => D().items.filter(b => b.t === 'ball' && !list.includes(b)).map(b => [b, list.find(i => PEOPLE.includes(i.t) && dist([b.x, b.y], [i.x, i.y]) * L().k < L().player * .95)]).filter(([, i]) => i);
function tidyRow(even) {                                                // a line of players or cones, straight or evenly spaced, along whichever way it already runs
  const list = picked().filter(i => i.t !== 'ball'), [x0, y0, x1, y1] = bounds(), a = x1 - x0 >= y1 - y0 ? 'x' : 'y', o = a === 'x' ? 'y' : 'x', balls = holders(list).map(([b, i]) => [b, i, b.x - i.x, b.y - i.y]);
  if (even) { list.sort((m, n) => m[a] - n[a]); const from = list[0][a], gap = (list.at(-1)[a] - from) / (list.length - 1); list.forEach((i, n) => { i[a] = r1(from + gap * n); }); }
  else { const mid = r1(list.reduce((n, i) => n + i[o], 0) / list.length); list.forEach(i => { i[o] = mid; }); }
  balls.forEach(([b, i, dx, dy]) => { b.x = r1(i.x + dx); b.y = r1(i.y + dy); });
}
function copyMany() {
  const d = D(), ids = {}, by = [3, 2], n0 = d.items.length, z0 = d.zones.length, l0 = d.lines.length, mine = p => Array.isArray(p) || ids[p];
  picked().forEach(i => { i.id ||= uid(); ids[i.id] = uid(); });
  const its = picked().map(i => ({ ...copy(i), id: ids[i.id], x: r1(i.x + by[0]), y: r1(i.y + by[1]) })), zs = sel.zones.map(n => { const z = copy(d.zones[n]); z.x = r1(z.x + by[0]); z.y = r1(z.y + by[1]); return z; });
  const ls = d.lines.filter((l, n) => mine(l.from) && mine(l.to) && (sel.lines.includes(n) || ids[l.by] || ids[l.from] || ids[l.to])).map(l => { const c = { ...copy(l), ...shift(l, ...by) }; for (const k of ['from', 'to', 'by']) if (ids[c[k]]) c[k] = ids[c[k]]; return c; });
  d.items.push(...its); d.zones.push(...zs); d.lines.push(...ls);
  sel = { type: 'many', items: its.map((_, i) => n0 + i), zones: zs.map((_, i) => z0 + i), lines: ls.map((_, i) => l0 + i).filter(i => Array.isArray(d.lines[i].from) && Array.isArray(d.lines[i].to)) };
}
function circle(ink) {                                                  // what a loop goes round. A quick diagonal drag counts as a box.
  const X = ink.map(p => p[0]), Y = ink.map(p => p[1]), b = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  if (Math.max(b[2] - b[0], b[3] - b[1]) * L().k * scale < 12) return null;
  const area = Math.abs(ink.reduce((n, p, i) => { const q = ink[(i + 1) % ink.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, loop = area > .25 * (b[2] - b[0]) * (b[3] - b[1]);
  const inside = ([x, y]) => { if (!loop) return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]; let on = false; ink.forEach((p, i) => { const q = ink[(i + 1) % ink.length]; if (p[1] > y !== q[1] > y && x < (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0]) on = !on; }); return on; };
  const d = D(), nums = (list, f) => list.map((v, i) => f(v) ? i : -1).filter(i => i >= 0);
  const m = { type: 'many', items: nums(d.items, i => inside([i.x, i.y])), zones: nums(d.zones, z => z.mark && [[z.x, z.y], [z.x + z.w, z.y + z.h]].every(inside)), lines: nums(d.lines, l => Array.isArray(l.from) && Array.isArray(l.to) && inside(l.from) && inside(l.to)) };
  if (!m.items.length && !m.zones.length) return m.lines.length ? { type: 'line', i: m.lines[0] } : null;
  return m.items.length === 1 && !m.zones.length ? { type: 'item', i: m.items[0] } : m;
}
function grabMany(base, p) {
  const d = D(), its = picked(), ids = new Set(its.map(i => i.id).filter(Boolean)), rides = holders(its).map(([b]) => b);
  const loose = d.lines.filter((l, n) => sel.lines.includes(n) || ids.has(l.by) || [l.from, l.to].every(q => !Array.isArray(q) && ids.has(q)));
  const lead = its.filter(i => i.t !== 'ball').sort((a, b) => dist(p, [a.x, a.y]) - dist(p, [b.x, b.y]))[0] || its[0] || d.zones[sel.zones[0]];
  drag = { ...base, kind: 'many', lead, o: copy(lead), box: bounds(), skip: new Set([...its, ...rides]), move: [...its, ...rides, ...sel.zones.map(n => d.zones[n])].map(i => [i, copy(i)]), lines: loose.map(l => [l, copy(l)]) };
}
// Line up with something already on the field: same height or same distance across, with a guide to show it.
function align(p, skip, t) {
  const guides = [], out = [...p]; if (['ball', 'balls', 'goal'].includes(t)) return [p, guides];
  const near = 7 / scale / L().k, others = D().items.filter(i => !skip.has(i) && !['ball', 'balls'].includes(i.t));
  for (const j of [0, 1]) {
    const best = others.map(i => [i.x, i.y]).map(q => [Math.abs(q[j] - p[j]), Math.abs(q[1 - j] - p[1 - j]), q]).filter(q => q[0] <= near).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
    if (best) { out[j] = best[2][j]; guides.push([j, best[2]]); }
  }
  return [out, guides.map(([, q]) => [out, q])];
}

// ---------- finding things under a finger or the Pencil
const yards = e => { const l = L(); return [((e.clientX - box.left) / scale + vb[0] - l.ox) / l.k, ((e.clientY - box.top) / scale + vb[1] - l.oy) / l.k]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const reach = touch => (touch ? 24 : 14) / scale / L().k;
function person(p, extra = 0) {
  let best = null, bd = L().player * 0.75 / L().k + extra;
  D().items.forEach((i, n) => { if (PEOPLE.includes(i.t)) { const q = dist(p, [i.x, i.y]); if (q < bd) { bd = q; best = n; } } });
  return best === null ? null : D().items[best];
}
function hit(p, touch) {
  const d = D(), pad = reach(touch); let best = null, bd = 1e9;
  d.items.forEach((i, n) => {
    const l = L(), half = i.t === 'goal' ? FIELDS[d.view.format || '11v11'].goal / 2 : l.player * (i.t === 'ball' ? .22 : .55) / l.k;
    const q = dist(p, [i.x, i.y]) - half; if (q < pad * .6 && q < bd) { bd = q; best = { type: 'item', i: n }; }
  });
  if (best) return best;
  d.lines.forEach((l, n) => {
    const a = endOf(l.from), b = endOf(l.to), c = l.bend || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (let i = 0; i <= 30; i++) { const t = i / 30, u = 1 - t, q = dist(p, [0, 1].map(j => u * u * a[j] + 2 * u * t * c[j] + t * t * b[j])); if (q < pad && q < bd) { bd = q; best = { type: 'line', i: n }; } }
  });
  if (best) return best;
  for (let n = d.zones.length - 1; n >= 0; n--) { const z = d.zones[n]; if (z.mark && p[0] > z.x && p[0] < z.x + z.w && p[1] > z.y && p[1] < z.y + z.h) return { type: 'zone', i: n }; }
  return null;
}
// Players, cones and goals settle onto the edge of a grid, and goals onto the goal line.
function snap(p, t) {
  const v = D().view, l = L(), near = 9 / scale / l.k; let [x, y] = p;
  const W = v.width, H = v.kind === 'grid' ? v.length : l.depth;
  if (v.kind === 'grid' && t !== 'ball' || t === 'goal' || t === 'minigoal' || t === 'cone') { for (const e of [0, W]) if (Math.abs(x - e) < near) x = e; for (const e of v.kind === 'grid' || v.full ? [0, H] : [v.flip ? H : 0]) if (Math.abs(y - e) < near) y = e; }
  if (t === 'goal' && Math.abs(x - W / 2) < near * 1.5) x = W / 2;
  const mx = l.ox / l.k, my = 30 / l.k;
  return [Math.max(-mx, Math.min(W + mx, x)), Math.max(-my, Math.min(H + my, y))].map(r1);
}

// ---------- a rough sketch becomes a clean line
function tidy(ink) {
  const d = D(), a = person(ink[0], reach(true) * .35), bRaw = person(ink[ink.length - 1], reach(true) * .35), b = bRaw && bRaw !== a ? bRaw : null;
  for (const i of [a, b]) if (i && !i.id) i.id = uid();
  const from = a ? a.id : ink[0].map(r1), to = b ? b.id : ink[ink.length - 1].map(r1), A = a ? [a.x, a.y] : ink[0], B = b ? [b.x, b.y] : ink[ink.length - 1];
  const chord = dist(A, B), len = [0]; for (let i = 1; i < ink.length; i++) len.push(len[i - 1] + dist(ink[i], ink[i - 1]));
  if (len[len.length - 1] < Math.max(1, L().player * .7 / L().k)) return null;
  let off = 0, w = 0; const c = [0, 0];
  ink.forEach((p, i) => {
    const t = len[i] / len[len.length - 1], u = 1 - t, k = 2 * u * t;
    off = Math.max(off, Math.abs((B[0] - A[0]) * (A[1] - p[1]) - (A[0] - p[0]) * (B[1] - A[1])) / (chord || 1));
    w += k * k; for (const j of [0, 1]) c[j] += k * (p[j] - u * u * A[j] - t * t * B[j]);
  });
  const l = { t: tool, from, to };
  if (off > chord * .09 && w) l.bend = c.map(v => r1(v / w));
  return l;
}

// ---------- pointers. Pencil and mouse use the tool. Once the Pencil has been used, fingers only move the field.
const touches = new Map(), stage = $('stage'), cv = $('canvas');
const say = (t, ms = 2600) => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { $('toast').hidden = true; }, ms); };
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); document.activeElement?.blur?.(); box = stage.getBoundingClientRect();
  try { cv.setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType === 'pen' && !pen) { pen = true; say('Pencil draws. Fingers move and zoom the field.', 3500); }
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (drag && drag.pointer === 'pen') return;                       // a resting palm
    if (touches.size === 2) { cancel(); const [a, b] = [...touches.values()]; drag = { kind: 'pinch', d: dist(a, b), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s: view.s, x: view.x, y: view.y }; return; }
    if (touches.size > 2) return;
  } else if (drag) cancel();
  if (e.button > 0) return;
  if (si < 0 && !(e.pointerType === 'touch')) say('Setup follows your first drawing. Change it there.');
  const p = yards(e), touch = e.pointerType === 'touch', before = JSON.stringify(doc.stages), base = { pointer: e.pointerType, id: e.pointerId, start: p, at: [e.clientX, e.clientY], before };
  const pan = () => { drag = { ...base, kind: 'pan', x: view.x, y: view.y, moved: false, tap: hit(p, touch) }; };
  if (si < 0 || touch && pen || e.pointerType === 'mouse' && e.altKey) { pan(); if (si < 0) drag.tap = null; return; }
  if (LINES.includes(tool)) { drag = { ...base, kind: 'line', ink: [p] }; sel = null; return draw(); }
  if (tool === 'zone') { const q = snap(p, 'cone'); D().zones.push({ x: q[0], y: q[1], w: 0, h: 0, fill: D().view.kind === 'grid' ? 'dark' : 'area', mark: true }); drag = { ...base, kind: 'zone', q, z: D().zones.at(-1) }; return; }
  if (tool === 'erase') { drag = { ...base, kind: 'erase' }; rub(p, touch); return; }
  if (tool === 'select') {
    if (sel?.type === 'many') { const [x0, y0, x1, y1] = bounds(), m = L().player * .6 / L().k; if (p[0] > x0 - m && p[0] < x1 + m && p[1] > y0 - m && p[1] < y1 + m) { grabMany(base, p); return draw(); } }
    const t = target(), near = reach(touch) * .9;
    if (t && sel.type === 'line') for (const [part, q] of [['from', endOf(t.from)], ['to', endOf(t.to)], ['bend', midOf(t)]]) if (dist(p, q) < near) { drag = { ...base, kind: 'handle', part, l: t }; return draw(); }
    if (t && sel.type === 'zone') for (const [part, q] of [['a', [t.x, t.y]], ['b', [t.x + t.w, t.y + t.h]]]) if (dist(p, q) < near) { drag = { ...base, kind: 'zone', z: t, q: part === 'a' ? [t.x + t.w, t.y + t.h] : [t.x, t.y] }; return draw(); }
    sel = hit(p, touch); if (!sel) { if (touch && view.s > 1.02) return pan(); drag = { ...base, kind: 'lasso', ink: [p] }; return draw(); }
    grab(base, p); return draw();
  }
  // placing: pressing on a player already there picks it up instead, except when adding a ball
  const h = tool === 'ball' ? null : hit(p, false);
  if (h?.type === 'item' && (PEOPLE.includes(D().items[h.i].t) || D().items[h.i].t === tool)) { sel = h; grab(base, p); return draw(); }
  const t = tool === 'keeper' ? (p[1] < (L().h - L().oy) / L().k / 2 ? 'them' : 'us') : tool, it = { t, id: uid() };
  if (tool === 'keeper') it.label = 'GK';
  if (tool === 'minigoal' || tool === 'goal') { const H = D().view.length || L().depth; it.rot = p[1] < H / 2 ? 0 : 180; }
  let q = align(snap(p, t), new Set(), t)[0].map(r1); if (tool === 'ball') { const who = person(p, .5); if (who) q = feet(who); }
  it.x = q[0]; it.y = q[1]; D().items.push(it); sel = { type: 'item', i: D().items.length - 1 }; grab(base, p); drag.placing = true; draw();
});
const feet = i => { const l = L(), u = l.player / l.k; return [r1(i.x + u * (i.t === 'them' ? .52 : .58)), r1(i.y + u * .32)]; };
function grab(base, p) {
  const t = target(), d = D(); drag = { ...base, kind: 'move', o: copy(t), t, with: [] };
  if (sel.type === 'item' && PEOPLE.includes(t.t)) {                 // his ball and his loose lines go with him
    d.items.forEach(b => { if (b.t === 'ball' && dist([b.x, b.y], [t.x, t.y]) * L().k < L().player * .95) drag.with.push([b, copy(b)]); });
    d.lines.forEach(l => { if (t.id && l.by === t.id) drag.with.push([l, copy(l)]); });
  }
}
const shift = (o, dx, dy) => { const m = p => Array.isArray(p) ? [r1(p[0] + dx), r1(p[1] + dy)] : p; return { from: m(o.from), to: m(o.to), ...(o.bend ? { bend: m(o.bend) } : {}) }; };
function rub(p, touch) { const h = hit(p, touch); if (h) { remove(h); draw(); } }
cv.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (!drag) return;
  if (drag.kind === 'pinch') {
    const [a, b] = [...touches.values()]; if (!b) return;
    const l = L(), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], fit = Math.min(box.width / l.w, box.height / l.h) * .98, s = clampZoom(drag.s * dist(a, b) / drag.d), o0 = fit * drag.s, o1 = fit * s;
    const mid = [box.left + box.width / 2, box.top + box.height / 2];
    view = { s, x: drag.x + (drag.m[0] - mid[0]) / o0 - (m[0] - mid[0]) / o1, y: drag.y + (drag.m[1] - mid[1]) / o0 - (m[1] - mid[1]) / o1 }; return draw();
  }
  if (e.pointerId !== drag.id) return;
  const p = yards(e), dx = p[0] - drag.start[0], dy = p[1] - drag.start[1], far = Math.hypot(e.clientX - drag.at[0], e.clientY - drag.at[1]);
  if (drag.kind === 'pan') { if (far > 6) drag.moved = true; if (drag.moved) { view.x = drag.x - (e.clientX - drag.at[0]) / scale; view.y = drag.y - (e.clientY - drag.at[1]) / scale; draw(); } return; }
  if (drag.kind === 'line' || drag.kind === 'lasso') { for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const y = yards(q); if (dist(y, drag.ink.at(-1)) > 1.5 / scale / L().k) drag.ink.push(y); } return draw(); }
  if (drag.kind === 'erase') return rub(p, e.pointerType === 'touch');
  if (drag.kind === 'zone') { const c = snap(p, 'cone'), z = drag.z; z.x = Math.min(c[0], drag.q[0]); z.y = Math.min(c[1], drag.q[1]); z.w = r1(Math.abs(c[0] - drag.q[0])); z.h = r1(Math.abs(c[1] - drag.q[1])); return draw(); }
  if (drag.kind === 'handle') {
    const l = drag.l;
    if (drag.part === 'bend') { const a = endOf(l.from), b = endOf(l.to); l.bend = [0, 1].map(j => r1(2 * p[j] - (a[j] + b[j]) / 2)); }
    else { const other = l[drag.part === 'from' ? 'to' : 'from'], w = person(p); if (w && !w.id) w.id = uid(); l[drag.part] = w && w.id !== other ? w.id : p.map(r1); delete l.by; }
    return draw();
  }
  if (drag.kind === 'many') {
    if (!drag.moved && far < 5) return; drag.moved = true;
    const o = drag.o, v = D().view, l = L(), H = v.kind === 'grid' ? v.length : l.depth, m = l.ox / l.k, b = drag.box;
    const [q, g] = o.t ? align([o.x + dx, o.y + dy], drag.skip, o.t) : [[o.x + dx, o.y + dy], []];
    const mx = Math.max(-m - b[0], Math.min(v.width + m - b[2], q[0] - o.x)), my = Math.max(-m - b[1], Math.min(H + m - b[3], q[1] - o.y));
    drag.guides = Math.abs(mx - q[0] + o.x) + Math.abs(my - q[1] + o.y) < .01 ? g : [];
    for (const [i, was] of drag.move) { i.x = r1(was.x + mx); i.y = r1(was.y + my); }
    for (const [i, was] of drag.lines) Object.assign(i, shift(was, mx, my));
    return draw();
  }
  if (drag.kind === 'move') {
    if (!drag.moved && far < 5) return; drag.moved = true;
    const t = drag.t, o = drag.o;
    if (sel.type === 'line') Object.assign(t, shift(o, dx, dy));
    else if (sel.type === 'zone') { t.x = r1(o.x + dx); t.y = r1(o.y + dy); }
    else {
      let q = snap([o.x + dx, o.y + dy], t.t), g; [q, g] = align(q, new Set([t, ...drag.with.map(w => w[0])]), t.t); drag.guides = g; if (t.t === 'ball') { const who = person(p); if (who) q = feet(who); }
      [t.x, t.y] = q; for (const [w, was] of drag.with) { if (w.t === 'ball') { w.x = r1(was.x + q[0] - o.x); w.y = r1(was.y + q[1] - o.y); } else Object.assign(w, shift(was, q[0] - o.x, q[1] - o.y)); }
    }
    draw();
  }
});
function finish(e) {
  touches.delete(e.pointerId); if (!drag) return;
  if (drag.kind === 'pinch') { if (touches.size < 2) drag = null; return draw(); }
  if (e.pointerId !== drag.id) return;
  const g = drag; drag = null;
  if (g.kind === 'pan') { if (!g.moved) { sel = g.tap; if (sel && tool !== 'select') pick2(); } return draw(); }
  if (g.kind === 'line') { const l = tidy(g.ink); if (l) D().lines.push(l); else say('Press and drag to draw a ' + NAMES[tool].toLowerCase() + '.'); }
  if (g.kind === 'zone' && (g.z.w < 1 || g.z.h < 1)) { doc.stages = JSON.parse(g.before); sel = null; say('Press and drag to draw a zone.'); }
  if (g.kind === 'handle' && g.part === 'bend') { const l = g.l, a = endOf(l.from), b = endOf(l.to), m = midOf(l); if (dist(m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) < dist(a, b) * .03) delete l.bend; }
  if (g.kind === 'lasso') sel = circle(g.ink);
  if (g.kind === 'many' && !g.moved) sel = hit(g.start, g.pointer === 'touch');
  if (g.placing) sel = null;
  commit(g.before); draw();
}
const pick2 = () => { const s = sel; pick('select'); sel = s; };
function cancel() { if (!drag) return; if (drag.before && drag.kind !== 'pan') { doc.stages = JSON.parse(drag.before); sel = null; } drag = null; draw(); }
cv.addEventListener('pointerup', finish);
cv.addEventListener('pointercancel', e => { touches.delete(e.pointerId); if (drag && (drag.id === e.pointerId || drag.kind === 'pinch')) cancel(); });
for (const t of ['touchstart', 'touchmove']) stage.addEventListener(t, e => { if (e.target.closest('#canvas')) e.preventDefault(); }, { passive: false });
for (const t of ['gesturestart', 'gesturechange', 'contextmenu']) document.addEventListener(t, e => { if (!e.target.closest?.('input')) e.preventDefault(); });

const clampZoom = s => Math.max(1, Math.min(6, s));
const zoomTo = s => { view.s = clampZoom(s); draw(); };
$('zin').onclick = () => zoomTo(view.s * 1.4); $('zout').onclick = () => zoomTo(view.s / 1.4); $('fit').onclick = () => { view = { s: 1, x: 0, y: 0 }; draw(); };
stage.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoomTo(view.s * Math.exp(-e.deltaY / 150)); else { view.x += e.deltaX / scale; view.y += e.deltaY / scale; draw(); } }, { passive: false });
new ResizeObserver(draw).observe(stage);
document.addEventListener('keydown', e => {
  if (!$('show').hidden) { if (e.key === 'ArrowRight') turn(1); else if (e.key === 'ArrowLeft') turn(-1); else if (e.key === 'Escape') leave(); return; }
  if (!doc || e.target.closest('input,dialog')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); }
  else if ((e.key === 'Backspace' || e.key === 'Delete') && sel) { e.preventDefault(); change(() => remove(sel)); }
  else if (e.key === 'Escape') { sel = null; draw(); }
});

// ---------- new diagram and field setup
const set = { kind: 'grid', format: '9v9', part: 'half', end: 'top' };
let setupFor = 'new', newName = '';
const seg = (id, key, opts) => $(id).replaceChildren(...opts.map(([v, t]) => { const b = el('button', { textContent: t, onclick: () => { set[key] = v; setupUI(); } }); b.setAttribute('aria-pressed', set[key] === v); return b; }));
function setupUI() {
  seg('kind', 'kind', [['grid', 'Grid or square'], ['field', 'Field with lines']]); seg('format', 'format', [['7v7', '7v7'], ['9v9', '9v9'], ['11v11', '11v11']]);
  seg('part', 'part', [['end', 'Goal end'], ['half', 'Half field'], ['full', 'Full field']]); seg('goalend', 'end', [['top', 'We attack it'], ['bottom', 'We defend it']]);
  $('gridopts').hidden = set.kind !== 'grid'; $('fieldopts').hidden = set.kind !== 'field'; $('flipopts').hidden = set.part === 'full';
}
const num = id => Math.max(4, Math.min(120, Math.round(+$(id).value) || 15));
document.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => { const [id, v] = b.dataset.s.split(','); $(id).value = Math.max(4, Math.min(120, num(id) + +v)); }; });
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
function makeView() {
  if (set.kind === 'grid') return { kind: 'grid', width: num('gw'), length: num('gl') };
  const F = FIELDS[set.format], v = { kind: 'field', format: set.format, width: F.width };
  if (set.part === 'full') v.full = true; else { v.depth = set.part === 'half' ? Math.ceil(F.half + F.circle) : F.box[1] * 2; if (set.end === 'bottom') v.flip = true; }
  return v;
}
function starters(v) {                                                 // corner cones on a grid, the real goal on a field
  if (v.kind === 'grid') return [[0, 0], [v.width, 0], [0, v.length], [v.width, v.length]].map(([x, y]) => ({ t: 'cone', id: uid(), x, y }));
  const D = layout(v).depth, x = v.width / 2, top = { t: 'goal', id: uid(), x, y: 0, rot: 0 }, bottom = { t: 'goal', id: uid(), x, y: D, rot: 180 };
  return v.full ? [top, bottom] : [v.flip ? bottom : top];
}
function openSetup(mode) {
  setupFor = mode; $('setupt').textContent = mode === 'new' ? 'New diagram' : 'Change the field'; $('go').textContent = mode === 'new' ? 'Start' : 'Change';
  if (mode === 'edit') { const v = D().view; set.kind = v.kind; if (v.kind === 'grid') { $('gw').value = v.width; $('gl').value = v.length; } else { set.format = v.format || '11v11'; set.part = v.full ? 'full' : v.depth > FIELDS[set.format].half ? 'half' : 'end'; const who = D().items.filter(i => PEOPLE.includes(i.t)); set.end = v.flip || v.full && who.length && who.reduce((n, i) => n + i.y, 0) / who.length > FIELDS[set.format].half ? 'bottom' : 'top'; } }
  setupUI(); $('setup').showModal(); $('go').focus();
}
$('go').onclick = () => {
  const v = makeView(); $('setup').close();
  try { localStorage.setItem('fw-field', JSON.stringify(v)); } catch {}
  if (setupFor === 'new') return open(add({ name: newName || 'Untitled diagram', stages: [{ name: '', d: { view: v, zones: [], items: starters(v), lines: [] } }] }));
  const H = o => o.kind === 'grid' ? o.length : layout(o).depth; let cut = 0;
  change(() => {                                                       // every stage: keep the players where they are, measured from the goal
    for (const { d } of doc.stages) {
      const old = d.view, grid = old.kind === 'grid', lines = !grid && v.kind === 'field';
      const own = i => i.t === (grid ? 'cone' : 'goal') && [0, H(old)].includes(i.y) && (grid ? [0, old.width] : [old.width / 2]).includes(i.x);
      const dx = (v.width - old.width) / 2, dy = lines && old.flip && (v.flip || v.full) || lines && old.full && v.flip ? H(v) - H(old) : 0, m = 2;
      const out = p => p[0] < -m || p[0] > v.width + m || p[1] < -m || p[1] > H(v) + m;
      const move = p => Array.isArray(p) ? [r1(p[0] + dx), r1(p[1] + dy)] : p, hold = p => Array.isArray(p) ? [Math.max(0, Math.min(p[0], v.width)), Math.max(0, Math.min(p[1], H(v)))] : p;
      d.items = d.items.filter(i => !own(i)); d.view = v;
      d.items.forEach(i => { const q = move([i.x, i.y]); if (out(q)) { cut++; [i.x, i.y] = hold(q); } else [i.x, i.y] = q; });
      d.lines.forEach(l => { l.from = hold(move(l.from)); l.to = hold(move(l.to)); if (l.bend) l.bend = move(l.bend); });
      d.zones.forEach(z => { [z.x, z.y] = move([z.x, z.y]); });
      d.items.unshift(...starters(v));
    }
  }); view = { s: 1, x: 0, y: 0 }; draw();
  say(cut ? `${cut} didn't fit, so I moved ${cut > 1 ? 'them' : 'it'} to the edge. Undo goes back.` : 'Field changed. Undo goes back.');
};
$('field').onclick = () => openSetup('edit');
const fieldName = facts.fieldName;
$('new').onclick = () => openSetup('new');

// A numbered player on our team has a job. Always optional: no answer probably means the activity isn't positional.
function job(label) {
  const f = el('textarea', { id: 'jobtext', rows: 4, maxLength: 600, value: doc.points?.[label] || '', placeholder: 'One coaching point per line' }), l = el('label', { textContent: 'Coaching points for ' + facts.theOne(label) + ' (optional)' }); l.htmlFor = 'jobtext';
  f.oninput = () => { doc.points = { ...doc.points, [label]: f.value }; if (!f.value.trim()) delete doc.points[label]; save(doc); barKey = 'x'; draw(); };
  menu(`What does ${facts.theOne(label)} do?`, l, f); f.focus();
}

// ---------- more menu: field, stage, picture, key, versions
const menu = (title, ...kids) => { $('menut').textContent = title; $('menulist').replaceChildren(...kids); if (!$('menu').open) $('menu').showModal(); };
const item = (t, fn) => el('button', { className: 'plain', textContent: t, onclick: fn });
let downloads = null;
$('more').onclick = () => {
  const shared = [item('Show the Key', key), ...(downloads ? [item('Save as a picture', picture)] : [])];
  if (si < 0) return menu('Setup', ...shared, item('Remove Setup', () => { $('menu').close(); doc.setup = false; si = 0; save(doc); stagesUI(); draw(); say('Setup removed. Add it again from + New stage.'); }));
  const s = doc.stages[si], f = el('input', { value: s.name, placeholder: 'Such as Half pressure', maxLength: 40, id: 'stname' }); f.style.cssText = 'width:100%;height:44px;border:1px solid var(--line);border-radius:10px;padding:0 12px';
  f.oninput = () => { s.name = f.value; save(doc); stagesUI(); };
  const lab = el('label', { textContent: 'Name of this drawing' }); lab.htmlFor = 'stname'; lab.style.fontWeight = '600';
  menu('Options', lab, f, ...shared, item('Earlier versions', older),
    ...[[-1, 'Move earlier'], [1, 'Move later']].filter(([dir]) => reorder(dir, true)).map(([dir, t]) => item(t, () => { $('menu').close(); change(() => reorder(dir)); say('Moved. Undo puts it back.'); })),
    ...(doc.stages.length > 1 ? [item('Delete this drawing', () => { $('menu').close(); change(() => { doc.stages.splice(si, 1); si = Math.max(0, si - 1); sel = null; }); say('Deleted. Undo brings it back.'); })] : []));
};
// A phase moves within its rep. Anything else moves with all its phases.
function reorder(dir, ask) {
  const st = doc.stages, first = i => { while (!starts(i)) i--; return i; }, end = i => { i++; while (i < st.length && !starts(i)) i++; return i; };
  if (!starts(si)) {
    const j = si + dir; if (dir > 0 ? j >= end(first(si)) : starts(j)) return false; if (ask) return true;
    [st[si], st[j]] = [st[j], st[si]]; si = j; return true;
  }
  const a = si, b = end(a); if (dir < 0 ? a === 0 : b >= st.length) return false; if (ask) return true;
  const group = st.splice(a, b - a), to = dir < 0 ? first(a - 1) : end(a); st.splice(to, 0, ...group); si = to; return true;
}
function key() {
  const d = D(), used = [...new Set([...d.items.map(i => i.t === 'balls' ? 'ball' : i.t), ...d.lines.map(l => l.t), ...d.zones.filter(z => z.mark).map(() => 'zone')])];
  const text = { us: 'Blue: us', them: 'Red: opponent', neutral: 'Yellow: neutral', run: 'Run without the ball' }, g = el('div', { className: 'keyrow' });
  g.innerHTML = Object.keys(NAMES).filter(k => used.includes(k)).map(k => `<span>${icon(k)}${text[k] || NAMES[k]}</span>`).join(''); menu('Key', g);
}
async function older() {
  let v = versions(doc.id);
  if (!v.length && db) try { const s = await wait(db.doc('versions/' + doc.id).get(), 5000); if (s.exists) v = JSON.parse(s.data().json); } catch {}
  menu('Earlier versions', ...(v.length ? v.map(o => item(new Date(o.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), () => { $('menu').close(); keepVersion(); change(() => { doc.stages = JSON.parse(o.json); si = 0; sel = null; }); say('Earlier version opened. Undo goes back.'); })) : [el('p', { textContent: 'None yet. A copy is kept each time you open a diagram and every 10 minutes while you work.' })]));
}
async function picture() {
  try {
    const blob = await toPng(D()), slug = (doc.name || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diagram';
    await downloads.save({ filename: slug + (si < 0 ? '-setup' : doc.stages.length > 1 ? '-' + (si + 1) : '') + '.png', data: blob }); $('menu').close();
  } catch { $('menu').close(); say("The picture wasn't saved. The diagram itself is fine."); }
}
$('addstage').onclick = () => {
  const big = (t, sub, fn) => { const b = el('button', { className: 'plain big', onclick: () => { $('menu').close(); fn(); view = { s: 1, x: 0, y: 0 }; draw(); } }, t, el('small', { textContent: sub })); return b; };
  const here = Math.max(0, si), go = i => { si = i; sel = null; };
  menu('New stage',
    ...(doc.setup ? [] : [big('Setup', 'Your first drawing with the arrows taken out, so anyone can set it up. It updates itself.', () => { doc.setup = true; go(-1); save(doc); stagesUI(); })]),
    big('Next phase', 'The same rep, a moment later. Players and the ball move to where your arrows ended.', () => {
      const from = doc.stages[here].d, moved = from.lines.length;
      change(() => { doc.stages.splice(here + 1, 0, { name: '', kind: 'phase', d: playOn(from) }); go(here + 1); });
      say(moved ? 'Moved everyone to where the arrows ended. Drag anyone who is off.' : 'No arrows to follow yet, so everyone is where they were.', 4000);
    }),
    big('Progression', 'The next step of the activity. Copies everything, and you change what is different.', () => {
      let a = here; while (!starts(a)) a--; let z = a + 1; while (z < doc.stages.length && !starts(z)) z++;       // a progression copies every phase of the rep
      change(() => { const c = copy(doc.stages.slice(a, z)); c.forEach((x, i) => { x.name = ''; x.kind = i ? 'phase' : 'step'; }); doc.stages.splice(z, 0, ...c); go(z); });
      say('Copied. Change what is different.');
    }));
};
$('name').onchange = $('name').oninput = () => { doc.name = $('name').value.trim() || 'Untitled diagram'; save(doc); };

// ---------- the list
function add(d) { const n = { ...copy(d), id: uid() + uid(), created: Date.now() }; save(n); return n.id; }
function open(id) {
  doc = docs[id]; si = 0; sel = null; undo = []; redo = []; view = { s: 1, x: 0, y: 0 }; barKey = 'x';
  doc.stages.forEach(s => { s.d.items ||= []; s.d.lines ||= []; s.d.zones ||= []; });
  $('home').hidden = true; $('mine').replaceChildren(); $('examples').replaceChildren(); $('edit').hidden = false; $('name').value = doc.name;
  if (!inApp) try { localStorage.setItem('fw-open', id); } catch {}
  keepVersion(); pick('us'); stagesUI(); status(); draw();
}
$('back').onclick = () => {
  if (inApp) { try { return parent.closeDrawing(); } catch { return tell({ type: 'close' }); } } // straight to the app, or by message if that's refused
  sync(); $('toast').hidden = true; doc = null; $('edit').hidden = true; $('home').hidden = false; try { localStorage.removeItem('fw-open'); } catch {} home(); };
function card(d, i, pre, sub, fn) {
  const b = el('button', { className: 'card', onclick: fn }), p = el('div', { className: 'pic' }); p.innerHTML = render(d.stages[0].d, STYLE, pre + i);
  b.append(p, el('b', { textContent: d.name }), el('small', { textContent: sub })); return b;
}
function rename(d) {
  const f = el('input', { value: d.name, id: 'newname', maxLength: 80 }), lab = el('label', { textContent: 'New name' }); lab.htmlFor = 'newname'; lab.style.fontWeight = '600';
  f.style.cssText = 'width:100%;height:44px;border:1px solid var(--line);border-radius:10px;padding:0 12px';
  const done = () => { d.name = f.value.trim() || d.name; save(d); $('menu').close(); home(); }; f.onkeydown = e => { if (e.key === 'Enter') done(); };
  menu('Rename', lab, f, el('button', { className: 'solid', textContent: 'Save name', onclick: done })); f.focus(); f.select();
}
function home() {
  const mine = Object.values(docs).filter(d => !d.deleted).sort((a, b) => b.updated - a.updated);
  $('none').hidden = !!mine.length;
  $('mine').replaceChildren(...mine.map((d, i) => {
    const w = el('div', { className: 'cardbox' }), n = d.stages.length + (d.setup ? 1 : 0), dots = el('button', { className: 'dots', innerHTML: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>' });
    dots.setAttribute('aria-label', 'Options for ' + d.name);
    const gone = () => { d.deleted = true; save(d); w.replaceChildren(el('p', { textContent: `${d.name} deleted. ` }), el('button', { className: 'plain', textContent: 'Undo', onclick: () => { d.deleted = false; save(d); home(); } })); };
    const then = fn => () => { $('menu').close(); fn(); };
    dots.onclick = () => menu(d.name, item('Present', then(() => present(d, 0))), item('Rename', () => rename(d)), item('Make a copy', then(() => { add({ name: d.name + ' copy', setup: d.setup, points: d.points, stages: d.stages }); home(); })), item('Delete', then(gone)));
    w.append(card(d, i, 'm', `${n > 1 ? n + ' stages · ' : ''}${new Date(d.updated).toLocaleDateString([], { month: 'short', day: 'numeric' })}`, () => open(d.id)), dots); return w;
  }));
  $('examples').replaceChildren(...EXAMPLES.map((d, i) => card(d, i, 'e', 'Opens a copy', () => open(add(d)))));
}

// ---------- presenting: one drawing at a time, nothing else. Marks are for the talk only and are never saved.
let show = null;
function present(d, i) {
  const was = doc, at = si; doc = d;                                     // labels read the open drawing
  const slides = [...(d.setup ? [-1] : []), ...d.stages.keys()].map(n => ({ n, label: labelOf(n), d: n < 0 ? { ...d.stages[0].d, lines: [] } : d.stages[n].d, ink: [] }));
  doc = was; si = at;
  show = { slides, i: Math.max(0, slides.findIndex(s => s.n === i)), name: d.name, pen: false, mark: false, drag: null };
  $('show').hidden = false; $('mark').setAttribute('aria-pressed', 'false'); slide(); $('next').focus({ preventScroll: true });
}
function slide() {
  const s = show.slides[show.i], l = layout(s.d.view), many = show.slides.length;
  $('showart').setAttribute('viewBox', `0 0 ${l.w} ${l.h}`); $('showart').setAttribute('font-family', 'Inter,sans-serif'); $('showart').setAttribute('aria-label', `${show.name}, ${s.label}`);
  $('showdraw').innerHTML = inner(s.d, 'show'); ink();
  $('showname').replaceChildren(many > 1 ? s.label : show.name, el('small', { textContent: many > 1 ? `${show.name} · ${show.i + 1} of ${many}` : '' }));
  $('prev').hidden = $('next').hidden = many < 2; $('prev').disabled = !show.i; $('next').disabled = show.i === many - 1;
}
function ink() {
  const s = show.slides[show.i]; $('wipe').disabled = !s.ink.length;
  $('showink').innerHTML = s.ink.map(({ line, color }) => `<polyline points="${line.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
}
const turn = n => { const to = show.i + n; if (to < 0 || to >= show.slides.length) return; show.i = to; slide(); };
const leave = () => { show = null; $('show').hidden = true; $('showdraw').innerHTML = $('showink').innerHTML = ''; if (doc) draw(); };
$('present-btn').onclick = () => present(doc, si); $('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1); $('leave').onclick = leave;
// Marking colors, none of them used by the drawing itself. Picking one also lets a finger draw.
const INKS = { Pink: '#B0127B', Teal: '#007A87', Purple: '#6A2BC2' }; let inkColor = INKS.Pink;
const pens = () => $('inks').replaceChildren(...Object.entries(INKS).map(([name, c]) => {
  const b = el('button', { onclick: () => { inkColor = c; show.mark = true; $('mark').setAttribute('aria-pressed', true); pens(); $('inks').querySelector('[aria-pressed=true]').focus(); } }), dot = el('i');
  b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', c === inkColor); dot.style.background = c; b.append(dot); return b;
}));
pens();
$('mark').onclick = () => { show.mark = !show.mark; $('mark').setAttribute('aria-pressed', show.mark); };
$('wipe').onclick = () => { show.slides[show.i].ink = []; ink(); };
const spotOn = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform($('showart').getScreenCTM().inverse()); return [q.x, q.y]; };
$('slide').addEventListener('pointerdown', e => {
  e.preventDefault(); if (show.drag) return; try { $('slide').setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType === 'pen') show.pen = true;
  const draws = e.pointerType === 'pen' || show.mark && !(show.pen && e.pointerType === 'touch');      // the Pencil always draws, a finger only after Draw
  show.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, line: draws ? [spotOn(e)] : null };
  if (draws) { show.slides[show.i].ink.push({ line: show.drag.line, color: inkColor }); ink(); }
});
$('slide').addEventListener('pointermove', e => {
  if (show?.drag?.id !== e.pointerId || !show.drag.line) return;
  for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) show.drag.line.push(spotOn(q)); ink();
});
for (const t of ['pointerup', 'pointercancel']) $('slide').addEventListener(t, e => {
  const g = show?.drag; if (g?.id !== e.pointerId) return; show.drag = null;
  if (g.line) { if (g.line.length < 2) { show.slides[show.i].ink.pop(); ink(); } return; }
  const dx = e.clientX - g.x; if (t === 'pointerup' && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - g.y)) turn(dx < 0 ? 1 : -1);
});
for (const t of ['touchstart', 'touchmove']) $('slide').addEventListener(t, e => e.preventDefault(), { passive: false });

$('edit').hidden = true;
if (inApp) {
  document.body.classList.add('inapp'); $('home').hidden = true;
  $('back').setAttribute('aria-label', 'Done'); $('back').lastElementChild.textContent = 'Done';
  $('setup').addEventListener('close', () => { if (!doc) tell({ type: 'close' }); });      // backed out before starting
  addEventListener('message', async e => {
    if (e.source !== parent || e.origin !== location.origin) return;
    const m = e.data || {};
    if (m.type === 'open') {
      $('name').readOnly = !!m.lockName; newName = m.name || '';
      if (m.doc) { docs[m.doc.id] = m.doc; if (m.name) m.doc.name = m.name; open(m.doc.id); }
      else if (m.quick) {                                              // straight to a field: the last one used here, else half a field at the team's size. Nothing is kept until something is drawn.
        let v = null; try { v = JSON.parse(localStorage.getItem('fw-field')); } catch {}
        if (!v?.kind) { set.kind = 'field'; set.part = 'half'; set.format = FIELDS[m.quick] ? m.quick : '11v11'; v = makeView(); }
        const n = { name: 'Untitled diagram', id: uid() + uid(), created: Date.now(), stages: [{ name: '', d: { view: v, zones: [], items: starters(v), lines: [] } }] };
        docs[n.id] = n; open(n.id);
      } else openSetup('new');
    } else if (m.type === 'status') { $('status').replaceChildren(m.mark + ' ', el('span', { textContent: m.text })); $('status').title = m.text; }
    else if (m.type === 'sync') tell({ type: 'synced' });
    else if (m.type === 'pictures') {
      try { const out = []; for (const p of facts.pictures(m.doc)) out.push({ label: p.label, blob: await toPng(p.d) }); tell({ type: 'pictures', out }); }
      catch { tell({ type: 'pictures', out: null }); }
    }
  });
  tell({ type: 'ready' });
} else {
  let was = null; try { was = localStorage.getItem('fw-open'); } catch {}
  if (was && docs[was] && !docs[was].deleted) open(was); else home();
  connect();
  (async () => { try { downloads = window.claude?.use ? await window.claude.use('downloads') : null; } catch {} })();
}
