/* Service worker: offline fallback + push notifications. Keep it small. */
// Bump this when the shell or this file changes: activate() deletes every cache with another name, so old copies go.
const CACHE = "shell-v2";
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

// Push payload (sent by the send-push Edge Function): { title, body, url, tag, kind, matchId }.
//  - One tag per chat (or match, or kind), so ten messages are one notification, and renotify is OFF so a newer one replaces
//    the older quietly instead of buzzing again.
//  - A message for a chat that is open and visible in a window is not shown: the person is already looking at it.
//  - Nothing personal is in the payload unless the student turned "Show message previews" on (then only a first name).
const DEFAULT_URL = "/today";

function chatIsOpen(wins, matchId) {
  if (!matchId) return false;
  const base = "/matches/" + matchId;
  return wins.some((w) => {
    if (w.visibilityState !== "visible") return false;
    const path = new URL(w.url).pathname;
    return path === base || path.startsWith(base + "/");
  });
}

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data;
  try {
    data = event.data.json();
  } catch {
    return;
  }
  event.waitUntil(
    (async () => {
      if (data.kind === "message") {
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (chatIsOpen(wins, data.matchId)) return;
      }
      await self.registration.showNotification(data.title || "Kupeed", {
        body: data.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        tag: data.tag,
        renotify: false,
        data: { url: data.url || DEFAULT_URL },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || DEFAULT_URL, self.location.origin);
  // Only ever open our own pages, whatever a payload says.
  const url = target.origin === self.location.origin ? target.pathname + target.search : DEFAULT_URL;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (wins) => {
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        try {
          if ("navigate" in open) await open.navigate(url);
        } catch {
          /* some browsers refuse: focusing is still right */
        }
        return open.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
