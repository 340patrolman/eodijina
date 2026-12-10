/* 어디지나 서비스워커 — 앱 껍데기를 기기에 두어 통신 없이 열리게 한다. 판을 올리면 CACHE 이름을 바꾼다. */
var CACHE = 'eodijina-v0.3.0';
var SHELL = ['./', 'index.html', 'css/app.css', 'js/theme.js', 'js/engine.js', 'js/qr.js', 'js/story.js', 'js/journal.js', 'js/app.js', 'data/places.json', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('eodijina-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// 기기에 있는 것을 먼저 쓰고, 통신이 되면 뒤에서 새것으로 바꿔 둔다.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (res) { if (res.ok) c.put(e.request, res.clone()); return res; }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
