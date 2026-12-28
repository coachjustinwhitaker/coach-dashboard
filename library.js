'use strict';
// Activity library, activity builder, DOC review and quick feedback.

const LED_CAPTAINS = 'Captains';
const DIFFICULTY = { easy: 'Too easy', moderate: 'Moderate', hard: 'Too difficult' };
const REACHED = { yes: 'Yes', partly: 'Partly', no: 'No' };
const AGES = ['u6', 'u8', 'u10', 'u12', 'u14', 'u16', 'u19'];
const AGE_BAND = { u6: 'u6', u7: 'u8', u8: 'u8', u9: 'u10', u10: 'u10', u11: 'u12', u12: 'u12', u13: 'u14', u14: 'u14', u15: 'u16', u16: 'u16',
  u17: 'u19', u18: 'u19', u19: 'u19' };

const isDoc = () => state.docClubs.includes(team()?.club_id);
const onTeam = () => !!team() && team().role !== 'view';
const blockText = a => actBlockName(a.block) + (a.block2 ? ' + ' + actBlockName(a.block2) : '');
const inBlock = (a, k) => a.block === k || a.block2 === k;

// A fold-out that stays open when the screen redraws.
const fold = (key, props, summary, ...kids) => h('details', { ...props, open: state.open.has(key),
  ontoggle: e => { if (e.target.open) state.open.add(key); else state.open.delete(key); } }, h('summary', {}, summary), kids);

// Shows a tapped choice straight away, before it has saved.
function markTap(button, on) {
  for (const b of button.parentElement.children) b.setAttribute('aria-pressed', String(on && b === button));
}

function queueSave(key, run) {
  const queue = ((state.saveQueue ||= {})[key] ||= { last: Promise.resolve(), waiting: 0 });
  queue.waiting++;
  return (queue.last = queue.last.then(run).catch(() => {}).then(() => { queue.waiting--; }));
}

// A card that loads after the page does keeps the height it had before a redraw, so the page never shrinks and jumps.
function holdHeight(box, key) {
  box.dataset.hold = key;
  const before = [...document.querySelectorAll('[data-hold]')].find(e => e.dataset.hold === key)?.offsetHeight;
  if (before) box.style.minHeight = before + 'px';
  return () => { box.style.minHeight = ''; };
}

// Redraws without jumping back to the top.
async function keepPlace(fn, done) {
  const y = window.scrollY;
  await act(fn, done);
  window.scrollTo(0, y);
}

async function coachNames(teamId = state.teamId) {
  const rows = await q(db.from('team_members').select('user_id,profiles(display_name)').eq('team_id', teamId));
  return new Map(rows.map(r => [r.user_id, r.profiles?.display_name || 'Coach']));
}

// Waits for the library sync that runs as the app opens, so a new activity is never missing.
async function libraryRows(withDrafts = false) {
  const club = team().club_id, mine = state.teamId;
  await state.syncing;
  // Drafts (built by the library miner, not approved yet) only come back for the library editor's Needs review view.
  const rows = await q(db.from('activities').select('*').eq('club_id', club).or('team_id.is.null,team_id.eq.' + mine).order('name'));
  return withDrafts ? rows : rows.filter(a => !a.draft);
}

// The starter activities are copied into a club's library the first time its DOC opens the app.
async function loadStarter() {
  for (const club of state.docClubs) {
    const have = await q(db.from('activities').select('id').eq('club_id', club).not('slug', 'is', null).limit(1));
    if (have.length) continue;
    const rows = await (await fetch('starter-activities.json?v=70')).json();
    await q(db.from('activities').upsert(rows.map(r => ({ ...r, club_id: club })), { onConflict: 'club_id,slug', ignoreDuplicates: true }));
  }
}

// Shrinks a photo before upload. Redrawing it also drops the location data phones store in photos.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = h('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('Could not read that picture.')), 'image/jpeg', 0.85));
  } catch (e) { throw new Error('Could not read that picture. Try a JPG or PNG.'); }
  finally { URL.revokeObjectURL(url); }
}

// A small first diagram to recognise an activity at a glance in a list. No diagram: a dashed box that says so.
function thumb(a, onclick) {
  const first = (a.diagram || '').split(';')[0].trim();
  const box = h(onclick ? 'button' : 'span', { class: 'thumb' + (first ? '' : ' empty'), 'aria-hidden': 'true', ...(onclick ? { type: 'button', tabindex: '-1', onclick } : {}) });
  if (!first) { box.append(h('span', {}, 'No diagram')); return box; }
  const img = h('img', { alt: '', loading: 'lazy' });
  if (first.startsWith('diagrams/')) {
    // A small copy (tools/diagrams/make_thumbs.py). A diagram without one yet shows the full picture.
    img.onerror = () => { img.onerror = null; img.src = first; };
    img.src = first.replace(/^diagrams\/(.+)\.\w+$/, 'diagrams/thumbs/$1.webp');
  } else diagramSrc(first).then(src => { if (src) img.src = src; });
  box.append(img);
  return box;
}

// One diagram, or several separated by ";" (variations), shown as a swipe row with one caption line each.
// keep: fetch it now so it is there with no signal. Practices do; the library waits until a card is opened.
// onSlide: the card around it (diagramcard.js) says which one is showing, so the line under the picture is left out.
function picture(a, keep = true, onSlide) {
  if (!a.diagram) return null;
  const paths = a.diagram.split(';').map(p => p.trim()).filter(Boolean);
  const caps = (a.diagram_caption || '').split('\n');
  const one = (path, i) => {
    const img = h('img', { class: 'diagram', alt: (paths.length > 1 ? caps[i] : a.diagram_caption) || 'Diagram for ' + a.name, loading: 'lazy' });
    if (path.startsWith('diagrams/')) { img.src = path; if (keep && navigator.onLine) fetch(path).catch(() => {}); }
    else diagramSrc(path).then(src => { if (src) img.src = src; });
    enlargeOnTap(img, i, imgs, i => (paths.length > 1 ? caps[i] : a.diagram_caption) || '', a.name);
    return img;
  };
  const imgs = [];
  if (paths.length === 1) { imgs.push(one(paths[0], 0)); return h('div', {}, imgs[0], !onSlide && h('div', { class: 'muted diagram-count' }, 'Tap to enlarge')); }
  const count = h('div', { class: 'muted diagram-count' }, '1 of ' + paths.length + ' · swipe for more · tap to enlarge');
  const strip = h('div', { class: 'diagrams', tabindex: '0', 'aria-label': paths.length + ' diagrams', onscroll: e => {
    const i = Math.round(e.target.scrollLeft / Math.max(1, e.target.clientWidth));
    if (onSlide) return onSlide(Math.min(paths.length - 1, Math.max(0, i)));
    count.textContent = (i + 1) + ' of ' + paths.length + (i + 1 < paths.length ? ' · swipe for more' : '') + ' · tap to enlarge';
  } }, paths.map((p, i) => { imgs[i] = one(p, i); return h('figure', {}, imgs[i]); }));
  return h('div', {}, strip, !onSlide && count);
}

const playerText = a => a.players_min && a.players_max && a.players_max !== a.players_min ? a.players_min + ' to ' + a.players_max + ' players'
  : (a.players_min || a.players_max) && (a.players_min || a.players_max) + ' players';
const factText = a => [playerText(a), a.minutes && a.minutes + ' min', a.space && a.space + ' field', (a.levels || []).map(l => LEVELS[l]).join(', ')]
  .filter(Boolean).join(' · ');
// Field facts: size, what it is tied to, goals and keeper, where on the field.
const ANCHORS = { anywhere: 'Anywhere', goal: 'A goal end', box: 'The box', corner: 'A corner', wide: 'The touchline' };
const ZONES = { wide: 'Wide channel', half: 'Half space', central: 'Central' };
const THIRDS = { def: 'Defensive third', mid: 'Middle third', att: 'Attacking third' };
function fieldText(a) {
  if (!a.anchor && !a.width_yd) return '';
  const goals = [a.full_goals && (a.full_goals === 1 ? 'Full-size goal' : a.full_goals + ' full-size goals'),
    a.small_goals && a.small_goals + (a.small_goals === 1 ? ' small goal' : ' small goals')].filter(Boolean).join(' + ');
  return [a.width_yd && a.length_yd && a.width_yd + ' x ' + a.length_yd + ' yds', a.anchor && a.anchor !== 'anywhere' && 'At ' + ANCHORS[a.anchor].toLowerCase(),
    goals || 'No goals', a.keeper && 'Keeper', (a.thirds || []).map(t => THIRDS[t]).join(' or ')].filter(Boolean).join(' · ');
}
// The second line under an activity's name: what it is (type, numbers and setting), worked out from what the activity already says,
// so a club's own activities get one too. The name is what the coach says; this is how a coach finds it at 4:30.
const KIND_SHAPE = { 'opening ssg': 'Opening SSG', ssg: 'SSG', 'position play': 'Position Play', positional: 'Position Play', 'training game': 'Training Game', rondo: 'Rondo', pattern: 'Pattern', 'set piece': 'Set piece', 'warm up': 'Warm-up', scrimmage: 'Scrimmage', talk: 'Talk', huddle: 'Huddle', break: 'Break', 'ball mastery': 'Ball mastery' };
function shapeText(a) {
  const find = t => (t || '').match(/\b\d{1,2}\s?v\s?\d{1,2}(\s?v\s?\d{1,2})?(\s?\+\s?\d{1,2}\b)?/i)?.[0].replace(/\s?v\s?/gi, 'v').replace(/\s?\+\s?/, ' + ');
  const setup = a.setup || '';
  const att = setup.match(/\b(\d{1,2}) attackers?\b/i)?.[1], def = setup.match(/\b(\d{1,2}) defenders?\b/i)?.[1];
  const jobs = att && def ? (a.block === 'defending' ? def + 'v' + att : att + 'v' + def) : null;
  const numbers = find(a.name) || find(a.setup) || find(a.objective) || jobs;
  const place = /end zone/i.test(setup) ? 'End zone'
    : a.full_goals ? (a.full_goals > 1 ? 'Two big goals' : a.keeper ? 'Goal + keeper' : 'Goal')
    : a.small_goals ? (a.small_goals === 1 ? 'Small goal' : a.small_goals + ' small goals')
    : /\bsquare\b/i.test(setup) ? 'Square' : null;
  const kind = KIND_SHAPE[(a.kind || '').toLowerCase()];
  if (['set piece', 'warm up', 'talk', 'huddle', 'break'].includes((a.kind || '').toLowerCase())) return kind;
  return [kind, numbers, place].filter(Boolean).join(' · ');
}
// Levels in a few words: "All levels", "Intro to Dev", "Application".
function levelText(levels) {
  const order = Object.keys(LEVELS), ls = order.filter(l => (levels || []).includes(l));
  if (!ls.length) return '';
  if (ls.length === order.length) return 'All levels';
  if (ls.length === 1) return LEVELS[ls[0]];
  const i = order.indexOf(ls[0]), j = order.indexOf(ls[ls.length - 1]);
  return j - i === ls.length - 1 ? (LEVEL_SHORT[ls[0]] || LEVELS[ls[0]]) + ' to ' + (LEVEL_SHORT[ls[ls.length - 1]] || LEVELS[ls[ls.length - 1]]) : ls.map(l => LEVEL_SHORT[l] || LEVELS[l]).join(', ');
}
// A short block tag, colored like the B chips; the full name shows on hover. Categories (Warm-up, Flex) keep their name.
const shortTag = b => isBlock(b) ? h('span', { class: 'bk bk-' + b, title: BLOCKS[b] }, blockShort(b)) : blockTag(b, actBlockName(b));
// The Run it card's layout, for reading an activity anywhere: objective, diagram, then the four sections.
const activityDetail = a => runPanel({ id: 'lib-' + a.id, activities: a }, []).filter(Boolean).slice(1);
// The planning view of an activity (Session Builder's side panel): one gray facts line, what it trains, then the same card as Library and Run it.
function activityPeek(a, top) {
  const facts = [playerText(a), a.space && a.space + ' field', fieldText(a), levelText(a.levels)].filter(Boolean).join(' · ');
  const drafted = state.editor && (!a.tags_checked || !a.skills_checked);
  return h('div', { class: 'peek-card' },
    h('div', { class: 'peek-tags' }, shortTag(a.block), a.block2 && shortTag(a.block2), a.kind && h('span', { class: 'muted' }, a.kind)),
    top,
    facts && h('p', { class: 'muted peek-facts' }, facts),
    !a.diagram && a.skills?.length > 0 && h('div', { class: 'peek-skills' }, h('span', { class: 'muted' }, 'Trains'), a.skills.map(t => h('span', { class: 'skill-tag' }, t))),
    drafted && h('p', { class: 'muted' }, h('span', { class: 'badge' }, 'Drafted'), ' Field facts or skills not checked yet (editor only).'),
    h('div', { class: 'lib-detail' }, activityDetail(a)));
}
const teamFavorites = async () => new Set((await q(db.from('activity_favorites').select('activity_id').eq('team_id', state.teamId))).map(r => r.activity_id));

