// Drafts of the 15 diagrams that didn't show what they teach (Dec 24). Plain drawings: open them in the drawing tool and change anything.
// node tools/diagrams/drawings/redraws.mjs  checks them and writes redraws.json
import { layout } from '../../../draw/diagram-engine.js';
import fs from 'fs';
const P = (t, id, x, y, label) => ({ t, id, x, y, ...(label ? { label } : {}) });
const us = (...a) => P('us', ...a), them = (...a) => P('them', ...a), neutral = (...a) => P('neutral', ...a), coach = (x, y) => P('coach', 'c', x, y);
const cones = (...p) => p.map(([x, y]) => ({ t: 'cone', x, y })), mini = (x, y, rot) => ({ t: 'minigoal', x, y, rot }), goal = (x, y, rot = 0) => ({ t: 'goal', x, y, rot });
const L = t => (from, to, o = {}) => ({ t, from, to, ...o }), pass = L('pass'), run = L('run'), dribble = L('dribble'), shot = L('shot');
const grid = (w, l) => ({ kind: 'grid', width: w, length: l }), corners = (w, l) => cones([0, 0], [w, 0], [0, l], [w, l]);
const line = (x, y, w, h) => ({ x, y, w, h, fill: 'area', mark: true });
const out = {};
function make(slug, name, view, ballAt, items, lines, zones = []) {
  const l = layout(view), size = l.player / l.k, who = items.find(i => i.id === ballAt);
  const ball = { t: 'ball', x: +(who.x + size * (who.t === 'them' ? .52 : .58)).toFixed(1), y: +(who.y + size * .32).toFixed(1) };
  out[slug] = { id: 'redraw-' + slug, name, setup: true, stages: [{ name: '', d: { view, zones, items: [...items, ball], lines } }] };
}

// Beat a defender: the dribble goes round him and out through the gate.
make('street-skills-showdown', 'Street Skills Showdown', grid(8, 20), 'b', [...corners(8, 20), ...cones([2.6, 0], [5.4, 0], [2.6, 20], [5.4, 20]), us('b', 4.6, 13.5), them('r', 4.1, 8.6)],
  [dribble('b', [4, .9], { bend: [-.6, 8.4] })]);
// Win it, then drive: Blue are the three who press, since the points are about what they do when they win it.
make('rondo-5v3-drive-the-gate', 'Win It, Drive the Gate', grid(15, 15), 'r1', [...corners(15, 15), ...cones([5.6, 0], [9.4, 0]), them('r1', 0, 11), them('r2', 0, 4.5), them('r3', 15, 4.5), them('r4', 15, 11), them('r5', 7.5, 15), us('b1', 4.2, 7.2), us('b2', 10.8, 6.6), us('b3', 10, 11.2)],
  [pass('r1', [6, 10.2]), run('b1', [5.8, 9.2]), dribble([7, 9.3], [7.5, .7])]);
// One attacker, two goals: the through ball, the drive, then the goal he picked.
make('breakaway-decision-game', 'Pick Your Goal', grid(40, 36), 'c', [...corners(40, 36), mini(9, 0, 0), mini(40, 9, 90), them('k1', 8, 2.8, 'GK'), them('k2', 37.2, 9.8, 'GK'), us('b', 18, 32), coach(27, 33)],
  [pass('c', [21.4, 24.6]), run('b', [20, 25.4]), dribble([20.6, 23.4], [20.4, 13.6]), shot([19.4, 12.2], [10.6, 1])]);
// Receive on the back foot, drive about 10 yards, finish.
make('receive-drive-shoot', 'Receive, Drive, Shoot', grid(40, 36), 'c', [...corners(40, 36), mini(9, 0, 0), mini(40, 9, 90), us('b', 17, 31), us('b2', 30, 33), coach(28, 22)],
  [pass('c', 'b'), dribble('b', [15.6, 18.6]), shot([15, 17], [9.7, 1])]);
// A loose ball drops, the first Blue there finishes early.
make('finishing-chaos-game', 'Finishing Chaos', grid(44, 40), 'c', [...corners(44, 40), mini(12, 0, 0), mini(44, 9, 90), them('k1', 10.8, 2.9, 'GK'), them('k2', 41.2, 9.8, 'GK'), us('b1', 15, 25), us('b2', 29, 18), us('b3', 25, 29), us('b4', 36, 22), them('r1', 25, 13), them('r2', 11, 18.5), them('r3', 33, 13), them('r4', 31, 25), coach(4, 33)],
  [pass('c', [20.4, 19.4], { bend: [8, 21] }), run('b1', [19.2, 20.6]), shot([20.6, 17.6], [13, 1])]);
