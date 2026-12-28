'use strict';
// Tap a diagram to see it full screen: pinch or double tap to zoom, drag to move, swipe between stages.
// It opens over the page, so the screen underneath keeps its place and any timer keeps running.
// It gets its own entry in the browser's history, so swiping back closes it.

const enlarged = { box: null, ignoreBack: false };
const MOST = 5, TAPPED = 2.5; // the most it zooms, and how far a double tap goes

// For history.js: true when this Back was about the diagram and nothing else.
function enlargedBack() {
  if (enlarged.ignoreBack) { enlarged.ignoreBack = false; return true; } // it was closed with X, which steps back itself
  if (!enlarged.box) return false;
  const box = enlarged.box;
  enlarged.box = null;
  box.close();
  return true;
}

function enlargeOnTap(img, i, imgs, caption, name) {
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.setAttribute('aria-haspopup', 'dialog');
  const open = e => { e.preventDefault(); e.stopPropagation(); if (img.src) enlarge(imgs, i, caption, name); };
  img.addEventListener('click', open);
  img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
}

function enlarge(imgs, start, caption, name) {
  if (enlarged.box || enlarged.ignoreBack) return;
  const many = imgs.length > 1;
  let i = start, s = 1, x = 0, y = 0;
  const pic = h('img', { alt: '', draggable: false });
  const stage = h('div', { class: 'enlarged-stage' }, pic);
  const line = h('p', {}), hint = h('div', { class: 'muted' });
  const count = h('span', { 'aria-live': 'polite' });
  const prev = h('button', { type: 'button', 'aria-label': 'Previous diagram', onclick: () => show(i - 1) }, '‹');
  const next = h('button', { type: 'button', 'aria-label': 'Next diagram', onclick: () => show(i + 1) }, '›');
  const zoom = h('button', { type: 'button', onclick: () => { const r = stage.getBoundingClientRect(); zoomTo(s > 1 ? 1 : TAPPED, r.width / 2, r.height / 2); } });

  // Keep the drawing on screen: centered while it fits, else no gap past its edges.
  function place() {
    const W = stage.clientWidth, H = stage.clientHeight;
    const fit = Math.min(W / (pic.naturalWidth || W), H / (pic.naturalHeight || H));
    const hold = (at, room, size) => {
      const gap = (room - size) / 2; // blank space beside the drawing before zooming
      if (size * s <= room) return (room - room * s) / 2;
      return Math.min(-gap * s, Math.max(room - (gap + size) * s, at));
    };
    x = hold(x, W, (pic.naturalWidth || W) * fit);
    y = hold(y, H, (pic.naturalHeight || H) * fit);
    pic.style.transform = `translate(${x}px,${y}px) scale(${s})`;
    stage.classList.toggle('zoomed', s > 1);
    zoom.textContent = s > 1 ? 'Fit' : 'Zoom';
  }
  // Zoom while the spot under the finger stays put.
  function zoomTo(to, px, py) {
    to = Math.min(MOST, Math.max(1, to));
    x = px - (px - x) * to / s; y = py - (py - y) * to / s; s = to;
    place();
  }
  function show(to) {
    if (to < 0 || to >= imgs.length || !imgs[to].src) return;
    i = to; s = 1; x = y = 0;
    pic.src = imgs[i].src;
    pic.alt = imgs[i].alt;
    line.textContent = caption(i); line.hidden = !line.textContent;
    hint.textContent = 'Pinch or double tap to zoom' + (many ? ' · swipe for more' : '');
    count.textContent = (i + 1) + ' of ' + imgs.length;
    prev.disabled = i === 0; next.disabled = i === imgs.length - 1;
    place();
  }
  pic.addEventListener('load', place);

  // Fingers and mouse.
  const down = new Map();
  let from = null, lastTap = null, moved = false, pinched = false;
  const at = e => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pair = () => { const [a, b] = [...down.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  stage.addEventListener('pointerdown', e => {
    if (e.button || down.size === 2) return;
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* the finger already lifted */ }
    if (!down.size) { from = at(e); moved = pinched = false; }
    down.set(e.pointerId, at(e));
    if (down.size === 2) pinched = true;
  });
  stage.addEventListener('pointermove', e => {
    if (!down.has(e.pointerId)) return;
    const was = down.get(e.pointerId), now = at(e);
    if (down.size === 2) {
      const a = pair();
      down.set(e.pointerId, now);
      const b = pair();
      x += b.x - a.x; y += b.y - a.y;
      zoomTo(s * b.d / a.d, b.x, b.y);
      return;
    }
    down.set(e.pointerId, now);
    if (Math.hypot(now.x - from.x, now.y - from.y) > 10) moved = true;
    if (s > 1) { x += now.x - was.x; y += now.y - was.y; place(); }
  });
  const up = e => {
    if (!down.delete(e.pointerId) || down.size) return;
    const p = at(e);
    if (e.type === 'pointercancel' || pinched) { lastTap = null; return; }
    if (moved) {
      lastTap = null;
      const dx = p.x - from.x;
      if (s === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(p.y - from.y)) show(i + (dx < 0 ? 1 : -1));
      return;
    }
    if (lastTap && e.timeStamp - lastTap.t < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 40) { lastTap = null; zoomTo(s > 1 ? 1 : TAPPED, p.x, p.y); }
    else lastTap = { ...p, t: e.timeStamp };
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); zoomTo(s * Math.exp(-e.deltaY / 300), p.x, p.y); }, { passive: false });

  const box = h('dialog', { class: 'enlarged', 'aria-label': 'Diagram: ' + name,
    onkeydown: e => {
      if (e.key === 'ArrowLeft') show(i - 1);
      else if (e.key === 'ArrowRight') show(i + 1);
    },
    onclose: () => {
      removeEventListener('resize', place);
      box.remove();
      if (enlarged.box !== box) return; // Back closed it
      enlarged.box = null;
      if (!entry) return;
      enlarged.ignoreBack = true;
      history.back();
    } },
    h('div', { class: 'enlarged-bar' }, h('strong', {}, name), zoom,
      h('button', { type: 'button', class: 'enlarged-close', 'aria-label': 'Close', onclick: () => box.close() }, '×')),
    stage, h('div', { class: 'enlarged-foot' }, line, many && h('div', { class: 'enlarged-steps' }, prev, count, next), hint));
  document.body.append(box);
  let entry = true;
  try { history.pushState(history.state, ''); } catch (e) { entry = false; } // Safari refuses when there are too many at once
  enlarged.box = box;
  box.showModal();
  addEventListener('resize', place);
  show(i);
}
