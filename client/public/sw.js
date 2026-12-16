/* Vingrity NDT service worker. App data is cached by the app itself (IndexedDB); this only keeps the app shell, static files and photos available offline. */
const VERSION = 'v2';
const SHELL = `ndt-shell-${VERSION}`;
const STATIC = `ndt-static-${VERSION}`;
const IMAGES = `ndt-images-${VERSION}`;
const MAX_IMAGES = 80;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ndt-') && ![SHELL, STATIC, IMAGES].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(name, max) {
  const c = await caches.open(name); const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin && url.pathname.startsWith('/api/')) return; // never cache API

  // page navigations: network first, fall back to the cached app shell
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(SHELL).then(c => c.put('/', copy)); return res; })
      .catch(() => caches.match('/').then(r => r || new Response('Offline', { status: 503 }))));
    return;
  }

  // report photos: cache first
  if (url.origin === location.origin && url.pathname.startsWith('/uploads/') && !url.pathname.startsWith('/uploads/_private')) {
    e.respondWith(caches.open(IMAGES).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok) { c.put(req, res.clone()); trim(IMAGES, MAX_IMAGES); } return res;
    }));
    return;
  }

  // static assets and fonts: stale-while-revalidate
  const isStatic = (url.origin === location.origin && (url.pathname.startsWith('/assets/') || /\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)))
    || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (isStatic) {
    e.respondWith(caches.open(STATIC).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