function activityBody(a, onCard) {
  const part = (label, text) => text && h('div', { class: 'part' }, h('h4', {}, label), h('div', { class: 'lines' }, text));
  const facts = onCard ? a.kind : [factText(a), a.kind].filter(Boolean).join(' · ');
  const onField = fieldText(a);
  return h('div', {}, facts && h('p', { class: 'muted' }, facts),
    onField && h('p', { class: 'muted field-facts' }, onField, state.editor && !a.tags_checked && h('span', { class: 'badge' }, 'Drafted')),
    a.skills?.length > 0 && h('p', { class: 'muted skill-tags' }, 'Trains: ' + a.skills.join(', '), state.editor && !a.skills_checked && h('span', { class: 'badge' }, 'Drafted')), picture(a),
    part('Objective', a.objective), part(a.coaching_points_2 ? 'Coaching points · ' + blockShort(a.block) : 'Coaching points', a.coaching_points),
    a.block2 && part('Coaching points · ' + blockShort(a.block2), a.coaching_points_2), part('Setup', a.setup), part('Rules', a.rules),
    part('Scoring', a.scoring), part('Progressions (harder)', a.progressions), part('Regressions (easier)', a.regressions), part('Equipment', a.equipment), creditLine(a));
}

// The skill areas an activity trains: those of its block and second block, up to 3. Follows the block pickers.
function skillPicker(a) {
  const box = h('fieldset', { class: 'wide skill-pick' });
  const draw = form => {
    const blocks = form ? [form.elements.block.value, form.elements.block2.value] : [a.block || 'ball', a.block2];
    const chosen = form ? new FormData(form).getAll('skills') : a.skills || [];
    const areas = [...new Set(blocks.flatMap(b => SKILL_AREAS[b] || []))];
    box.replaceChildren(...[h('legend', {}, 'Skills it trains (up to 3)'),
      ...(areas.length ? areas.map(t => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'skills', value: t, checked: chosen.includes(t) }), t))
        : [h('span', { class: 'muted' }, 'Warm-ups and scrimmages have no skill areas.')]),
      state.editor && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'skills_checked', checked: !!a.skills_checked }), 'Skills checked')].filter(Boolean));
  };
  draw();
  queueMicrotask(() => box.closest('form')?.addEventListener('change', e => { if (e.target.name === 'block' || e.target.name === 'block2') draw(e.target.form); }));
  return box;
}

// Where an activity came from. Blank means nobody has said yet, which isn't the same as "my own".
const SOURCES = { own: 'My own', adapted: 'Adapted', found: 'As I found it' };
const credited = a => ['adapted', 'found'].includes(a.source_kind) && !!a.source_from;
const creditText = a => credited(a) ? (a.source_kind === 'adapted' ? 'Adapted from ' : 'From ') + a.source_from : '';
const creditLine = a => credited(a) && h('div', { class: 'credit' },
  h('p', {}, a.source_kind === 'adapted' ? 'Adapted from ' : 'From ', /^https?:\/\//i.test(a.source_url || '') ? h('a', { href: a.source_url, target: '_blank', rel: 'noopener noreferrer' }, a.source_from + ' ↗') : a.source_from),
  a.source_kind === 'adapted' && a.source_change && h('p', {}, 'What changed: ' + a.source_change));
function sourcePicker(a) {
  const from = h('input', { name: 'source_from', maxLength: 200, value: a.source_from || '', placeholder: 'A coach, club, course, book or video' });
  const label = h('span', {}), change = h('label', { class: 'wide' }, 'What did you change? (optional)', h('textarea', { name: 'source_change', rows: 2, maxLength: 500, value: a.source_change || '' }));
  const more = h('div', { class: 'add src-more' }, h('label', {}, label, from),
    h('label', {}, 'Link (optional)', h('input', { name: 'source_url', inputMode: 'url', autocapitalize: 'off', maxLength: 490, value: a.source_url || '', placeholder: 'https://' })), change);
  const show = kind => {
    more.hidden = !['adapted', 'found'].includes(kind); change.hidden = kind !== 'adapted';
    label.textContent = kind === 'found' ? 'Where did you find it?' : 'Adapted from';
  };
  show(a.source_kind);
  return h('fieldset', { class: 'wide src-pick' }, h('legend', {}, 'Where did it come from?'),
    h('div', { class: 'src-ways' }, Object.entries(SOURCES).map(([k, t]) => h('label', {},
      h('input', { type: 'radio', name: 'source_kind', value: k, checked: a.source_kind === k, onchange: () => show(k) }), h('span', {}, t)))),
    more);
}

// New or edit. onSave gets the finished record.
// link: { draft } when the form is finishing one. Left out: a draft is made if they draw (or, on the page, start typing a new activity).
function activityForm(a, onSave, label, page, link = {}) {
  const band = AGE_BAND[(team()?.age_group || '').toLowerCase()];
  const area = (text, name, required, rows = 3) => h('label', { class: 'wide' }, text,
    h('textarea', { name, rows, required, maxLength: 4000, value: a[name] || '' }));
  const num = (text, name) => field(text, { name, type: 'number', min: 1, max: 240, value: a[name] ?? '' });
  const file = h('input', { type: 'file', name: 'file', accept: 'image/*' });
  // The pieces, laid out flat in a fold (Session Builder) or in sections on the full page.
  const basics = [
    field('Name', { name: 'name', required: true, maxLength: 120, value: a.name || '' }),
    pick('Main block', 'block', ACTIVITY_BLOCKS, a.block || 'ball'),
    pick('Also works for (optional)', 'block2', [['', 'No second block'], ...ACTIVITY_BLOCKS], a.block2 || ''),
    h('fieldset', {}, h('legend', {}, 'Levels it works for'), Object.entries(LEVELS).map(([k, v]) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'levels', value: k, checked: (a.levels || []).includes(k) }), v))),
    skillPicker(a),
    area('Objective: what should players be able to do?', 'objective', true, 2)];
  link.make = () => { if (!link.draft) { link.draft = newIdea(a.id); link.made?.(link.draft); } return link.draft; };
  link.fields = () => readForm(form);
  const drawn = link.off ? null : drawingField(a, file, link);
  const picture = drawn ? drawn.el : h('label', { class: 'wide' }, 'Replace the picture', file);
  const counts = [num('Minutes', 'minutes'), num('Fewest players', 'players_min'), num('Most players', 'players_max'),
    pick('Space', 'space', [['', 'Not set'], ['quarter', 'Quarter field'], ['half', 'Half field'], ['full', 'Full field']], a.space || '')];
  const ages = h('fieldset', { class: 'wide' }, h('legend', {}, 'Age groups'), AGES.map(k => h('label', { class: 'check' },
        h('input', { type: 'checkbox', name: 'ages', value: k, checked: (a.ages || (band ? [band] : [])).includes(k) }), k.toUpperCase())));
  const fieldTags = h('fieldset', { class: 'wide field-tags' }, h('legend', {}, 'On the field'),
        h('div', { class: 'add' },
          field('Width (yds)', { name: 'width_yd', type: 'number', min: 1, max: 120, value: a.width_yd ?? '' }),
          field('Length (yds)', { name: 'length_yd', type: 'number', min: 1, max: 120, value: a.length_yd ?? '' }),
          pick('Set up at', 'anchor', [['', 'Not set'], ...Object.entries(ANCHORS)], a.anchor || ''),
          pick('Full-size goals', 'full_goals', [['', 'Not set'], ['0', 'None'], ['1', '1'], ['2', '2']], a.full_goals ?? ''),
          pick('Small goals', 'small_goals', [['', 'Not set'], ...[0, 1, 2, 3, 4, 5, 6, 8].map(n => [String(n), n ? String(n) : 'None'])], a.small_goals ?? ''),
          pick('Keeper', 'keeper', [['no', 'No'], ['yes', 'Yes']], a.keeper ? 'yes' : 'no')),
        h('div', {}, h('span', { class: 'muted' }, 'Where on the field: '), Object.entries(ZONES).map(([k, t]) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', name: 'zones', value: k, checked: (a.zones || []).includes(k) }), t))),
        h('div', {}, Object.entries(THIRDS).map(([k, t]) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', name: 'thirds', value: k, checked: (a.thirds || []).includes(k) }), t))),
        state.editor && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'tags_checked', checked: !!a.tags_checked }), 'Field facts checked'));
  const words = [area('Heading under the diagram (3 to 6 words)', 'headline', false, 1), area('What players do, in one line you could say to them', 'action_line', false, 2)];
  const coaching = [area('Coaching points: what to look for and ask', 'coaching_points', !['break', 'huddle', 'talk'].includes(a.kind)),
    area('Second block (optional): what to look for and ask when it runs in that block\'s practice', 'coaching_points_2')];
  const setup = area('Setup', 'setup'), equipment = area('Equipment', 'equipment', false, 1);
  const runs = [area('Rules', 'rules'), area('Scoring', 'scoring', false, 2)];
  const adjust = [area('Progressions (make it harder)', 'progressions'), area('Regressions (make it easier)', 'regressions')];
  const source = sourcePicker(a);
  const sec = (title, ...kids) => h('section', { class: 'form-sec wide' }, h('div', { class: 'label' }, title), h('div', { class: 'add' }, ...kids));
  // On the page: the basics open, then the Run it sections, one open at a time, each saying what's filled.
  const stageList = [];
  const stage = (key, title, hintOf, ...kids) => {
    const hint = h('span', { class: 'stage-hint' });
    const d = h('details', { class: 'run-stage form-stage', ontoggle: e => {
      if (!e.target.open) return;
      stageList.forEach(o => { if (o !== e.target) o.open = false; });
      requestAnimationFrame(() => { const top = e.target.getBoundingClientRect().top; if (top < 60 || top > innerHeight * 0.5) window.scrollBy({ top: top - 70 }); });
    } }, h('summary', {}, h('span', { class: 'stage-title' }, title), hint), h('div', { class: 'add' }, ...kids));
    const refresh = () => { hint.textContent = hintOf(d); };
    d.addEventListener('input', refresh); d.addEventListener('change', refresh);
    setTimeout(refresh);
    stageList.push(d);
    return d;
  };
  const filled = (d, name) => [...d.querySelectorAll('[name="' + name + '"]')].some(el => el.type === 'checkbox' ? el.checked : el.value.trim());
  const marks = pairs => d => pairs.map(([label, name]) => label + ' ' + (filled(d, name) ? '✓' : '–')).join(' · ');
  const points = pointsEditor(a.coaching_points || '');
  const layout = page
    ? [h('section', { class: 'form-sec wide' }, h('div', { class: 'label' }, 'The basics'),
        h('div', { class: 'add' }, basics[0], basics[1], basics[2], basics[3], basics[5], picture, ...words, source)),
      stage('setup', 'Set it up', marks([['Setup', 'setup'], ['Equipment', 'equipment']]), setup, equipment),
      stage('run', 'How it runs', marks([['Rules', 'rules'], ['Scoring', 'scoring']]), ...runs),
      stage('coach', 'Coaching points', d => { const n = points.count(); return n ? n + (n === 1 ? ' point' : ' points') : 'None yet'; }, points.el, drawn?.jobs, coaching[1]),
      stage('adjust', 'Adjust it', marks([['Easier', 'regressions'], ['Harder', 'progressions']]), adjust[1], adjust[0]),
      stage('more', 'More detail', () => 'Skills, players, minutes, ages, field', basics[4], ...counts, ages, fieldTags)]
    : [...basics, ...coaching, setup, picture, drawn?.jobs, ...words, source,
      fold('more-' + (a.id || 'new'), { class: 'wide' }, 'More detail (optional)', h('div', { class: 'add' }, ...counts, ages, fieldTags, ...runs, ...adjust, equipment))];
  // What's missing, said right above the save button. (Reloading the screen to say it would lose an edit.)
  const problem = h('p', { class: 'warn wide form-problem', role: 'alert' });
  const form = h('form', { class: 'add', onsubmit: e => {
      e.preventDefault();
      problem.textContent = '';
      const stop = (text, el) => { problem.textContent = text; (el || problem).scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }); };
      const rec = readForm(e.target);
      if (page && !rec.coaching_points && !['break', 'huddle', 'talk'].includes(a.kind)) return stop('Add at least one coaching point.');
      if (drawn?.doc() && !file.files[0]) { rec.drawing = drawn.doc(); link.same = drawn.samePictures(); }
      if (['adapted', 'found'].includes(rec.source_kind) && !rec.source_from) return stop('Say who or what it came from, or pick My own.')
      if (rec.skills.length > 3) return stop('Pick up to 3 skills it trains.');
      if (!rec.zones.length) rec.zones = null;
      if (!rec.thirds.length) rec.thirds = null;
      if (rec.players_min && rec.players_max && rec.players_min > rec.players_max) return stop('Fewest players is more than most players.');
      e.target.querySelector('button.primary').disabled = true;
      keepPlace(async () => {
        await onSave(rec, file.files[0], link.same);
        if (link.draft) dropIdea(link.draft);
      }, 'Activity saved.');
    } },
    ...layout, problem,
    h('button', { class: 'primary' }, label || 'Save activity'));
  // A new activity is a draft from the first word, so leaving the page never loses it.
  const keep = () => { const d = link.make(); d.fields = readForm(form); saveIdea(d); };
  if (page && !a.id) { form.addEventListener('input', keep); form.addEventListener('change', keep); }
  return form;
}

