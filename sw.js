/*
 * 课间 · Service Worker
 * 缓存应用外壳，让看板在离线时依然可用。
 * 发布新版本时请同步更新 CACHE_NAME（与 package.json 的版本保持一致）。
 */
const CACHE_NAME = "study-board-v3.1.0";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles/tokens.css",
  "./styles/base.css",
  "./styles/app.css",
  "./js/theme-init.js",
  "./js/core.js",
  "./js/app.js",
  "./manifest.webmanifest",
  "./assets/favicon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("study-board-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const url = new URL(request.url);
  const isAppShell = url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  try {
    const response = await fetch(request);
    if (response && response.ok && isAppShell) {
      cache.put("./index.html", response.clone());
    }
    return response;
  } catch {
    const cached = (await cache.match("./index.html")) || (await cache.match("./"));
    if (cached) return cached;
    return new Response("当前处于离线状态，且没有可用的页面缓存。", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;

  const response = await network;
  if (response) return response;

  return new Response("资源暂时不可用。", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
