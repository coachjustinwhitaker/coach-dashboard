'use strict';
// The diagram and the words around it: header (block, name, size), picture, Key, heading, what players do, one question, what it trains.
// Library, Session Builder and Run it all show this one card. Words are per stage when an activity has several pictures.

// What each letter in DIAGRAM_KEYS (diagramkeys.js) means, in the order the Key lists them.
const KEY_LINE = (color, dash) => `<path d="M1 7h20" stroke="${color}" stroke-width="2" ${dash || ''}/><path d="M27 7l-8-4v8z" fill="${color}"/>`;
const KEY_SYMBOLS = {
  u: ['Your team', '<path d="M14 1l8 12H6z" fill="#1F4E9E"/>'],
  e: ['Opponent', '<circle cx="14" cy="7" r="6" fill="#B54B35"/>'],
  n: ['Neutral', '<path d="M14 1l8 12H6z" fill="#F2B705" stroke="#192B45"/>'],
  c: ['Coach', '<rect x="8" y="1" width="12" height="12" rx="3" fill="#192B45"/><text x="14" y="10.4" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">C</text>'],
  v: ['Server', '<rect x="8" y="1" width="12" height="12" rx="3" fill="#fff" stroke="#192B45"/><text x="14" y="10.4" font-size="9" font-weight="700" fill="#192B45" text-anchor="middle">S</text>'],
  b: ['Ball', '<circle cx="14" cy="7" r="4.5" fill="#fff" stroke="#192B45" stroke-width="1.6"/>'],
  p: ['Pass', KEY_LINE('#192B45')],
  r: ['Run', KEY_LINE('#192B45', 'stroke-dasharray="5 3"')],
  j: ['Jog', KEY_LINE('#192B45', 'stroke-dasharray="1 4" stroke-linecap="round"')],
  d: ['Dribble', '<path d="M1 7q2.5-7 5 0t5 0 5 0 4 0" fill="none" stroke="#192B45" stroke-width="2"/><path d="M27 7l-8-4v8z" fill="#192B45"/>'],
  s: ['Shot', KEY_LINE('#D93A2B')],
  z: ['Where they end up', '<path d="M14 1l8 12H6z" fill="none" stroke="#1F4E9E" stroke-dasharray="2.5 2"/>'],
  m: ['Mannequin', '<circle cx="14" cy="3" r="2" fill="#6B7680"/><path d="M10 6h8l-1.5 6h-5z" fill="#6B7680"/>'],
};
const keyLetters = path => DIAGRAM_KEYS[(path || '').replace(/^diagrams\/|\.\w+$/g, '')] || '';
const DRAWN_LETTERS = { us: 'u', them: 'e', neutral: 'n', coach: 'c', server: 'v', ball: 'b', balls: 'b', pass: 'p', run: 'r', dribble: 'd', shot: 's', dummy: 'm' };
const drawnLetters = d => [...d.items, ...d.lines].map(i => DRAWN_LETTERS[i.t] || '').join('');
function keyList(letters) {
  return Object.keys(KEY_SYMBOLS).filter(k => letters.includes(k)).map(k => {
    const [name, drawing] = KEY_SYMBOLS[k];
    const svg = h('span', { class: 'dc-sym', 'aria-hidden': 'true' });
    svg.innerHTML = '<svg viewBox="0 0 28 14" width="28" height="14">' + drawing + '</svg>'; // fixed drawings above, never anything typed in
    return h('li', {}, svg, name);
  });
}

// "15 × 15 yds" for a grid you can put anywhere, else how much of the field. A setup that gives a size per age has no one size to show.
const SPACE_NAMES = { quarter: 'Quarter field', half: 'Half field', full: 'Full field' };
const sizeText = a => a.width_yd && a.length_yd && (!a.anchor || a.anchor === 'anywhere') && ((a.setup || '').match(/\d+ (by|x|×) \d+/g) || []).length < 2
  ? Math.min(a.width_yd, a.length_yd) + ' × ' + Math.max(a.width_yd, a.length_yd) + ' yds' : SPACE_NAMES[a.space] || '';

// The question under the diagram: the first one in the coaching points that lead.
const firstAsk = points => ((points || '').split(/\n+/).find(l => !/^note:/i.test(l.trim()) && /\bAsk:\s*\S/i.test(l)) || '').replace(/^.*?\bAsk:\s*/i, '').trim();

// "3 · Half pressure: 7 takes his defender inside" is stage "Half pressure" and what it shows.
function stageWords(text) {
  const [, name, rest] = text.replace(/^\d+\s*·\s*/, '').match(/^([^:·]{1,24})(?:\s*[:·]\s*|$)(.*)$/) || [null, '', text.trim()];
  return { name: name.trim(), says: rest.trim() };
}

