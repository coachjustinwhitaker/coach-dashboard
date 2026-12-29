'use strict';
// Drawing an activity in the app, and drafts: ideas that aren't in the library yet.
// The drawing tool is its own page (draw/), opened in a frame. It hands over the drawing after every change.
// A draft is saved on this device first, then to the coach's account. Nothing here needs a Save button.

// ---------- drafts
const ideas = { user: null, all: new Map(), loaded: false, busy: false, timer: 0, told: null };
const ideasKey = id => 'fw-drafts-' + id;

function openIdeas() {
  if (ideas.user === state.user.id) return;
  Object.assign(ideas, { user: state.user.id, all: new Map(), loaded: false });
  try { for (const d of JSON.parse(localStorage.getItem(ideasKey(ideas.user)) || '[]')) ideas.all.set(d.id, d); } catch (e) { /* storage can be off */ }
}
function keepIdeas() {
  try { localStorage.setItem(ideasKey(ideas.user), JSON.stringify([...ideas.all.values()])); return true; } catch (e) { return false; }
}
// Newest copy wins. A draft that was saved before and is gone from the account was finished or deleted on another device.
async function loadIdeas() {
  openIdeas();
  try {
    const rows = await q(db.from('activity_drafts').select('*').eq('user_id', ideas.user));
    const there = new Set(rows.map(r => r.id));
    for (const r of rows) {
      const mine = ideas.all.get(r.id), edited = Date.parse(r.edited_at);
      if (!mine || (edited > mine.edited && !mine.gone)) ideas.all.set(r.id, { id: r.id, activity_id: r.activity_id, note: r.note, drawing: r.drawing, fields: r.fields || {}, edited });
    }
    if (!noSignal()) for (const d of [...ideas.all.values()]) if (!there.has(d.id) && !d.dirty) ideas.all.delete(d.id);
    keepIdeas();
    syncIdeas();
  } catch (e) { /* no signal: what's on this device still shows */ }
  return listIdeas();
}
const listIdeas = () => [...ideas.all.values()].filter(d => !d.gone && !d.activity_id).sort((a, b) => b.edited - a.edited);
// Changes to a drawing that aren't on their activity yet.
const waitingIdeas = () => [...ideas.all.values()].filter(d => !d.gone && d.activity_id && d.drawing).sort((a, b) => ideaName(a).localeCompare(ideaName(b)));
const ideaFor = activityId => [...ideas.all.values()].filter(d => !d.gone && d.activity_id === activityId).sort((a, b) => b.edited - a.edited)[0];
const newIdea = activityId => ({ id: crypto.randomUUID(), activity_id: activityId || null, note: null, drawing: null, fields: {}, edited: Date.now() });

function saveIdea(d) {
  openIdeas();
  d.edited = Math.max(Date.now(), d.edited + 1); d.dirty = true;
  ideas.all.set(d.id, d);
  ideas.onDevice = keepIdeas();
  tellIdeas();
  clearTimeout(ideas.timer);
  ideas.timer = setTimeout(syncIdeas, 700);
}
// Gone from the list now, and from the account as soon as there is signal. It can come back until then.
function dropIdea(d, gone = true) { d.gone = gone; saveIdea(d); }

async function syncIdeas() {
  if (ideas.busy || !state.user || ideas.user !== state.user.id) return;
  const d = [...ideas.all.values()].find(x => x.dirty);
  if (!d) return tellIdeas();
  ideas.busy = true;
  const sent = d.edited, user = ideas.user;
  let again = 50;
  try {
    await q(d.gone ? db.from('activity_drafts').delete().eq('id', d.id)
      : db.from('activity_drafts').upsert({ id: d.id, activity_id: d.activity_id, note: d.note, drawing: d.drawing, fields: d.fields, edited_at: new Date(sent).toISOString() }));
    if (ideas.user === user && d.edited === sent) { d.dirty = false; if (d.gone) ideas.all.delete(d.id); keepIdeas(); }
  } catch (e) { again = 15000; }
  ideas.busy = false;
  tellIdeas();
  if ([...ideas.all.values()].some(x => x.dirty)) { clearTimeout(ideas.timer); ideas.timer = setTimeout(syncIdeas, again); }
}
window.addEventListener('online', () => state.user && syncIdeas());
document.addEventListener('visibilitychange', () => { if (document.hidden && state.user) syncIdeas(); });

