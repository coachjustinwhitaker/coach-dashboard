'use strict';
// Player notes (Dec 19): a line about a player after a practice or game. The evidence an IDP rests on.
// You see your own notes; the head coach sees everyone's. Not the DOC, players or families.
// A note can carry a clip link (Veo, YouTube…). A note marked "okay to show" can be shown to the player in a sit-down.

const NOTE_KINDS = { well: 'Went well', work: 'To work on' };
const noteBlockName = b => b === 'character' ? 'Character' : b ? BLOCKS[b].replace(/^B\d · /, '') : '';
const loadPlayerNotes = () => q(db.from('player_notes').select('*').eq('team_id', state.teamId).order('noted_on', { ascending: false }).order('created_at', { ascending: false }));

// One note, for any list.
function noteRow(n, { players, names, showPlayer = true, onChange }) {
  const p = players.find(x => x.id === n.player_id);
  const mayRemove = n.author_id === state.user.id || isHead();
  const clip = n.link && h('a', { class: 'clip-link', href: n.link, target: '_blank', rel: 'noopener noreferrer' }, '▶ Watch clip');
  return h('div', { class: 'pnote ' + n.kind },
    h('div', { class: 'pnote-head' },
      h('span', { class: 'pnote-kind' }, NOTE_KINDS[n.kind]),
      showPlayer && p && h('strong', {}, playerName(p)),
      h('span', { class: 'muted' }, shortDate(n.noted_on) + (n.block ? ' · ' + noteBlockName(n.block) : '') + (n.skill ? ' · ' + n.skill : '')
        + (n.author_id !== state.user.id ? ' · ' + (names?.get(n.author_id) || 'Coach') : '')),
      n.shareable && h('span', { class: 'pnote-share', title: 'Okay to show the player' }, 'Okay to show')),
    h('p', {}, n.body),
    (clip || mayRemove) && h('div', { class: 'pnote-foot2' }, clip || h('span'),
      mayRemove && h('button', { type: 'button', class: 'link pnote-x', onclick: () => { if (confirm('Delete this note?')) keepPlace(async () => { await q(db.from('player_notes').delete().eq('id', n.id)); onChange?.(); }, 'Deleted.'); } }, 'Delete')));
}

