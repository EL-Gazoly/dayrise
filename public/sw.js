/* Offline support. The page is fetched from the network first and falls back to the saved copy;
   hashed build files never change, so they are served from the cache. */
const CACHE = "dayrise-v6";
const EXTRAS = ["/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"];

/* Saves the page together with every build file it references, so the first visit is enough to go offline. */
async function savePage(cache, res) {
  const html = await res.clone().text();
  const files = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)].map((m) => m[0]));
  const nested = [];
  await Promise.all([...files].map(async (f) => {
    let r = await cache.match(f);
    if (!r) { r = await fetch(f); if (!r.ok) throw new Error(f); await cache.put(f, r.clone()); }
    if (/\.css(\?|$)/.test(f)) for (const m of (await r.text()).matchAll(/url\(["']?([^"')]+\.woff2[^"')]*)/g)) nested.push(new URL(m[1], new URL(f, location.origin)).href);
  }));
  await Promise.all(nested.map(async (f) => { if (!(await cache.match(f))) await cache.add(f).catch(() => {}); }));
  await cache.put("/", res);
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await savePage(cache, await fetch("/", { cache: "reload" }));
    await Promise.all(EXTRAS.map((f) => cache.add(f).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      // Saved even when it arrives after we have given up waiting, so the next open has the new version.
      const fresh = fetch(request).then((res) => {
        if (res.ok && url.pathname === "/" && !res.redirected) return { res, saved: savePage(cache, res.clone()).catch(() => {}) };
        return { res };
      });
      e.waitUntil(fresh.then((x) => x.saved).catch(() => {}));
      try {
        const { res } = await Promise.race([fresh, new Promise((_, no) => setTimeout(no, 4000, new Error("slow")))]);
        return res;
      } catch {
        return (await cache.match("/")) || Response.error();
      }
    })());
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || EXTRAS.includes(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE), hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) cache.put(request, res.clone());
      return res;
    })());
  }
});
/* Sent by the server. Every push must show something, or iOS withdraws permission. */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* show the default */ }
  e.waitUntil(self.registration.showNotification(d.title || "Dayrise", { body: d.body, tag: d.tag, icon: "/icon-192.png", badge: "/icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow("/");
  })());
});
