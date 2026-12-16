'use strict';
// Coaches' faces: a photo if they added one, otherwise their initials.

const photoLinks = new Map(); // photo path -> signed address, kept for this visit

async function loadPeople() {
  const [rows, members] = await Promise.all([
    q(db.from('profiles').select('id,display_name,about,photo_path')),
    state.teamId ? q(db.from('team_members').select('user_id').eq('team_id', state.teamId)) : []]);
  state.people = new Map([].concat(rows).map(p => [p.id, p]));
  state.tones = teamTones([].concat(members).map(m => m.user_id));
}

const initials = name => (name || '').replace(/\(.*?\)/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2)
  .map(w => w[0].toUpperCase()).join('') || '?';

const COLORS = 6;
const ownTone = id => [...String(id || '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % COLORS;

// Coaches on one team each get a different color (repeats only past six).
function teamTones(ids) {
  const used = new Set(), tones = new Map();
  for (const id of [...ids].sort()) {
    if (used.size === COLORS) used.clear();
    let tone = ownTone(id);
    while (used.has(tone)) tone = (tone + 1) % COLORS;
    used.add(tone);
    tones.set(id, tone);
  }
  return tones;
}
const toneOf = id => state.tones?.get(id) ?? ownTone(id);

function avatar(id, name, size) {
  const person = state.people?.get(id);
  const el = h('span', { class: 'avatar tone' + toneOf(id) + (size ? ' ' + size : ''), 'aria-hidden': 'true' }, initials(name || person?.display_name));
  const path = person?.photo_path;
  if (path) {
    if (!photoLinks.has(path)) {
      photoLinks.set(path, db.storage.from('avatars').createSignedUrl(path, 3600).then(({ data }) => data?.signedUrl || null));
    }
    photoLinks.get(path).then(url => { if (url) el.replaceChildren(h('img', { src: url, alt: '' })); });
  }
  return el;
}

// Beside the coach's face: the name, with the date under it.
const byline = (row, name, when, size, ...extra) => h('div', { class: 'byline' }, avatar(row.author_id, name, size),
  h('div', { class: 'grow' }, h('strong', {}, name),
    (when || extra[0]) && h('div', { class: 'when' }, when && h('span', { class: 'muted' }, when), extra[0])), extra.slice(1));

// Cuts a photo to a small square. Redrawing it also drops where and when it was taken.
async function squarePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    canvas.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('Could not read that picture.')), 'image/jpeg', 0.85));
  } catch (e) { throw new Error('Could not read that picture. Try a JPG or PNG.'); }
  finally { URL.revokeObjectURL(url); }
}

function profileCard() {
  const me = state.people?.get(state.user.id) || {};
  const file = h('input', { type: 'file', accept: 'image/*' });
  const removeOld = path => path && db.storage.from('avatars').remove([path]);
  return h('div', { class: 'card' }, h('h2', {}, 'Your profile'),
    h('div', { class: 'byline' }, avatar(state.user.id, state.name, 'big'),
      h('div', { class: 'grow muted' }, 'Your fellow coaches and the club’s director of coaching can see this. Everything but your name is optional.')),
    h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const rec = { display_name: v.display_name.trim(), about: v.about.trim() || null };
        if (file.files[0]) {
          const path = state.user.id + '/' + crypto.randomUUID() + '.jpg';
          await q(db.storage.from('avatars').upload(path, await squarePhoto(file.files[0]), { contentType: 'image/jpeg' }));
          rec.photo_path = path;
        }
        await q(db.from('profiles').update(rec).eq('id', state.user.id));
        if (rec.photo_path) await removeOld(me.photo_path);
        await loadTeams();
      }, 'Saved.') },
      field('Shown to other coaches', { name: 'display_name', required: true, maxLength: 60, value: state.name }),
      field('One line about you (optional)', { name: 'about', maxLength: 120, value: me.about || '', placeholder: 'Ask me about goalkeeping' }),
      h('label', {}, me.photo_path ? 'New photo' : 'Photo (optional)', file),
      h('button', { class: 'primary' }, 'Save')),
    me.photo_path && h('button', { type: 'button', class: 'link', onclick: () => act(async () => {
      await q(db.from('profiles').update({ photo_path: null }).eq('id', state.user.id));
      await removeOld(me.photo_path);
    }, 'Photo removed.') }, 'Remove photo'),
    defaultTeamPicker());
}

