/* PCC service worker: offline SHELL only.
 * Never touches API calls, Gmail/CV/finance data, Drive media or tokens: it answers only same-origin GET requests
 * for the app shell below and the page's own public book covers and typefaces (covers/, fonts/). A studio film (bm/<id>) is only handed
 * through: the page that plays it holds the bytes, this file asks it for one piece at a time and stores nothing. The session token lives in localStorage (page), never in a cache. A URL #fragment
 * (the Google sign-in return) is never sent to a service worker.
 * Bump SW_VERSION when this file's logic changes; the page polls for new frontend builds and asks before reloading. */
'use strict';
var SW_VERSION = '5';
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
  var film = /^bm\/([A-Za-z0-9_-]{20,80})$/.exec(key.slice(BASE.length));
  if (film) { e.respondWith(req.mode === 'navigate' ? new Response('', { status: 404 }) : filmPiece(e.clientId, film[1], req.headers.get('range'))); return; }
  if (req.mode === 'navigate') {
    var page = new URL('./', BASE).href;
    // Ordinary opening of the app page: the saved shell at once, a fresh copy fetched behind it for the next opening (the page offers
    // "Yenile" when the published build is newer). A reload always goes to the network first. The shell holds no personal data.
    if (key === page && req.cache !== 'reload' && req.cache !== 'no-cache' && req.cache !== 'no-store') {
      e.respondWith(caches.open(CACHE).then(function (c) { return c.match(page).then(function (hit) {
        var net = fetch(page, { cache: 'no-cache', credentials: 'omit' }).then(function (r) { return r.ok ? c.put(page, r.clone()).then(function () { return r; }) : r; });
        if (!hit) return net;
        e.waitUntil(net.catch(function () { })); return hit;
      }); }));
      return;
    }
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
    return;
  }
  // The page's own public files (typefaces, verified book covers): from the saved copy at once. A typeface never changes under its name;
  // a cover is asked for again behind the picture, so that a corrected one is there at the next opening.
  if (/^(covers\/[A-Z0-9]+\.jpg|fonts\/[a-z0-9-]+\.woff2)$/.test(key.slice(BASE.length))) {
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(key).then(function (hit) {
      if (hit && /\.woff2$/.test(key)) return hit;
      var net = fetch(key, { credentials: 'omit' }).then(function (n) { return n.ok ? c.put(key, n.clone()).then(function () { return n; }) : n; });
      if (!hit) return net;
      e.waitUntil(net.catch(function () { })); return hit;
    }); }));
  }
});

/* One piece of a film for the player of the same page. The page answers through its own channel; no page, no bytes. */
function filmPiece(client, id, range) {
  var none = function (s) { return new Response('', { status: s, headers: { 'Cache-Control': 'no-store' } }); }, m = /^bytes=(\d+)-(\d*)$/.exec(range || 'bytes=0-'), from = m ? Number(m[1]) : -1;
  if (!client || from < 0) return Promise.resolve(none(416));
  return self.clients.get(client).then(function (c) {
    if (!c) return none(404);
    return new Promise(function (res) {
      var ch = new MessageChannel(), h = setTimeout(function () { res(none(504)); }, 90000);
      ch.port1.onmessage = function (ev) {
        clearTimeout(h); var d = ev.data || {}; ch.port1.close(); if (d.out) return res(new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + d.total, 'Cache-Control': 'no-store' } })); if (!d.buf) return res(none(404));
        var buf = d.buf, to = m[2] ? Number(m[2]) : Infinity; if (from + buf.byteLength - 1 > to) buf = buf.slice(0, to - from + 1);
        res(new Response(buf, { status: 206, headers: { 'Content-Type': d.mime, 'Content-Length': String(buf.byteLength), 'Content-Range': 'bytes ' + from + '-' + (from + buf.byteLength - 1) + '/' + d.total, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' } }));
      };
      c.postMessage({ type: 'BM_PIECE', id: id, from: from }, [ch.port2]);
    });
  });
}

/* ---------- Web Push (phase 2): payload = {c: category, n: count} only; text comes from fixed templates, never from the server ---------- */
var PUSH_TXT = { career: ['Yeni kariyer fırsatı', 'fırsat'], recruiter: ['Yeni recruiter yanıtı', 'yanıt'], bds: ['Onay bekleyen içerik', 'içerik'], outreach: ['Yeni outreach yanıtı', 'yanıt'], failure: ['Otomasyon uyarısı', 'uyarı'], flight: ['Uçuş fiyatı düştü', 'fırsat'], briefing: ['Günlük brifing hazır', ''], command: ['Komut güncellemesi', 'komut'], publish: ['Yayın uyarısı', 'yayın'], docs: ['Süresi yaklaşan belge', 'belge'], test: ['Test bildirimi', ''] };
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  var c = PUSH_TXT[d.c] ? d.c : 'briefing', n = Math.max(0, Math.min(999, Number(d.n) || 0)), t = PUSH_TXT[c];
  var K = c === 'failure' && { cs: ['Collector: bazı kaynaklar taranmadı', 'Collector: eksik taramalar tamamlandı'], cy: ['Collector: Pazartesi Yahoo taraması yapılmadı', 'Collector: eksik taramalar tamamlandı'] }[d.k];
  e.waitUntil(self.registration.showNotification('PCC', { body: K ? K[d.r === 1 ? 1 : 0] : d.r === 1 && c === 'failure' ? 'Otomasyon uyarısı giderildi' : t[0] + (n && t[1] ? ' · ' + n + ' ' + t[1] : ''), tag: 'pcc-' + (K ? 'collector' : c), renotify: true, icon: new URL('icons/icon-192.png', BASE).href, badge: new URL('favicon.svg', BASE).href, data: { c: c } }));
});
self.addEventListener('notificationclick', function (e) {
  var c = (e.notification.data && e.notification.data.c) || 'briefing'; e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf(BASE) === 0 && 'focus' in list[i]) { list[i].postMessage({ type: 'PUSH_ROUTE', c: c }); return list[i].focus(); }
    return self.clients.openWindow(BASE + '#push=' + c);
  }));
});
