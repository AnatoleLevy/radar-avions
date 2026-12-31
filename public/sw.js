'use strict';
/* =====================================================================
   Ouverture rapide : la page s'affiche même quand le serveur dort

   L'hébergeur gratuit endort le site après 15 minutes sans visite, et il met une douzaine de secondes à repartir.
   Ce fichier garde la page dans le navigateur (la carte, pas les avions : rien de ce qui vient de /api/ n'est gardé).

   - Le serveur répond vite : on prend toujours sa version, la plus récente, et on met la copie à jour.
   - Il ne répond pas en une seconde, ou il n'y a pas de réseau : on affiche la copie. La demande continue et réveille le serveur.
   La copie est remplacée d'un seul coup, jamais fichier par fichier : la page et ses programmes vont toujours ensemble.
   ===================================================================== */
const COPIE = 'radar-page-1', PATIENCE = 1000;
const AUSSI = ['airports.json', 'airports-atc.json', 'atc-antennes.json', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png']; // demandés par la page sans être écrits dans index.html
const PAGE = new URL('./', self.location).href;
const bonne = (r) => r.ok && !/no-store/.test(r.headers.get('cache-control') || ''); // « no-store » : la page du code d'accès, à ne pas garder

let dort = false; // la page ouverte vient de la copie : ses fichiers aussi, sans attendre le serveur

async function garde() {
  const page = await fetch(PAGE, { cache: 'no-cache' });
  if (!bonne(page)) return;
  const html = await page.clone().text();
  const liste = [...html.matchAll(/<(?:script|link)[^>]*? (?:src|href)="([^":]+\.(?:js|css))"/g)].map((m) => m[1]).concat(AUSSI);
  const reponses = await Promise.all(liste.map((f) => fetch(new URL(f, PAGE), { cache: 'no-cache' })));
  if (!reponses.every(bonne)) return;
  const c = await caches.open(COPIE);
  await Promise.all([c.put(PAGE, page), ...liste.map((f, i) => c.put(new URL(f, PAGE).href, reponses[i]))]);
}

self.addEventListener('install', (e) => e.waitUntil(garde().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => n.startsWith('radar-page-') && n !== COPIE).map((n) => caches.delete(n))))));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), nu = u.origin + u.pathname;
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') { if (nu === PAGE || nu === `${PAGE}index.html`) e.respondWith(ouvre(e)); return; }
  if (dort && nu.startsWith(PAGE) && !nu.startsWith(`${PAGE}api/`)) e.respondWith(caches.match(nu).then((r) => r || fetch(e.request)));
});

async function ouvre(e) {
  const copie = await caches.match(PAGE), reseau = fetch(e.request);
  e.waitUntil(reseau.then((r) => r.ok && garde()).catch(() => {})); // la copie suit la dernière version du site
  if (!copie) { dort = false; return reseau; }
  const vite = await Promise.race([reseau.catch(() => null), new Promise((r) => setTimeout(r, PATIENCE, null))]);
  dort = !vite || vite.status >= 500;
  return dort ? copie : vite;
}
