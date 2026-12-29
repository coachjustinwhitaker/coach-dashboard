'use strict';
// Works at the field with no signal: the app files, the data you have looked at and today's practice
// are kept on this device. Reading works offline. Changes need a connection and say so.

const DATA_CACHE = 'cd-data-v1', DIAGRAM_CACHE = 'cd-diagrams-v1';
const offline = { stale: false };
const noSignal = () => !navigator.onLine || offline.stale;

// Every read of the database goes through here. A good answer is kept, a failed one falls back to the kept copy.
// Now and then a browser drops the sign-in while the app is open. The database then answers as if to a stranger, and the coach
// saw "permission denied". Any refused read or save checks for that, and says so plainly instead.
async function offlineFetch(input, init) {
  const res = await fetchOrKept(input, init);
  if (res.status === 401 && (typeof input === 'string' ? input : input.url).includes('/rest/v1/')) setTimeout(checkSignIn, 0);
  return res;
}
async function checkSignIn() {
  if (!state.user || !navigator.onLine) return;
  const { data } = await db.auth.getSession().catch(() => ({ data: { session: true } }));
  if (data?.session || !state.user) return;
  state.signedOut = state.user.email || '';
  try { localStorage.setItem('cd_lost', new Date().toISOString()); } catch (e) { /* storage can be off */ }
  state.user = null; state.flash = null; current = null;
  render();
}
// Once they're back in, the owner hears that it happened (it can't be sent while signed out).
function reportLostSignIn() {
  try { const at = localStorage.getItem('cd_lost'); if (at) { localStorage.removeItem('cd_lost'); report('signin', { name: 'SignedOut' }, null, at); } } catch (e) { /* storage can be off */ }
}

async function fetchOrKept(input, init) {
  const url = typeof input === 'string' ? input : input.url;
  const method = (init?.method || (typeof input === 'string' ? 'GET' : input.method) || 'GET').toUpperCase();
  const isData = url.includes('/rest/v1/');
  if (method !== 'GET' || !isData || !('caches' in self)) {
    try { return await fetch(input, init); }
    catch (e) { if (isData) throw new TypeError('No signal. That did not save.'); throw e; }
  }
  const accept = new Headers(init?.headers || (typeof input === 'string' ? {} : input.headers)).get('accept') || '';
  const key = new Request(url + (accept.includes('vnd.pgrst.object') ? '&__one=1' : ''));
  const cache = await caches.open(DATA_CACHE);
  const hit = await cache.match(key);
  if (hit && !navigator.onLine) { offline.stale = true; return hit; }
  const ctl = new AbortController(), timer = hit && !init?.signal ? setTimeout(() => ctl.abort(), 7000) : null;
  try {
    const res = await fetch(input, timer ? { ...init, signal: ctl.signal } : init);
    clearTimeout(timer);
    if (res.ok) { cache.put(key, res.clone()); offline.stale = false; return res; }
    if (hit && res.status >= 500) { offline.stale = true; return hit; }
    return res;
  } catch (e) {
    clearTimeout(timer);
    if (hit) { offline.stale = true; return hit; }
    throw e;
  }
}

// A diagram is kept the first time it is shown, so it still shows with no signal.
async function diagramSrc(path) {
  try {
    const cache = await caches.open(DIAGRAM_CACHE);
    const key = location.origin + '/__diagram/' + encodeURIComponent(path);
    const hit = await cache.match(key);
    if (hit) return URL.createObjectURL(await hit.blob());
    const { data } = await db.storage.from('diagrams').createSignedUrl(path, 3600);
    if (!data) return null;
    fetch(data.signedUrl).then(r => { if (r.ok) cache.put(key, r); }).catch(() => {});
    return data.signedUrl;
  } catch (e) { return null; }
}

// What one coach left on this device never carries to the next coach who signs in.
function forgetDevice() {
  forgetIdeas();
  if ('caches' in self) { caches.delete(DATA_CACHE); caches.delete(DIAGRAM_CACHE); }
}
function checkOwner(id) {
  try {
    const last = localStorage.getItem('cd_user');
    if (!id || (last && last !== id)) forgetDevice();
    if (id) localStorage.setItem('cd_user', id); else localStorage.removeItem('cd_user');
  } catch (e) { /* storage can be off; the cache then stays per browser profile */ }
}

// An expired sign-in cannot refresh with no signal. Reading what is kept still works, so keep the person in.
function storedSession() {
  try {
    const key = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k));
    const s = key && JSON.parse(localStorage.getItem(key));
    return s?.user ? s : null;
  } catch (e) { return null; }
}

const offlineBanner = () => noSignal() && h('div', { class: 'msg offline', role: 'status' },
  'No signal. You are seeing what was saved on this device. Changes will not save until you are back online.');

// Keeps the next few practices ready: the practice, its activities and diagrams, the week and the coaches.
let warming = false, lastWarm = 0;
async function warmOffline() {
  if (warming || !navigator.onLine || !('caches' in self) || !state.user || Date.now() - lastWarm < 5 * 60000) return;
  warming = true; lastWarm = Date.now();
  try {
    const rows = (await upcomingPractices()).slice(0, 4);
    for (const s of rows) {
      await practiceView((await q(db.from('planned_sessions').select('*').eq('id', s.id)))[0], true);
    }
  } catch (e) { /* warming is a bonus, never an error */ }
  warming = false;
}

window.addEventListener('offline', () => { if (state.user) render(); });
window.addEventListener('online', () => { offline.stale = false; if (state.user) { render(); warmOffline(); } });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