function diagramCard(a, keep, points) {
  if (!a.diagram) return null;
  const paths = a.diagram.split(';').map(p => p.trim()).filter(Boolean);
  const caps = paths.length > 1 ? (a.diagram_caption || '').split('\n').map(stageWords) : [];
  const drawnFrom = a.drawing ? [...(a.drawing.setup ? [{ ...a.drawing.stages[0].d, lines: [] }] : []), ...a.drawing.stages.map(s => s.d)] : null; // drawn in the app: its Key comes from the drawing
  const wordsAt = i => a.drawing?.setup ? i - 1 : i; // the Setup picture has no words of its own
  const line = (text, i) => { const all = (text || '').split('\n').map(t => t.trim()); return i < 0 ? '' : all.length > 1 ? all[i] || '' : all[0]; };
  const block = h('div', { class: 'dc-block' }), title = h('strong', { class: 'dc-heading' }), action = h('p', { class: 'dc-action' });
  const list = h('ul', { class: 'dc-key', hidden: true });
  const key = h('button', { type: 'button', class: 'dc-keybtn', 'aria-expanded': 'false', onclick: () => {
    list.hidden = !list.hidden; key.setAttribute('aria-expanded', String(!list.hidden));
  } }, h('span', { class: 'dc-q', 'aria-hidden': 'true' }, '?'), 'Key');
  const hint = h('span', { class: 'muted' });
  const show = i => {
    const cap = caps[i] || {};
    block.textContent = [isBlock(a.block) ? BLOCKS[a.block] : actBlockName(a.block), paths.length > 1 && (i + 1) + ' of ' + paths.length, cap.name].filter(Boolean).join(' · ');
    title.textContent = line(a.headline, wordsAt(i)); title.hidden = !title.textContent;
    action.textContent = line(a.action_line, wordsAt(i)) || (paths.length > 1 ? cap.says : '') || ''; action.hidden = !action.textContent;
    const items = keyList(drawnFrom?.[i] ? drawnLetters(drawnFrom[i]) : keyLetters(paths[i]));
    list.replaceChildren(...items); key.hidden = !items.length;
    hint.textContent = (i + 1 < paths.length ? 'Swipe for more · t' : 'T') + 'ap to enlarge';
  };
  const ask = firstAsk(points), size = sizeText(a), trains = (a.skills || []).slice(0, 2);
  const pic = picture(a, keep, i => { show(i); }), jobs = jobPicker(a, pic);
  const card = h('div', { class: 'dc' },
    h('div', { class: 'dc-head' }, block, h('div', { class: 'dc-title' }, h('span', { class: 'dc-name' }, a.name), size && h('span', { class: 'dc-size' }, size))),
    pic,
    h('div', { class: 'dc-tools' }, key, hint), list, jobs,
    title, action, ask && h('p', { class: 'dc-ask' }, ask),
    trains.length > 0 && h('p', { class: 'dc-trains' }, h('span', { class: 'muted' }, 'Trains'), ' ' + trains.join(', '), state.editor && !a.skills_checked && h('span', { class: 'badge' }, 'Drafted')));
  show(0);
  return card;
}

// ---------- jobs by position: "What does the 8 do?", answered on the drawing (drawings.js)
const jobsOf = a => Object.entries(a.drawing?.points || {}).filter(([w, t]) => (t || '').trim() && a.drawing.stages.some(s => s.d.items.some(i => i.t === 'us' && i.label === w)))
  .sort(([x], [y]) => (+x || 99) - (+y || 99)).map(([who, text]) => ({ who, name: who === 'GK' ? 'The keeper' : 'The ' + who, lines: text.split(/\n+/).map(t => t.trim()).filter(Boolean) }));
// All of them, under the team's coaching points.
function jobList(a) {
  const all = jobsOf(a);
  return all.length > 0 && h('div', { class: 'jobs-list' }, h('div', { class: 'label' }, 'By position'),
    all.map(j => h('div', { class: 'job-row' }, h('span', { class: 'job-n', 'aria-label': j.name }, j.who), h('ul', {}, j.lines.map(l => h('li', {}, l))))));
}
// Tap a player on the diagram, or his number under it, to see only his points. For the assistant who has one player to watch.
function jobPicker(a, pic) {
  const all = jobsOf(a);
  if (!all.length) return null;
  let on = null;
  const says = h('div', { class: 'job-says', role: 'status' }), rings = [];
  const chips = all.map(j => h('button', { type: 'button', class: 'job-chip', 'aria-pressed': 'false', 'aria-label': j.name, onclick: () => pick(j.who) }, j.who));
  function pick(who) {
    on = on === who ? null : who;
    const j = all.find(x => x.who === on);
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(all[i].who === on)));
    rings.forEach(([w, ring]) => ring.setAttribute('stroke', w === on ? '#E7B556' : 'none'));
    says.replaceChildren(...(j ? [h('strong', {}, j.name), h('ul', {}, j.lines.map(l => h('li', {}, l)))] : [h('span', { class: 'muted' }, 'Tap a player to see that job.')]));
  }
  pick(null);
  // A clear layer the same shape as each picture, with a spot over every player who has a job.
  drawKit().then(([engine]) => {
    const stages = [...(a.drawing.setup ? [a.drawing.stages[0].d] : []), ...a.drawing.stages.map(s => s.d)];
    pic.querySelectorAll('img.diagram').forEach((img, n) => {
      const d = stages[n]; if (!d) return;
      const l = engine.layout(d.view), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `0 0 ${l.w} ${l.h}`); svg.setAttribute('class', 'job-layer'); svg.setAttribute('aria-hidden', 'true');
      for (const i of d.items) {
        if (i.t !== 'us' || !all.some(j => j.who === i.label)) continue;
        const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        for (const [k, v] of Object.entries({ cx: l.ox + i.x * l.k, cy: l.oy + i.y * l.k, r: Math.max(l.player * .85, 20), fill: 'transparent', stroke: 'none', 'stroke-width': 4 })) ring.setAttribute(k, v);
        ring.addEventListener('click', e => { e.stopPropagation(); pick(i.label); });
        rings.push([i.label, ring]); svg.append(ring);
      }
      img.parentElement.classList.add('job-pic'); img.after(svg);
    });
    if (on) { const w = on; on = null; pick(w); }
  }).catch(() => {});
  return h('div', { class: 'job-pick' }, h('div', { class: 'job-chips', role: 'group', 'aria-label': 'Jobs by position' }, chips), says);
}
