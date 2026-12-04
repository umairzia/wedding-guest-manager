// Service worker: keeps the app's files on the device so it opens offline.
// App files are served from the device straight away and refreshed in the
// background, so a new version appears the next time the app is opened.
// Requests to the Google Apps Script (the sheet) are never cached here.

const CACHE = 'wgm-app-v4';
const FONTS = 'wgm-fonts-v1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/print.css',
  'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/actions.js', 'js/api.js', 'js/conn.js', 'js/current.js', 'js/db.js', 'js/images.js',
  'js/importer.js', 'js/message.js', 'js/print.js', 'js/send.js', 'js/state.js', 'js/store.js', 'js/sync.js', 'js/ui.js', 'js/util.js',
  'js/views/confirmed.js', 'js/views/connect.js', 'js/views/dashboard.js', 'js/views/guests.js',
  'js/views/invitations.js', 'js/views/invitelist.js', 'js/views/sentrecords.js', 'js/views/settings.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const hit = await c.match(key, { ignoreSearch: true });
    const fresh = fetch(req).then((res) => {
      if (res.ok) c.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (hit) {
      e.waitUntil(fresh);
      return hit;
    }
    return (await fresh) || new Response('Offline and this file is not saved on the device yet.', { status: 503 });
  }));
});