// [mark, words] for wherever a save is shown.
function ideaStatus() {
  const waiting = [...ideas.all.values()].some(d => d.dirty);
  return !waiting ? ['✓', 'Saved'] : ideas.onDevice === false ? ['!', 'Not saved yet'] : navigator.onLine && ideas.busy ? ['…', 'Saving'] : ['✓', 'Saved on this device'];
}
function tellIdeas() { ideas.told?.(...ideaStatus()); document.querySelectorAll('.draft-status').forEach(el => { el.textContent = ideaStatus().join(' '); }); }

// Signing out: drafts already in the account leave this device. One that never got there stays for the coach who made it.
function forgetIdeas() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('fw-versions-')) localStorage.removeItem(k);
      if (!k.startsWith('fw-drafts-')) continue;
      const left = JSON.parse(localStorage.getItem(k) || '[]').filter(d => d.dirty);
      if (left.length) localStorage.setItem(k, JSON.stringify(left)); else localStorage.removeItem(k);
    }
  } catch (e) { /* storage can be off */ }
  Object.assign(ideas, { user: null, all: new Map() });
}

// ---------- the drawing tool
const drawTool = { box: null, ignoreBack: false };
// For history.js: true when this Back was about the drawing tool and nothing else.
function drawingBack() {
  if (drawTool.ignoreBack) { drawTool.ignoreBack = false; drawTool.after?.(); return true; } // closed with Done, which steps back itself
  if (!drawTool.box) return false;
  const box = drawTool.box; drawTool.box = null; box.close();
  return true;
}
function drawFrame(onMessage) {
  const frame = h('iframe', { src: 'draw/index.html?app=1', title: 'Drawing tool' });
  // The tool is its own page, so its trouble doesn't reach report.js by itself.
  frame.addEventListener('load', () => { try { frame.contentWindow.addEventListener('error', e => report('crash', e.error || e.message, spotOf(e.error?.stack) || spotOf(e.filename + ':' + e.lineno))); } catch (e) { /* not ours */ } });
  const hear = e => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data?.fw === 'draw') onMessage(e.data); };
  addEventListener('message', hear);
  return { frame, say: m => frame.contentWindow?.postMessage(m, location.origin), stop: () => removeEventListener('message', hear) };
}
// The tool in its dialog, not shown yet. on() hears from it; ready is true once it can take a drawing.
function drawBox() {
  const it = { ready: false, on: null };
  it.tool = drawFrame(m => { if (m.type === 'ready') { it.ready = true; it.wait.hidden = true; } it.on?.(m); });
  it.wait = h('div', { class: 'draw-wait' }, h('p', {}, 'Opening the drawing tool…'), h('button', { type: 'button', class: 'secondary', onclick: () => it.box.close() }, 'Go back'));
  it.box = h('dialog', { class: 'draw-box', 'aria-label': 'Drawing tool' }, it.wait, it.tool.frame);
  return it; // the frame starts loading once it's shown
}
// The tool's files are fetched a moment after a screen with a Sketch button settles, so it opens fast on slow signal (sw.js serves them).
// Only the files: Safari can ignore taps in a frame that was loaded while hidden, so the frame itself is always made in view.
const DRAW_FILES = ['index.html', 'editor.js', 'diagram-engine.js', 'facts.js', 'picture.js', 'examples.js'];
function warmDrawing() {
  if (Date.now() - (drawTool.warmed || 0) < 5 * 60000) return;
  clearTimeout(drawTool.timer);
  drawTool.timer = setTimeout(() => { if (!state.user || !navigator.serviceWorker?.controller) return; drawTool.warmed = Date.now(); DRAW_FILES.forEach(f => fetch('draw/' + f).catch(() => {})); }, 1200);
}
// Called by the tool's Done button.
function closeDrawing() { drawTool.box?.close(); }
// doc: a drawing to open, or null for a new one. change(doc) runs after every change. done() once it's closed.
// quick: a game size ('9v9') to open straight on a field, with no questions first.
function openDrawing({ doc, name, lockName, quick, change, done }) {
  if (drawTool.box || drawTool.ignoreBack || drawTool.closing) return;
  const it = drawBox();
  const { box, tool } = it, begin = () => tool.say({ type: 'open', doc, name, lockName, quick });
  it.on = m => {
    if (m.type === 'ready') begin();
    else if (m.type === 'change') change(m.doc);
    else if (m.type === 'close') box.close();
    else if (m.type === 'synced') it.synced?.();
  };
  let entry = true;
  box.addEventListener('close', async () => {
    const byBack = drawTool.box !== box;
    drawTool.box = null; drawTool.closing = true;
    // The last change may still be on its way. The tool answers this after everything it sent, so nothing is dropped.
    if (it.ready) await new Promise(ok => { it.synced = ok; tool.say({ type: 'sync' }); setTimeout(ok, 500); });
    drawTool.closing = false;
    ideas.told = null; tool.stop(); box.remove();
    syncIdeas();
    if (byBack || !entry) return done();
    drawTool.ignoreBack = true; drawTool.after = done; // the screen underneath is only touched once Back has landed on it
    history.back();
  });
  try { history.pushState(history.state, ''); } catch (e) { entry = false; } // Safari refuses when there are too many at once
  drawTool.box = box;
  ideas.told = (mark, text) => tool.say({ type: 'status', mark, text });
  document.body.append(box);
  box.showModal();
  tool.frame.focus();
}
// A brand new drawing, kept as a draft from the first change. done(draft) gets null if nothing was drawn.
function sketchIdea(quick, done) {
  let d = null;
  openDrawing({ doc: null, name: '', quick, change: doc => {
    d ||= newIdea();
    d.drawing = doc;
    d.fields = { ...d.fields, name: doc.name === 'Untitled diagram' ? '' : doc.name };
    saveIdea(d);
  }, done: () => done(d) });
}
// Home: one tap to a field, and the latest draft if there is one.
const teamField = () => { const age = Number((team().age_group || '').replace(/\D/g, '')) || 13; return age <= 10 ? '7v7' : age <= 12 ? '9v9' : '11v11'; };
// Home draws again to show the draft. Any other screen is left exactly as it was (a half-written post stays), with a short note.
const sketch = () => { const from = state.tab; sketchIdea(teamField(), d => {
  if (!d) return;
  if (from === 'home') { state.flash = { text: 'Saved as a draft. Only you can see it.' }; render(); }
  else sketchNote(d);
}); };
function sketchNote(d) {
  document.querySelector('.sketch-note')?.remove();
  const note = h('div', { class: 'sketch-note', role: 'status' }, h('span', {}, 'Saved as a draft.'), h('button', { type: 'button', onclick: () => { note.remove(); openDraft(d); } }, 'Open it'));
  document.body.append(note);
  setTimeout(() => note.remove(), 6000);
}
const pencil = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  p.setAttribute('d', 'M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19l-4 1zM14.500 6.500l3 3'); s.append(p); return s; };
// Floating at every size (Dec 26) on Home, Feed and Library, never where a coach is planning or running a practice.
const sketchFloat = () => onTeam() && ['home', 'feed', 'library'].includes(state.tab) && (warmDrawing(), true) && h('button', { type: 'button', class: 'sketch-float', 'aria-label': 'Sketch an idea', onclick: sketch }, pencil(), h('span', {}, 'Sketch'));
// Scrolling down, it shrinks to the pencil and gets out of the way. Scrolling up, or back at the top, the word returns.
// On a short phone screen the word would sit on Home's main button, so it starts as the pencil.
const sketchCrowds = () => {
  const go = document.querySelector('.now-card .now-go .primary')?.getBoundingClientRect(), it = document.querySelector('.sketch-float')?.getBoundingClientRect();
  return !!(go && it && go.top < it.bottom && go.bottom > it.top && go.right > it.right - 104);
};
const settleSketch = () => document.body.classList.toggle('sketch-small', scrollY >= 24 ? document.body.classList.contains('sketch-small') : sketchCrowds());
let floatAt = 0;
window.addEventListener('scroll', () => {
  const y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight)); // a phone's bounce at either end doesn't count
  if (y < 24) settleSketch();
  else if (Math.abs(y - floatAt) < 10) return;
  else document.body.classList.toggle('sketch-small', y > floatAt);
  floatAt = y;
}, { passive: true });
function homeDraft(list) {
  const d = list[0];
  if (!d) return null;
  return h('div', { class: 'card home-draft' }, h('div', { class: 'label' }, 'Pick up your sketch'),
    h('button', { type: 'button', class: 'draft-open', onclick: () => openDraft(d) }, drawingThumb(d.drawing),
      h('span', {}, h('strong', {}, ideaName(d)), d.note && h('span', { class: 'muted' }, d.note))),
    list.length > 1 && h('button', { type: 'button', class: 'link', onclick: () => { state.libView = 'drafts'; goTo('library'); } }, 'All ' + list.length + ' drafts ›'));
}
// The pictures an activity shows, made by the same page out of sight: [{ label, blob }].
function drawingPictures(doc) {
  return new Promise((ok, no) => {
    const tool = drawFrame(m => {
      if (m.type === 'ready') tool.say({ type: 'pictures', doc });
      if (m.type === 'pictures') { end(); if (m.out) ok(m.out); else no(fail()); }
    });
    const fail = () => new Error("The picture couldn't be made, so the activity isn't saved yet. Your drawing is safe. Try again.");
    const timer = setTimeout(() => { end(); no(fail()); }, 30000);
    const end = () => { clearTimeout(timer); tool.stop(); tool.frame.remove(); };
    tool.frame.className = 'draw-hidden'; tool.frame.tabIndex = -1; tool.frame.setAttribute('aria-hidden', 'true');
    document.body.append(tool.frame);
  });
}
const drawKit = () => Promise.all([import('./draw/diagram-engine.js'), import('./draw/facts.js')]);
function drawingThumb(doc, cls = 'thumb') {
  const box = h('span', { class: cls + (doc ? '' : ' empty') });
  if (!doc) { box.append(h('span', {}, 'No diagram')); return box; }
  const img = h('img', { alt: '' });
  drawKit().then(([engine]) => { img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(engine.render(doc.stages[0].d, engine.STYLE, 't')); }).catch(() => {});
  box.append(img);
  return box;
}

