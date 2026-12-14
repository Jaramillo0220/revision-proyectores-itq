// Service worker: guarda la app en el celular para que abra sin señal.
// Los datos NO pasan por aquí: Firestore tiene su propia caché sin conexión.
const VERSION = 'proyectores-v1';
const BASE = [
  '/', '/index.html', '/app.js', '/styles.css', '/croquis.svg', '/firebase-config.js',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // Firebase y Google: directo a la red
  if (url.pathname.startsWith('/__/auth/')) return; // el inicio de sesión nunca se guarda en caché

  // Red primero (para recibir actualizaciones); si no hay señal o tarda más de 3 s,
  // la copia guardada.
  const red = fetch(req).then((res) => {
    if (res.ok) {
      const copia = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copia));
    }
    return res;
  });
  const guardada = () => caches.match(req, { ignoreSearch: true })
    .then((r) => r || (req.mode === 'navigate' ? caches.match('/index.html') : undefined));
  const espera = new Promise((ok) => { setTimeout(ok, 3000); }).then(guardada);

  e.respondWith(
    Promise.race([red.catch(() => guardada()), espera])
      .then((r) => r || red)
      .catch(() => guardada().then((r) => r || Response.error())),
  );
});
