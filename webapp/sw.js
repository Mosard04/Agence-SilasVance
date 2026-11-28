// Service worker de l'Espace Client — PWA installable (Play Store via Trusted
// Web Activity, ou simple "Ajouter à l'écran d'accueil"). Portée volontairement
// MINIMALE : met en cache uniquement la coquille de l'app (HTML/CSS/JS/icônes),
// jamais les réponses /api (factures, projets — données toujours sensibles et
// changeantes, un cache figé serait trompeur voire un risque de fuite si
// l'appareil est partagé après déconnexion).
const CACHE_NAME = 'zile-client-shell-v1';
const SHELL_FILES = [
  '/app/index.html',
  '/app/app.html',
  '/app/assets/app.css',
  '/app/assets/app.js',
  '/app/assets/icons/icon-192.png',
  '/app/assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(
      names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Jamais de cache pour l'API — toujours réseau, données trop sensibles/changeantes.
  if (url.pathname.startsWith('/api/')) return;

  // Seules les requêtes GET de notre propre origine passent par le cache de la coquille.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request).then((response) => {
        if (response.ok && SHELL_FILES.some((f) => url.pathname === f)) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => cached); // hors-ligne : repli sur le cache s'il existe
      return cached || network;
    })
  );
});
