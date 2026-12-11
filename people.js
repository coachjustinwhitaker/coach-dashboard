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
    }, 'Photo removed.') }, 'Remove photo'));
}