// Coach serves, Blue gets there first and goes to goal. Red is a step late.
make('win-the-second-ball', 'Win the Second Ball', grid(10, 10), 'c', [...corners(10, 10), mini(5, 0, 0), mini(5, 10, 180), coach(0, 6.8), us('b1', 1.8, 2), us('b2', 3, 9), them('r1', 9.3, 3.4), them('r2', 8.6, 8.4)],
  [pass('c', [4.6, 5.8]), run('b1', [4, 4.6]), run('r1', [6.6, 5.1]), shot([4.9, 4.7], [5, .7])]);
// Blue defends close together at the bottom, wins it, and goes the other way.
make('4v4-two-in-the-final-third', 'Stay Connected', grid(30, 35), 'r3', [...corners(30, 35), ...cones([0, 11.7], [30, 11.7], [0, 23.3], [30, 23.3]), mini(15, 0, 0), mini(15, 35, 180), us('b1', 10.5, 26.4), us('b2', 15.8, 28.4), us('b3', 13, 31.6), us('b4', 20, 32), them('r1', 6, 29.6), them('r2', 24, 28.6), them('r3', 24, 17), them('r4', 8, 17.4)],
  [pass('r3', [18.6, 24.8]), run('b2', [18, 26]), dribble([17.4, 23.6], [15.2, 9.4])], [line(0, 11.7, 30, 11.6)]);
// Blue presses: one closes the ball, one steps into the lane to the middle player.
make('the-pit', 'The Pit', grid(18, 18), 'r1', [...corners(18, 18), mini(9, 0, 0), mini(9, 18, 180), mini(0, 9, 270), mini(18, 9, 90), them('r1', 2.4, 9), them('r2', 10.4, 9), them('r3', 15.6, 9), us('b1', 6, 4.6), us('b2', 8.4, 13.6), us('b3', 13.2, 12)],
  [run('b1', [3.7, 7.4]), pass('r1', [6.9, 9]), run('b2', [7.4, 10.2])]);
// The one in the middle reads the pass and steps into the lane.
make('rondo-4v1-press-and-intercept', 'Press and Intercept', grid(8, 8), 'r1', [...corners(8, 8), them('r1', 0, 4), them('r2', 4, 0), them('r3', 8, 4), them('r4', 4, 8), us('b', 4.4, 3.9)],
  [pass('r1', [2, 6]), run('b', [2.5, 5.5])]);
// Everyone shows: check to the ball, pass, move. All three touch it before the goal.
make('3v3-everybody-plays', 'Show for the Ball', grid(30, 35), 'b1', [...corners(30, 35), mini(15, 0, 0), mini(15, 35, 180), us('b1', 7, 28), us('b2', 26, 17), us('b3', 8, 9), them('r1', 14, 21.4), them('r2', 25.6, 11.6), them('r3', 9.6, 14)],
  [pass('b1', [20.4, 24.4], { num: 1 }), run('b2', [22, 23]), pass([20.6, 22.4], [15.8, 11.6], { num: 2 }), run('b3', [14, 10.4]), shot([15.6, 9.6], [15.2, 1.2])]);
// The split goes between Red's line, comes back, and Blue shoots.
make('split-the-lines-then-shoot', 'Split the Lines, Then Shoot', grid(30, 36), 'b1', [...corners(30, 36), goal(15, 0), goal(15, 36, 180), us('b1', 6, 8), us('b2', 15, 8), us('b3', 24, 8), them('r1', 3.4, 15.4), them('r2', 17.4, 15.4), them('r3', 25.4, 15.4), us('b4', 9, 23), us('b5', 17, 23), us('b6', 25, 23), them('r4', 6, 30), them('r5', 14, 30), them('r6', 23, 30), them('k', 16.4, 2.4, 'GK'), us('g', 15, 33.8, 'GK')],
  [pass('b1', 'b4', { num: 1 }), pass('b4', 'b2', { num: 2 }), shot('b2', [12.6, .8])]);
