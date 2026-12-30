/* Keeps the shop app's own files on the PC so it opens without internet. Bills and stock are not kept here (see box.js). */
const V = '0.12.0', CACHE = 'shop-' + V;
const FILES = ['./', 'style.css?v=' + V, ...['core', 'billcore', 'daycore', 'perfcore', 'watchcore', 'oldcore', 'custcore', 'box', 'ordercore', 'rcvcore', 'app', 'bill', 'back', 'day', 'order', 'receive', 'perf', 'watch', 'old', 'cust'].map(f => f + '.js?v=' + V), ...['firebase-app-compat', 'firebase-auth-compat', 'firebase-firestore-compat', 'qrcode'].map(f => 'vendor/' + f + '.js')];
self.addEventListener('install', e => e.waitUntil((async () => {
  const got = await Promise.all(FILES.map(async f => { const r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw Error(f); return [f, r]; }));
  if (!(await got[0][1].clone().text()).includes('app.js?v=' + V)) throw Error('old page still being served; try again later');
  const c = await caches.open(CACHE); await Promise.all(got.map(([f, r]) => c.put(f, r))); await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('shop-') && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(CACHE); return (await c.match(e.request.mode === 'navigate' ? './' : e.request)) || fetch(e.request); })());
});
