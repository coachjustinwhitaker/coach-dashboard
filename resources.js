'use strict';
// Resources for a week or a season phase: what to read, watch or do. Pointers only, never copies of a book.

const RESOURCE_KINDS = { read: 'Read', watch: 'Watch', do: 'Do', link: 'Link' };
// Starting suggestions for weekly themes, from the written season plan. Any words can be typed instead.
// Weekly theme suggestions, tagged by block (Justin's list, Dec 15). Coaches can always type their own;
// a team's own typed themes become suggestions for that team only.
const THEMES = [
  ['First Touch & Awareness', 'ball'], ['Receiving Under Pressure', 'ball'], ['Decision-Making Under Pressure', 'ball game'], ['Composure at Speed', 'ball'],
  ['Scan Before You Receive', 'ball'], ['Beat Your Defender', 'ball'], ['Strike It Clean', 'ball'],
  ['Supporting the Ball Carrier', 'teammates'], ['Combination Play', 'teammates'], ['Speed of Play', 'teammates game'], ['Tempo Control', 'teammates'],
  ['Angles and Distances', 'teammates'], ['Move After You Pass', 'teammates'], ['The Third Player', 'teammates'],
  ['Defending Starts With Shape', 'defending'], ['Compactness & Cover', 'defending'], ['Pressing Triggers', 'defending game'],
  ['Cover the Space Behind', 'defending'], ['Deny the Finish', 'defending'],
  ['Reading the Transition Moment', 'game'], ['The First Five Seconds', 'game'], ['React First', 'game'], ['Counter Before They Set', 'game'],
  ['First Touches in the Box', 'moment'], ['Finishing the Attack', 'moment'], ['Composure in the Box', 'moment'], ['Winning Moments', 'moment game'],
  ['Game Management', 'moment'], ['Arrive in the Box', 'moment'],
  ['Player Ownership', 'flex']].map(([name, blocks]) => ({ name, blocks: blocks.split(' ') }));
const THEME_IDEAS = THEMES.map(t => t.name);
// Themes for a week: those matching its blocks first (its first block counts most), then the team's own, then the rest.
function themesFor(blocks, own = []) {
  const score = t => Math.max(-1, ...t.blocks.map(b => blocks.includes(b) ? 10 - blocks.indexOf(b) : -1));
  const matched = THEMES.filter(t => score(t) >= 0).sort((a, b) => score(b) - score(a)).map(t => t.name);
  return [...new Set([...matched, ...own, ...THEME_IDEAS])];
}
// The team's own themes from any season: what they typed that isn't in the list.
async function teamThemes() {
  const rows = await q(db.from('week_focus').select('focus').eq('team_id', state.teamId));
  return [...new Set(rows.map(r => r.focus?.trim()).filter(f => f && !THEME_IDEAS.includes(f)))];
}

async function loadResources(seasonId) {
  const shelf = await q(db.from('resources').select('*').eq('team_id', state.teamId).order('title'));
  const uses = seasonId ? await q(db.from('resource_uses').select('*').eq('season_id', seasonId)) : [];
  return { seasonId, shelf, uses };
}

const withResource = (res, uses) => uses.map(u => ({ ...u, resource: res.shelf.find(r => r.id === u.resource_id) })).filter(u => u.resource);
const weekUses = (res, week) => withResource(res, res.uses.filter(u => u.week_of === week));
const phaseUses = (res, phase) => phase ? withResource(res, res.uses.filter(u => u.phase_id === phase.id)) : [];

// readOnly leaves out the Remove button.
const resourceRows = (items, note, readOnly) => items.map(u => h('div', { class: 'resource' },
  h('div', {}, h('strong', {}, RESOURCE_KINDS[u.resource.kind] + ': '), u.resource.title, u.note && ', ' + u.note,
    note && h('span', { class: 'muted' }, ' · ' + note), isHead() && !u.families && h('span', { class: 'muted' }, ' · Coaches only')),
  u.resource.url && h('a', { href: u.resource.url, target: '_blank', rel: 'noopener noreferrer' }, u.resource.kind === 'watch' ? 'Open the video ↗' : 'Open ↗'),
  isHead() && !readOnly && removeBtn(u.resource.title + ' from here', () => q(db.from('resource_uses').delete().eq('id', u.id)))));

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
    field('Chapters or note (optional)', { name: 'note', maxLength: 200, placeholder: 'Ch. 12, 16, 21' }),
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
    addResource(res, { week_of: week }, key + '-add'));
}

