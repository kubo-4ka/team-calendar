/* アプリ本体だけをキャッシュし、オフラインでも開けるようにする（予定のデータは扱わない）。
 * 公開するファイルを変えたら VER を上げる。
 * キャッシュは同じドメインのほかのアプリと共有なので、PRE で始まる自分の分だけを読み書き・削除する */
const VER = '1.17.1', PRE = 'team-calendar-v', CACHE = PRE + VER;
const CORE = ['./', './index.html', './css/style.css', ...['theme', 'util', 'crdt', 'store', 'logic', 'bundle', 'history', 'csvio', 'sync', 'grid', 'views', 'demo-story', 'demo', 'app'].map(f => `./js/${f}.js`), './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith(PRE) && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
/* ネットワーク優先。つながらない時だけキャッシュを使う */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request.url.split('?')[0], c)); } return r; }).catch(() => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(h => h || (e.request.mode === 'navigate' ? c.match('./index.html') : Response.error())))));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const w = l.find(c => c.url.startsWith(self.registration.scope)); return w ? w.focus() : self.clients.openWindow('./'); })); });
