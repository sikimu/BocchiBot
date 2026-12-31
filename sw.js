// 配信ファイルを変更したらバージョンも更新する。
const prefix = 'BocchiBot-' + self.registration.scope + '-';
const version = prefix + '3';
const files = ['./', './index.html', './weights.bin', './transformer.js', './transformer.bin', './voice/voice.js?v=4',
               './manifest.webmanifest', './icon.svg'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(files.map(path => new Request(path, {cache: 'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== version)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(version).then(cache => cache.match(event.request))
    .then(hit => hit || fetch(event.request)));
});
