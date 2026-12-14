const CACHE = "e2ee-chat-v3";
const ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
];
const SHELL = new Set(ASSETS);
const MAX_SHELL_BYTES = 2 * 1024 * 1024;

function shellKey(pathname) {
  return new Request(new URL(pathname, self.location.origin).toString());
}

async function trimCache(cache) {
  const keys = await cache.keys();
  await Promise.all(
    keys.map((request) => {
      let path = "";
      let search = "";
      try {
        const url = new URL(request.url);
        path = url.pathname;
        search = url.search;
      } catch {
        return cache.delete(request);
      }
      if (!SHELL.has(path) || search) {
        return cache.delete(request);
      }
      return undefined;
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => caches.open(CACHE))
      .then((cache) => trimCache(cache))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !SHELL.has(url.pathname)) {
    return;
  }
  // Query variants are not stored. Cache Storage stays at the app shell only.
  if (url.search) {
    return;
  }

  const key = shellKey(url.pathname);
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const length = Number(response.headers.get("content-length") || 0);
        if (
          response.ok &&
          response.type === "basic" &&
          (!length || length <= MAX_SHELL_BYTES)
        ) {
          const copy = response.clone();
          caches.open(CACHE).then(async (cache) => {
            await cache.put(key, copy);
            await trimCache(cache);
          });
        }
        return response;
      })
      .catch(() => caches.match(key)),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url && "focus" in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow("/");
        }
        return undefined;
      }),
  );
});
