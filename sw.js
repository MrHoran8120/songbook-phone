// Keeps a copy of the (locked) songbook on the phone, so it opens with no
// internet. Online it looks for a newer version first, for up to 4 seconds.
const NAME = "songbook-phone-1";
const FILES = ["./", "index.html", "songs.enc", "manifest.json", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(
  caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "no-cache"})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k.startsWith("songbook-phone-") && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (!/^(GET|HEAD)$/.test(e.request.method) || !url.href.startsWith(self.registration.scope)) return;
  const page = url.origin + url.pathname, inside = page.slice(self.registration.scope.length);
  // These headers let Whisper use several processor cores.
  const several = r => {
    const h = new Headers(r.headers);
    h.set("Cross-Origin-Opener-Policy", "same-origin"); h.set("Cross-Origin-Embedder-Policy", "require-corp");
    return new Response(r.body, {status: r.status, headers: h});
  };
  if (inside.startsWith("speech/")) {                   // the songbook stores these itself, once
    return e.respondWith(caches.open("songbook-speech-1").then(c => c.match(page)).then(async kept => {
      if (e.request.method === "HEAD") return kept ? new Response(null, {status: 200}) : fetch(e.request);
      const r = kept || await fetch(page);
      return /\.m?js$/.test(inside) ? several(r) : r;
    }));
  }
  if (e.request.method !== "GET") return;
  if (inside === "speed.html") return e.respondWith(fetch(page, {cache: "no-cache"}).then(several));
  const send = r => inside === "" || inside === "index.html" ? several(r) : r;
  const fresh = fetch(page, {cache: "no-cache"}).then(async r => {
    if (r.ok) await (await caches.open(NAME)).put(page, r.clone());
    return r;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const kept = await caches.match(page);
    if (!kept) return send(await fresh);
    const late = new Promise(ok => setTimeout(() => ok(kept), 4000));
    const r = await Promise.race([fresh.catch(() => kept), late]);
    return send(r.ok ? r : kept);
  })());
});