// The Resources screen: the team's shelf, and putting things on a week or a whole phase.
async function resourcesView() {
  const title = h('h1', {}, 'Library');
  const seasons = await q(db.from('seasons').select('id,name,starts_on,ends_on').eq('team_id', state.teamId).order('starts_on', { ascending: false }));
  const season = seasons.length ? defaultSeason(seasons) : undefined;
  const res = await loadResources(season?.id || null);
  const sessions = season ? await q(db.from('planned_sessions').select('session_on').eq('season_id', season.id).order('session_on')) : [];
  const phases = season ? await q(db.from('season_phases').select('*').eq('season_id', season.id).order('starts_on')) : [];
  const focus = season ? await q(db.from('week_focus').select('*').eq('season_id', season.id)) : [];
  const weeks = [...new Set(sessions.map(s => mondayOf(s.session_on)))];
  const thisWeek = mondayOf(todayIso());
  const next = weeks.find(w => w >= thisWeek) || weeks[weeks.length - 1];
  const themeOf = w => focus.find(f => f.week_of === w)?.focus;
  const weekName = w => [weekLabel(weeks, w), themeOf(w), w === thisWeek && 'This week'].filter(Boolean).join(' · ');

  const picker = seasons.length > 1 && pick('Season', 'season', seasonChoices(seasons), season.id);
  if (picker) picker.addEventListener('change', e => { state.seasonId = e.target.value; render(); });

  // Where something goes: nowhere yet, one week, or a whole phase.
  const places = optional => [...(optional ? [['', 'Just the shelf for now']] : []),
    ...weeks.map(w => ['w:' + w, weekName(w)]), ...phases.map(p => ['p:' + p.id, 'All of ' + p.name])];
  const useRow = (resourceId, v) => ({ team_id: state.teamId, season_id: season.id, resource_id: resourceId,
    ...(v.place.startsWith('w:') ? { week_of: v.place.slice(2) } : { phase_id: v.place.slice(2) }),
    note: v.note.trim() || null, families: v.families === 'on' });
  const placeFields = optional => [pick(optional ? 'Add to a week' : 'Week', 'place', places(optional), optional ? '' : 'w:' + next),
    field('Chapters or note (optional)', { name: 'note', maxLength: 200, placeholder: 'Ch. 12, 16, 21' }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'families', checked: true }), ' Include for players and families')];

  const addNew = isHead() && h('div', { class: 'card' }, h('h2', {}, 'New resource'),
    h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const name = v.title.trim();
        const url = v.url.trim() || null;
        if (!name) throw new Error('Give the resource a title.');
        if (url && !/^https?:\/\//i.test(url)) throw new Error('A link needs to start with http or https.');
        const id = res.shelf.find(r => r.title.toLowerCase() === name.toLowerCase() && r.url === url)?.id
          || (await q(db.from('resources').insert({ team_id: state.teamId, title: name, kind: v.kind, url }).select('id').single())).id;
        if (v.place) await q(db.from('resource_uses').insert(useRow(id, v)));
      }, 'Added.') },
      field('Title', { name: 'title', required: true, maxLength: 120, placeholder: 'Book, video or task' }),
      pick('Type', 'kind', Object.entries(RESOURCE_KINDS)),
      field('Link (optional)', { name: 'url', type: 'url', maxLength: 500, placeholder: 'https://' }),
      season && weeks.length ? placeFields(true) : h('input', { type: 'hidden', name: 'place', value: '' }),
      h('button', { class: 'primary' }, 'Add')));

  const placeOf = u => u.week_of ? weekName(u.week_of) : 'All of ' + (phases.find(p => p.id === u.phase_id)?.name || 'a phase');
  const item = r => {
    const uses = res.uses.filter(u => u.resource_id === r.id).sort((a, b) => (a.week_of || '').localeCompare(b.week_of || ''));
    const key = 'shelf-' + r.id;
    return h('div', { class: 'card' },
      h('div', { class: 'resource' }, h('div', {}, h('strong', {}, RESOURCE_KINDS[r.kind] + ': '), r.title),
        r.url && h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.kind === 'watch' ? 'Open the video ↗' : 'Open ↗')),
      uses.map(u => h('div', { class: 'resource' }, h('span', { class: 'muted' }, [placeOf(u), u.note, !u.families && 'Coaches only'].filter(Boolean).join(' · ')),
        isHead() && removeBtn(r.title + ' from ' + placeOf(u), () => q(db.from('resource_uses').delete().eq('id', u.id))))),
      !uses.length && h('div', { class: 'muted' }, '0 weeks this season.'),
      isHead() && weeks.length > 0 && fold(key, {}, 'Add to a week', h('form', { class: 'add', onsubmit: onSubmit(async v => {
          await q(db.from('resource_uses').insert(useRow(r.id, v)));
          state.open.delete(key);
        }, 'Added.') }, placeFields(false), h('button', { class: 'primary' }, 'Add'))),
      isHead() && h('div', {}, h('button', { type: 'button', class: 'link danger', onclick: () => {
        if (confirm('Delete ' + r.title + ' from the shelf and every week that uses it?')) act(() => q(db.from('resources').delete().eq('id', r.id)));
      } }, 'Delete from shelf')));
  };

  const standards = await loadStandards().catch(() => []);
  return [title, methodSection(), aboutAgeSection(standards), picker,
    !weeks.length && h('p', { class: 'muted' }, 'Build the season to put resources on weeks.'),
    addNew,
    res.shelf.map(item),
    !res.shelf.length && h('p', { class: 'muted' }, '0 resources on the shelf.')];
}
