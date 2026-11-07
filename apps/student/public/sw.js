/* Service worker: offline fallback + push notifications. Keep it small. */
const CACHE = "shell-v1";
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Page navigations: network first, offline page if there's no connection.
// Everything else goes straight to the network (Supabase data must stay fresh).
// The offline page is saved once at install, so after a redesign people who already have the app would keep seeing the
// old one. Whenever a page loads fine, quietly refresh that copy, at most once an hour.
let lastRefresh = 0;
function refreshOfflinePage() {
  const now = Date.now();
  if (now - lastRefresh < 60 * 60 * 1000) return;
  lastRefresh = now;
  caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL)).catch(() => {});
}

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) refreshOfflinePage();
        return response;
      })
      .catch(() => caches.match(OFFLINE_URL)),
  );
});

// Push payload (sent by the send-push Edge Function): { title, body, url, tag }.
// A "tag" makes a newer notification replace an older one of the same kind, so a
// burst of messages from one person is a single notification, not ten.
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data;
  try {
    data = event.data.json();
  } catch {
    return;
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Notification", {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag,
      renotify: Boolean(data.tag),
      data: { url: data.url || "/today" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/today";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        open.navigate(url);
        return open.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