// What the form holds, in the activity's own field names.
function readForm(form) {
  const data = new FormData(form), v = Object.fromEntries(data);
  const text = k => v[k]?.trim() || null;
  const number = k => v[k] ? Number(v[k]) : null;
  const borrowed = ['adapted', 'found'].includes(v.source_kind);
  const rec = { name: v.name.trim(), block: v.block, block2: v.block2 && v.block2 !== v.block ? v.block2 : null, levels: data.getAll('levels'), objective: v.objective.trim(), coaching_points: text('coaching_points'), coaching_points_2: v.block2 && v.block2 !== v.block ? text('coaching_points_2') : null,
    headline: text('headline'), action_line: text('action_line'), setup: text('setup'), rules: text('rules'), scoring: text('scoring'), progressions: text('progressions'), regressions: text('regressions'), equipment: text('equipment'),
    minutes: number('minutes'), players_min: number('players_min'), players_max: number('players_max'),
    space: v.space || null, ages: data.getAll('ages'),
    width_yd: number('width_yd'), length_yd: number('length_yd'), anchor: v.anchor || null,
    full_goals: v.full_goals === '' || v.full_goals === undefined ? null : Number(v.full_goals), small_goals: v.small_goals === '' || v.small_goals === undefined ? null : Number(v.small_goals),
    keeper: v.keeper === 'yes', zones: data.getAll('zones'), thirds: data.getAll('thirds'),
    skills: data.getAll('skills'),
    // A credit only goes with adapted or found, and what changed only with adapted, so a changed mind leaves nothing behind.
    source_kind: v.source_kind || null, source_from: borrowed ? text('source_from') : null, source_change: v.source_kind === 'adapted' ? text('source_change') : null,
    source_url: borrowed && text('source_url') ? (/^https?:\/\//i.test(text('source_url')) ? text('source_url') : 'https://' + text('source_url')) : null,
    ...(state.editor && { tags_checked: v.tags_checked === 'on', skills_checked: v.skills_checked === 'on' }) };
  return rec;
}

// Coaching points as pairs: what to look for, and the question to ask. Saved as "cue Ask: question" lines,
// the format Run it reads, so coaches never have to type "Ask:". "Note:" lines are kept as they are.
function pointsEditor(text) {
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const notes = lines.filter(l => /^note:/i.test(l));
  const start = lines.filter(l => !/^note:/i.test(l)).map(l => {
    const at = l.search(/\bAsk:\s*/i);
    return at < 0 ? [l, ''] : [l.slice(0, at).trim(), l.slice(at).replace(/^Ask:\s*/i, '').trim()];
  });
  const hidden = h('input', { type: 'hidden', name: 'coaching_points' });
  const list = h('div', { class: 'pt-list' });
  const sync = () => {
    const rows = [...list.querySelectorAll('.pt-row')].map(r => [r.querySelector('.pt-cue').value.trim(), r.querySelector('.pt-ask').value.trim()]).filter(([c]) => c);
    hidden.value = [...rows.map(([c, q]) => c + (q ? ' Ask: ' + q : '')), ...notes].join('\n');
    list.querySelectorAll('.pt-row .n').forEach((n, i) => { n.textContent = i + 1; });
  };
  const row = ([cue, ask] = ['', '']) => {
    const r = h('div', { class: 'pt-row' }, h('span', { class: 'n' }),
      h('div', { class: 'pt-fields' },
        h('textarea', { class: 'pt-cue', rows: 2, maxLength: 600, value: cue, placeholder: 'What to look for or say', 'aria-label': 'Coaching point', oninput: sync }),
        h('input', { class: 'pt-ask', maxLength: 300, value: ask, placeholder: 'Question to ask the players (optional)', 'aria-label': 'Question to ask', oninput: sync })),
      h('button', { type: 'button', class: 'link pt-remove', 'aria-label': 'Remove this point', onclick: () => { r.remove(); sync(); list.dispatchEvent(new Event('input', { bubbles: true })); } }, '×'));
    return r;
  };
  (start.length ? start : [['', '']]).forEach(p => list.append(row(p)));
  sync();
  const el = h('div', { class: 'pt-editor wide' }, hidden, list,
    h('button', { type: 'button', class: 'link pt-add', onclick: () => { list.append(row()); sync(); list.lastChild.querySelector('.pt-cue').focus(); } }, '+ Add a point'),
    notes.length > 0 && h('p', { class: 'muted' }, 'Kept as written: ' + notes.map(n => n.replace(/^note:\s*/i, '')).join(' ')));
  return { el, count: () => [...list.querySelectorAll('.pt-cue')].filter(t => t.value.trim()).length };
}

// Saves a new or edited activity for this team (or for the club when teamId is null).
async function saveActivity(rec, file, { id, teamId, clubId, extra, same }) {
  if (file) {
    const path = (teamId || 'club/' + clubId) + '/' + crypto.randomUUID() + '.jpg';
    await q(db.storage.from('diagrams').upload(path, await shrink(file), { contentType: 'image/jpeg' }));
    rec.diagram = path;
    rec.diagram_caption = null;
    delete rec.drawing; // the database clears the old one (migration 073)
  } else if (rec.drawing && !same) {
    // One picture per stage, so every screen (and a practice with no signal) shows it like any other diagram.
    const pics = await drawingPictures(rec.drawing);
    const paths = await Promise.all(pics.map(async p => {
      const path = (teamId || 'club/' + clubId) + '/' + crypto.randomUUID() + '.png';
      await q(db.storage.from('diagrams').upload(path, p.blob, { contentType: 'image/png' }));
      return path;
    }));
    rec.diagram = paths.join(';');
    rec.diagram_caption = pics.length > 1 ? pics.map(p => p.label).join('\n') : null;
  }
  if (id) { await q(db.from('activities').update(rec).eq('id', id)); return id; }
  const row = await q(db.from('activities').insert({ ...rec, ...extra, club_id: clubId, team_id: teamId }).select('id').single());
  return row.id;
}

// Any coach on the team adds straight to the team library.
const newActivityDefaults = () => ({ team: state.teamId, club: team().club_id,
  extra: { status: 'approved', created_by: state.user.id } });

async function libraryView() {
  // upcoming: practices this coach can add to, for "Add to a practice" on each card.
  const [rows, names, updates, pastNotes, favorites, upcoming, allProgs, myDrafts] = await Promise.all([libraryRows(state.editor), coachNames(), loadUpdates(),
    onTeam() ? activityNotes() : new Map(), teamFavorites(), onTeam() ? practicesToPlan() : [],
    q(db.from('progressions').select('*,progression_steps(position,activity_id)').eq('club_id', team().club_id).order('name')),
    onTeam() ? loadIdeas() : []]);
  const f = state.filters;
  if (f.age === undefined) f.age = null; // null: this team's age group
  const band = AGE_BAND[(team().age_group || '').toLowerCase()];
  const age = () => f.age ?? band ?? '';
  const list = h('div', {});
  const stepOf = new Map();
  const draw = () => {
    const text = (state.search || '').toLowerCase();
    const shown = rows.filter(a => (state.showRetired || !a.retired_at)
      && (!state.blockFilter || inBlock(a, state.blockFilter))
      && (!age() || !a.ages.length || a.ages.includes(age()))
      && (!f.level || a.levels.includes(f.level))
      && (!f.players || ((!a.players_min || a.players_min <= f.players) && (!a.players_max || a.players_max >= f.players)))
      && (!f.minutes || (a.minutes && a.minutes <= f.minutes))
      && (!f.gear || (a.anchor ? (f.gear === 'none' ? !a.full_goals && !a.small_goals : !a.full_goals)
        : !(f.gear === 'none' ? /goal/i : /full.?size goal/i).test(a.equipment || '')))
      && (!f.anchor || (f.anchor === 'goal' ? ['goal', 'box'].includes(a.anchor) : a.anchor === f.anchor))
      && (!f.favorites || favorites.has(a.id))
      && (!f.source || (f.source === 'none' ? !a.source_kind : f.source === 'own' ? a.source_kind === 'own' : ['adapted', 'found'].includes(a.source_kind)))
      && (!f.kind || KIND_SHAPE[(a.kind || '').toLowerCase()] === f.kind)
      && viewFits(a)
      && activityMatches(a, text))
      .sort((x, y) => favorites.has(y.id) - favorites.has(x.id));
    filters.hidden = blockRow.hidden = state.libView === 'drafts';
    if (state.libView === 'drafts') {
      const match = d => ideaName(d).toLowerCase().includes(text) || (d.note || '').toLowerCase().includes(text);
      const mine = listIdeas().filter(match), waiting = waitingIdeas().filter(match);
      list.replaceChildren(h('p', { class: 'muted count-line' }, 'Only you can see your drafts.'), ...mine.map(d => draftCard(d, () => { drawChips(); })),
        ...(waiting.length ? [h('h3', {}, 'Waiting on an activity'), h('p', { class: 'muted' }, 'Open one, check it, then Save changes to put it on the activity.'), ...waiting.map(d => draftCard(d, () => { drawChips(); }))] : []));
      return;
    }
    if (state.libView === 'progressions') {
      const found = progItems.filter(x => (!text || (x.pr.name + ' ' + x.steps.map(a => a.name).join(' ')).toLowerCase().includes(text))
        && (!state.blockFilter || x.steps.some(a => inBlock(a, state.blockFilter))));
      list.replaceChildren(h('p', { class: 'muted count-line' }, found.length + (found.length === 1 ? ' progression' : ' progressions')),
        ...found.map(x => x.el), mayBuild ? progressionBuilder(rows.filter(a => !a.retired_at && !a.draft && a.status !== 'requested')) : null);
      return;
    }
    list.replaceChildren(h('p', { class: 'muted count-line' }, shown.length + (shown.length === 1 ? ' activity' : ' activities')), ...shown.map(card));
  };
  // The same filter chips as Session Builder's library panel.
  const draftCount = rows.filter(a => a.draft && !a.retired_at).length;
  // Added in the app by you. Library activities carry the name of whoever's sign-in brought them in, so those don't count.
  const madeByMe = a => a.created_by === state.user.id && !a.slug && !a.retired_at && a.status !== 'requested';
  const anyMine = rows.some(madeByMe);
  if (state.libView === 'mine' && !anyMine || state.libView === 'review' && !draftCount || state.libView === 'drafts' && !myDrafts.length && !waitingIdeas().length) state.libView = 'all';
  // Only the library editor has drafts: activities the miner built that are not approved yet.
  const VIEWS_LIB = { all: 'All', ...((myDrafts.length > 0 || waitingIdeas().length > 0) && { drafts: 'My drafts' }), ...(anyMine && { mine: 'My activities' }), warmup: 'Warm-ups', opening: 'Opening', progressions: 'Progressions', closing: 'Closing', favorites: 'Favorites',
    ...(state.editor && draftCount > 0 && { review: 'Needs review (' + draftCount + ')' }) };
  const viewFits = a => (state.libView === 'review') === !!a.draft && ({ warmup: inBlock(a, 'warmup'), opening: a.kind === 'opening SSG', closing: inBlock(a, 'scrimmage') || a.kind === 'huddle',
    favorites: favorites.has(a.id), mine: madeByMe(a) })[state.libView || 'all'] !== false;
  const card = a => {
    const mine = a.created_by === state.user.id;
    const canEdit = a.team_id ? isHead() || mine : isDoc();
    const starred = favorites.has(a.id);
    const star = onTeam() && h('button', { type: 'button', class: 'star', 'aria-pressed': String(starred),
      'aria-label': (starred ? 'Remove from team favorites: ' : 'Add to team favorites: ') + a.name, title: 'Team favorite',
      onclick: e => { e.preventDefault(); keepPlace(() => q(starred
        ? db.from('activity_favorites').delete().eq('team_id', state.teamId).eq('activity_id', a.id)
        : db.from('activity_favorites').insert({ team_id: state.teamId, activity_id: a.id }))); } }, starred ? '★' : '☆');
    const canAdd = onTeam() && a.status === 'approved' && !a.draft && !a.retired_at && upcoming.length > 0;
    // Add opens the card at its practice picker (or drag the card onto a practice in the tray).
    const add = canAdd && h('button', { type: 'button', class: 'secondary small act-add', onclick: e => {
      e.preventDefault();
      const d = e.target.closest('details');
      d.open = true; state.open.add('act-' + a.id);
      d.querySelector('.add-to-practice select')?.focus();
    } }, 'Add');
    const step = stepOf.get(a.id);
    const meta = [shapeText(a), a.minutes && a.minutes + ' min', levelText(a.levels)].filter(Boolean).join(' · ');
    return fold('act-' + a.id, { class: 'card activity lib-card', ...(canAdd ? { 'data-act': a.id, 'data-blocks': [a.block, a.block2].filter(Boolean).join(' ') } : {}) },
      h('span', { class: 'act-sum' }, thumb(a), h('span', { class: 'act-sum-text' },
        // Name, its block, then the star. A third line only when there's a step, notes or a flag to show.
        h('span', { class: 'act-name' }, h('strong', {}, a.name), [a.block, a.block2].filter(Boolean).map(shortTag), star),
        meta && h('span', { class: 'muted act-meta' }, meta),
        h('span', { class: 'act-tags' },
          step && h('span', { class: 'muted' }, 'Step ' + step.n + ' of ' + step.name),
          a.draft && h('span', { class: 'badge' }, 'Needs review'),
          a.retired_at && h('span', { class: 'tag' }, a.draft ? 'Rejected' : 'Retired'),
          a.status === 'proposed' && h('span', { class: 'tag' }, 'from ' + (names.get(a.created_by) || 'a coach')),
          a.team_id && h('span', { class: 'badge' }, 'Our team'),
          updates.has(a.id) && h('span', { class: 'badge update' }, 'Update available'),
          pastNotes.has(a.id) && h('span', { class: 'badge notes' }, pastNotes.get(a.id).length + (pastNotes.get(a.id).length === 1 ? ' note' : ' notes')))), add),
      updates.has(a.id) && (isDoc() ? updatePanel(a, updates.get(a.id)) : h('p', { class: 'muted' }, 'A newer version is out. Your director of coaching can take it.')),
      notesLine(pastNotes.get(a.id), names, 'lib-notes-' + a.id),
      h('div', { class: 'lib-detail' }, activityDetail(a)),
      a.draft && state.editor && !a.retired_at && h('div', { class: 'lib-actions' },
        h('button', { class: 'primary', onclick: () => { if (!confirm('Approve ' + a.name + ' and send it to every club?')) return;
          keepPlace(async () => { await q(db.rpc('approve_draft', { p_activity: a.id })); }, 'Approved and sent to every club.'); } }, 'Approve'),
        h('button', { class: 'link', onclick: () => { if (!confirm('Reject ' + a.name + '? It stays out of the library. You can bring it back from Retired.')) return;
          keepPlace(() => q(db.from('activities').update({ retired_at: new Date().toISOString() }).eq('id', a.id)), 'Rejected.'); } }, 'Reject')),
      a.status === 'proposed' && isHead() && h('button', { class: 'primary', onclick: () => keepPlace(
        () => q(db.from('activities').update({ status: 'approved' }).eq('id', a.id)), 'Added to the team library.') }, 'Approve for the team'),
      // One row of actions: add it to a practice, share it, edit or retire it.
      h('div', { class: 'lib-actions' },
        onTeam() && a.status === 'approved' && !a.draft && !a.retired_at && addToPractice(a, upcoming),
        onTeam() && a.status === 'approved' && !a.draft && !a.retired_at && shareToFeed(a),
        canEdit && h('button', { type: 'button', class: 'link', onclick: () => { Object.assign(state, { editActivity: a.id, draftId: null }); goTo('activity'); } }, 'Edit'),
        canEdit && h('button', { class: 'link', onclick: () => {
        const retire = !a.retired_at;
        if (retire && !confirm('Retire ' + a.name + '? It leaves the library and new picks. Past sessions keep it.')) return;
        keepPlace(() => q(db.from('activities').update({ retired_at: retire ? new Date().toISOString() : null }).eq('id', a.id)),
          retire ? 'Retired.' : 'Back in the library.');
      } }, a.retired_at ? 'Bring it back' : 'Retire')),
      // Only the library editor: send this activity to every club.
      state.editor && !a.draft && h('div', { class: 'editor-line' }, publishButton(a)));
  };

  const search = h('input', { type: 'search', class: 'lib-search', placeholder: 'Search activities and progressions', 'aria-label': 'Search activities and progressions', value: state.search || '',
    oninput: e => { state.search = e.target.value; draw(); } });
  const viewRow = h('div', { class: 'chips lib-filters', role: 'group', 'aria-label': 'Show' });
  // Blocks by their full names: one menu on a phone, where they don't fit in a row, and buttons everywhere else.
  const setBlock = k => { state.blockFilter = k; drawChips(); draw(); };
  const libBlocks = Object.keys(BLOCKS).filter(isBlock);
  const blockPick = h('select', { class: 'lib-block-pick', name: 'block', 'aria-label': 'Block', onchange: e => setBlock(e.target.value) },
    h('option', { value: '' }, 'All blocks'), libBlocks.map(k => h('option', { value: k }, BLOCKS[k])));
  const blockChips = h('div', { class: 'chips lib-block-chips', role: 'group', 'aria-label': 'Block' });
  const blockRow = h('div', { class: 'lib-blocks' }, blockPick, blockChips);
  const drawChips = () => {
    viewRow.replaceChildren(...Object.entries(VIEWS_LIB).map(([k, label]) => h('button', { type: 'button', class: 'chip',
      'aria-pressed': String((state.libView || 'all') === k), onclick: () => { state.libView = k; drawChips(); draw(); } }, label)));
    blockPick.value = state.blockFilter || '';
    blockPick.className = 'lib-block-pick' + (state.blockFilter ? ' on bk-' + state.blockFilter : '');
    blockChips.replaceChildren(...libBlocks.map(k => h('button', { type: 'button', class: 'chip bk-chip bk-' + k,
      'aria-pressed': String(state.blockFilter === k), onclick: () => setBlock(state.blockFilter === k ? '' : k) }, BLOCKS[k])));
  };
  const filter = (label, key, options) => {
    const el = pick(label, key, options, key === 'age' ? age() : f[key] || '');
    el.addEventListener('change', e => { f[key] = key === 'players' || key === 'minutes' ? Number(e.target.value) || '' : e.target.value; draw(); });
    return el;
  };
  const filters = fold('filters', { class: 'lib-more' }, 'More filters', h('div', { class: 'grid' },
    filter('Type', 'kind', [['', 'Any type'], ...[...new Set(Object.values(KIND_SHAPE))].map(k => [k, k])]),
    filter('Level', 'level', [['', 'Any level'], ...Object.entries(LEVELS)]),
    filter('Age group', 'age', [['', 'All ages'], ...AGES.map(k => [k, k.toUpperCase()])]),
    filter('Players I have', 'players', [['', 'Any number'], ...Array.from({ length: 21 }, (_, i) => [i + 2, i + 2])]),
    filter('Length', 'minutes', [['', 'Any length'], [10, '10 min or less'], [15, '15 min or less'], [20, '20 min or less']]),
    filter('Goals', 'gear', [['', 'Any setup'], ['full', 'No full-size goal'], ['none', 'No goals at all']]),
    filter('Set up at', 'anchor', [['', 'Anywhere or not'], ['anywhere', 'Anywhere on the field'], ['goal', 'A goal end or the box'], ['corner', 'A corner'], ['wide', 'The touchline']]),
    filter('Where it came from', 'source', [['', 'Any'], ['none', 'Not filled in yet'], ['other', 'Someone else'], ['own', 'Our own']])));
  const retired = (isHead() || isDoc() || state.editor) && rows.some(a => a.retired_at) && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: state.showRetired,
    onchange: e => { state.showRetired = e.target.checked; draw(); } }), 'Show retired');
  if (retired) filters.lastChild.append(retired);

  const waiting = rows.filter(a => updates.has(a.id) && !a.retired_at).length;
  // The club's progressions: saved sequences. Built in Session Builder; listed and removed here.
  const progs = allProgs.filter(p => !p.hidden_at);
  const mayBuild = isHead() || isDoc();
  // Club progressions: whoever made it, head coaches and the DOC. Library ones only by the library editor
  // (then Send changes to every club); a club edit would drift from the library copy.
  const mayEditProg = pr => pr.master_slug ? state.editor : (pr.created_by === state.user.id || isHead() || isDoc());
  // Progressions show under their chip: sequences that grow one idea, step by step.
  const progItems = progs.map(pr => {
      const steps = [...(pr.progression_steps || [])].sort((x, y) => x.position - y.position).map(x => rows.find(a => a.id === x.activity_id)).filter(Boolean);
      steps.forEach((a, i) => { if (!stepOf.has(a.id)) stepOf.set(a.id, { n: i + 1, name: pr.name }); });
      const el = h('div', { class: 'card prog-item' },
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, pr.name),
            pr.master_slug && h('span', { class: 'tag' }, 'Library'),
            h('div', { class: 'muted' }, steps.map(a => a.name).join(' → ')),
            // A progression's blocks are its steps' blocks.
            h('div', { class: 'act-tags' }, [...new Set(steps.flatMap(a => [a.block, a.block2]).filter(Boolean))].map(shortTag)),
            h('div', { class: 'muted skills-line' }, stepLevels(steps))),
          // Library progressions come back on the next sync if deleted, so the club hides them instead.
          pr.master_slug
            ? isDoc() && !state.editor && h('button', { type: 'button', class: 'link', onclick: () => {
                if (!confirm('Hide ' + pr.name + ' for the whole club?')) return;
                keepPlace(() => q(db.from('progressions').update({ hidden_at: new Date().toISOString() }).eq('id', pr.id)), 'Hidden.');
              } }, 'Hide')
            : (pr.created_by === state.user.id || isHead() || isDoc()) && removeBtn(pr.name, () => q(db.from('progressions').delete().eq('id', pr.id)))),
        mayEditProg(pr) && progressionBuilder(rows.filter(a => !a.retired_at && a.status !== 'requested'), pr, steps),
        publishProgression(pr, steps),
        onTeam() && addProgressionToPractice(pr, steps, upcoming),
        onTeam() && shareProgression(pr));
      return { pr, steps, el };
    });
  drawChips();
  draw();
  const tray = onTeam() ? await practiceTray(upcoming, rows) : null;
  // New activity sits in the page header, on the right.
  state.head = { title: 'Library', action: onTeam() && h('button', { type: 'button', class: 'primary', onclick: () => { Object.assign(state, { editActivity: null, draftId: null, byDetails: false }); goTo('activity'); } },
    '+ New activity') };
  return [h('div', { class: 'lib-layout' + (tray ? ' with-tray' : '') }, h('div', { class: 'lib-main' },
    waiting > 0 && isDoc() && h('p', { class: 'update-note' }, waiting + (waiting === 1 ? ' activity has' : ' activities have') + ' an update available. Look for the orange tag.'),
    publishTools(),
    search, viewRow, blockRow, filters,
    list), tray)];
}

