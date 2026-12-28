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
    i.activities && !i.label
      ? fold('pg-' + i.id, { class: 'grow' }, [h('strong', {}, stepName(i)), i.led_by && h('span', { class: 'muted block' }, i.led_by)], activityBody(i.activities))
      : h('div', { class: 'grow' }, h('strong', {}, stepName(i)), i.led_by && h('span', { class: 'muted block' }, i.led_by)),
    i.minutes && h('span', { class: 'muted pg-min' }, i.minutes + ' min'),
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

  // On a game's page: when to start, so the routine ends at kickoff.
  const startBy = game?.kickoff && total > 0 && minutesAt(game.kickoff) - total;
  const time = steps.length > 0 && total > 0 && h('p', { class: 'muted g-line' }, total + (total === 1 ? ' minute.' : ' minutes.') + (startBy > 0 ? ' Start by ' + clock(String(Math.floor(startBy / 60)).padStart(2, '0') + ':' + String(startBy % 60).padStart(2, '0')) + '.' : ''));
  if (!game) return h('div', { class: 'card pregame' }, steps.length ? steps.map(row) : h('p', { class: 'muted' }, 'No steps yet. Add the first one.'), time, editing && addForm());
  return h('section', { class: 'side-part g-list pregame' },
    h('div', { class: 'g-head' }, h('h2', {}, 'Pregame routine'), isHead() && (own.length
      ? h('button', { type: 'button', class: 'link', onclick: backToTeam }, 'Use the team routine')
      : teamRoutine(items).length > 0 && h('button', { type: 'button', class: 'link', onclick: copyForGame, title: 'Change it for this game only' }, 'Change'))),
    own.length > 0 && h('p', { class: 'muted' }, 'Changed for this game.'),
    steps.length ? steps.map(row) : h('p', { class: 'muted g-line' }, 'No routine yet. ', isHead() ? linkTo('Build it once for every game', 'pregame') : 'Your head coach sets it.'),
    time, editing && addForm());
}

// In a coach's reflection: how each key went.
const keyRatingLines = (g, n) => (g.keys || []).filter(Boolean)
  .map((k, i) => n.key_ratings?.[i] && [k, KEY_RATINGS[n.key_ratings[i]]]).filter(Boolean);
// What a game hands to the next practice, from your own shared answers: keys still at Not yet, then what needs work.
// Never the private "Next time I'll" line. That stays on the game's page and in the journal.
const gameCarry = (g, n) => {
  const notYet = n ? (g.keys || []).filter(Boolean).filter((_, i) => n.key_ratings?.[i] === 'not_yet') : [];
  return [notYet.length > 0 && ['Not yet', notYet.join(', ')], n?.needs_work && ['Needs work', n.needs_work]].filter(Boolean);
};
const gameCarryLines = rows => rows.map(([k, t]) => h('span', { class: 'block' }, h('span', { class: 'muted' }, k + ': '), t));
// The last game played before a day.
const gameBefore = (games, day) => games.filter(g => !g.cancelled && g.played_on < day && g.played_on <= todayIso()).sort((a, b) => b.played_on.localeCompare(a.played_on))[0];
