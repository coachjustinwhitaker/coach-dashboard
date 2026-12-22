'use strict';
// Keeps the app's own files so it opens with no signal. Data is kept by the page, not here.
const SHELL = 'cd-shell-v1';

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const page = await fetch('./index.html', { cache: 'reload' });
    const html = await page.clone().text();
    const files = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:)/.test(u));
    await cache.put('./index.html', page);
    await Promise.all(files.map(u => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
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
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    // The page itself: fresh when there is signal, kept copy when not.
    if (req.mode === 'navigate') {
      try {
        const res = await fetch(req), home = new URL(self.registration.scope).pathname;
        // Only the app's own page is the kept copy, not the tester or privacy pages (or the tester site under this one).
        if (res.ok && (url.pathname === home || url.pathname === home + 'index.html')) cache.put('./index.html', res.clone());
        return res;
      }
      catch (err) { return (await cache.match('./index.html')) || Response.error(); }
    }
    // Everything else carries a version in its address, so a kept copy is the right one.
    const hit = await cache.match(req);
    if (hit) return hit;
    try { const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return res; }
    catch (err) { return Response.error(); }
  })());
});