// Through the neutral on the line, and Blue is already running into the next zone.
make('play-through-the-neutral', 'Play Through the Neutral', grid(30, 40), 'b1', [...corners(30, 40), ...cones([0, 13.3], [30, 13.3], [0, 26.7], [30, 26.7]), mini(15, 0, 0), mini(15, 40, 180), neutral('n1', 20, 26.7), neutral('n2', 10, 13.3), us('b1', 11, 36), us('b2', 6, 30), us('b3', 25, 33), them('r1', 13.4, 29.6), them('r2', 19, 19.4), them('r3', 16, 8)],
  [pass('b1', 'n1', { num: 1 }), run('b2', [9.4, 21.6]), pass('n1', [11.4, 21.6], { num: 2 })], [line(0, 13.3, 30, 13.4)]);
// Two against one: give it, run past on the outside, get it back, finish.
make('spot-the-two-on-one', 'Spot the Two on One', grid(20, 30), 'b1', [...corners(20, 30), mini(5.5, 0, 0), mini(14.5, 0, 0), mini(5.5, 30, 180), mini(14.5, 30, 180), us('b1', 9, 21), us('b2', 3, 17.4), us('b3', 16.6, 20), us('b4', 13.4, 26), us('b5', 5.6, 26.4), them('r1', 6.6, 15), them('r2', 14.6, 12.4), them('r3', 16.8, 7)],
  [pass('b1', 'b2', { num: 1 }), run('b1', [9.8, 9], { bend: [11.6, 15] }), pass('b2', [8.4, 9.2], { num: 2 }), shot([9, 7.8], [6, 1])]);
// Out wide, into the run, finish. On the real field, since it has a full-size goal.
make('battle-box-fast-break', 'Battle Box: Fast Break', { kind: 'field', format: '11v11', width: 80, depth: 44 }, 'b1', [goal(40, 0), them('k', 39, 2.4, 'GK'), us('b1', 34, 29), us('b2', 45, 31), us('b3', 28, 36), us('b4', 52, 36.4), us('o1', 19, 25), us('o2', 61, 23), them('r1', 31, 14), them('r2', 37.4, 11.4), them('r3', 50, 14), them('r4', 39.4, 23.4)],
  [pass('b1', 'o1', { num: 1 }), run('b2', [44.8, 16.6]), pass('o1', [42.8, 15.4], { num: 2 }), shot([44.2, 14], [42.4, .9])]);
// Three Blue in the attacking third when it's scored: two of them are running there.
make('numbers-forward', 'Numbers Forward', grid(20, 25), 'b1', [...corners(20, 25), ...cones([0, 8.3], [20, 8.3]), mini(5.5, 0, 0), mini(14.5, 0, 0), mini(5.5, 25, 180), mini(14.5, 25, 180), us('b1', 9.6, 20), us('b2', 3.4, 6.4), us('b3', 16.2, 15), us('b4', 11.4, 14), them('r1', 8, 9.8), them('r2', 12.6, 3), them('r3', 18, 9), them('r4', 14.4, 18.6)],
  [pass('b1', 'b2'), run('b4', [10.6, 5.6]), run('b3', [15.4, 6.2]), shot('b2', [5.2, .9])], [line(0, 0, 20, 8.3)]);

// No line runs through a player, nobody touches.
let bad = 0;
for (const [slug, d] of Object.entries(out)) {
  const { view, items, lines } = d.stages[0].d, l = layout(view), r = l.player / l.k / 2, folk = items.filter(i => i.id), by = id => folk.find(i => i.id === id), at = p => Array.isArray(p) ? p : [by(p).x, by(p).y];
  const say = t => { bad++; console.log(slug + ': ' + t); };
  folk.forEach((a, i) => folk.slice(i + 1).forEach(b => { if (Math.hypot(a.x - b.x, a.y - b.y) < r * 2.15) say(`${a.id} and ${b.id} touch`); }));
  for (const n of lines) {
    const a = at(n.from), b = at(n.to), c = n.bend || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (const p of folk) {
      if (p.id === n.from || p.id === n.to) continue;
      let m = 99; for (let t = 0; t <= 1; t += .02) { const u = 1 - t; m = Math.min(m, Math.hypot(u * u * a[0] + 2 * u * t * c[0] + t * t * b[0] - p.x, u * u * a[1] + 2 * u * t * c[1] + t * t * b[1] - p.y)); }
      if (m < r * 1.25) say(`${n.t} runs through ${p.id}`);
    }
  }
}
fs.writeFileSync(new URL('redraws.json', import.meta.url), JSON.stringify(out));
console.log(Object.keys(out).length + ' drawings, ' + bad + ' to fix');
