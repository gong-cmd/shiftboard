/* 근무표 서비스워커: 오프라인 실행, 글자 인식 도구 캐시, 안드로이드 '공유로 받기' */
const VERSION = 'v1.0.4';
const SHELL = 'shell-' + VERSION;
const RUNTIME = 'runtime-v1';
const SHELL_FILES = ['./', './index.html', './install.html', './app.js', './parser.js', './imgtable.js', './manifest.webmanifest', './vendor/xlsx.full.min.js', './vendor/qrcode/qrcode.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-64.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(name)).put(req, res.clone());
  return res;
}
async function staleWhileRevalidate(req, name) {
  const c = await caches.open(name), hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}
async function shareTarget(req) {
  try {
    const fd = await req.formData();
    const f = fd.get('file') || [...fd.values()].find(v => v && typeof v === 'object' && 'size' in v);
    if (f) {
      const c = await caches.open('share-inbox');
      await c.put(new URL('shared-file', self.registration.scope).href, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(f.name || 'shared') } }));
    }
  } catch (e) { /* 무시 */ }
  return Response.redirect(new URL('./?shared=1#upload', self.registration.scope).href, 303);
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) { e.respondWith(shareTarget(req)); return; }
  if (req.method !== 'GET') return;
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(staleWhileRevalidate(req, RUNTIME)); return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/vendor/tesseract/')) { e.respondWith(cacheFirst(req, RUNTIME)); return; }
  if (req.mode === 'navigate') {
    e.respondWith(caches.match(new URL('./index.html', self.registration.scope).href).then(hit => hit || fetch(req)).catch(() => fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) caches.open(RUNTIME).then(c => c.put(req, res.clone()));
    return res;
  })));
});
