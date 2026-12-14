// Neram's service worker. It keeps two things:
// - hashed build files (/assets/*), cache first: their names change on
//   every deploy, so a cached copy is never stale;
// - each app page's HTML, network first: a fresh copy whenever the network
//   answers, the last good copy when it doesn't (offline, or a dead
//   connection that takes longer than a few seconds).
const ASSETS = "neram-assets-v1";
const PAGES = "neram-pages-v1";
const MAX_ASSETS = 400;
const NETWORK_TIMEOUT = 4000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== ASSETS && name !== PAGES) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) {
    await cache.delete(key);
  }
}

async function assetFirst(request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    void trim(cache);
  }
  return response;
}

async function pageNetworkFirst(request) {
  const cache = await caches.open(PAGES);
  const network = fetch(request).then(async (response) => {
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  });
  const timeout = new Promise((resolve) => {
    setTimeout(resolve, NETWORK_TIMEOUT, null);
  });
  try {
    const first = await Promise.race([network, timeout]);
    if (first) {
      return first;
    }
    return (await cache.match(request)) ?? (await network);
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    throw new Error("offline");
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(assetFirst(request));
  } else if (request.mode === "navigate" && url.pathname.startsWith("/w")) {
    event.respondWith(pageNetworkFirst(request));
  }
});
