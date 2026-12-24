'use strict';
// Lets the installed app start offline. Online the newest files always win; the copies are only used when the network fails.
// ponytail: no timeout, so a hanging connection delays the start; mixing old and new files would be worse.
const CACHE = 'g515-konfigurator', FILES = ['./', 'lang.js', 'g515.js', 'effects.js', 'fake.js', 'manifest.webmanifest', 'icon.svg', 'icon.png'];
const plain = url => url.split(/[?#]/)[0];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = plain(e.request.url);
  if (e.request.method !== 'GET' || !FILES.some(f => new URL(f, self.registration.scope).href === url)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(url, { cache: 'no-cache' });
      if (fresh.ok) { e.waitUntil(cache.put(url, fresh.clone())); return fresh; }
      return await cache.match(url) || fresh;
    } catch (error) {
      const kept = await cache.match(url);
      if (kept) return kept;
      throw error;
    }
  })());
});