// Drafts: ideas that aren't in the library yet. Only their author sees them.
const ideaName = d => d.fields?.name || (d.drawing?.name !== 'Untitled diagram' && d.drawing?.name) || 'Untitled draft';
const openDraft = d => { Object.assign(state, d.activity_id ? { editActivity: d.activity_id, draftId: null } : { editActivity: null, draftId: d.id }); goTo('activity'); };
function draftCard(d, onDelete) {
  const el = h('div', { class: 'card draft-card' });
  const when = new Date(d.edited).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const show = () => el.replaceChildren(
    h('button', { type: 'button', class: 'draft-open', onclick: () => openDraft(d) }, drawingThumb(d.drawing),
      h('span', {}, h('strong', {}, ideaName(d)), d.note && h('span', {}, d.note), h('span', { class: 'muted' }, (d.activity_id ? 'New drawing, not on the activity yet · ' : 'Draft · ') + when))),
    h('button', { type: 'button', class: 'link', 'aria-label': 'Delete draft: ' + ideaName(d), onclick: () => {
      dropIdea(d); onDelete?.();
      el.replaceChildren(h('span', { class: 'grow' }, ideaName(d) + ' deleted.'), h('button', { type: 'button', class: 'link', onclick: () => { dropIdea(d, false); show(); onDelete?.(); } }, 'Undo'));
      el.querySelector('button').focus();
    } }, 'Delete'));
  show();
  return el;
}

