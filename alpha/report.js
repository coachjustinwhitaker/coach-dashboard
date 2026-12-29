'use strict';
// Error reports. They describe the app, not the people in it (Justin, Dec 29).
// Only what's listed in errorReport() is ever sent. Never anything typed, a name, an email, a team, a record's ID,
// a full web address, or the database's own message, which can quote what was being saved.
// Loads first, so it also hears about trouble while the rest of the app loads.

// ---------- the last few steps
// A step is the screen and the button's words, and only if those words are the app's own (stepwords.js).
// A button with a player, coach or activity on it is just "button". An answer is just "an answer", never which one.
const lastSteps = [];
const screenNow = () => { try { return detailRoute()?.[1] || state.tab; } catch (e) { return 'start'; } };
function tapName(el) {
  if (el.closest('.fb-box')) return null; // the feedback box itself
  if (el.getAttribute('role') === 'radio' || (el.hasAttribute('aria-pressed') && !el.closest('.mode-switch'))) return 'an answer';
  if (el.matches('input[type=checkbox],input[type=radio]')) return 'a checkbox';
  if (el.matches('select')) return 'a list';
  const words = typeof STEP_WORDS === 'undefined' ? null : STEP_WORDS;
  for (const t of [el.textContent, el.getAttribute('aria-label')]) if (t && words?.has(t.trim())) return t.trim().slice(0, 60);
  const cls = String(el.className || '').split(' ')[0]; // class names are written in the app's code
  return (el.matches('a') ? 'link' : 'button') + (/^[a-z][a-z-]{1,24}$/.test(cls) ? ' (' + cls + ')' : '');
}
function noteStep(e) {
  try {
    const el = e.target.closest?.(e.type === 'change' ? 'select,input[type=checkbox],input[type=radio]' : 'button,a,summary,[role=button]');
    const name = el && tapName(el);
    if (!name) return;
    lastSteps.push({ at: Date.now(), text: screenNow() + ': ' + name });
    if (lastSteps.length > 10) lastSteps.shift();
  } catch (err) { /* never in the way of a tap */ }
}
document.addEventListener('click', noteStep, true);
document.addEventListener('change', noteStep, true);
const recentSteps = () => lastSteps.map(s => s.text + ' (' + Math.round((Date.now() - s.at) / 1000) + 's before)');

