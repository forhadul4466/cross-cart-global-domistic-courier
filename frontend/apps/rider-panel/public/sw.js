/**
 * Cross Cart Rider PWA Service Worker.
 *
 * Served as-is from `public/sw.js` (there is no build step for it — keep this
 * file as the single source of truth).
 *
 * Responsibilities:
 *  - Offline shell: cache static assets, serve an offline page for navigations.
 *  - Read-through cache for GET API responses (never for mutations).
 *  - Background sync for queued delivery confirmations, COD deposits and GPS
 *    pings captured while the rider was offline.
 */

const CACHE_VERSION = 'v2';
const STATIC_CACHE = `crosscart-static-${CACHE_VERSION}`;
const API_CACHE = `crosscart-api-${CACHE_VERSION}`;

const STATIC_ASSETS = ['/', '/index.html', '/offline.html', '/manifest.json'];

const MAX_API_CACHE_ENTRIES = 50;

// Install — pre-cache the app shell. Individual asset failures must not abort
// the whole install (a missing icon would otherwise leave the app without a SW).
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.all(
        STATIC_ASSETS.map((asset) =>
          cache.add(asset).catch(() => {
            /* optional asset — ignore */
          }),
        ),
      ),
    ),
  );
  self.skipWaiting();
});

// Activate — drop caches from previous versions.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name !== STATIC_CACHE && name !== API_CACHE)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only GET requests may be cached. Mutations are passed straight through:
  // wrapping them in the cache layer would reject them (Cache API is GET-only)
  // and hide a successful write behind a synthetic error response.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.pathname.startsWith('/api/v1/')) {
    event.respondWith(networkFirstWithCache(request));
    return;
  }

  if (request.destination === 'script' || request.destination === 'style' || request.destination === 'image') {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithOffline(request));
    return;
  }

  event.respondWith(networkFirstWithCache(request));
});

// ====== Background sync ======

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-deliveries') event.waitUntil(syncPendingDeliveries());
  else if (event.tag === 'sync-cod-deposits') event.waitUntil(syncPendingCODDeposits());
  else if (event.tag === 'sync-locations') event.waitUntil(syncPendingLocations());
});

/**
 * Delete a queued item when the server has accepted it, or when retrying can
 * never succeed (4xx other than auth). Auth failures (401/403) are kept so the
 * item can be flushed after the rider signs in again.
 */
function shouldDrop(status) {
  return status >= 200 && status < 300
    ? true
    : status >= 400 && status < 500 && status !== 401 && status !== 403;
}

async function syncPendingDeliveries() {
  const db = await getIndexedDB();
  const tx = db.transaction(['pending-actions'], 'readwrite');
  const store = tx.objectStore('pending-actions');
  const actions = await store.getAll();

  for (const action of actions) {
    if (action.type !== 'delivery-confirm') continue;
    const parcelId = action.data?.parcelId ?? action.parcelId;
    if (!parcelId) {
      store.delete(action.id);
      continue;
    }
    try {
      const res = await fetch(`/api/v1/deliveries/${encodeURIComponent(parcelId)}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${action.token}` },
        body: JSON.stringify(action.data ?? {}),
      });
      if (shouldDrop(res.status)) store.delete(action.id);
    } catch {
      // Offline again — retry on the next sync.
    }
  }
}

async function syncPendingCODDeposits() {
  const db = await getIndexedDB();
  const tx = db.transaction(['pending-cod'], 'readwrite');
  const store = tx.objectStore('pending-cod');
  const deposits = await store.getAll();

  for (const item of deposits) {
    try {
      const res = await fetch('/api/v1/cod/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${item.token}` },
        body: JSON.stringify(item.deposit ?? {}),
      });
      if (shouldDrop(res.status)) store.delete(item.id);
    } catch {
      // Retry later.
    }
  }
}

async function syncPendingLocations() {
  const db = await getIndexedDB();
  const tx = db.transaction(['pending-locations'], 'readwrite');
  const store = tx.objectStore('pending-locations');
  const locations = await store.getAll();

  for (const item of locations) {
    // Riders may only update their own location, so use the self endpoint
    // instead of the admin-only /maps/rider/:id/location route.
    const latitude = item.latitude ?? item.lat;
    const longitude = item.longitude ?? item.lng;
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      store.delete(item.id);
      continue;
    }
    try {
      const res = await fetch('/api/v1/riders/me/location', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${item.token}` },
        body: JSON.stringify({ latitude, longitude }),
      });
      if (shouldDrop(res.status)) store.delete(item.id);
    } catch {
      // Retry later.
    }
  }
}

// ====== Push notifications ======

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() || {};
  } catch {
    data = { body: event.data?.text() };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Cross Cart', {
      body: data.body || 'You have a new notification',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-72.png',
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.includes(url) && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

// ====== Cache helpers ======

async function networkFirstWithCache(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(API_CACHE);
      await cache.put(request, response.clone());
      trimCache(API_CACHE, MAX_API_CACHE_ENTRIES);
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ success: false, message: 'You are offline. Data may be stale.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(STATIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('', { status: 408 });
  }
}

async function networkFirstWithOffline(request) {
  try {
    const response = await fetch(request);
    if (response.ok) return response;
    throw new Error('Not ok');
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const offlinePage = await caches.match('/offline.html');
    if (offlinePage) return offlinePage;
    return new Response('<h1>Offline</h1><p>You are offline. Please check your connection.</p>', {
      status: 503,
      headers: { 'Content-Type': 'text/html' },
    });
  }
}

function trimCache(cacheName, maxEntries) {
  caches.open(cacheName).then((cache) => {
    cache.keys().then((keys) => {
      if (keys.length > maxEntries) {
        cache.delete(keys[0]).then(() => trimCache(cacheName, maxEntries));
      }
    });
  });
}

function getIndexedDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('crosscart-rider', 1);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('pending-actions')) {
        db.createObjectStore('pending-actions', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('pending-cod')) {
        db.createObjectStore('pending-cod', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('pending-locations')) {
        db.createObjectStore('pending-locations', { keyPath: 'id', autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