// New activity, Edit, and finishing a draft: a page of its own, in the same order as the Run it card.
async function activityPage() {
  const id = state.editActivity;
  const [found] = await Promise.all([id ? q(db.from('activities').select('*').eq('id', id)) : [{}], loadIdeas()]);
  if (id && !found[0]) { goTo('library'); return []; }
  const draft = id ? ideaFor(id) : ideas.all.get(state.draftId);
  if (!id && state.draftId && (!draft || draft.gone)) state.draftId = null;
  const open = !id && state.draftId ? draft : null;
  const a = id ? found[0] : { ...open?.fields };
  const back = h('button', { type: 'button', class: 'link back-link', onclick: () => { if (state.draftId) state.libView = 'drafts'; goTo('library'); } }, '\u2039 Library');
  if (!id && !open && !state.byDetails) return newActivityStart(back);

  const status = h('span', { class: 'draft-status', role: 'status' }, open ? ideaStatus().join(' ') : '');
  const about = h('div', { class: 'draft-about', hidden: !open }, h('p', {}, h('strong', {}, 'Draft. '), 'Only you can see it. Stop any time and finish it later. ', status),
    h('label', {}, 'Note to self (optional)', h('input', { maxLength: 300, value: open?.note || '', placeholder: 'What was the idea?', oninput: e => { const d = link.make(); d.note = e.target.value.trim() || null; saveIdea(d); } })));
  const link = { draft: id ? draft : open, made: d => { if (id) return; state.draftId = d.id; about.hidden = false; settlePlace(); } };
  const form = activityForm(a, async (rec, file, same) => {
    if (id) await saveActivity(rec, file, { same, id, teamId: a.team_id, clubId: a.club_id });
    else { const d = newActivityDefaults(); await saveActivity(rec, file, { teamId: d.team, clubId: d.club, extra: d.extra }); }
    Object.assign(state, { editActivity: null, draftId: null, byDetails: false });
    if (state.libView === 'drafts') state.libView = 'all';
    goTo('library');
  }, id ? 'Save changes' : 'Add to the library', true, link);
  const unsaved = id && draft?.drawing && h('p', { class: 'update-note' }, 'Your changes to the drawing from ' + new Date(draft.edited).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + " aren't on this activity until you save. ",
    h('button', { type: 'button', class: 'link', onclick: () => { dropIdea(draft); render(); } }, 'Throw it away'));
  return [h('h1', {}, id ? 'Edit ' + a.name : open ? 'Finish your draft' : 'New activity'), back, unsaved,
    h('div', { class: 'card activity-page' }, !id && about, form)];
}

