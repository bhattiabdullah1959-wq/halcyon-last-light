import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Builds a tiny, dependency-free service worker after every production build.
 * It precaches every file in dist/ so the game runs with no network at all.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'halcyon-offline-sw',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(import.meta.dirname, 'dist');
      if (!fs.existsSync(dist)) return;
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.name !== 'sw.js') files.push('./' + path.relative(dist, full).split(path.sep).join('/'));
        }
      };
      walk(dist);
      const hash = crypto.createHash('sha256');
      for (const f of files.sort()) {
        hash.update(f);
        hash.update(fs.readFileSync(path.join(dist, f)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const sw = `/* HALCYON LAST LIGHT — generated offline cache (${version}) */
const CACHE = 'halcyon-${version}';
const PRECACHE = ${JSON.stringify(files, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => {
      if (hit) return hit;
      // Some static hosts send Vary: Origin; match by path as well so cached assets
      // are always found, even when the request headers differ.
      return caches.match(url.pathname, { ignoreSearch: true, ignoreVary: true }).then((byPath) => {
        if (byPath) return byPath;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(() => new Response('Offline resource unavailable', { status: 504, statusText: 'Offline' }));
      });
    })
  );
});
`;
      fs.writeFileSync(path.join(dist, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineServiceWorker()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
