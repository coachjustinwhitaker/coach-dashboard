'use strict';
// Pure date and block math, no page or database code.
const BLOCKS = { ball: 'B1 · Me & the Ball', teammates: 'B2 · Me & my Teammates', defending: 'B3 · Me & my Teammates Defending',
  game: 'B4 · Me & the Game', moment: 'B5 · Me & the Moment', flex: 'Flex', scrimmage: 'Scrimmage', warmup: 'Warm-up', specialty: 'Specialty' };
// Flex and Scrimmage are practice types, not blocks: no level, no standards, no block counts.
const isBlock = b => b in BLOCKS && !['flex', 'scrimmage', 'warmup', 'specialty'].includes(b);
// What an activity can be filed under: the blocks, Flex, Warm-up and Scrimmage (a closing game).
// A Scrimmage practice type has no activities; a scrimmage activity sits inside any practice.
// On an activity, "flex" means it fits any practice (a water break, a huddle, a plain game); a Flex practice is something else.
const actBlockName = k => k === 'flex' ? 'Any block' : BLOCKS[k];
const ACTIVITY_BLOCKS = Object.keys(BLOCKS).filter(k => k !== 'specialty').map(k => [k, actBlockName(k)]);
// Skill areas per block (the standards' area names, the same at every age). Activities are tagged with these.
const SKILL_AREAS = {
  warmup: ['Moving'],
  ball: ['Perception & Preparation', 'Controlling', 'Protecting', 'Driving', 'Dribbling', 'Passing', 'Shooting', 'Decision-Making'],
  teammates: ['Supporting', 'Technique for Combination Play', 'Decision-Making', 'Perception & Preparation', 'Passing & Movement'],
  defending: ['Perception & Preparation', 'Covering', 'Shape & Line Management', 'Defensive Decision-Making', 'Denying the Finish'],
  game: ['Perception & Awareness', 'Reaction & Speed', 'Decision-Making'],
  moment: ['Recognizing the Moment', 'Movement in the Box', 'Executing Final Actions', 'Composure & Ownership', 'Preparation & Body Shape'] };
// What a practice can be: the five blocks, Flex or a Scrimmage. Warm-up is only a library category.
// Blocks come online with age: U6 plays B1, U7-U8 B1 and B2, U9-U10 B1 to B3, U11-U12 B1 to B4. An age not listed here has all five.
const AGE_BLOCKS = { u6: ['ball'],
  u7: ['ball', 'teammates'], u8: ['ball', 'teammates'],
  u9: ['ball', 'teammates', 'defending'], u10: ['ball', 'teammates', 'defending'],
  u11: ['ball', 'teammates', 'defending', 'game'], u12: ['ball', 'teammates', 'defending', 'game'] };
const ageHasBlock = (age, b) => !isBlock(b) || !AGE_BLOCKS[(age || '').toLowerCase()] || AGE_BLOCKS[(age || '').toLowerCase()].includes(b);
// A season mix without the blocks this age doesn't have yet.
const ageMix = (age, mix) => Object.fromEntries(Object.entries(mix).filter(([k]) => ageHasBlock(age, k)));
// The choices for one practice. A block it already has stays listed, so nothing changes by being opened.
const practiceTypes = (age, current) => Object.entries(BLOCKS).filter(([k]) => k !== 'warmup' && k !== 'specialty' && (k === current || ageHasBlock(age, k)));
// A specialty session is an extra training outside the regular schedule, made from its own schedule day.
const isSpecialty = s => s?.block === 'specialty';
// The schedule day a session comes from: its own for a specialty session, else the weekly practice that day.
const sessionRule = (s, rules) => s.rule_id ? rules.find(r => r.id === s.rule_id) : rules.find(r => r.season_id === s.season_id && r.kind === 'practice'
  && r.weekday === new Date(s.session_on + 'T12:00').getDay() && (!r.effective_from || r.effective_from <= s.session_on) && (!r.effective_to || r.effective_to >= s.session_on));