// Two ways in: some nights it starts with a picture, some nights with a name.
function newActivityStart(back) {
  const drawFirst = () => sketchIdea(null, d => { if (d) { state.draftId = d.id; render(); } });
  const way = (title, says, onclick) => h('button', { type: 'button', class: 'card start-way', onclick }, h('strong', {}, title), h('span', { class: 'muted' }, says));
  const mine = listIdeas().slice(0, 3);
  return [h('h1', {}, 'New activity'), back,
    h('div', { class: 'start-ways' }, way('Draw it first', 'Get the idea down. Name it and fill in the rest whenever you like.', drawFirst),
      way('Start with the details', 'Name, question and coaching points first. Draw it when you get there.', () => { state.byDetails = true; render(); })),
    mine.length > 0 && h('h3', {}, 'Or pick up a draft'), mine.map(d => draftCard(d))];
}

// New team activities that were run and commented on, waiting for the DOC.
async function reviewView() {
  const comments = await q(db.from('feedback').select('*,profiles(display_name)').not('activity_id', 'is', null).not('comment', 'is', null));
  const ids = [...new Set(comments.map(c => c.activity_id))];
  const reviews = await q(db.from('activity_reviews').select('activity_id'));
  const done = new Set(reviews.map(r => r.activity_id));
  const acts = ids.length ? await q(db.from('activities').select('*,teams(name),profiles(display_name)')
    .in('id', ids).not('team_id', 'is', null)) : [];
  const waiting = acts.filter(a => !done.has(a.id) && !a.retired_at && state.docClubs.includes(a.club_id));
  const decide = (a, decision) => q(db.from('activity_reviews').insert({ activity_id: a.id, decision }));

  const card = a => h('div', { class: 'card' }, h('h2', {}, a.name),
    h('div', { class: 'muted' }, [a.teams?.name, blockText(a), a.profiles && 'written by ' + a.profiles.display_name].filter(Boolean).join(' · ')),
    activityBody(a),
    h('h3', {}, 'What coaches said'),
    comments.filter(c => c.activity_id === a.id).map(c => h('div', { class: 'note' },
      h('strong', {}, c.profiles?.display_name || 'Coach'),
      h('div', { class: 'muted' }, [c.difficulty && DIFFICULTY[c.difficulty], c.objective && 'Coaching points: ' + REACHED[c.objective]].filter(Boolean).join(' · ')),
      h('div', {}, c.comment))),
    fold('review-' + a.id, {}, 'Tidy it up and add to the club library', activityForm(a, async (rec, file) => {
      const copy = { diagram: a.diagram, diagram_caption: a.diagram_caption, space: a.space, kind: a.kind, ages: a.ages, drawing: a.drawing, ...rec };
      await saveActivity(copy, file, { teamId: null, clubId: a.club_id, extra: { origin_id: a.id, status: 'approved', created_by: state.user.id } });
      await decide(a, 'added');
    }, 'Add to club library', false, { off: true })),
    h('button', { class: 'link', onclick: () => keepPlace(() => decide(a, 'kept'), 'Kept with the team.') }, 'Keep with the team only'));

  return [h('h1', {}, 'Review'),
    h('p', { class: 'muted' }, 'New activities that a team has run and commented on. The team keeps its own copy either way.'),
    waiting.length ? waiting.map(card) : h('p', { class: 'muted' }, '0 activities waiting.')];
}

// Who has marked each written reflection "Got it" (head coaches only mark notes from their staff).
async function loadSeen() {
  const rows = await q(db.from('feedback_seen').select('feedback_id,user_id')).catch(() => []);
  state.seen = new Map();
  rows.forEach(r => state.seen.set(r.feedback_id, [...(state.seen.get(r.feedback_id) || []), r.user_id]));
  return state.seen;
}
const hasWords = f => !!(f.went_well || f.needs_work || f.comment);
// New written notes from the staff that you, as head coach, haven't marked yet (the last 30 days).
const unseenNotes = fb => !isHead() ? [] : fb.filter(f => hasWords(f) && f.author_id !== state.user.id
  && !(state.seen?.get(f.id) || []).includes(state.user.id) && (f.created_at || '') >= new Date(Date.now() - 30 * 864e5).toISOString());
// On a note: Got it for the head coach, then "Seen by …" for everyone who can read it.
function seenBit(f, names) {
  if (!hasWords(f)) return null;
  const by = state.seen?.get(f.id) || [];
  const mineToMark = isHead() && f.author_id !== state.user.id;
  const text = by.length ? '✓ Seen by ' + by.map(id => id === state.user.id ? 'you' : names.get(id) || 'the head coach').join(', ') : '';
  return h('div', { class: 'seen-bit' },
    text && h('span', { class: 'muted' }, text),
    mineToMark && !by.includes(state.user.id) && h('button', { type: 'button', class: 'secondary small', onclick: () =>
      keepPlace(() => q(db.from('feedback_seen').insert({ feedback_id: f.id }))) }, 'Got it'));
}

// What your staff wrote about an activity the last times it was run, so the notes come back when it's picked again.
// Team only, the last six months, newest first. Private journal entries never show here.
async function activityNotes(exceptSession) {
  const since = new Date(Date.now() - 183 * 864e5).toISOString();
  const rows = await q(db.from('feedback').select('id,activity_id,session_id,author_id,comment,difficulty,objective,created_at')
    .eq('team_id', state.teamId).not('activity_id', 'is', null).not('comment', 'is', null).gte('created_at', since)).catch(() => []);
  const by = new Map();
  rows.filter(f => f.session_id !== exceptSession && f.comment.trim()).sort((a, b) => b.created_at.localeCompare(a.created_at))
    .forEach(f => by.set(f.activity_id, [...(by.get(f.activity_id) || []), f]));
  return by;
}
// A folded line: "2 notes from last time". Open to read them.
function notesLine(list, names, key) {
  if (!list?.length) return null;
  return fold(key, { class: 'plus act-notes' }, list.length + (list.length === 1 ? ' note' : ' notes') + ' from last time',
    list.slice(0, 5).map(f => h('div', { class: 'note' },
      h('div', { class: 'muted' }, [f.author_id === state.user.id ? 'You' : names.get(f.author_id) || 'Coach', shortDate(f.created_at.slice(0, 10)),
        REACHED[f.objective] && 'Coaching points: ' + REACHED[f.objective], DIFFICULTY[f.difficulty]].filter(Boolean).join(' · ')),
      h('div', {}, f.comment))));
}

