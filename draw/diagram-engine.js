// Fieldwork diagram engine. Turns a saved diagram (plain data, in yards) into a house-style SVG.
// Rules: claude/diagram-style-guide.md. Colors and sizes live in STYLE and nowhere else.
//
// A diagram:
//   { view:  { kind: 'field', format: '11v11'|'9v9'|'7v7', width: 80, depth: 36, full, flip }
//            depth is yards shown from the goal line. flip puts that goal at the bottom. full shows both ends
//          | { kind: 'grid', width: 15, length: 15 },       an "anywhere" area with cones and a size line
//     zones: [{ x, y, w, h, fill: 'area' | 'neutral' | 'dark', mark }],
//     items: [{ id, t: 'us'|'them'|'neutral'|'coach'|'server'|'ball'|'balls'|'cone'|'goal'|'minigoal'|'pole'|'dummy', x, y, label, rot }],
//     lines: [{ t: 'pass'|'run'|'dribble'|'shot', from, to, bend, by, num }] }
// x runs left to right, y runs from the top line down. from/to are an item id (the line stops short of it)
// or [x, y] (the line ends exactly there). bend is [x, y], the point a curve leans toward.
// by is the player a loose line belongs to, so the editor can move them together.

export const STYLE = {
  us: '#1F4E9E', them: '#B54B35', neutral: '#F2B705', line: '#192B45', shot: '#D93A2B',
  area: '#D1E4D4', field: '#A3C8AB', neutralZone: '#F0DDA6', zone: '#BAD6C0', cone: '#E8743B', coneHole: '#B9561F',
  net: '#9AA5AE', paint: '#FFFFFF', note: '#4C606A',
  playerYards: 3.5, playerMax: 0.0409,   // most of the picture's width one player may take on a field (49 of 1200)
  gridPlayer: 22.5, gridGap: 8.75, fieldGap: 5,
  stroke: 2.2, corner: 0.028,            // corner rounding as a share of the width (10 of 358 on a phone)
};

// Line sizes in yards. half is half the field's length, width is what the editor starts with.
export const FIELDS = {
  '11v11': { width: 80, half: 60, box: [44, 18], six: [20, 6], spot: 12, circle: 10, goal: 8 },
  '9v9': { width: 50, half: 37.5, box: [36, 14], six: [16, 5], spot: 10, circle: 8, goal: 7 },
  '7v7': { width: 40, half: 30, box: [24, 12], six: [8, 4], spot: 10, circle: 8, goal: 6.17 },
};
const spec = v => FIELDS[v.format] || FIELDS['11v11'];
const n = v => +v.toFixed(2);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Where things sit: yards to picture units, plus the size of a player. The editor uses the inverse to place taps. */
export function layout(view, S = STYLE) {
  if (view.kind === 'grid') {
    const side = 262, k = side / view.width, pad = 34;
    const w = side + pad * 2, small = view.width <= 20;
    return { w, h: view.length * k + pad * 2, ox: pad, oy: pad, k, player: small ? S.gridPlayer : Math.min(S.playerYards * k, w * S.playerMax * 1.15), gap: small ? S.gridGap : S.fieldGap, grid: true, small };
  }
  const w = 472, m = 15, k = (w - m * 2) / view.width;
  const depth = view.full ? spec(view).half * 2 : view.depth;
  return { w, h: n(depth * k + (view.full ? 60 : 30)), depth, ox: m, oy: view.flip && !view.full ? 0 : 30, k, player: Math.min(S.playerYards * k, w * S.playerMax), gap: S.fieldGap, grid: false, small: false };
}

