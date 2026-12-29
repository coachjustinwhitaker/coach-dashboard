'use strict';
// A practice on paper: one sheet for coaches who like it, helpers without the app, and sun, rain or dead batteries.
// It's shown on screen first, so the print button is a real tap (phones block printing that starts on its own),
// and it reads in black and white.

let sheetBox = null, sheetIgnoreBack = false;

// For history.js: true when this Back was about the sheet and nothing else.
function sheetBack() {
  if (sheetIgnoreBack) { sheetIgnoreBack = false; return true; }
  if (!sheetBox) return false;
  closeSheet();
  return true;
}
function closeSheet() {
  sheetBox?.remove();
  sheetBox = null;
  document.body.classList.remove('has-sheet');
}

// Safari on a phone can ignore window.print() without a word, so ask it the older way first.
function printSheet() {
  let asked = false;
  if (/^((?!chrome|crios|fxios|android).)*safari/i.test(navigator.userAgent)) try { asked = document.execCommand('print', false, null); } catch (e) { /* not there: use the usual way */ }
  if (!asked) window.print();
}

// head: { title, sub, lines: [[label, text]], bring: [] }. rows: { time, name, tags, picture, parts: [[label, text or list]] }.
// after: questions to answer later, with room to write.
function openSheet({ head, rows, after }) {
  if (sheetBox) return;
  const part = ([label, body]) => body && body.length > 0 && h('div', { class: 'sheet-part' },
    label && h('strong', {}, label + ' '),
    Array.isArray(body) ? h('ul', {}, body.map(x => h('li', {}, x))) : h('span', {}, body));
  const picture = p => {
    if (!p) return null;
    const img = h('img', { class: 'sheet-pic', alt: p.alt });
    if (p.path.startsWith('diagrams/')) img.src = p.path;
    else diagramSrc(p.path).then(src => { if (src) img.src = src; });
    return h('figure', {}, img, p.more > 0 && h('figcaption', {}, 'First of ' + (p.more + 1) + ' pictures'));
  };
  sheetBox = h('div', { class: 'sheet-wrap' },
    h('div', { class: 'sheet-bar' },
      h('button', { type: 'button', class: 'secondary', onclick: () => { closeSheet(); sheetIgnoreBack = true; history.back(); } }, '‹ Back'),
      h('button', { type: 'button', class: 'primary', onclick: printSheet }, 'Print or save as PDF')),
    /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? h('p', { class: 'sheet-hint' }, 'Nothing opens? Tap your browser’s Share button, then Print.') : null,
    h('div', { class: 'sheet' + (rows.length > 4 ? ' tight' : '') },
      h('header', {}, h('h1', {}, head.title), head.sub && h('p', { class: 'sheet-sub' }, head.sub),
        head.lines.filter(([, v]) => v).map(part), head.bring.length > 0 && part(['Bring:', head.bring.join(' · ')])),
      rows.map((r, n) => h('section', { class: r.picture ? '' : 'no-pic' },
        h('div', { class: 'sheet-row-head' }, h('h2', {}, (n + 1) + '. ' + r.name), h('span', {}, [r.time, ...r.tags].filter(Boolean).join(' · '))),
        h('div', { class: 'sheet-body' }, picture(r.picture), h('div', {}, r.parts.map(part))))),
      h('footer', {},
        h('h2', {}, 'After practice'),
        after.map(q => h('p', {}, q)),
        h('div', { class: 'sheet-line' }), h('div', { class: 'sheet-line' }), h('div', { class: 'sheet-line' }),
        h('p', { class: 'sheet-printed' }, 'Fieldwork · printed ' + new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })))));
  document.body.append(sheetBox);
  document.body.classList.add('has-sheet');
  try { history.pushState({ ...history.state }, ''); } catch (e) { /* Safari limit */ }
  window.scrollTo(0, 0);
}

const sheetPicture = a => {
  const paths = (a.diagram || '').split(';').map(p => p.trim()).filter(Boolean);
  return paths.length ? { path: paths[0], more: paths.length - 1, alt: 'Diagram for ' + a.name } : null;
};

// A planned practice from Coach.
function printPractice(s, items, times, names, goal, shownTitle) {
  const units = segmentsOf(items);
  let at = times.from;
  const rows = units.flatMap(u => {
    const length = segmentMinutes(u), from = at;
    at = at !== null && length ? at + length : null;
    return (u.stations || [u.item]).map(i => {
      const a = i.activities || {};
      const points = (a.coaching_points || '').split(/\n+/).map(l => l.trim()).filter(l => l && !/^note:/i.test(l)).slice(0, units.length > 4 ? 2 : 3);
      const huddle = a.kind === 'huddle';
      return { name: a.name || 'Activity', picture: sheetPicture(a),
        time: [from !== null && timeAt(from), minutesFor(i) && minutesFor(i) + ' min'].filter(Boolean).join(' · '),
        tags: [u.stations && 'Station', BLOCKS[a.block], (i.led_by || names.get(i.owner_id)) && 'Led by ' + (i.led_by || names.get(i.owner_id))],
        parts: [['Today:', i.note], ['Set up:', a.setup || a.objective], ['Rules:', !a.setup && a.rules],
          huddle ? ['Ask them', i.questions || []] : ['Coach', points], ['By position', jobsOf(a).map(j => j.name + ': ' + j.lines.join(' '))], ['', creditText(a)]] };
    });
  });
  const pack = packList(items);
  openSheet({ head: { title: shownTitle || 'Practice',
    sub: [shortDate(s.session_on), times.from !== null && timeAt(times.from) + (times.to !== null ? ' to ' + timeAt(times.to) : ''), BLOCKS[s.block]].filter(Boolean).join(' · '),
    lines: [['Goal:', goal], ['Ask them:', s.ask]], bring: [...pack.goals, ...pack.things] },
    rows, after: ['What landed? What will you change next time?'] });
}
