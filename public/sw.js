const CACHE_NAME = "bereal-shell-v2.2.0";
const NAVIGATION_PATHS = ["/", "/how-to-export-bereal/"];
const SHELL_URLS = [
  ...NAVIGATION_PATHS,
  "/theme-init.js",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
];
const STATIC_DESTINATIONS = new Set(["script", "style", "font", "image"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheableResponse(response) {
  return (
    response.ok &&
    response.type === "basic" &&
    !response.headers.get("content-disposition")?.includes("attachment")
  );
}

async function navigationResponse(request) {
  const { pathname } = new URL(request.url);
  const isShellNavigation = NAVIGATION_PATHS.includes(pathname);
  try {
    const response = await fetch(request);
    if (isShellNavigation && isCacheableResponse(response)) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(pathname, response.clone());
    }
    return response;
  } catch {
    if (isShellNavigation) {
      return (
        (await caches.match(pathname, { cacheName: CACHE_NAME })) ??
        Response.error()
      );
    }
    return Response.error();
  }
}

async function staticResponse(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheableResponse(response)) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    !["http:", "https:"].includes(url.protocol) ||
    url.origin !== self.location.origin ||
    request.headers.has("range")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(navigationResponse(request));
  } else if (STATIC_DESTINATIONS.has(request.destination)) {
    event.respondWith(staticResponse(request));
  }
});
