// Cache hors connexion. __VERSION__ est remplacé à chaque mise en ligne par l'action GitHub,
// ce qui fait installer le nouveau service worker et vider l'ancien cache.
const VERSION = 'mes-taches-__VERSION__';
const FILES = ['./', 'index.html', 'style.css', 'firebase-config.js', 'parse.js', 'app.js', 'sync.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Réseau d'abord (pour recevoir les mises à jour), cache si hors connexion.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  if (!same) return;
  // version.json n'est jamais mis en cache : il sert à détecter les mises à jour
  if (e.request.url.includes('version.json')) return;
  e.respondWith(
    fetch(e.request.url, {cache: 'no-cache'}).then(r => {
      if (!r.ok) return r;
      const copy = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html')))
  );
});

// Toucher une notification ouvre l'app sur la tâche concernée.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.tag;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(list => {
    for (const c of list) { c.postMessage({open: id}); return c.focus(); }
    return self.clients.openWindow('./' + (id && id !== 'resume' ? '?t=' + encodeURIComponent(id) : ''));
  }));
});

// Notification envoyée par le serveur (rappel d'échéance), même quand l'app est fermée.
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) {}
  const d = p.data || p.notification || p;
  e.waitUntil(self.registration.showNotification(d.title || 'Mes tâches', {
    body: d.body || '', tag: d.tag || undefined,
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { tag: d.tag }
  }));
});
