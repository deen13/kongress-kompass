/* Service Worker für Mein Fahrplan · 40C3
 * Nach dem ersten Öffnen läuft die Seite komplett offline:
 * - Seite, Skript, Fahrplankopie und Tailwind liegen im Cache.
 * - Startseite: erst Netz (kurzes Zeitlimit), ohne Netz aus dem Cache.
 * - Eigene Dateien: tragen ?v=<Version> im Namen, kommen aus dem Cache.
 * - Fahrplan-API: erst Netz, ohne Netz die zuletzt geladene Fassung.
 * Die Version kommt aus der Startseite (window.APP_VERSION → sw.js?v=…). Eine neue
 * Version bedeutet neue Dateinamen – damit kann auch ein CDN wie Cloudflare
 * keine alten Dateien mehr ausliefern.
 */
const V = new URL(self.location.href).searchParams.get('v') || '0';
const VERSION = 'v' + V;
const CACHE = 'fahrplan-' + VERSION;
const API = 'https://api.events.ccc.de/congress/2026/schedule.json';
const TAILWIND = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4';
const ESM = 'https://esm.sh/';  // nostr-tools und seine Untermodule

const CORE = [
  './',                       // Startseite (index.html leitet auf manchen Servern auf ./ um)
  `app.js?v=${V}`,
  `group.js?v=${V}`,
  `data/schedule.js?v=${V}`,
  `data/venue.js?v=${V}`,
  `data/categories.js?v=${V}`,
  'manifest.webmanifest',
  'icon.svg',
];
const START = new URL('./', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    // Fremde Dateien: so gut es geht, ein Fehler darf die Installation nicht stoppen
    await Promise.all([TAILWIND, API].map(async (url) => {
      try {
        const res = await fetch(url, { mode: 'cors', cache: 'no-cache' });
        if (res.ok) await cache.put(url, res);
      } catch (e) { /* später beim normalen Laden */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('fahrplan-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Aus dem Cache liefern und im Hintergrund erneuern
async function staleWhileRevalidate(request, cacheKey) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(cacheKey || request, { ignoreSearch: !!cacheKey });
  const crossOrigin = new URL(request.url).origin !== self.location.origin;
  const network = fetch(crossOrigin ? new Request(request.url, { mode: 'cors' }) : request).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(cacheKey || request, res.clone());
    return res;
  }).catch(() => null);
  if (cached) return cached;
  const res = await network;
  return res || new Response('Offline und nicht im Cache', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

// Erst Netz (mit Zeitlimit), sonst Cache
async function networkFirst(request, cacheKey, timeoutMs) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    if (res && res.ok) cache.put(cacheKey, res.clone());
    return res;
  } catch (e) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Versionsprüfung der App: immer direkt beim Server, nie aus dem Cache
  if (url.searchParams.has('vcheck')) return;

  // Seitenaufrufe (auch mit ?now=… oder #…): immer die gespeicherte Seite
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirst(req, START, 4000));
    return;
  }
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
  if (req.url.startsWith(API)) {
    event.respondWith(networkFirst(req, API, 8000));
    return;
  }
  if (req.url.startsWith(ESM)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
  if (req.url.startsWith(TAILWIND)) {
    event.respondWith(staleWhileRevalidate(req, TAILWIND));
    return;
  }
  // Alles andere (z. B. Profilbilder) normal aus dem Netz
});
