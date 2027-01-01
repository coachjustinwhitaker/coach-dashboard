'use strict';
// Keeps the app's own files so it opens with no signal. Data is kept by the page, not here.
const SHELL = 'cd-shell-v1';

// Once a file's new version is kept, its older versions go. Matching on the full path leaves the tester site's copies alone.
async function dropOld(cache, req) {
  if (!new URL(req.url).search) return;
  for (const k of await cache.keys(req, { ignoreSearch: true })) if (k.url !== req.url) await cache.delete(k);
}

const drawnAt = new Map(); // when each of the drawing tool's files was last checked
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const page = await fetch('./index.html', { cache: 'reload' });
    const html = await page.clone().text();
    const files = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:)/.test(u));
    await cache.put('./index.html', page);
    await Promise.all(files.map(async u => {
      const req = new Request(u, { cache: 'reload' });
      try { await cache.add(req); await dropOld(cache, req); } catch (err) { /* kept the first time it is used */ }
    }));
    // Kept from the start, so an idea can be drawn with no signal.
    await Promise.all(['index.html', 'editor.js', 'diagram-engine.js', 'facts.js', 'picture.js', 'examples.js', 'inter-700.woff2'].map(f => cache.add(new Request('./draw/' + f, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('cd-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\.mp4$/.test(url.pathname)) return; // films go straight to the site: Safari asks for them in pieces, and a kept copy can't answer that
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    // The drawing tool: the newest when there is signal, the kept copy when not.
    if (/\/draw\/[^/]*$/.test(url.pathname)) {
      const key = url.origin + url.pathname, kept = Date.now() - (drawnAt.get(key) || 0) < 10 * 60000 && await cache.match(key);
      if (kept) return kept; // checked in the last ten minutes: opens without waiting for signal
      try { const res = await fetch(key, { cache: 'no-cache' }); if (res.ok) { await cache.put(key, res.clone()); drawnAt.set(key, Date.now()); } return res; }
      catch (err) { return (await cache.match(key)) || Response.error(); }
    }
    // The page itself: fresh when there is signal, kept copy when not.
    if (req.mode === 'navigate') {
      try {
        // Ask the site itself, not the browser's own copy, which can be 10 minutes old.
        let res = await fetch(req.url, { cache: 'no-cache' });
        if (res.redirected) res = await fetch(req);
        const home = new URL(self.registration.scope).pathname;
        // Only the app's own page is the kept copy, not the tester or privacy pages (or the tester site under this one).
        if (res.ok && (url.pathname === home || url.pathname === home + 'index.html')) cache.put('./index.html', res.clone());
        return res;
      }
      catch (err) { return (await cache.match('./index.html')) || Response.error(); }
    }
    // A kept copy is used as is: a changed file needs a new name or a new ?v= where it is used, pictures too.
    const hit = await cache.match(req);
    if (hit) return hit;
    try { const res = await fetch(req); if (res.ok) { const copy = res.clone(); e.waitUntil(cache.put(req, copy).then(() => dropOld(cache, req)).catch(() => {})); } return res; }
    catch (err) { return Response.error(); }
  })());
});