// Two one-tap questions, then optional words. One row per coach for each session or activity.
function feedbackBlock(session, item, all, names, forDoc, onBoth) {
  const same = f => f.session_id === session.id && (f.session_activity_id || null) === (item?.id || null);
  const rows = all.filter(same);
  const mine = rows.find(f => f.author_id === state.user.id);
  const key = 'fb-' + (item?.id || session.id);
  // Typed but unsaved words survive the redraw a tap causes.
  const draft = state.drafts.get(key) || {};
  // A private ("just for me") written reflection lives in the coach's journal, linked to this practice or activity.
  // The taps stay in the shared reflection either way.
  const entry = (state.myJournal?.[session.id] || []).find(e => (e.session_activity_id || null) === (item?.id || null));
  const JCOL = { went_well: 'went_well', needs_work: 'needs_work', comment: 'body' };
  const box = (name, label) => {
    const area = h('textarea', { rows: 3, maxLength: 2000, value: draft[name] ?? (entry ? entry[JCOL[name]] : mine?.[name]) ?? '', 'aria-label': label,
      oninput: () => state.drafts.set(key, { ...state.drafts.get(key), [name]: area.value }),
      // Saves on its own when you leave the box. The button is still there for posting to the feed.
      onblur: () => { const v = area.value.trim() || null; if (v !== ((entry ? entry[JCOL[name]] : mine?.[name]) || null)) saveText(false); } });
    return area;
  };
  // Saves for one reflection run one at a time, each against the row as it is by then, so quick taps
  // (or a tap while a box is saving) never overwrite each other.
  const save = (change, post) => queueSave(key, () => keepPlace(async () => {
    const mine = (await q(db.from('feedback').select('*').eq('session_id', session.id).eq('author_id', state.user.id)))
      .find(f => (f.session_activity_id || null) === (item?.id || null));
    const next = { difficulty: mine?.difficulty || null, objective: mine?.objective || null, comment: mine?.comment || null,
      ...(item ? {} : { went_well: mine?.went_well || null, needs_work: mine?.needs_work || null }), ...change };
    if (!next.difficulty && !next.objective && !next.comment && !next.went_well && !next.needs_work) { if (mine) await q(db.from('feedback').delete().eq('id', mine.id)); return; }
    await q(mine ? db.from('feedback').update(next).eq('id', mine.id)
      : db.from('feedback').insert({ ...next, session_id: session.id, team_id: state.teamId, session_activity_id: item?.id || null }));
    tried('reflect');
    if (!('difficulty' in change) && !('objective' in change)) state.drafts.delete(key);
    if (post) await q(db.from('posts').insert(post));
  }));
  // What you have tapped but the database has not confirmed yet counts as your answer.
  const chosen = column => { const p = state.pendingTaps?.[key]; return p && column in p ? p[column] : mine?.[column] ?? null; };
  const saveTap = (column, value) => save({ [column]: value }).then(() => {
    const failed = state.lastFlash?.error;
    if (failed) (state.tapFailed ||= {})[key] = true;
    // Once nothing else is waiting, the screen goes back to showing what was saved.
    if (!state.saveQueue[key].waiting) { delete state.pendingTaps?.[key]; if (failed) return render(); }
  });
  const other = { objective: 'difficulty', difficulty: 'objective' };
  // Answer first, then see the staff's answers, so nobody's answer leans on someone else's.
  // "Show anyway" reveals them without answering, and then your answer is off for this one.
  // One key per practice: peeking shows every answer on it and turns off whatever you hadn't answered yet.
  const peekKey = 'peek:' + state.user.id + ':' + session.id;
  const peeked = (() => { try { return localStorage.getItem(peekKey) === '1'; } catch { return !!state.peeks?.has(peekKey); } })();
  const answered = !!(mine?.objective || mine?.difficulty);
  const locked = peeked && !answered;
  // Shown only once your whole reflection is finished (or you chose to look first).
  const finished = state.reflectDone?.[session.id] ?? answered;
  const taps = (label, column, options) => h('div', { class: 'taps' + (locked ? ' locked' : '') }, h('span', { class: 'muted' }, label),
    h('div', { class: 'seg', role: 'group', 'aria-label': label }, Object.entries(options).map(([value, text]) => h('button', { type: 'button', 'aria-pressed': String(chosen(column) === value), disabled: locked,
      onclick: e => {
        const next = chosen(column) === value ? null : value;
        ((state.pendingTaps ||= {})[key] ||= {})[column] = next;
        delete state.tapFailed?.[key];
        markTap(e.currentTarget, !!next);
        if (next && chosen(other[column]) && onBoth) onBoth(); // both answered: the caller moves on
        saveTap(column, next);
      } }, text))),
    column === 'difficulty' && state.tapFailed?.[key] && h('div', { class: 'msg error', role: 'alert' }, 'That answer did not save. Tap it again.'));
  // A whole session gets the same boxes as game notes. An activity gets one comment box.
  const fields = item ? [['comment', 'Comment']] : [['went_well', 'What went well'], ['needs_work', 'What needs work'], ['comment', 'Anything else']];
  const boxes = fields.map(([name, label]) => [name, label, box(name, label)]);
  const wrote = !!entry || fields.some(([name]) => mine?.[name]);
  const others = rows.filter(f => f.author_id !== state.user.id);
  const share = h('input', { type: 'checkbox' });
  const justMe = h('input', { type: 'checkbox', checked: !!entry, onchange: () => { share.disabled = justMe.checked; if (justMe.checked) share.checked = false; } });
  share.disabled = !!entry;
  const saveText = withPost => {
    const values = Object.fromEntries(boxes.map(([name, , area]) => [name, area.value.trim() || null]));
    if (justMe.checked) {
      // Into the journal; any shared written words on this reflection are cleared.
      const row = { went_well: values.went_well || null, needs_work: values.needs_work || null, body: values.comment || null };
      // One save at a time for this box: leaving the box and tapping Save can fire together.
      state.journalQueue ||= {};
      const prev = state.journalQueue[key] || Promise.resolve();
      return (state.journalQueue[key] = prev.then(() => keepPlace(async () => {
        const empty = !row.went_well && !row.needs_work && !row.body;
        // Find it fresh: leaving the box may have just saved it a moment ago.
        let found = entry || (await q(db.from('journal_entries').select('id,session_activity_id').eq('session_id', session.id)))
          .find(e => (e.session_activity_id || null) === (item?.id || null));
        if (found) await q(empty ? db.from('journal_entries').delete().eq('id', found.id) : db.from('journal_entries').update(row).eq('id', found.id));
        else if (!empty) await q(db.from('journal_entries').insert({ ...row, team_id: state.teamId, session_id: session.id, session_activity_id: item?.id || null, written_on: session.session_on }));
        if (mine && (mine.comment || mine.went_well || mine.needs_work)) await q(db.from('feedback').update({ comment: null, ...(item ? {} : { went_well: null, needs_work: null }) }).eq('id', mine.id));
        state.drafts.delete(key);
      }, withPost ? 'Saved to your journal. Only you can see it.' : undefined)).catch(() => {}));
    }
    // Shared again: the journal copy goes.
    if (entry) keepPlace(() => q(db.from('journal_entries').delete().eq('id', entry.id)));
    const said = boxes.map(([name, label]) => values[name] && (item ? values[name] : label + ': ' + values[name])).filter(Boolean);
    save(values, withPost && share.checked && said.length ? { team_id: state.teamId, week_of: mondayOf(session.session_on),
      ...(item?.activities && !item.activities.retired_at && item.activities.status === 'approved' && { activity_id: item.activity_id }),
      body: ['Reflection on ' + shortDate(session.session_on) + (item?.activities ? ', ' + item.activities.name : ''), ...said].join('\n').slice(0, 2000) } : null);
  };
  const saveWritten = () => saveText(true);

  return h('div', { class: 'feedback' },
    onTeam() && [
      taps(item ? 'Did the activity teach the coaching points?' : 'Overall, did we achieve the session goal?', 'objective', REACHED),
      taps(item ? 'How hard was the activity?' : 'Overall, how hard was the session?', 'difficulty', DIFFICULTY),
      mine && !entry && seenBit(mine, names),
      fold(key, { class: 'plus' }, wrote ? 'Your written reflection' : 'Write more (optional)',
        boxes.map(([, label, area]) => item ? area : h('label', { class: 'wide' }, label, area)),
        h('p', { class: 'muted' }, 'You can use your keyboard’s mic. No medical info or private details about a player.'
          + (item ? (forDoc ? ' The DOC can read comments on activities your team wrote.' : '') : ' Coaches on this team can read these.')),
        h('label', { class: 'check' }, justMe, 'Just for me: keep what I wrote in my journal. The staff still see my answers above.'),
        h('label', { class: 'check' }, share, 'Also post what I wrote to the team feed'),
        h('button', { type: 'button', class: 'secondary', onclick: saveWritten }, 'Save'))],
    locked && h('p', { class: 'muted peek-note' }, 'You read the staff’s answers first, so your answer is off for this one.'),
    others.length > 0 && onTeam() && !finished && !peeked && h('p', { class: 'muted hidden-answers' },
      others.length + (others.length === 1 ? ' coach has' : ' coaches have') + ' answered. You’ll see theirs when your reflection is finished. ',
      h('button', { type: 'button', class: 'link', onclick: () => {
        try { localStorage.setItem(peekKey, '1'); } catch { (state.peeks ||= new Set()).add(peekKey); }
        render();
      } }, 'Show anyway')),
    (finished || peeked || !onTeam()) && others.map(f => h('div', { class: 'note' }, h('strong', {}, names.get(f.author_id) || 'Coach'),
      h('div', { class: 'muted' }, [f.difficulty && DIFFICULTY[f.difficulty], f.objective && (item ? 'Coaching points: ' : 'Session goals: ') + REACHED[f.objective]].filter(Boolean).join(' · ')),
      [['Went well', f.went_well], ['Needs work', f.needs_work], [item ? '' : 'Also', f.comment]].filter(([, v]) => v)
        .map(([k, v]) => h('div', {}, k && h('span', { class: 'muted' }, k + ': '), v)), seenBit(f, names))));
}

// Build a progression without a practice: pick activities in order (2 to 8), name it, save. Head coaches and the DOC.
function progressionBuilder(acts, existing, steps) {
  const key = existing ? 'edit-prog-' + existing.id : 'new-prog';
  state.progEdits ||= {};
  const draft = existing ? (state.progEdits[existing.id] ||= { name: existing.name, ids: steps.map(a => a.id) })
    : state.progDraft || (state.progDraft = { name: '', ids: [] });
  const byId = id => acts.find(a => a.id === id);
  const sorted = [...acts].sort((a, b) => a.name.localeCompare(b.name));
  const pick = h('select', { 'aria-label': 'Activity to add as the next step' },
    h('option', { value: '' }, 'Pick an activity…'),
    ...Object.entries(BLOCKS).filter(([b]) => sorted.some(a => a.block === b)).map(([b, label]) =>
      h('optgroup', { label }, sorted.filter(a => a.block === b).map(a => h('option', { value: a.id }, a.name)))));
  const name = h('input', { type: 'text', maxLength: 80, value: draft.name, 'aria-label': 'Progression name',
    placeholder: 'e.g. Pressing a goal kick', oninput: e => { draft.name = e.target.value; } });
  const redraw = () => keepPlace(async () => {});
  const chosen = draft.ids.map(byId).filter(Boolean);
  return fold(key, { class: 'new-prog' }, existing ? 'Edit' : 'New progression',
    h('label', {}, 'Name', name),
    h('ol', { class: 'prog-steps' }, draft.ids.map((id, n) => h('li', {},
      h('span', { class: 'grow' }, byId(id)?.name || 'Activity', h('span', { class: 'muted' }, ' · ' + (byId(id)?.minutes || 0) + ' min')),
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Move step ' + (n + 1) + ' up', disabled: n === 0,
        onclick: () => { [draft.ids[n - 1], draft.ids[n]] = [draft.ids[n], draft.ids[n - 1]]; redraw(); } }, '↑'),
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Remove step ' + (n + 1),
        onclick: () => { draft.ids.splice(n, 1); redraw(); } }, '×')))),
    chosen.length > 1 && h('p', { class: 'muted' }, 'Levels: ' + stepLevels(chosen)),
    draft.ids.length < 8 && h('div', { class: 'row' }, pick,
      h('button', { type: 'button', class: 'secondary', onclick: () => { if (pick.value) { draft.ids.push(pick.value); redraw(); } } }, 'Add step')),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'primary', disabled: draft.ids.length < 2, onclick: () => keepPlace(async () => {
        if (!draft.name.trim()) throw new Error('Give the progression a name.');
        const p = existing || (await q(db.from('progressions').insert({ club_id: team().club_id, team_id: isHead() ? state.teamId : null, name: draft.name.trim() }).select()))[0];
        if (existing) {
          if (draft.name.trim() !== existing.name) await q(db.from('progressions').update({ name: draft.name.trim() }).eq('id', p.id));
          await q(db.from('progression_steps').delete().eq('progression_id', p.id));
        }
        await q(db.from('progression_steps').insert(draft.ids.map((id, n) => ({ progression_id: p.id, position: n + 1, activity_id: id }))));
        if (existing) delete state.progEdits[existing.id]; else state.progDraft = null;
        state.open.delete(key);
      }, existing ? (existing.master_slug ? 'Saved. Use Send changes to every club when it\'s ready.' : 'Saved.') : 'Progression saved.') },
        draft.ids.length < 2 ? 'Add at least 2 steps' : existing ? 'Save changes' : 'Save progression'),
      existing && h('button', { type: 'button', class: 'link', onclick: () => { delete state.progEdits[existing.id]; state.open.delete(key); render(); } }, 'Cancel')));
}

// Search an activity by everything a coach might remember about it: name, what it's for, setup, rules,
// scoring, coaching points, skills, equipment. Every word has to appear (any order); a word matches at the
// start of a word, and a short one (like "3") only as a whole word, so "3" doesn't find "3v3".
// A higher score means a better match: the name counts most, then scoring and what it's for.
function activityScore(a, text) {
  const words = (text || '').toLowerCase().split(/\s+/).filter(Boolean).map(w => /^puggs?$/.test(w) ? 'goal' : w); // a Pugg is a small goal
  if (!words.length) return 1;
  const norm = t => (t || '').toLowerCase().replace(/\bpuggs?\b/g, 'goal');
  const fields = [[norm(a.name), 5], [norm([a.scoring, a.objective].filter(Boolean).join(' ')), 2],
    [norm([a.subtitle, a.kind, a.setup, a.rules, a.coaching_points, a.progressions, a.equipment, (a.skills || []).join(' '),
      BLOCKS[a.block], BLOCKS[a.block2]].filter(Boolean).join(' ')), 1]];
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let score = 0;
  for (const w of words) {
    const re = new RegExp('(^|[^a-z0-9])' + esc(w.length <= 2 ? w : w.replace(/s$/, '')) + (w.length <= 2 ? '(?![a-z0-9])' : ''));
    const best = Math.max(0, ...fields.filter(([t]) => re.test(t)).map(([, wt]) => wt));
    if (!best) return 0;
    score += best;
  }
  return score;
}
const activityMatches = (a, text) => activityScore(a, text) > 0;

