'use strict';
// Roster import: paste cells from a spreadsheet or pick a CSV, check the preview, then save.
// Only first name, last name, number, one parent email and optional positions are kept. Every other column
// (birthdays, addresses, phone numbers...) is dropped here in the browser and never sent.

const IMPORT_MAX = 60;

// Split text into rows of cells. Tabs (a spreadsheet paste) win over commas; quotes are honored.
function splitTable(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
  if (!lines.length) return [];
  const sep = lines.some(l => l.includes('\t')) ? '\t' : lines.some(l => l.includes(',')) ? ',' : ';';
  return lines.map(line => {
    const cells = []; let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === sep) { cells.push(cell.trim()); cell = ''; }
      else cell += c;
    }
    cells.push(cell.trim());
    return cells;
  });
}

const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isJersey = v => /^#?\d{1,2}$/.test(v);

// Work out which column is which, from a header row if there is one, otherwise from what the cells hold.
function readColumns(rows) {
  const head = rows[0].map(c => c.toLowerCase().replace(/[^a-z#]/g, ''));
  const find = test => head.findIndex(test);
  const cols = {
    first: find(c => /^(first|firstname|given|givenname|playerfirst|playerfirstname)$/.test(c)),
    last: find(c => /^(last|lastname|surname|family|familyname|playerlast|playerlastname)$/.test(c)),
    full: find(c => /^(name|player|playername|fullname)$/.test(c)),
    jersey: find(c => /^(#|no|num|number|jersey|jerseynumber|shirt|uniform|uniformnumber)$/.test(c)),
    email: find(c => /email/.test(c) && /parent|guardian|mom|dad|family|contact/.test(c)),
    primary: find(c => /^(primary|primaryposition|primarypos|position|pos|mainposition|position1|pos1)$/.test(c)),
    secondary: find(c => /^(secondary|secondaryposition|secondarypos|position2|pos2|otherposition)$/.test(c)),
  };
  if (cols.email < 0) cols.email = find(c => /email/.test(c));
  const hasHeader = Object.values(cols).some(i => i >= 0);
  if (hasHeader) return { cols, body: rows.slice(1), header: rows[0] };

  // No header: emails and one- or two-digit numbers are easy to spot; the first two text columns are the names.
  const body = rows, width = Math.max(...rows.map(r => r.length));
  const share = (i, test) => body.filter(r => r[i] && test(r[i])).length / body.length;
  const guess = { first: -1, last: -1, full: -1, jersey: -1, email: -1, primary: -1, secondary: -1 };
  const text = [];
  for (let i = 0; i < width; i++) {
    if (guess.email < 0 && share(i, isEmail) > 0.5) guess.email = i;
    else if (guess.jersey < 0 && share(i, isJersey) > 0.6) guess.jersey = i;
    else if (share(i, v => /[a-z]/i.test(v) && !isEmail(v)) > 0.6) text.push(i);
  }
  if (text.length >= 2) [guess.first, guess.last] = text;
  else if (text.length === 1) guess.full = text[0];
  return { cols: guess, body, header: null };
}

// Generic position groups only. Common formation spots fold into their group.
const POSITIONS = { gk: 'GK', def: 'Defender', mid: 'Midfielder', fwd: 'Forward' };
const POS_SHORT = { gk: 'GK', def: 'D', mid: 'M', fwd: 'F' };
function readPosition(v) {
  const c = (v || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!c) return null;
  if (/^(gk|g|goalkeeper|keeper|goalie|goal)$/.test(c)) return 'gk';
  if (/^(d|def|defender|defence|defense|back|cb|lb|rb|fb|wb|lwb|rwb|wingback|sweeper)$/.test(c)) return 'def';
  if (/^(m|mid|midfield|midfielder|cm|dm|cdm|am|cam|lm|rm)$/.test(c)) return 'mid';
  if (/^(f|fw|fwd|forward|striker|st|cf|w|wing|winger|lw|rw|attacker|att)$/.test(c)) return 'fwd';
  return undefined; // given but not recognized
}

// "Last, First" or "First Last" in one cell.
function splitName(v) {
  if (v.includes(',')) { const [last, first] = v.split(',').map(s => s.trim()); return [first, last]; }
  const parts = v.trim().split(/\s+/);
  return [parts[0], parts.slice(1).join(' ')];
}

// Turn pasted text into preview rows, matched against who is already on the roster.
function importRows(text, existing) {
  const rows = splitTable(text);
  if (!rows.length) return { list: [], ignored: [], header: false };
  const { cols, body, header } = readColumns(rows);
  const used = new Set(Object.values(cols).filter(i => i >= 0));
  const ignored = header ? header.filter((h, i) => h && !used.has(i)) : [];
  const key = (f, l) => (f + ' ' + (l || '')).trim().toLowerCase().replace(/\s+/g, ' ');
  const known = new Map(existing.map(p => [key(p.first_name, p.last_name), p]));
  const seen = new Set();
  const list = body.slice(0, IMPORT_MAX).map(r => {
    let first = cols.first >= 0 ? r[cols.first] || '' : '', last = cols.last >= 0 ? r[cols.last] || '' : '';
    if (!first && cols.full >= 0 && r[cols.full]) [first, last] = splitName(r[cols.full]);
    const rawNo = cols.jersey >= 0 ? (r[cols.jersey] || '').replace('#', '') : '';
    const jersey = /^\d{1,2}$/.test(rawNo) ? Number(rawNo) : null;
    const rawMail = cols.email >= 0 ? (r[cols.email] || '').split(/[;\s]/)[0].toLowerCase() : '';
    const email = isEmail(rawMail) ? rawMail : '';
    const primary = cols.primary >= 0 ? readPosition(r[cols.primary]) : null;
    let secondary = cols.secondary >= 0 ? readPosition(r[cols.secondary]) : null;
    if (secondary && secondary === primary) secondary = null;
    const row = { first_name: first.trim().slice(0, 40), last_name: last.trim().slice(0, 40) || null, jersey, email,
      primary: primary || null, secondary: primary ? secondary || null : null,
      notes: [rawNo && jersey === null && 'number left out', rawMail && !email && 'email left out',
        (primary === undefined || secondary === undefined) && 'position left out',
        !primary && secondary && 'secondary needs a primary'].filter(Boolean) };
    const k = key(row.first_name, row.last_name);
    if (!row.first_name) row.status = 'skip';
    else if (seen.has(k)) row.status = 'twice';
    else { row.match = known.get(k); row.status = row.match ? 'update' : 'new'; }
    seen.add(k);
    return row;
  });
  // Two players on one number is worth a look, not a stop.
  const numbers = new Map();
  for (const r of list) if (r.jersey !== null && r.status !== 'skip' && r.status !== 'twice') numbers.set(r.jersey, (numbers.get(r.jersey) || 0) + 1);
  for (const r of list) if (r.jersey !== null && numbers.get(r.jersey) > 1) r.notes.push('number used twice');
  return { list, ignored, header: !!header, more: Math.max(0, body.length - IMPORT_MAX) };
}

// pos: { seasonId, of: Map(player id -> saved positions) } for the season positions save to.
function rosterImportCard(players, emailOf, pos = { seasonId: null, of: new Map() }) {
  const box = h('textarea', { rows: 6, 'aria-label': 'Roster to import', placeholder: 'First name\tLast name\tNumber\tParent email\nSam\tRivera\t7\tparent@example.com' });
  const file = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', 'aria-label': 'Roster file' });
  const preview = h('div', { class: 'import-preview' });
  const LABEL = { new: 'New', update: 'Update', same: 'Already on the roster', skip: 'Skipped: no first name', twice: 'Skipped: listed twice' };

  const show = () => {
    const { list, ignored, header, more } = importRows(box.value, players);
    state.pendingImport = null;
    if (!list.length) return preview.replaceChildren();
    const fresh = list.filter(r => r.status === 'new');
    // An update only changes number or email when the import has one that differs.
    const posChanged = r => pos.seasonId && r.primary && (pos.of.get(r.match.id)?.primary_pos !== r.primary || (pos.of.get(r.match.id)?.secondary_pos || null) !== r.secondary);
    const changes = list.filter(r => r.status === 'update' && ((r.jersey !== null && r.jersey !== r.match.jersey) || (r.email && r.email !== emailOf(r.match)) || posChanged(r)));
    const anyPos = list.some(r => r.primary);
    for (const r of list) if (r.status === 'update' && !changes.includes(r)) r.status = 'same';
    const savePos = (id, r) => pos.seasonId && r.primary && q(db.from('player_positions').upsert({ player_id: id, season_id: pos.seasonId,
      team_id: state.teamId, primary_pos: r.primary, secondary_pos: r.secondary }));
    const save = () => { state.pendingImport = null; return act(async () => {
      for (const r of fresh) {
        const p = await q(db.from('players').insert({ first_name: r.first_name, last_name: r.last_name, jersey: r.jersey,
          club_id: team().club_id, home_team_id: state.teamId }).select('id').single());
        if (r.email) await q(db.from('player_contacts').upsert({ player_id: p.id, parent_email: r.email }));
        await savePos(p.id, r);
      }
      for (const r of changes) {
        if (r.jersey !== null && r.jersey !== r.match.jersey) await q(db.from('players').update({ jersey: r.jersey }).eq('id', r.match.id));
        if (r.email && r.email !== emailOf(r.match)) await q(db.from('player_contacts').upsert({ player_id: r.match.id, parent_email: r.email }));
        if (posChanged(r)) await savePos(r.match.id, r);
      }
    }, [fresh.length && fresh.length + (fresh.length === 1 ? ' player added' : ' players added'),
        changes.length && changes.length + ' updated'].filter(Boolean).join(', ') + '.'); };
    // Setup's Next asks before leaving players in the preview unsaved.
    if (fresh.length + changes.length > 0) state.pendingImport = { count: fresh.length + changes.length, save };
    preview.replaceChildren(...[
      h('p', { class: 'muted' }, header ? 'Read the column names from your first row.' : 'No column names found, so columns were matched by what is in them. Check the preview.'),
      ignored.length > 0 && h('p', { class: 'muted' }, 'Not kept: ' + ignored.join(', ') + '. Only names, number, one parent email and positions are saved.'),
      anyPos && !pos.seasonId && h('p', { class: 'warn' }, 'Positions are kept per season. Set up the season first and they will save with the import.'),
      h('table', { class: 'import-table' },
        h('thead', {}, h('tr', {}, ['First', 'Last', '#', 'Parent email', anyPos && 'Position', ''].filter(t => t !== false).map(t => h('th', {}, t)))),
        h('tbody', {}, list.map(r => h('tr', { class: 'imp-' + r.status },
          h('td', {}, r.first_name || '—'), h('td', {}, r.last_name || ''), h('td', {}, r.jersey ?? ''), h('td', {}, r.email),
          anyPos && h('td', {}, r.primary ? POS_SHORT[r.primary] + (r.secondary ? ' / ' + POS_SHORT[r.secondary] : '') : ''),
          h('td', { class: 'muted' }, [LABEL[r.status], ...r.notes].join(' · ')))))),
      more > 0 && h('p', { class: 'warn' }, more + ' more rows left out. Import ' + IMPORT_MAX + ' at a time.'),
      fresh.length + changes.length > 0
        ? h('button', { type: 'button', class: 'primary', onclick: e => { e.target.disabled = true; save(); } }, // one tap only: a second tap would add everyone twice
            [fresh.length && 'Add ' + fresh.length + (fresh.length === 1 ? ' player' : ' players'), changes.length && (fresh.length ? 'update ' : 'Update ') + changes.length].filter(Boolean).join(' and '))
        : h('p', { class: 'muted' }, 'Nothing new to save.')].filter(Boolean));
  };
  box.addEventListener('input', show);
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 200000) { state.flash = { text: 'That file is too big for a roster.', error: true }; return render(); }
    box.value = await f.text(); // read here in the browser; the file itself is never uploaded
    show();
  });

  return fold('roster-import', { class: 'card' }, h('h2', {}, 'Import a roster'),
    h('p', { class: 'muted' }, 'Copy the rows from Excel or Google Sheets and paste them here, or pick a CSV file. You see everything before it saves. Optional Primary and Secondary columns take GK, Defender, Midfielder or Forward. Birthdays, addresses and any other columns are dropped and never saved.'),
    box, h('label', {}, 'Or pick a CSV file', file), preview);
}