export function render(d, S = STYLE, clipName) {
  const L = layout(d.view, S), sc = L.player / 30, big = L.small, F = spec(d.view);
  const at = (x, y) => [L.ox + x * L.k, L.oy + y * L.k];
  const items = d.items || [], byId = Object.fromEntries(items.filter(i => i.id).map(i => [i.id, i]));

  // ---- symbols
  const label = (x, y, t, size, fill) => t ? `<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="800" fill="${fill}" text-anchor="middle">${esc(t)}</text>` : '';
  const tri = (x, y, t, fill, ink, edge, ew = 1.5) => {
    const a = 18 * sc, b = 14 * sc;
    return `<polygon points="${n(x)},${n(y - a)} ${n(x + b + 2)},${n(y + b - 2)} ${n(x - b - 2)},${n(y + b - 2)}" fill="${fill}" stroke="${edge}" stroke-width="${ew}" stroke-linejoin="round"/>`
      + label(x, y + 4.6, t, t && String(t).length > 1 ? 8.8 : 10, ink);
  };
  const disc = (x, y, t) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(15 * sc + 1)}" fill="${S.them}" stroke="#fff" stroke-width="1.5"/>` + label(x, y + 3.6, t, 9.2, '#fff');
  const ball = (x, y) => `<circle cx="${n(x)}" cy="${n(y)}" r="${big ? 5 : 4.6}" fill="#fff" stroke="${S.line}" stroke-width="1.5"/>`;
  const cone = (x, y) => {
    const q = big ? 1 : 0.55;
    return `<ellipse cx="${n(x)}" cy="${n(y + 3 * q)}" rx="${10 * q}" ry="${2.4 * q}" fill="${S.cone}"/>`
      + `<path d="M${n(x - 7.5 * q)},${n(y + 3 * q)} L${n(x - 3 * q)},${n(y - 3.5 * q)} L${n(x + 3 * q)},${n(y - 3.5 * q)} L${n(x + 7.5 * q)},${n(y + 3 * q)} Z" fill="${S.cone}"/>`
      + `<ellipse cx="${n(x)}" cy="${n(y - 3.5 * q)}" rx="${3 * q}" ry="${q}" fill="${S.coneHole}"/>`;
  };
  const badge = (x, y, t, fill, ink) => {
    const s = 14 * sc;
    return `<rect x="${n(x - s)}" y="${n(y - s)}" width="${n(2 * s)}" height="${n(2 * s)}" rx="5" fill="${fill}"${fill === S.line ? '' : ` stroke="${S.line}" stroke-width="1.5"`}/>` + label(x, y + 4, t, 11, ink);
  };
  // up: the net sits above the line (their goal). Otherwise below it.
  const goal = (x, y, w, depth, up) => {
    const back = up ? y - depth : y + depth, top = Math.min(y, back);
    let o = `<rect x="${n(x - w / 2)}" y="${n(top)}" width="${n(w)}" height="${depth}" fill="#fff"/>`;
    for (let i = 6; i < w; i += 6) o += `<path d="M${n(x - w / 2 + i)},${n(top)} v${depth}" stroke="${S.net}"/>`;
    for (let j = 5; j < depth; j += 5) o += `<path d="M${n(x - w / 2)},${n(top + j)} h${n(w)}" stroke="${S.net}"/>`;
    o += `<path d="M${n(x - w / 2)},${n(back)} h${n(w)}" stroke="${S.net}" stroke-width="1.5"/>`;
    return o + `<path d="M${n(x - w / 2)},${n(back)} V${n(y)} M${n(x + w / 2)},${n(back)} V${n(y)}" stroke="${S.line}" stroke-width="2"/>`
      + `<path d="M${n(x - w / 2)},${n(y)} h${n(w)}" stroke="${S.line}" stroke-width="4" stroke-linecap="round"/>`;
  };
  const turned = (svg, x, y, i) => { const a = i.rot ?? (i.up === false ? 180 : 0); return a ? `<g transform="rotate(${a} ${n(x)} ${n(y)})">${svg}</g>` : svg; };
  const pole = (x, y) => { const u = L.player / 19; return `<path d="M${n(x)},${n(y)} v${n(-20 * u)}" stroke="${S.line}" stroke-width="${n(2.6 * u)}" stroke-linecap="round"/><ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(5 * u)}" ry="${n(1.8 * u)}" fill="${S.line}"/>`; };
  const dummy = (x, y) => { const u = L.player / 19; return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(u)})" fill="#8992A1"><circle cy="-12" r="3.6"/><path d="M-7.5,-7.500 H7.500 L4.500,5 H-4.500Z"/><path d="M0,5 v4 M-6,9.500 H6" stroke="#8992A1" stroke-width="2.200" stroke-linecap="round"/></g>`; };
  const symbol = i => {
    const [x, y] = at(i.x, i.y);
    switch (i.t) {
      case 'us': return tri(x, y, i.label, S.us, '#fff', '#fff');
      case 'neutral': return tri(x, y, i.label, S.neutral, S.line, S.line, 1);
      case 'them': return disc(x, y, i.label);
      case 'coach': return badge(x, y, 'C', S.line, '#fff');
      case 'server': return badge(x, y, 'S', '#fff', S.line);
      case 'ball': return ball(x, y);
      case 'balls': return [[-6, 3], [3, 3], [12.5, 3], [-1.5, -5.5], [8, -5.5]].map(([a, b]) => ball(x + a, y + b)).join('');
      case 'cone': return cone(x, y);
      case 'goal': return turned(goal(x, y, F.goal * L.k, 14, true), x, y, i);
      case 'minigoal': return turned(goal(x, y, L.player * 1.3, L.player * 0.36, true), x, y, { rot: i.rot ?? (i.up ? 0 : 180) });
      case 'pole': return pole(x, y);
      case 'dummy': return dummy(x, y);
    }
    return '';
  };

  // ---- movement
  const end = p => Array.isArray(p) ? { p: at(p[0], p[1]), r: 0 } : { p: at(byId[p].x, byId[p].y), r: L.player / 2 + L.gap };
  const line = l => {
    if ([l.from, l.to].some(p => !Array.isArray(p) && !byId[p])) return '';   // its player was deleted
    const a = end(l.from), b = end(l.to), c = l.bend ? at(l.bend[0], l.bend[1]) : [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2];
    const N = 120, raw = Array.from({ length: N + 1 }, (_, i) => {
      const t = i / N, u = 1 - t;
      return [0, 1].map(j => u * u * a.p[j] + 2 * u * t * c[j] + t * t * b.p[j]);
    });
    const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const pts = raw.filter(p => far(p, a.p) >= a.r && far(p, b.p) >= b.r);
    if (pts.length < 3) return '';
    const tip = pts[pts.length - 1], len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + far(pts[i], pts[i - 1]));
    const total = len[len.length - 1], hs = 8.5, color = l.t === 'shot' ? S.shot : S.line;
    const before = pts[Math.max(0, len.findIndex(v => v >= total - hs))], ang = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
    const head = `<polygon points="${[0, 0.45, -0.45].map((o, i) => i ? `${n(tip[0] - hs * Math.cos(ang + o))},${n(tip[1] - hs * Math.sin(ang + o))}` : `${n(tip[0])},${n(tip[1])}`).join(' ')}" fill="${color}"/>`;
    let body = pts.filter((_, i) => len[i] <= total - hs * 0.8);
    if (l.t === 'dribble') {
      body = [];
      for (let s = 0; s <= total - 6; s += 1) {          // a wave that settles into a straight tip under the arrowhead
        const i = Math.max(1, len.findIndex(v => v >= s)), f = (s - len[i - 1]) / (len[i] - len[i - 1] || 1);
        const dx = (pts[i][0] - pts[i - 1][0]) / (len[i] - len[i - 1] || 1), dy = (pts[i][1] - pts[i - 1][1]) / (len[i] - len[i - 1] || 1);
        const w = 3.5 * Math.sin(s / 2.6) * Math.max(0, Math.min(1, (total - 12 - s) / 6));
        body.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f - w * dy, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f + w * dx]);
      }
    }
    const d2 = l.bend || l.t === 'dribble' ? body.map(p => n(p[0]) + ',' + n(p[1])).join(' ') : [body[0], body[body.length - 1]].map(p => n(p[0]) + ',' + n(p[1])).join(' ');
    let tag = '';
    if (l.num) {                                          // beside the line, a quarter of the way along, on the side away from the middle
      const i = Math.max(1, len.findIndex(v => v >= total * 0.25)), dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], q = Math.hypot(dx, dy) || 1;
      const r = L.player * 0.36, off = r + 4, side = [1, -1].map(m => [pts[i][0] - m * dy / q * off, pts[i][1] + m * dx / q * off]);
      const mid = [L.w / 2, L.h / 2], [x, y] = far(side[0], mid) >= far(side[1], mid) ? side[0] : side[1];
      tag = `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="#fff" stroke="${S.line}" stroke-width="1.2"/>` + label(x, y + r * 0.45, l.num, n(r * 1.3), S.line);
    }
    return `<polyline points="${d2}" fill="none" stroke="${color}" stroke-width="${S.stroke}" stroke-linejoin="round"${l.t === 'run' ? ' stroke-dasharray="6.5 4.5"' : ''}/>` + head + tag;
  };

  // ---- ground
  const zones = (d.zones || []).map(z => {
    const [x, y] = at(z.x, z.y);
    return `<rect x="${n(x)}" y="${n(y)}" width="${n(z.w * L.k)}" height="${n(z.h * L.k)}" fill="${z.fill === 'neutral' ? S.neutralZone : z.fill === 'dark' || L.grid ? S.zone : S.area}"${z.mark ? ` stroke="${S.line}" stroke-width="1.5" stroke-dasharray="6 5"` : ''}/>`;
  }).join('');
  let ground = `<rect width="${L.w}" height="${n(L.h)}" rx="${n(L.w * S.corner)}" fill="${L.grid ? S.area : S.field}"/>` + zones;
  if (L.grid) {
    const [x, y] = at(0, 0), w = d.view.width * L.k, h = d.view.length * L.k;
    ground += `<rect x="${x}" y="${y}" width="${n(w)}" height="${n(h)}" fill="none" stroke="${S.line}" stroke-width="1.5" stroke-dasharray="6 5"/>`;
  } else {
    const k = L.k, W = d.view.width, D = L.depth, c = W / 2;
    // One end of the field. flip draws it from the bottom line up.
    const end = flip => {
      const P = (x, y) => at(x, flip ? D - y : y).map(n).join(','), s = flip ? 1 : 0;
      let p = `M${P(0, D)} L${P(0, 0)} L${P(W, 0)} L${P(W, D)}`;
      for (const [w, h] of [F.box, F.six]) p += ` M${P(c - w / 2, 0)} L${P(c - w / 2, h)} L${P(c + w / 2, h)} L${P(c + w / 2, 0)}`;
      const a = Math.sqrt(F.circle ** 2 - (F.box[1] - F.spot) ** 2);
      p += ` M${P(c - a, F.box[1])} A${n(F.circle * k)},${n(F.circle * k)} 0 0 ${s} ${P(c + a, F.box[1])}`;
      p += ` M${P(0, 1)} A${n(k)},${n(k)} 0 0 ${s} ${P(1, 0)} M${P(W - 1, 0)} A${n(k)},${n(k)} 0 0 ${s} ${P(W, 1)}`;
      let dots = [P(c, F.spot)], ring = '';
      if (D > F.half) { p += ` M${P(0, F.half)} L${P(W, F.half)}`; dots.push(P(c, F.half)); }
      if (D > F.half - F.circle) { const [x, y] = P(c, F.half).split(','); ring = `<circle cx="${x}" cy="${y}" r="${n(F.circle * k)}"/>`; }
      return `<g fill="none" stroke="${S.paint}" stroke-width="3"><path d="${p}"/>${ring}</g>` + dots.map(q => { const [x, y] = q.split(','); return `<circle cx="${x}" cy="${y}" r="2.3" fill="${S.paint}"/>`; }).join('');
    };
    ground += d.view.full ? end(false) + end(true) : end(!!d.view.flip);
  }

  const layer = f => items.filter(f).map(symbol).join('');
  const props = ['goal', 'minigoal', 'cone', 'pole', 'dummy'];
  const clip = clipName || 'clip' + Math.round(L.h * 10);   // the center circle runs off the bottom of a half field
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.w} ${n(L.h)}" font-family="Inter,sans-serif">`
    + `<clipPath id="${clip}"><rect width="${L.w}" height="${n(L.h)}" rx="${n(L.w * S.corner)}"/></clipPath><g clip-path="url(#${clip})">`
    + ground + layer(i => props.includes(i.t)) + (d.lines || []).map(line).join('') + layer(i => !props.includes(i.t) && i.t !== 'ball') + layer(i => i.t === 'ball') + '</g></svg>';
}

/** Things to look at before a diagram is done. Warnings, never blocks. */
export function check(d, S = STYLE) {
  const L = layout(d.view, S), out = [], players = (d.items || []).filter(i => ['us', 'them', 'neutral', 'coach', 'server'].includes(i.t));
  players.forEach((a, i) => players.slice(i + 1).forEach(b => {
    if (Math.hypot(a.x - b.x, a.y - b.y) * L.k < L.player) out.push(`${a.label || a.t} and ${b.label || b.t} are touching`);
  }));
  if (!(d.items || []).some(i => i.t === 'ball' || i.t === 'balls')) out.push('Where does the ball start? There is no ball yet.');
  if (!(d.lines || []).length) out.push('Is the key action drawn? There are no lines yet.');
  return out;
}
