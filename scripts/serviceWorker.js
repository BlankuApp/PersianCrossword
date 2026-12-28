// Lets the web app open without internet. scripts/buildServiceWorker.ts writes this file to
// app-dist/sw.js with VERSION, FILES and PAGE (the built index.html) defined above it.
/* global VERSION, FILES, PAGE */

// Every site on blankuapp.github.io shares one cache storage: only touch names with this prefix.
const PREFIX = "persian-crossword-app-";
const CACHE = PREFIX + VERSION;
const HOME = new URL("./", self.location.href).href;
const FILE_URLS = new Set(FILES.map((file) => new URL(file, HOME).href));
const SLOW_NETWORK_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // All or nothing: a file missing in the middle of a deploy means trying again next visit.
      await cache.addAll([...FILE_URLS]);
      await cache.put(HOME, new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
      await Promise.all(old.map((name) => caches.delete(name)));
    })(),
  );
});

const saved = (url) => caches.match(url, { cacheName: CACHE, ignoreVary: true });

// The network goes first, so players online always get the newest version.
async function openPage(request) {
  const online = fetch(request).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_NETWORK_MS)).then(async () => (await saved(HOME)) ?? online);
  try {
    return await Promise.race([online, slow]);
  } catch {
    return (await saved(HOME)) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = request.url.split(/[?#]/)[0];
  if (request.mode === "navigate") {
    if (url === HOME || url === `${HOME}index.html`) event.respondWith(openPage(request));
  } else if (FILE_URLS.has(url)) {
    // Names carry a content hash, so a saved copy is never out of date.
    event.respondWith(saved(url).then((hit) => hit ?? fetch(request)));
  }
});