// Which team the app opens on. Only for coaches on more than one team.
function defaultTeamPicker() {
  const coached = state.teams.filter(t => t.role !== 'view');
  if (coached.length < 2) return null;
  const roleText = { head: 'head coach', assistant: 'assistant' };
  const auto = coached.find(t => t.role === 'head') || coached[0];
  return h('label', { class: 'default-team' }, 'Open the app on',
    h('select', { onchange: e => act(async () => {
        await q(db.from('profiles').update({ default_team_id: e.target.value || null }).eq('id', state.user.id));
        state.defaultTeam = e.target.value || null;
      }, 'Saved. The app opens on that team next time.') },
      h('option', { value: '', selected: !state.defaultTeam }, 'Automatic (' + auto.name + ')'),
      coached.map(t => h('option', { value: t.id, selected: t.id === state.defaultTeam }, t.name + (roleText[t.role] ? ' · ' + roleText[t.role] : '')))));
}

// Team logos: one small picture per team, set by its head coach.
const logoLinks = new Map();
function teamLogo(t, cls) {
  if (!t?.logo_path) return null;
  const el = h('span', { class: 'logo ' + (cls || ''), 'aria-hidden': 'true' });
  if (!logoLinks.has(t.logo_path)) {
    logoLinks.set(t.logo_path, db.storage.from('logos').createSignedUrl(t.logo_path, 3600).then(({ data }) => data?.signedUrl || null).catch(() => null));
  }
  logoLinks.get(t.logo_path).then(url => { if (url) el.replaceChildren(h('img', { src: url, alt: '' })); else el.remove(); });
  return el;
}

// Fits a logo inside a square without cutting it, keeping a see-through background.
async function squareLogo(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = 256 / Math.max(img.naturalWidth, img.naturalHeight);
    const w = Math.round(img.naturalWidth * scale), ht = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    canvas.getContext('2d').drawImage(img, (256 - w) / 2, (256 - ht) / 2, w, ht);
    return await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('Could not read that picture.')), 'image/png'));
  } catch (e) { throw new Error('Could not read that picture. Try a PNG or JPG.'); }
  finally { URL.revokeObjectURL(url); }
}

function teamLogoCard() {
  const t = team();
  const file = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Logo file' });
  const removeOld = path => path && db.storage.from('logos').remove([path]);
  return h('div', { class: 'card' }, h('h2', {}, 'Team logo'),
    h('div', { class: 'byline' }, teamLogo(t, 'big-logo') || h('span', { class: 'logo big-logo empty' }, 'No logo'),
      h('div', { class: 'grow muted' }, 'Shows beside the team name. Your coaches and the club’s director of coaching see it. A square picture with a clear or white background works best.')),
    h('form', { class: 'add', onsubmit: onSubmit(async () => {
        if (!file.files[0]) throw new Error('Pick a picture first.');
        const path = t.id + '/' + crypto.randomUUID() + '.png';
        await q(db.storage.from('logos').upload(path, await squareLogo(file.files[0]), { contentType: 'image/png' }));
        await q(db.from('teams').update({ logo_path: path }).eq('id', t.id));
        await removeOld(t.logo_path);
        await loadTeams();
      }, 'Logo saved.') },
      h('label', {}, t.logo_path ? 'New logo' : 'Logo', file),
      h('button', { class: 'primary' }, 'Save logo')),
    t.logo_path && h('button', { type: 'button', class: 'link', onclick: () => act(async () => {
      await q(db.from('teams').update({ logo_path: null }).eq('id', t.id));
      await removeOld(t.logo_path);
      await loadTeams();
    }, 'Logo removed.') }, 'Remove logo'));
}

// Team name, motto and color. The head coach changes them; everyone on the team sees them.
const TEAM_COLORS = ['Blue', 'Orange', 'Purple', 'Green', 'Pink', 'Slate'];
function teamCard() {
  const t = team();
  if (!isHead()) return h('div', { class: 'card' }, h('h2', {}, t.name), t.motto && h('p', { class: 'motto big' }, t.motto));
  const swatches = h('fieldset', { class: 'swatches' }, h('legend', {}, 'Team color'),
    h('label', { class: 'check' }, h('input', { type: 'radio', name: 'color', value: '', checked: t.color == null }), 'Automatic'),
    TEAM_COLORS.map((c, n) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'color', value: String(n), checked: t.color === n }),
      h('span', { class: 'dot ttbg' + n, 'aria-hidden': 'true' }), c)));
  return h('div', { class: 'card' }, h('h2', {}, 'Team details'),
    h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const name = v.name.trim();
        if (!name) throw new Error('The team needs a name.');
        await q(db.from('teams').update({ name, motto: v.motto.trim() || null, color: v.color === '' ? null : Number(v.color) }).eq('id', t.id));
        await loadTeams();
      }, 'Team saved.') },
      field('Team name', { name: 'name', required: true, maxLength: 60, value: t.name }),
      field('Motto', { name: 'motto', maxLength: 80, value: t.motto || '', placeholder: 'One line the team lives by' }),
      swatches,
      h('p', { class: 'muted' }, 'The color marks this team on All teams Home. If a coach has two teams on the same color, one is changed for them.'),
      h('button', { class: 'primary' }, 'Save team')));
}