// ---------- the diagram part of the activity form
// link: { draft, fields() } shared with the form. The draft is only made once there is something to keep.
function drawingField(a, file, link) {
  const el = h('div', { class: 'wide draw-field' });
  const now = () => link.draft?.drawing || a.drawing || null;
  const plain = v => v === null || v === undefined || v === '' || v === false;
  // Fills only what's still blank, so nothing the coach wrote is changed.
  async function fill(note) {
    const form = el.closest('form'), [, kit] = await drawKit(), f = kit.facts(now());
    const filled = [], names = { equipment: 'equipment', players_min: 'players', width_yd: 'size', space: 'space', anchor: 'where it goes', full_goals: 'goals', small_goals: 'goals', keeper: 'keeper' };
    for (const [k, v] of Object.entries(f)) {
      const at = form?.elements[k];
      if (!at || plain(v) || (k === 'keeper' ? at.value === 'yes' : at.value)) continue;
      at.value = k === 'keeper' ? 'yes' : v; at.dispatchEvent(new Event('input', { bubbles: true }));
      if (names[k] && !filled.includes(names[k])) filled.push(names[k]);
    }
    note.textContent = filled.length ? 'Filled in: ' + filled.join(', ') + '. Check them below.' : 'Nothing was blank, so nothing changed.';
  }
  function show() {
    const doc = now(), words = h('p', { class: 'muted draw-says' }), note = h('p', { class: 'muted', role: 'status' });
    if (doc) drawKit().then(([, kit]) => { const f = kit.facts(doc), n = kit.pictures(doc).length;
      words.textContent = [n > 1 && n + ' pictures', kit.fieldName(doc.stages[0].d.view), f.players_max && f.players_max + ' players', f.equipment].filter(Boolean).join(' · '); }).catch(() => {});
    const open = h('button', { type: 'button', class: doc ? 'secondary' : 'primary', onclick: draw }, doc ? 'Edit the drawing' : a.diagram ? 'Draw a new one' : 'Draw it');
    el.replaceChildren(h('div', { class: 'label' }, 'Diagram'),
      h('div', { class: 'draw-row' }, doc ? drawingThumb(doc, 'draw-pic') : a.diagram ? thumb(a) : null,
        h('div', { class: 'draw-acts' }, open, doc && words,
          doc && h('button', { type: 'button', class: 'link', onclick: () => fill(note) }, 'Fill in blanks from the drawing'), note,
          h('label', {}, doc || a.diagram ? 'Or use a picture instead' : 'Or add a picture (a photo of a sketch is fine)', file))));
  }
  function draw() {
    const form = el.closest('form'), box = form?.elements.name;
    let was = now()?.name;
    openDrawing({ doc: now() && JSON.parse(JSON.stringify(now())), name: box?.value.trim() || '', lockName: !!a.id,
      change: doc => {
        const d = link.make();
        d.drawing = doc;
        // The name typed on the drawing is the activity's name, until the coach writes a different one in the form.
        const typed = doc.name === 'Untitled diagram' ? '' : doc.name;
        if (!a.id && box && (!box.value.trim() || box.value.trim() === was)) box.value = typed;
        was = typed;
        if (!a.id) d.fields = link.fields();
        saveIdea(d);
      },
      done: () => { if (el.isConnected) { file.value = ''; show(); askJobs(); if (link.draft && !a.id) settlePlace(); } else render(); } });
  }
  // "What does the 8 do?" for each numbered player on our team. Skipping any or all of them is fine.
  const jobs = h('div', { class: 'wide jobs' });
  function askJobs() {
    const doc = now();
    if (!doc) return jobs.replaceChildren();
    drawKit().then(([, kit]) => {
      const who = kit.positions(doc);
      if (!who.length) return jobs.replaceChildren();
      const hint = h('p', { class: 'muted', role: 'status' });
      const say = () => { const some = who.some(w => kit.jobOf(now(), w)); hint.textContent = some ? 'Skip any that are only there to show the shape.' : 'No answers? Then it’s probably not positional, and that’s fine.'; };
      jobs.replaceChildren(h('div', { class: 'label' }, 'By position'), hint, ...who.map(w => h('label', {}, 'What does ' + kit.theOne(w) + ' do?',
        h('textarea', { rows: 2, maxLength: 600, value: doc.points?.[w] || '', placeholder: 'One coaching point per line (optional)', oninput: e => {
          const d = link.make();
          d.drawing ||= JSON.parse(JSON.stringify(a.drawing));
          const points = { ...d.drawing.points, [w]: e.target.value };
          if (!e.target.value.trim()) delete points[w];
          d.drawing.points = points;
          saveIdea(d); say();
        } }))));
      say();
    }).catch(() => {});
  }
  // Only the words changed: the pictures already on the activity still match.
  const samePictures = () => { const d = link.draft?.drawing, was = a.drawing; return !!(a.id && a.diagram && was && d && JSON.stringify([d.stages, !!d.setup]) === JSON.stringify([was.stages, !!was.setup])); };
  show(); askJobs();
  return { el, jobs, draw, samePictures, doc: () => link.draft?.drawing || null };
}