// ---------- what went wrong, in words that can't hold anyone's data
// Browser and database messages are only used when they match one of these shapes, which name code or tables. Anything else is left out.
const BROWSER_SAYS = [/^(?:Uncaught \w+: )?[\w$.()[\]]{1,80} is not (?:a function|defined|iterable|a constructor|an object)$/, /^Cannot (?:read|set) propert(?:y|ies) of (?:undefined|null) \((?:reading|setting) '[\w$]{1,40}'\)$/,
  /^(?:undefined|null) is not an object \(evaluating '[\w$.()[\]]{1,80}'\)$/, /^[\w$.()[\]]{1,80} is not a function\. \(In '[\w$.()[\]]{1,80}', '[\w$.()[\]]{1,80}' is undefined\)$/,
  /^Can't find variable: [\w$]{1,40}$/, /^Cannot access '[\w$]{1,40}' before initialization$/, /^Maximum call stack size exceeded\.?$/, /^Script error\.?$/];
const DATABASE_SAYS = [/^permission denied for (?:table|function|schema|view|sequence) [a-z_0-9]+$/, /^new row violates row-level security policy(?: "[a-z_0-9]+")? for table "[a-z_0-9]+"$/,
  /violates (?:unique|check|foreign key|not-null|exclusion) constraint "[a-z_0-9]+"/, /^null value in column "[a-z_0-9]+" of relation "[a-z_0-9]+"/, /^column [a-z_0-9.]+ does not exist$/, /^relation "[a-z_0-9.]+" does not exist$/];
const fits = (message, shapes) => { for (const s of shapes) { const m = String(message || '').match(s); if (m) return m[0].slice(0, 160); } return null; };
const fromDatabase = e => /^([0-9A-Z]{5}|PGRST\w{1,6})$/.test(e?.code || '');
const noSignalSaid = e => e?.name === 'AbortError' || /failed to fetch|networkerror|load failed|no signal|aborted|^offline$/i.test(String(e?.message || e || ''));
// Which lines of the app it came through, nearest first.
const spotOf = text => [...String(text || '').matchAll(/([\w-]+\.js)(?:\?v=\d+)?:(\d+)(?::\d+)?/g)].slice(0, 3).map(m => m[1] + ':' + m[2]).join(' < ') || null;
const appVersion = () => { const all = [...document.scripts].map(s => Number(s.src.split('?v=')[1]) || 0); return String(Math.max(0, ...all)); };
const deviceNow = () => (innerWidth + 'x' + innerHeight + ' · ' + navigator.userAgent).slice(0, 200);

// The error's code or type, only if it looks like one: 42501, email_limit_reached, TypeError.
const errorKind = e => fromDatabase(e) || /^[a-z]+(_[a-z]+)+$/.test(e?.code || '') ? e.code.slice(0, 40)
  : /^([A-Z][A-Za-z]*(Error|Exception)|Error|ScriptMissing|SignedOut)$/.test(e?.name || '') ? e.name.slice(0, 40) : 'Unknown';

function errorReport(kind, e, spot) {
  const db = fromDatabase(e);
  let role = null; try { role = team()?.role || null; } catch (err) { /* not loaded yet */ }
  return { kind, error: errorKind(e),
    what: fits(e?.message ?? e, db ? DATABASE_SAYS : BROWSER_SAYS), spot: spot || spotOf(e?.stack), screen: screenNow(),
    version: appVersion(), role, device: deviceNow(), steps: recentSteps(), at: new Date().toISOString() };
}

// ---------- sending
// Kept on the device until it's sent, so one from the field with no signal, or from before sign-in, still arrives.
const REPORTS = 'fw-reports';
let unsent = [], sending = false;
try { unsent = JSON.parse(localStorage.getItem(REPORTS) || '[]'); } catch (e) { /* storage can be off */ }
const keepReports = () => { try { if (unsent.length) localStorage.setItem(REPORTS, JSON.stringify(unsent)); else localStorage.removeItem(REPORTS); } catch (e) { /* storage can be off */ } };
async function sendReports() {
  try {
    if (sending || !state.user || !navigator.onLine) return;
    sending = true;
    while (unsent.length) {
      const { error } = await db.rpc('report_error', { r: unsent[0] });
      if (error && !fromDatabase(error)) break; // no answer: try again later. Refused outright: drop it rather than ask forever.
      unsent.shift(); keepReports();
    }
  } catch (e) { /* reporting must never break the app */ }
  sending = false;
}
window.addEventListener('online', () => setTimeout(sendReports, 1000));

// The same problem is reported once per visit and keeps its code. Ten different ones at most.
const reported = new Map();
function report(kind, e, spot, at) { // at: when it happened, if that wasn't now
  try {
    if (noSignalSaid(e) || /ResizeObserver loop/.test(e?.message || e)) return null; // no signal isn't a bug
    const r = errorReport(kind, e, spot), same = [r.kind, r.error, r.what, r.spot, r.screen].join('|');
    if (reported.has(same)) return reported.get(same);
    if (reported.size >= 10) return null;
    if (at) r.at = at;
    r.code = 'FW-' + String(1000 + Math.floor(Math.random() * 9000));
    reported.set(same, r.code);
    unsent = [...unsent, r].slice(-10); keepReports();
    setTimeout(sendReports, 0);
    return r.code;
  } catch (err) { return null; }
}
function reportCrash(e) { return report('crash', e); }

// For a change that didn't go through: what to tell the coach, with a code if it's worth reporting.
// The app's own messages ("End time needs to be after start time.") go through as they are and aren't reported.
function sayProblem(e) {
  const said = String(e?.message || e).replace(/^TypeError: /, '');
  const broken = e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError;
  if (noSignalSaid(e) || e?.code === 'P0001' || !(e?.code || broken)) return { text: said, error: true };
  const code = report('save', e);
  return { text: (fromDatabase(e) || broken ? 'That didn’t save. If it keeps happening, tell Justin.' : said) + (code ? ' Code ' + code + '.' : ''), error: true, code };
}

window.addEventListener('error', e => {
  if (e.target?.tagName === 'SCRIPT') return report('load', { name: 'ScriptMissing' }, (e.target.src.match(/[\w-]+\.js/) || [])[0]); // one of the app's files didn't arrive
  if (e.target !== window) return; // a picture
  // "Script error." with no file means the browser is hiding it: it came from outside the app's own files.
  report('crash', e.error || e.message, spotOf(e.error?.stack) || spotOf(e.filename + ':' + e.lineno + ':' + e.colno) || 'outside the app files');
}, true);
window.addEventListener('unhandledrejection', e => report('crash', e.reason));