// The form: went well or to work on, the block (filled in), a line, a clip link, okay to show.
function noteForm(p, { key, sessionId = null, gameId = null, block = null, date = null, onSaved }) {
  const st = (state.noteForm ||= {})[key + p.id] ||= { kind: 'well', block: block || '', shareable: false };
  const body = draftBox('pn-' + key + p.id, 'textarea', { rows: 2, maxLength: 1000, placeholder: '"Scanned before receiving 3 times in the rondo."', 'aria-label': 'Note about ' + p.first_name });
  const link = draftBox('pnl-' + key + p.id, 'input', { maxLength: 500, inputMode: 'url', autocapitalize: 'none', placeholder: 'Paste a link from Veo or YouTube', 'aria-label': 'Clip link' });
  const redraw = () => form.replaceWith(noteForm(p, { key, sessionId, gameId, block, date, onSaved }));
  const blockSel = h('select', { 'aria-label': 'Block', onchange: e => { st.block = e.target.value; } },
    [['', 'No block'], ...['ball', 'teammates', 'defending', 'game', 'moment'].map(b => [b, noteBlockName(b)]), ['character', 'Character']]
      .map(([v, l]) => h('option', { value: v, selected: st.block === v }, l)));
  const saveBtn = h('button', { class: 'primary small' }, 'Save note');
  const said = h('p', { role: 'alert', hidden: true });
  const form = h('form', { class: 'pnote-form', onsubmit: async e => {
      e.preventDefault();
      if (saveBtn.disabled) return;
      // What went wrong shows just above the button. The top of the page is usually off the screen here.
      const say = (text, box) => { said.textContent = text; said.hidden = !text; said.className = text ? 'msg error' : ''; box?.focus({ preventScroll: true }); if (text) said.scrollIntoView({ block: 'nearest' }); };
      if (!body.value.trim()) return say('Write a line first.', body);
      let url;
      try { url = webLink(link.value); } catch (err) { return say('The clip link doesn’t look like a web address. Fix it or clear it, then save.', link); }
      say(''); saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
      try {
        await q(db.from('player_notes').insert({ player_id: p.id, team_id: state.teamId, session_id: sessionId, game_id: gameId, kind: st.kind,
          block: st.block || null, body: body.value.trim(), link: url, shareable: st.shareable, noted_on: date && date <= todayIso() ? date : todayIso() }));
      } catch (err) {
        saveBtn.disabled = false; saveBtn.textContent = 'Save note';
        return say(sayProblem(err).text + ' Your note is still here.');
      }
      keepPlace(async () => {
        tried('note');
        state.drafts.delete('pn-' + key + p.id); state.drafts.delete('pnl-' + key + p.id);
        delete state.noteForm[key + p.id];
        onSaved?.();
      }, 'Saved. Only you and the head coach see it.');
    } },
    h('div', { class: 'pnote-opts' },
      h('div', { class: 'mode-switch small', role: 'group', 'aria-label': 'Kind of note' }, Object.entries(NOTE_KINDS).map(([k, l]) =>
        h('button', { type: 'button', 'aria-pressed': String(st.kind === k), onclick: () => { st.kind = k; redraw(); } }, l))),
      blockSel),
    h('label', { class: 'pnote-field' }, h('span', { class: 'sec-label' }, 'What you saw'), body),
    h('label', { class: 'pnote-field' }, h('span', { class: 'sec-label' }, 'Clip link (optional)'), link),
    said,
    h('div', { class: 'pnote-foot' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.shareable, onchange: e => { st.shareable = e.target.checked; } }), 'Okay to show ' + p.first_name),
      saveBtn),
    h('p', { class: 'muted pnote-rule' }, 'No medical or injury details.'));
  return form;
}

// After a practice or game: tap a player, write a line. Shows the notes already written here.
function playerNotesCard(opts) {
  const box = h('div', { class: 'card player-notes' }, h('h2', {}, 'Player notes'), h('p', { class: 'muted' }, 'Loading…'));
  const release = holdHeight(box, 'pnotes-' + opts.key);
  const fill = async () => {
    const [players, notes, names] = await Promise.all([
      q(db.from('players').select('id,first_name,last_name,jersey,active').eq('home_team_id', state.teamId).eq('active', true).order('first_name')),
      loadPlayerNotes(), coachNames()]);
    const here = notes.filter(n => opts.sessionId ? n.session_id === opts.sessionId : n.game_id === opts.gameId);
    const pick = state.notePick?.[opts.key];
    const chosen = players.find(p => p.id === pick);
    box.replaceChildren(...[h('h2', {}, 'Player notes'),
      h('p', { class: 'muted' }, 'Anything you noticed about a player. It\'s the evidence for their IDP. Only you and the head coach see it.'),
      players.length ? h('div', { class: 'chips pn-chips' }, players.map(p => {
        const n = here.filter(x => x.player_id === p.id).length;
        return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(p.id === pick), onclick: () => { (state.notePick ||= {})[opts.key] = p.id === pick ? null : p.id; fill(); } },
          playerName(p), n > 0 && h('span', { class: 'pn-count' }, ' · ' + n));
      })) : emptyNote('Add players on the Players page first.'),
      chosen ? noteForm(chosen, { ...opts, onSaved: () => { state.notePick[opts.key] = null; } }) : null,
      here.length > 0 ? h('div', { class: 'pn-list' }, here.map(n => noteRow(n, { players, names }))) : null].filter(Boolean));
    release();
  };
  fill().catch(e => box.replaceChildren(h('h2', {}, 'Player notes'), h('p', { class: 'msg error' }, e.message)));
  return box;
}
