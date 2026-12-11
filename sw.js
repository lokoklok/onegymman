// Offline cache. Bump VERSION on every release so phones pick up the new files.
const VERSION = 'ogm-3';
const FILES = ['./', 'index.html', 'css/app.css', 'js/data.js', 'js/store.js', 'js/app.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'img/0004a.svg', 'img/0004b.svg', 'img/0018a.svg', 'img/0018b.svg', 'img/0021a.svg', 'img/0021b.svg', 'img/0023a.svg', 'img/0023b.svg', 'img/0024a.svg', 'img/0024b.svg', 'img/0025a.svg', 'img/0025b.svg', 'img/0031a.svg', 'img/0031b.svg', 'img/0032a.svg', 'img/0032b.svg', 'img/0042a.svg', 'img/0042b.svg', 'img/0054a.svg', 'img/0054b.svg', 'img/0056a.svg', 'img/0056b.svg', 'img/0061a.svg', 'img/0061b.svg', 'img/0078a.svg', 'img/0078b.svg', 'img/0087a.svg', 'img/0087b.svg', 'img/0096a.svg', 'img/0096b.svg', 'img/0109a.svg', 'img/0109b.svg', 'img/0112a.svg', 'img/0112b.svg', 'img/0115a.svg', 'img/0115b.svg', 'img/0117a.svg', 'img/0117b.svg', 'img/0123a.svg', 'img/0123b.svg', 'img/0124a.svg', 'img/0124b.svg', 'img/0127a.svg', 'img/0127b.svg', 'img/0137a.svg', 'img/0137b.svg', 'img/0142a.svg', 'img/0142b.svg', 'img/0152a.svg', 'img/0152b.svg', 'img/0156a.svg', 'img/0156b.svg', 'img/0162a.svg', 'img/0162b.svg', 'img/0172a.svg', 'img/0172b.svg', 'img/0188a.svg', 'img/0188b.svg', 'img/0204a.svg', 'img/0204b.svg', 'img/0206a.svg', 'img/0206b.svg', 'img/0212a.svg', 'img/0212b.svg', 'img/0220a.svg', 'img/0220b.svg', 'img/0227a.svg', 'img/0227b.svg', 'img/0239a.svg', 'img/0239b.svg', 'img/0284a.svg', 'img/0284b.svg', 'img/0288a.svg', 'img/0288b.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network first (fresh when online), cache when offline in the gym
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
