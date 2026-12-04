/* Bàn dựng video: lưu app vào máy để mở được khi không có mạng */
const V = 'bdv-app-v4', TTS = 'bdv-tts-v1';
const SHELL = ['./', 'index.html', 'mau.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'nhac/lofi-nhe.mp3', 'chuyencanh.js', 'nhac.js', 'giong.js', 'giong-cau-mau.js', 'lib/mediabunny.min.js', 'nhac/mau/kit.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== TTS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin && u.pathname.includes('/tts/')) {
    // bộ giọng đọc: tải một lần, sau đó dùng bản đã lưu
    e.respondWith(caches.open(TTS).then(async c => { const hit = await c.match(req); if (hit) return hit; const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; }));
    return;
  }
  if (u.origin === location.origin) {
    // app: lấy bản mới khi có mạng, mất mạng thì dùng bản đã lưu
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cl = r.clone(); caches.open(V).then(c => c.put(req, cl)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(h => h || caches.match('index.html'))));
    return;
  }
  if (/(^|\.)fonts\.(gstatic|googleapis)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(V).then(async c => { const hit = await c.match(req); const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit); return hit || net; }));
  }
});
