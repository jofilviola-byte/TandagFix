const CACHE = "tandagfix-v35";
const SHELL = ["./", "index.html", "app.html", "css/styles.css?v=35", "js/app.js", "js/auth-gps.js", "js/provider-apply.js", "js/messages.js", "js/messages-inbox.js", "js/features.js", "js/tandag-geo.js?v=35", "js/map-live.js?v=35", "js/booking-flow.js", "js/ui.js", "js/v25-features.js", "js/settings.js", "js/supabase-config.js", "manifest.json", "assets/images/tandagfix-logo.jpeg", "assets/images/cash.svg", "assets/images/gcash.png", "assets/images/maya.png", "assets/images/iphone-front-frame.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return; // never cache Supabase/API calls
  if (u.pathname.includes("/assets/video/") || r.headers.has("range")) return; // large promo video: stream from network, never cache
  e.respondWith(fetch(r).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); return res; }).catch(() => caches.match(r).then(m => m || caches.match("index.html"))));
});
