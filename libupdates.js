'use strict';
// Library updates: Justin's master library goes out to every club.
// Untouched copies update on their own (sync_library). Edited copies show "Update available"
// and the club's director of coaching compares side by side: take it, keep theirs, or take parts.

const UPDATE_FIELDS = [
  ['name', 'Name'], ['objective', 'Objective'], ['coaching_points', 'Coaching points'], ['coaching_points_2', 'Second-block coaching points'], ['setup', 'Setup'], ['rules', 'Rules'],
  ['scoring', 'Scoring'], ['progressions', 'Progressions'], ['regressions', 'Regressions'], ['equipment', 'Equipment'],
  ['diagram', 'Diagram'], ['diagram_caption', 'Diagram caption'], ['headline', 'Heading'], ['action_line', 'What players do'], ['block', 'Block'], ['block2', 'Also works for'], ['kind', 'Type'],
  ['levels', 'Levels'], ['ages', 'Age groups'], ['space', 'Space'], ['minutes', 'Minutes'], ['players_min', 'Fewest players'], ['players_max', 'Most players'],
  ['width_yd', 'Width'], ['length_yd', 'Length'], ['anchor', 'Set up at'], ['full_goals', 'Full-size goals'], ['small_goals', 'Small goals'],
  ['keeper', 'Keeper'], ['zones', 'Zones'], ['thirds', 'Thirds'], ['skills', 'Skills it trains'],
  ['source_kind', 'Where it came from'], ['source_from', 'Who or what it came from'], ['source_url', 'Its link'], ['source_change', 'What was changed']];

// Once a session, bring every club this coach belongs to up to date.
async function syncLibraries() {
  if (state.librarySynced) return;
  state.librarySynced = true;
  const clubs = [...new Set([...state.teams.map(t => t.club_id), ...state.docClubs])].filter(Boolean);
  for (const club of clubs) {
    try { await q(db.rpc('sync_library', { p_club: club })); }
    catch (e) { /* no master yet, or offline: the library still works */ }
  }
}

async function loadUpdates() {
  const club = team()?.club_id;
  if (!club) return new Map();
  try { return new Map((await q(db.rpc('library_updates', { p_club: club }))).map(u => [u.activity_id, u])); }
  catch (e) { return new Map(); }
}

const showValue = (k, v) => {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return h('span', { class: 'muted' }, 'Not set');
  if (Array.isArray(v)) return v.join(', ');
  if (k === 'keeper') return v ? 'Yes' : 'No';
  if (k === 'source_kind') return SOURCES[v] || v;
  if (k === 'diagram') return h('span', {}, v.split(';').map(src => { const img = h('img', { alt: '', class: 'cmp-img' }); if (src.trim().startsWith('diagrams/')) img.src = src.trim(); else diagramSrc(src.trim()).then(u => { if (u) img.src = u; }); return img; }));
  return String(v);
};
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// The side-by-side screen for one activity.
function updatePanel(a, u) {
  const changed = UPDATE_FIELDS.filter(([k]) => !same(a[k], u.content[k]));
  const picks = new Map();
  const rows = changed.map(([k, label]) => {
    const box = h('input', { type: 'checkbox', 'aria-label': 'Take the new ' + label.toLowerCase() });
    picks.set(k, box);
    return h('tr', {}, h('th', {}, h('label', { class: 'check' }, box, label)),
      h('td', {}, showValue(k, a[k])), h('td', { class: 'cmp-new' }, showValue(k, u.content[k])));
  });
  // A diagram brings its drawing along, so the two always match.
  const resolve = (fields, done) => { if (fields?.includes('diagram')) fields.push('drawing', 'diagram_caption');
    // A credit moves as one piece.
    if (fields?.some(f => f.startsWith('source_'))) fields.push('source_kind', 'source_from', 'source_url', 'source_change'); return keepPlace(() => q(db.rpc('resolve_update', { p_activity: a.id, fields })), done); };
  return h('div', { class: 'card update-panel' },
    h('h3', {}, 'Update available for ' + a.name),
    u.retired && h('p', { class: 'warn' }, 'This activity was retired from the library. Taking the update retires it here too.'),
    changed.length
      ? h('table', { class: 'cmp' },
          h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Your version'), h('th', {}, 'New version'))),
          h('tbody', {}, rows))
      : h('p', { class: 'muted' }, 'The new version matches yours.'),
    h('p', { class: 'muted' }, changed.length + (changed.length === 1 ? ' section changed.' : ' sections changed.') + ' Unchanged sections are left out.'),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'primary', onclick: () => resolve(null, 'Updated.') }, 'Take the update'),
      changed.length > 1 && h('button', { type: 'button', class: 'secondary', onclick: () => {
        const fields = [...picks].filter(([, b]) => b.checked).map(([k]) => k);
        if (!fields.length) { state.flash = { text: 'Tick the sections you want first.', error: true }; return render(); }
        resolve(fields, 'Took ' + fields.length + (fields.length === 1 ? ' section.' : ' sections.'));
      } }, 'Take ticked parts'),
      h('button', { type: 'button', class: 'link', onclick: () => resolve([], 'Kept yours. You will be asked again only if it changes again.') }, 'Keep mine')));
}

// Justin: push the starter file, or one activity, out to every club.
function publishTools() {
  if (!state.editor) return null;
  return fold('publish', { class: 'card' }, 'Library editor',
    h('p', { class: 'muted' }, 'Changes you send go to every club. Clubs that never edited an activity get it straight away; clubs that did see Update available.'),
    h('button', { type: 'button', class: 'secondary', onclick: async () => {
      let r;
      await act(async () => {
        const rows = await (await fetch('starter-activities.json?v=' + Date.now())).json();
        r = await q(db.rpc('publish_library', { rows, retire_missing: false }));
        const progs = await (await fetch('starter-progressions.json?v=' + Date.now())).json();
        const pr = await q(db.rpc('publish_progressions', { rows: progs }));
        r.added += pr.added; r.changed += pr.changed;
        state.librarySynced = false;
        await syncLibraries();
      });
      if (r) { state.flash = { text: 'Published: ' + r.added + ' new, ' + r.changed + ' changed.' }; render(); }
    } }, 'Publish the starter library'));
}
// Justin: send one of his club's progressions to every club. Every step must be a library activity.
const progSlug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function publishProgression(pr, steps) {
  if (!state.editor || pr.hidden_at) return null;
  const ready = steps.length >= 2 && steps.every(a => a.slug && !a.team_id);
  return h('button', { type: 'button', class: 'link', onclick: () => {
    if (!ready) { state.flash = { text: 'Every step has to be a library activity before this can go to every club.', error: true }; return render(); }
    if (!confirm('Send ' + pr.name + ' to every club?')) return;
    keepPlace(async () => {
      const r = await q(db.rpc('publish_progressions', { rows: [{ slug: pr.master_slug || progSlug(pr.name), name: pr.name, steps: steps.map(a => a.slug), from: pr.id }] }));
      if (!r.added && !r.changed) throw new Error('Nothing changed since the last time you sent it.');
    }, 'Sent to every club.');
  } }, pr.master_slug ? 'Send changes to every club' : 'Send to every club');
}
const publishButton = a => state.editor && a.slug && !a.team_id && h('button', { type: 'button', class: 'link', onclick: () => {
  if (!confirm('Send your version of ' + a.name + ' to every club?')) return;
  keepPlace(async () => {
    const v = await q(db.rpc('publish_activity', { p_activity: a.id }));
    if (!v) throw new Error('Nothing changed since the last time you sent it.');
  }, 'Sent to every club.');
} }, 'Send to every club');
