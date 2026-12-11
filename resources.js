'use strict';
// Resources for a week or a season phase: what to read, watch or do. Pointers only, never copies of a book.

const RESOURCE_KINDS = { read: 'Read', watch: 'Watch', do: 'Do', link: 'Link' };
// Starting suggestions for weekly themes, from the written season plan. Any words can be typed instead.
const THEME_IDEAS = ['First Touch & Awareness', 'Defending Starts With Shape', 'Supporting the Ball Carrier', 'Receiving Under Pressure',
  'Compactness & Cover', 'Combination Play', 'Reading the Transition Moment', 'Speed of Play', 'First Touches in the Box',
  'Decision-Making Under Pressure', 'Finishing the Attack', 'Pressing Triggers', 'Composure in the Box', 'Tempo Control',
  'Winning Moments', 'Composure at Speed', 'Game Management', 'Player Ownership'];

async function loadResources(seasonId) {
  const shelf = await q(db.from('resources').select('*').eq('team_id', state.teamId).order('title'));
  const uses = await q(db.from('resource_uses').select('*').eq('season_id', seasonId));
  return { seasonId, shelf, uses };
}

const withResource = (res, uses) => uses.map(u => ({ ...u, resource: res.shelf.find(r => r.id === u.resource_id) })).filter(u => u.resource);
const weekUses = (res, week) => withResource(res, res.uses.filter(u => u.week_of === week));
const phaseUses = (res, phase) => phase ? withResource(res, res.uses.filter(u => u.phase_id === phase.id)) : [];

const resourceRows = (items, note) => items.map(u => h('div', { class: 'resource' },
  h('div', {}, h('strong', {}, RESOURCE_KINDS[u.resource.kind] + ': '), u.resource.title, u.note && ', ' + u.note,
    note && h('span', { class: 'muted' }, ' · ' + note), isHead() && !u.families && h('span', { class: 'muted' }, ' · Coaches only')),
  u.resource.url && h('a', { href: u.resource.url, target: '_blank', rel: 'noopener noreferrer' }, u.resource.kind === 'watch' ? 'Open the video ↗' : 'Open ↗'),
  isHead() && removeBtn(u.resource.title + ' from here', () => q(db.from('resource_uses').delete().eq('id', u.id)))));

// Attach something already on the shelf, or add a new thing to it. target is { week_of } or { phase_id }.
function addResource(res, target, key) {
  if (!isHead()) return null;
  const from = res.shelf.length > 0 && pick('From your shelf', 'shelf', [['', 'Something new'], ...res.shelf.map(r => [r.id, r.title])]);
  const fresh = h('div', { class: 'add' },
    field('Title', { name: 'title', maxLength: 120, placeholder: 'Book, video or task' }),
    pick('Type', 'kind', Object.entries(RESOURCE_KINDS)),
    field('Link (optional)', { name: 'url', type: 'url', maxLength: 500, placeholder: 'https://' }));
  from && from.querySelector('select').addEventListener('change', e => {
    fresh.hidden = !!e.target.value;
    fresh.querySelectorAll('input,select').forEach(i => { i.disabled = !!e.target.value; });
  });
  return fold(key, {}, 'Add a resource', h('form', { class: 'add', onsubmit: onSubmit(async v => {
      let id = v.shelf;
      if (!id) {
        const title = (v.title || '').trim();
        const url = (v.url || '').trim() || null;
        if (!title) throw new Error('Give the resource a title.');
        if (url && !/^https?:\/\//i.test(url)) throw new Error('A link needs to start with http or https.');
        id = res.shelf.find(r => r.title.toLowerCase() === title.toLowerCase() && r.url === url)?.id
          || (await q(db.from('resources').insert({ team_id: state.teamId, title, kind: v.kind, url }).select('id').single())).id;
      }
      await q(db.from('resource_uses').insert({ team_id: state.teamId, season_id: res.seasonId, resource_id: id, ...target,
        note: v.note.trim() || null, families: v.families === 'on' }));
      state.open.delete(key);
    }, 'Added.') },
    from, fresh,
    field('Note (optional)', { name: 'note', maxLength: 200, placeholder: 'Ch. 12, 16, 21' }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'families', checked: true }), ' Include for players and families'),
    h('button', { class: 'primary' }, 'Add')));
}

// A plain message to paste into Spond or any team chat. Edit it before copying.
function familyMessage(week, theme, items) {
  const lines = items.filter(u => u.families).map(u => [RESOURCE_KINDS[u.resource.kind] + ': ' + u.resource.title + (u.note ? ', ' + u.note : ''), u.resource.url]
    .filter(Boolean).join('\n'));
  if (!lines.length) return null;
  const day = new Date(week + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return ['Player work for the week of ' + day + (theme ? ': ' + theme : ''), ...lines].join('\n\n');
}

function familyBox(week, theme, items, key) {
  const message = familyMessage(week, theme, items);
  if (!message) return null;
  const box = h('textarea', { rows: 8, value: message, 'aria-label': 'Message for players and families' });
  const status = h('span', { class: 'muted', role: 'status' });
  const copy = async () => {
    try { await navigator.clipboard.writeText(box.value); status.textContent = 'Copied. Paste it into Spond.'; }
    catch { box.select(); status.textContent = 'Press and hold to copy.'; }
  };
  return fold(key, {}, 'Message for Spond', h('div', { class: 'add' }, box,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'secondary', onclick: copy }, 'Copy'), status)));
}

// Everything for one week: its own resources, plus the ones that run all phase.
function weekResources(res, week, phase, theme, key) {
  const all = [...weekUses(res, week), ...phaseUses(res, phase)];
  return h('div', { class: 'resources' },
    resourceRows(weekUses(res, week)),
    resourceRows(phaseUses(res, phase), 'All phase'),
    !all.length && h('div', { class: 'muted' }, '0 resources.'),
    addResource(res, { week_of: week }, key + '-add'),
    familyBox(week, theme, all, key + '-msg'));
}

// The shelf itself, to tidy up.
function shelfFold(res) {
  if (!isHead() || !res.shelf.length) return null;
  return fold('shelf-' + state.teamId, {}, 'Resource shelf (' + res.shelf.length + ')', res.shelf.map(r => h('div', { class: 'resource' },
    h('div', {}, h('strong', {}, RESOURCE_KINDS[r.kind] + ': '), r.title),
    removeBtn(r.title + ' from the shelf and every week that uses it', () => q(db.from('resources').delete().eq('id', r.id))))));
}
