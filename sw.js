// 配信ファイルを変更したらindex.html の表示と下のバージョンを一緒に更新する。
const prefix = 'BocchiBot-' + self.registration.scope + '-';
const version = prefix + '14.1';
const files = ['./', './index.html', './transformer.js', './story.js', './transformer.bin?v=13', './voice/voice.js?v=10.1',
               './bunsetsu.js','./bunsetsu-data.js',
               './voice/tts.wasm','./voice/relaxed.wasm','./voice/tts.gguf','./voice/lexibit.wasm','./voice/dictionary.lyx?v=10.1','./voice/lexibit-yomi-standard.lbq?v=10.1',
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
