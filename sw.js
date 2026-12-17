// Offline shell. Network-first for app files (updates land on the next load), cache fallback when
// offline. Supabase calls are never cached. Course content never enters Cache Storage: packs live in
// IndexedDB only. Bump CACHE together with every ?v=N in index.html.
const CACHE = 'margin-v5';
const V = '?v=1';
const SHELL = [
  './', './index.html', './manifest.json' + V, './styles.css' + V, './icons/icon.svg' + V, './icons/icon-192.png' + V, './icons/icon-512.png',
  './js/app.js' + V, './js/ui.js', './js/actions.js', './js/importflow.js',
  './js/core/util.js', './js/core/defaults.js', './js/core/db.js', './js/core/sync.js', './js/core/fsrs.js', './js/core/packs.js',
  './js/core/engine.js', './js/core/game.js', './fonts/inter-var.woff2', './fonts/literata-var.woff2', './fonts/literata-var-italic.woff2', './js/core/queue.js', './js/core/plan.js', './js/core/grade.js', './js/core/ics.js',
  './js/core/gen/index.js', './js/core/gen/demo.js', './js/core/gen/math.js',
  './js/views/today.js', './js/views/session.js', './js/views/courses.js', './js/views/course.js', './js/views/stats.js', './js/views/mock.js', './js/core/mock.js',
  './js/views/more.js', './js/views/onboard.js', './js/views/preview.js',
  './demo/demo.pack.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'margin-state').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const net = fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    });
    const timeout = new Promise(r => setTimeout(() => r(null), 3000));
    try {
      const res = await Promise.race([net, timeout]);
      if (res) return res;
      const cached = await caches.match(e.request, { ignoreSearch: true });
      return cached || await net;
    } catch {
      const cached = await caches.match(e.request, { ignoreSearch: true });
      if (cached) return cached;
      if (e.request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    }
  })());
});

// Best effort only: the browser decides when this runs. The calendar file is the reliable reminder.
self.addEventListener('periodicsync', (e) => {
  if (e.tag !== 'margin-reminder') return;
  e.waitUntil((async () => {
    try {
      const res = await (await caches.open('margin-state')).match('./__state.json');
      if (!res) return;
      const s = await res.json();
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (s.date !== today || s.planned <= 0 || s.done >= s.planned * 0.85) return;
      await self.registration.showNotification('MARGIN', { body: `Today's block: ${s.planned} min. Margin ${s.margin} days.`, icon: './icons/icon-192.png', tag: 'margin-reminder' });
    } catch { /* silent */ }
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0]?.focus() || self.clients.openWindow('./#/today')));
});
