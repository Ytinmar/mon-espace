// Génère dist/sw.js après la compilation : met en cache tous les fichiers de l'app
// pour qu'elle fonctionne entièrement hors connexion.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(dist)
  .map((p) => relative(dist, p).split(sep).join('/'))
  .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
  .sort();

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
hash.update(readFileSync(new URL(import.meta.url))); // la logique du service worker compte aussi
const version = hash.digest('hex').slice(0, 12);

const sw = `// Généré automatiquement — ne pas modifier
const CACHE = 'mon-espace-${version}';
const FILES = ${JSON.stringify(['./', ...files.map((f) => './' + f)], null, 0)};

// Installation : télécharge une version COMPLÈTE et COHÉRENTE de l'application.
// - cache: 'reload' contourne le cache HTTP (sinon une ancienne page d'accueil peut être enregistrée) ;
// - on vérifie que la page d'accueil référence bien les fichiers de cette version, sinon l'installation
//   échoue et l'ancienne version reste en place (aucune page blanche possible).
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
      const index = await (await cache.match('./index.html')).text();
      const assets = FILES.filter((f) => /^\\.\\/assets\\/.+\\.(js|css)$/.test(f));
      for (const a of assets) {
        if (!index.includes(a.slice(2))) {
          await caches.delete(CACHE);
          throw new Error('Version incohérente : ' + a);
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mon-espace-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('./index.html', { cacheName: CACHE, ignoreVary: true }).then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((r) => r || fetch(req)));
});
`;

writeFileSync(join(dist, 'sw.js'), sw);
console.log(`sw.js : ${files.length} fichiers en cache, version ${version}`);
