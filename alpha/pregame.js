'use strict';
// Game day: the pregame warm-up routine and up to three keys for each game.
// One team routine is used by every game. The head coach can change it for a single game.

const KEY_RATINGS = { not_yet: 'Not yet', sometimes: 'Sometimes', usually: 'Usually' };

const loadPregame = teamId => q(db.from('pregame_items').select('*,activities(*)').eq('team_id', teamId)
  .order('position').order('created_at'));

const teamRoutine = items => items.filter(i => !i.game_id);
const gameRoutine = (items, gameId) => items.filter(i => i.game_id === gameId);
// What a game actually uses: its own steps if it has any, otherwise the team routine.
const routineFor = (items, gameId) => gameRoutine(items, gameId).length ? gameRoutine(items, gameId) : teamRoutine(items);
const stepName = i => i.label || i.activities?.name || 'Step';

// The routine card. game is null on the Games tab (the team routine), or one game on its page.
function pregameCard(items, game, library) {
  const own = game ? gameRoutine(items, game.id) : [];
  const steps = game ? routineFor(items, game.id) : teamRoutine(items);
  const editing = isHead() && (!game || own.length > 0); // a game edits only its own copy
  const total = steps.reduce((n, i) => n + (i.minutes || 0), 0);
  const change = (id, values) => q(db.from('pregame_items').update(values).eq('id', id));
  const move = (k, by) => keepPlace(async () => {
    const next = [...steps];
    [next[k], next[k + by]] = [next[k + by], next[k]];
    for (const [n, i] of next.entries()) if (i.position !== n + 1) await change(i.id, { position: n + 1 });
  });

  const row = (i, k) => h('div', { class: 'pg-step' },
    h('span', { class: 'pg-num' }, String(k + 1)),
    i.activities && !i.label
      ? fold('pg-' + i.id, { class: 'grow' }, h('strong', {}, stepName(i)), activityBody(i.activities))
      : h('div', { class: 'grow' }, h('strong', {}, stepName(i))),
    h('span', { class: 'muted' }, [i.minutes && i.minutes + ' min', i.led_by].filter(Boolean).join(' · ')),
    editing && h('span', { class: 'pg-tools' },
      h('button', { type: 'button', class: 'link', disabled: k === 0, 'aria-label': 'Move up ' + stepName(i), onclick: () => move(k, -1) }, '↑'),
      h('button', { type: 'button', class: 'link', disabled: k === steps.length - 1, 'aria-label': 'Move down ' + stepName(i), onclick: () => move(k, 1) }, '↓'),
      removeBtn(stepName(i), () => q(db.from('pregame_items').delete().eq('id', i.id)))));

  const addForm = () => {
    // Warm-ups first: they are what a pregame routine is mostly made of.
    const open = (library || []).filter(a => !a.retired_at).sort((x, y) => (y.block === 'warmup') - (x.block === 'warmup') || x.name.localeCompare(y.name));
    return h('form', { class: 'add row', onsubmit: onSubmit(v => {
        const label = v.label.trim();
        if (!label && !v.activity) throw new Error('Pick an activity or type a step.');
        return q(db.from('pregame_items').insert({ team_id: state.teamId, game_id: game?.id || null,
          activity_id: v.activity || null, label: label || null, minutes: Number(v.minutes) || null,
          led_by: v.led_by.trim() || null, position: steps.length + 1 }));
      }, 'Step added.') },
      field('Step', { name: 'label', maxLength: 80, placeholder: 'Dynamic warm-up' }),
      open.length > 0 && pick('Or from the library', 'activity', [['', 'None'], ...open.map(a => [a.id, (a.block === 'warmup' ? 'Warm-up: ' : '') + a.name])], ''),
      field('Minutes', { name: 'minutes', type: 'number', min: 1, max: 90, inputMode: 'numeric' }),
      field('Led by', { name: 'led_by', maxLength: 60, placeholder: 'Captains' }),
      h('button', { class: 'primary' }, 'Add step'));
  };

  const copyForGame = () => keepPlace(async () => {
    const rows = teamRoutine(items).map((i, n) => ({ team_id: state.teamId, game_id: game.id, activity_id: i.activity_id,
      label: i.label, minutes: i.minutes, led_by: i.led_by, position: n + 1 }));
    if (!rows.length) throw new Error('Build the team routine on the Games tab first.');
    await q(db.from('pregame_items').insert(rows));
  }, 'This game now has its own copy. Change it here.');
  const backToTeam = () => {
    if (confirm('Go back to the team routine for this game? This game’s changes are removed.'))
      keepPlace(() => q(db.from('pregame_items').delete().eq('game_id', game.id)), 'Back to the team routine.');
  };

  return h('div', { class: 'card pregame' },
    h('h2', {}, 'Pregame routine'),
    h('p', { class: 'muted' }, game
      ? (own.length ? 'Changed for this game.' : 'The team routine, used every game.')
      : 'Every game uses this. You can change it for a single game on that game’s page.'),
    steps.length ? steps.map(row) : h('p', { class: 'muted' }, game ? 'No routine yet. Build it on the Games tab.' : 'No steps yet.'),
    steps.length > 0 && h('div', { class: 'muted' }, total + ' min'),
    editing && addForm(),
    game && isHead() && (own.length
      ? h('button', { type: 'button', class: 'link', onclick: backToTeam }, 'Back to the team routine')
      : teamRoutine(items).length > 0 && h('button', { type: 'button', class: 'secondary', onclick: copyForGame }, 'Change for this game')));
}

