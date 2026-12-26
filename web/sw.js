// Service worker: aplikacja otwiera się także bez internetu.
// Link z zaproszeniem trzyma token po „#”, więc nie trafia on do serwera strony.
// Kasujemy tylko stare wersje aplikacji („wanderly-…”); bilety zapisane offline („wly-tickets”) zostają.
const CACHE = 'wanderly-v17';
const SHELL = ['./', 'app.js', 'logic.js', 'map.js', 'offline.js', 'plan.js', 'weather.js', 'extras.js', 'countries.js', 'push.js', 'dishes.js', 'dashboard.js', 'news.js', 'theme.js', 'config.js', 'manifest.webmanifest',
  'vendor/supabase/supabase.mjs', 'vendor/fonts/PlusJakartaSans.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const SCOPE = new URL('./', self.location).pathname;

// Cała wersja pobiera się naraz (z pominięciem pamięci przeglądarki i serwera: ?v=…), więc pliki zawsze do siebie pasują
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(async u => {
    const r = await fetch(u + (u.includes('?') ? '&' : '?') + 'v=' + CACHE, { cache: 'reload' });
    if (!r.ok) throw new Error(u + ' ' + r.status);
    await c.put(u, r);
  }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wanderly-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

// Aplikacja rusza z telefonu, bez czekania na sieć. Nową wersję przeglądarka pobiera w tle (zmiana sw.js), a app.js przeładowuje stronę.
const cached = async key => (await caches.open(CACHE)).match(key, { ignoreSearch: true });
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return; // Supabase zawsze z sieci
  const home = req.mode === 'navigate' && (u.pathname === SCOPE || u.pathname === SCOPE + 'index.html');
  e.respondWith(cached(home ? SCOPE : req).then(r => r || fetch(req)));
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