// Each step's level, short: "Intro · Intro · Intro · Dev". An activity at more than one level shows both ("Intro/Dev").
const LEVEL_SHORT = { intro: 'Intro', dev: 'Dev', app: 'App' };
const LEVEL_RANK = { intro: 0, dev: 1, app: 2 };
const stepLevels = acts => acts.map(a => (a.levels || []).map(l => LEVEL_SHORT[l]).join('/') || '–').join(' · ');
// Steps that sit above a practice's level: a note for the coach, never a block. Levels move only when the coach moves them.
function aboveLevel(acts, practice) {
  if (!practice || !isBlock(practice.block) || !practice.level) return '';
  const over = acts.map((a, n) => ({ a, n })).filter(({ a }) => a.levels?.length && Math.min(...a.levels.map(l => LEVEL_RANK[l])) > LEVEL_RANK[practice.level]);
  if (!over.length) return '';
  const lv = LEVEL_SHORT[Math.min(...over[0].a.levels.map(l => LEVEL_RANK[l])) === 1 ? 'dev' : 'app'];
  return (over.length === 1 ? 'Step ' + (over[0].n + 1) + ' is ' + lv : 'Steps ' + over.map(o => o.n + 1).join(', ') + ' are above')
    + '; this practice is ' + LEVEL_SHORT[practice.level] + '. Stop before it, or use it as the stretch.';
}

// The next six weeks of practices still being planned. A published practice is set, so it isn't offered.
async function practicesToPlan() {
  const today = todayIso();
  return (await q(db.from('planned_sessions').select('id,session_on,block,level,published_at,cancelled,slot,title')
    .eq('team_id', state.teamId).gte('session_on', today).lte('session_on', isoDay(dayNum(today) + 42)).order('session_on')))
    .filter(x => !x.cancelled && x.block !== 'scrimmage' && !x.published_at);
}

function practicePicker(upcoming, blocks, label) {
  const fits = x => blocks.includes(x.block);
  const ordered = [...upcoming.filter(fits), ...upcoming.filter(x => !fits(x))];
  const day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const text = x => day(x.session_on) + ' · ' + (x.title || BLOCKS[x.block]) + (x.title ? ' (' + BLOCKS[x.block].split(' ')[0] + ')' : '');
  return h('select', { 'aria-label': label }, ordered.map(x => h('option', { value: x.id }, text(x))));
}

// A whole progression into one practice, steps in order after what is already there.
function addProgressionToPractice(p, steps, upcoming) {
  if (!upcoming.length || !steps.length) return null;
  const sel = practicePicker(upcoming, [steps[0].block, steps[0].block2].filter(Boolean), 'Practice to add ' + p.name + ' to');
  const note = h('p', { class: 'muted level-note' });
  const check = () => { note.textContent = aboveLevel(steps, upcoming.find(x => x.id === sel.value)); };
  sel.addEventListener('change', check); check();
  return h('div', { class: 'add-to-practice' }, sel, note,
    h('button', { type: 'button', class: 'secondary', onclick: () => keepPlace(async () => {
      const have = await q(db.from('session_activities').select('id,activity_id,progression_id').eq('session_id', sel.value));
      if (have.some(x => x.progression_id === p.id)) throw new Error(p.name + ' is already in that practice.');
      await q(db.from('session_activities').insert(steps.map((a, n) => ({ session_id: sel.value, team_id: state.teamId, activity_id: a.id,
        progression_id: p.id, progression_step: n + 1,
        ...(isHead() ? { status: 'approved', position: have.length + n + 1 } : { status: 'requested', requested_by: state.user.id, owner_id: state.user.id }) }))));
    }, (isHead() ? 'Added ' : 'Asked to add ') + p.name + ' to the practice.') }, isHead() ? 'Add to practice' : 'Ask to add'));
}

// Put an activity into a practice the way Session Builder's Add does: before the closing run
// (the team routine's closing activities, or the huddle). An assistant asks instead.
async function addToSession(sessionId, a) {
  const [have, routine] = await Promise.all([
    q(db.from('session_activities').select('id,activity_id,status,position,created_at,activities(kind)').eq('session_id', sessionId)),
    q(db.from('practice_routine').select('activity_id,place').eq('team_id', state.teamId))]);
  if (!['break', 'talk'].includes(a.kind) && have.some(x => x.activity_id === a.id)) throw new Error(a.name + ' is already in that practice.');
  if (!isHead()) return q(db.from('session_activities').insert({ session_id: sessionId, team_id: state.teamId, activity_id: a.id,
    status: 'requested', requested_by: state.user.id, owner_id: state.user.id })).then(r => { tried('suggest'); return r; });
  const list = inOrder(have.filter(x => x.status === 'approved'));
  const closers = new Set(routine.filter(r => r.place === 'end').map(r => r.activity_id));
  let n = list.length;
  while (n > 0 && (closers.has(list[n - 1].activity_id) || list[n - 1].activities?.kind === 'huddle')) n--;
  const [row] = await q(db.from('session_activities').insert({ session_id: sessionId, team_id: state.teamId, activity_id: a.id,
    status: 'approved', position: list.length + 1 }).select('id,position'));
  const order = [...list.slice(0, n), row, ...list.slice(n)];
  await Promise.all(order.map((x, k) => x.position !== k + 1
    ? q(db.from('session_activities').update({ position: k + 1 }).eq('id', x.id)) : null));
}

// Beside the library on wide screens: the next few practices still being planned. Drag a card onto one,
// or tap one to open it in Session Builder. Discovery and adding only: order and minutes stay in Session Builder.
async function practiceTray(upcoming, rows) {
  const next = upcoming.slice(0, 3);
  const items = next.length ? await q(db.from('session_activities').select('session_id,status,minutes,activities(minutes)')
    .in('session_id', next.map(x => x.id))) : [];
  const day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const tray = h('aside', { class: 'tray' }, h('h2', {}, 'Practices to plan'),
    next.length ? h('p', { class: 'muted' }, isHead() ? 'Drag an activity onto a practice to add it. Tap a practice to open it.'
        : 'Drag an activity onto a practice to ask for it. Tap a practice to open it.')
      : h('p', { class: 'muted' }, 'No practices to plan in the next six weeks. Published ones are set.'),
    next.map(x => {
      const mine = items.filter(i => i.session_id === x.id && i.status === 'approved');
      const mins = mine.reduce((t, i) => t + (i.minutes || i.activities?.minutes || 0), 0);
      return h('button', { type: 'button', class: 'tray-practice', 'data-practice': x.id, 'data-block': x.block,
        onclick: () => { state.builder = x.id; state.peek = null; goTo('builder'); } },
        h('strong', {}, day(x.session_on)), x.title && h('span', { class: 'tray-title' }, x.title),
        blockTag(x.block),
        h('span', { class: 'muted' }, mine.length ? mine.length + (mine.length === 1 ? ' activity' : ' activities') + (mins ? ' · ' + mins + ' min' : '') : 'Nothing yet'));
    }));
  if (next.length) enableTrayDrag(tray, async (actId, sessionId) => {
    const a = rows.find(r => r.id === actId), s = next.find(x => x.id === sessionId);
    if (!a || !s) return;
    await keepPlace(() => addToSession(s.id, a), (isHead() ? a.name + ' added to ' : 'Asked to add ' + a.name + ' to ') + day(s.session_on) + '.');
  });
  return tray;
}

// Drag a library card (data-act) onto a practice in the tray. Mouse: grab the card's top line.
// Touch and pen: grab the diagram, so the page still scrolls. A tap still opens the card.
function enableTrayDrag(tray, onDrop) {
  const onPointerDown = e => {
    const card = e.target.closest('details.activity[data-act]');
    if (!card || e.button > 0 || !document.body.contains(tray)) return;
    const summary = e.target.closest('summary');
    if (!summary || summary.parentElement !== card) return;
    if (e.pointerType === 'mouse' ? e.target.closest('button.star') : !e.target.closest('.thumb')) return;
    const x0 = e.clientX, y0 = e.clientY, blocks = (card.dataset.blocks || '').split(' ');
    let ghost = null, over = null;
    const targets = () => [...tray.querySelectorAll('[data-practice]')];
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        ghost = h('div', { class: 'lib-ghost' }, card.querySelector('.act-sum-text strong')?.textContent || 'Activity');
        document.body.append(ghost);
        card.classList.add('lifted');
        targets().forEach(t => t.classList.toggle('fits', blocks.includes(t.dataset.block)));
        tray.classList.add('dropping');
      }
      ev.preventDefault();
      Object.assign(ghost.style, { left: ev.clientX + 12 + 'px', top: ev.clientY + 12 + 'px' });
      over = targets().find(t => { const r = t.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; }) || null;
      targets().forEach(t => t.classList.toggle('over', t === over));
      ghost.classList.toggle('over', !!over);
    };
    const end = ev => {
      if (ev && ev.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!ghost) return;
      ghost.remove(); card.classList.remove('lifted'); tray.classList.remove('dropping');
      targets().forEach(t => t.classList.remove('fits', 'over'));
      // The release would also count as a click (and fold the card): swallow it.
      window.addEventListener('click', stop => { stop.stopPropagation(); stop.preventDefault(); }, { capture: true, once: true });
      setTimeout(() => window.dispatchEvent(new Event('click')), 0);
      if (ev?.type === 'pointerup' && over) onDrop(card.dataset.act, over.dataset.practice);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  // One listener for the page: the library list is redrawn as filters change.
  if (window.trayDrag) document.removeEventListener('pointerdown', window.trayDrag);
  window.trayDrag = onPointerDown;
  document.addEventListener('pointerdown', onPointerDown);
}

// From the library straight into an upcoming practice: practices on this activity's block first.
// The head coach adds it; an assistant asks for it on a draft, like in Session Builder.
function addToPractice(a, upcoming) {
  if (!upcoming.length) return null;
  const sel = practicePicker(upcoming, [a.block, a.block2].filter(Boolean), 'Practice to add ' + a.name + ' to');
  return h('div', { class: 'add-to-practice' }, sel,
    h('button', { type: 'button', class: 'secondary', onclick: () => keepPlace(async () => {
      await addToSession(sel.value, a);
    }, (isHead() ? 'Added to ' : 'Asked to add it to ') + 'the practice.') }, isHead() ? 'Add to practice' : 'Ask to add'));
}
