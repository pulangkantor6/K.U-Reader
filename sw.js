const CACHE_NAME = 'ku-reader-v2';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './ocrCleaner.js',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((res) => res || fetch(e.request))
  );
});