const LEVELS = { intro: 'Introduction', dev: 'Development', app: 'Application' };
// Starting mix per 36 sessions.
const DEFAULT_MIX = { ball: 8, teammates: 8, defending: 7, game: 6, moment: 5, flex: 2 };
// How far into the season a block may first appear.
const OPENS_AT = { game: 0.33, moment: 0.45 };

const dayNum = iso => Date.parse(iso + 'T00:00:00Z') / 86400000;
const isoDay = n => new Date(n * 86400000).toISOString().slice(0, 10);
const weekday = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
const mondayOf = iso => isoDay(dayNum(iso) - (weekday(iso) + 6) % 7);

// Every practice date in the season, skipping breaks.
function practiceDates(start, end, rules, breaks) {
  const out = [];
  for (let d = dayNum(start); d <= dayNum(end); d++) {
    const iso = isoDay(d);
    if (breaks.some(b => iso >= b.starts_on && iso <= b.ends_on)) continue;
    if (rules.some(r => r.kind === 'practice' && r.weekday === weekday(iso) && iso >= r.effective_from && (!r.effective_to || iso <= r.effective_to))) out.push(iso);
  }
  return out;
}

// Share n sessions between blocks in the same proportion as the mix.
function scaleMix(mix, n) {
  const total = Object.values(mix).reduce((a, b) => a + b, 0);
  if (!total) return {};
  const parts = Object.entries(mix).map(([k, v]) => ({ k, whole: Math.floor(v * n / total), rest: v * n / total % 1 }));
  let left = n - parts.reduce((a, p) => a + p.whole, 0);
  [...parts].sort((a, b) => b.rest - a.rest).forEach(p => { if (left > 0) { p.whole++; left--; } });
  return Object.fromEntries(parts.map(p => [p.k, p.whole]));
}

// Returns one block per date. fixed: { index: block } for practices already set (past, planned or set by hand);
// they count toward the mix and the spiral fills the rest around them.
function spiral(dates, mix, ballFirst, fixed = {}) {
  const n = dates.length;
  const left = scaleMix(mix, n);
  const out = new Array(n).fill(null);
  for (const [i, b] of Object.entries(fixed)) { out[i] = b; if (left[b] > 0) left[b]--; }
  const take = (i, block) => { if (out[i] === null && left[block] > 0) { out[i] = block; left[block]--; } };
  // Flex goes at the very end.
  for (let i = n - 1; i >= 0 && left.flex > 0; i--) take(i, 'flex');
  if (ballFirst) {
    const weeks = [...new Set(dates.map(mondayOf))].slice(0, 2);
    const second = ['teammates', 'defending'];
    weeks.forEach(week => {
      const slots = dates.map((d, i) => i).filter(i => mondayOf(dates[i]) === week);
      take(slots[0], 'ball');
      if (slots.length > 1) take(slots[1], second.shift());
    });
  }
  const total = { ...left };
  const used = {};
  for (let i = 0; i < n; i++) {
    if (out[i]) continue;
    const open = Object.keys(left).filter(k => k !== 'flex' && left[k] > 0);
    const started = open.filter(k => i >= (OPENS_AT[k] || 0) * n);
    let pool = started.length ? started : open;
    const fresh = pool.filter(k => k !== out[i - 1]);
    if (fresh.length) pool = fresh;
    // Once a week where possible: skip blocks already in this week, unless that empties the pool.
    const week = mondayOf(dates[i]);
    const inWeek = new Set(out.filter((b, j) => b && mondayOf(dates[j]) === week));
    const unused = pool.filter(k => !inWeek.has(k));
    if (unused.length) pool = unused;
    // Pick the block furthest behind where it should be by now.
    const behind = k => {
      const from = (OPENS_AT[k] || 0) * n;
      return total[k] * Math.max(0, i + 1 - from) / (n - from) - (used[k] || 0);
    };
    const best = pool.reduce((a, b) => behind(b) > behind(a) ? b : a);
    take(i, best);
    used[best] = (used[best] || 0) + 1;
  }
  return out;
}
if (typeof module !== 'undefined') module.exports = { dayNum, isoDay, mondayOf, practiceDates, scaleMix, spiral, ageMix, ageHasBlock, DEFAULT_MIX, BLOCKS, LEVELS, isBlock };