// Up to three keys for one game. The head coach writes them; everyone sees them.
function keysCard(g) {
  const keys = (g.keys || []).filter(Boolean);
  if (!isHead()) return keys.length ? h('div', { class: 'card keys' }, h('h2', {}, 'Keys for this game'),
    h('ol', {}, keys.map(k => h('li', {}, k)))) : null;
  const inputs = [0, 1, 2].map(n => h('input', { maxLength: 80, value: keys[n] || '', 'aria-label': 'Key ' + (n + 1),
    placeholder: ['Win the second ball', 'Play forward when we can', 'Talk on defense'][n] }));
  return h('div', { class: 'card keys' }, h('h2', {}, 'Keys for this game'),
    h('p', { class: 'muted' }, 'Up to three things to work on. Coaches see them before the game and rate them after.'),
    h('form', { class: 'add', onsubmit: onSubmit(() => {
        const list = inputs.map(i => i.value.trim()).filter(Boolean);
        return q(db.from('games').update({ keys: list.length ? list : null }).eq('id', g.id));
      }, 'Keys saved.') },
      inputs.map((i, n) => h('label', {}, 'Key ' + (n + 1), i)),
      h('button', { class: 'primary' }, 'Save keys')));
}

// In a coach's game notes: how did each key go?
function keyRatingFields(g, n = {}) {
  const keys = (g.keys || []).filter(Boolean);
  if (!keys.length) return null;
  return h('fieldset', { class: 'wide key-ratings' }, h('legend', {}, 'How did the keys go?'),
    keys.map((k, i) => h('div', { class: 'key-rate' }, h('div', {}, h('strong', {}, k)),
      h('div', { class: 'pair' }, Object.entries(KEY_RATINGS).map(([v, label]) =>
        h('label', { class: 'check' }, h('input', { type: 'radio', name: 'key' + i, value: v, checked: n.key_ratings?.[i] === v }), label))))));
}
const keyRatingsFrom = (g, v) => {
  const keys = (g.keys || []).filter(Boolean);
  return keys.length ? keys.map((_, i) => v['key' + i] || '') : null;
};
const keyRatingLines = (g, n) => (g.keys || []).filter(Boolean)
  .map((k, i) => n.key_ratings?.[i] && [k, KEY_RATINGS[n.key_ratings[i]]]).filter(Boolean);
