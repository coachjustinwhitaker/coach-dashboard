// What a drawing says about the activity: stage names, equipment, players, size, and the symbols for the Key.
import { FIELDS } from './diagram-engine.js';

// A progression starts a new number. Phases are moments of the same rep and sit under it.
export const starts = (doc, i) => i === 0 || doc.stages[i].kind !== 'phase';
export function labelOf(doc, i) {
  if (i < 0) return 'Setup';
  const st = doc.stages, first = j => starts(doc, j), from = st.reduce((a, _, j) => j <= i && first(j) ? j : a, 0), after = st.findIndex((_, j) => j > from && first(j)), size = (after < 0 ? st.length : after) - from;
  const n = st.filter((_, j) => j <= i && first(j)).length, many = st.some((_, j) => j && first(j));
  return [many ? String(n) : '', size > 1 ? 'Phase ' + (i - from + 1) : '', st[i].name].filter(Boolean).join(' · ') || 'Drawing';
}
// Every picture the drawing makes, in order. Setup is the first stage with the movement taken out.
export const pictures = doc => [...(doc.setup ? [-1] : []), ...doc.stages.keys()].map(n => {
  const label = labelOf(doc, n);
  return { n, d: n < 0 ? { ...doc.stages[0].d, lines: [] } : doc.stages[n].d, label: label === 'Drawing' ? 'Movement' : /^\d+$/.test(label) ? label + ' · Step ' + label : label };
});

// Equipment is the most any one stage shows, so a cone that stays down for three stages counts once.
const most = (doc, t) => Math.max(0, ...doc.stages.map(s => s.d.items.filter(i => i.t === t).length));
export function needs(doc) {
  const m = t => most(doc, t), say = (n, one, more = one + 's') => n ? `${n} ${n === 1 ? one : more}` : '';
  const teams = ['us', 'them', 'neutral'].filter(m).length;
  return [say(m('cone'), 'cone'), say(m('goal'), 'full-size goal'), say(m('minigoal'), 'small goal'), say(m('pole'), 'pole'), say(m('dummy'), 'mannequin'), m('balls') ? 'supply of balls' : say(m('ball'), 'ball'), teams > 1 ? `pinnies in ${teams} colors` : ''].filter(Boolean).join(', ');
}
export const fieldName = v => v.kind === 'grid' ? `${v.width} × ${v.length} yds` : `${v.format || '11v11'} · ${v.full ? 'Full field' : v.depth > FIELDS[v.format || '11v11'].half ? 'Half field' : 'Goal end'}`;
// The activity form's own field names, so the coach can check them there.
export function facts(doc) {
  const v = doc.stages[0].d.view, grid = v.kind === 'grid', all = doc.stages.flatMap(s => s.d.items);
  const players = Math.max(0, ...doc.stages.map(s => s.d.items.filter(i => ['us', 'them', 'neutral'].includes(i.t)).length));
  return { equipment: needs(doc), players_min: players || null, players_max: players || null, width_yd: grid ? v.width : null, length_yd: grid ? v.length : null,
    anchor: grid ? 'anywhere' : 'goal', space: grid ? null : v.full ? 'full' : v.depth > FIELDS[v.format || '11v11'].half ? 'half' : 'quarter',
    full_goals: Math.min(2, most(doc, 'goal')), small_goals: most(doc, 'minigoal'), keeper: all.some(i => i.label === 'GK') };
}

// Numbered players on our team, in order, the keeper last. A number on a player means a position, so each one can have a job.
// The jobs are plain text on the drawing: doc.points = { '8': 'Check in, then get out of the way.' }, one point per line.
export const positions = doc => [...new Set(doc.stages.flatMap(s => s.d.items.filter(i => i.t === 'us' && i.label).map(i => i.label)))]
  .sort((a, b) => (+a || 99) - (+b || 99) || a.localeCompare(b));
export const theOne = label => label === 'GK' ? 'the keeper' : 'the ' + label;
export const jobOf = (doc, label) => (doc.points?.[label] || '').trim();
