// Network-first: always fresh when online, works offline from cache.
const C = 'mvf-v2', CORE = ['./', './index.html', './app.css', './app.js', './cloud.js', './firebase-config.js', './icon.svg', './icon-192.png', './manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const u = new URL(e.request.url); if (r.ok && (u.origin === location.origin || (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')))) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
