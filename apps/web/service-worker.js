const PRECACHE = self.__PRECACHE__;
const ASSETS = "neram-assets-v1";
const SHELL = "neram-shell-v1";
const SHELL_URL = "/_shell";
const MAX_ASSETS = 600;
const APP_PATHS = ["/w", "/sign-in", "/sign-up", "/invite", "/device", "/auth"];

function isAppPath(pathname) {
  return APP_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

async function refreshShell() {
  const response = await fetch(SHELL_URL, { cache: "no-cache" });
  if (response.ok) {
    const cache = await caches.open(SHELL);
    await cache.put(SHELL_URL, response.clone());
  }
  return response;
}

async function precache() {
  const cache = await caches.open(ASSETS);
  await Promise.all(
    PRECACHE.map(async (url) => {
      if (await cache.match(url)) {
        return;
      }
      try {
        const response = await fetch(url);
        if (response.ok) {
          await cache.put(url, response);
        }
      } catch {
        // Fetched again on first use.
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([precache(), refreshShell().catch(() => undefined)]).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== ASSETS && name !== SHELL) {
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

async function shellFirst(event) {
  const cached = await caches.match(SHELL_URL, { cacheName: SHELL });
  const fresh = refreshShell();
  if (cached) {
    event.waitUntil(fresh.catch(() => undefined));
    return cached;
  }
  try {
    return await fresh;
  } catch {
    return fetch(event.request);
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
  } else if (request.mode === "navigate" && isAppPath(url.pathname)) {
    event.respondWith(shellFirst(event));
  }
});
