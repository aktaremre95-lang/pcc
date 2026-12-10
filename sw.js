/* PCC service worker: offline SHELL only.
 * Never touches API calls, Gmail/CV/finance data, Drive media or tokens: it answers only same-origin GET requests
 * for the app shell below. The session token lives in localStorage (page), never in a cache. A URL #fragment
 * (the Google sign-in return) is never sent to a service worker.
 * Bump SW_VERSION when this file's logic changes; the page polls for new frontend builds and asks before reloading. */
'use strict';
var SW_VERSION = '1';
var CACHE = 'pcc-shell-v' + SW_VERSION;
var SHELL = ['./', 'manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
var BASE = new URL('./', self.location).href;

self.addEventListener('install', function (e) {
  // No skipWaiting here: a new worker waits until the page confirms nothing is in flight.
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return fetch(new Request(u, { cache: 'reload', credentials: 'omit' })).then(function (r) { if (r.ok) return c.put(new URL(u, BASE).href, r); }); }));
  }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('pcc-shell-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || url.href.indexOf(BASE) !== 0) return;      // API, Drive, fonts: straight to the network
  var key = url.href.slice(0, url.href.length - url.search.length - url.hash.length);
  if (req.mode === 'navigate') {                                                         // app page: network first, shell only when offline
    var page = new URL('./', BASE).href;
    e.respondWith(fetch(req, { cache: 'no-store' }).then(function (r) {
      if (r.ok && (key === page || key === page + 'index.html')) { var copy = r.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(page, copy); })); }
      return r;
    }).catch(function () {
      return caches.open(CACHE).then(function (c) { return c.match(page); }).then(function (r) { return r || new Response('PCC çevrimdışı ve önbellekte kabuk yok.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); });
    }));
    return;
  }
  if (SHELL.some(function (u) { return new URL(u, BASE).href === key; })) {             // static shell files: cache first
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(key).then(function (r) { return r || fetch(req).then(function (n) { if (n.ok) c.put(key, n.clone()); return n; }); }); }));
  }
});
