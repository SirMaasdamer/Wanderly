// Service worker: aplikacja otwiera się także bez internetu.
// Link z zaproszeniem trzyma token po „#”, więc nie trafia on do serwera strony.
// Kasujemy tylko stare wersje aplikacji („wanderly-…”); bilety zapisane offline („wly-tickets”) zostają.
const CACHE = 'wanderly-v16';
const SHELL = ['./', 'app.js', 'logic.js', 'map.js', 'offline.js', 'plan.js', 'weather.js', 'extras.js', 'countries.js', 'push.js', 'dishes.js', 'theme.js', 'config.js', 'manifest.webmanifest',
  'vendor/supabase/supabase.mjs', 'vendor/fonts/PlusJakartaSans.woff2', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
const SCOPE = new URL('./', self.location).pathname;

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wanderly-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const save = (key, r) => { if (r.ok && (r.type === 'basic' || r.type === 'default')) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); } return r; };
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return; // Supabase zawsze z sieci
  if (req.mode === 'navigate' && (u.pathname === SCOPE || u.pathname === SCOPE + 'index.html')) {
    e.respondWith(fetch(SCOPE, { cache: 'no-cache' }).then(r => save(SCOPE, r))
      .catch(() => caches.match(SCOPE).then(r => r || Response.error())));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => save(req, r))
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || Response.error())));
});

// Powiadomienia push (treść zaszyfrowana przez funkcję daily-push, przeglądarka ją odszyfrowuje)
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Wanderly', {
    body: m.body || '', tag: m.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: m.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(url).catch(() => {}); return c.focus(); }
    return clients.openWindow(url);
  }));
});
