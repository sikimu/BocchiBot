// 朗読室と従来版の配信ファイルを変更したらキャッシュの版を更新する。
const prefix = 'BocchiBot-' + self.registration.scope + '-';
const version = prefix + 'room-11';
const files = ['./', './index.html', './sharing.js', './rank-worker.js',
               './rank/reader.png', './rank/turn-lift.png', './rank/turn-rise.png', './rank/turn-between.png', './rank/turn-fall.png',
               './rank/lips.js', './rank/turn.js', './rank/prosody.js', './rank/rank.js', './rank/packed.js',
               './rank/plan.js', './rank/flow.js', './rank/topic-data.js', './rank/scene.js', './rank/long.js',
               './rank/garden.js', './rank/town.js', './rank/home.js', './rank/journey.js', './rank/production.js', './rank/paths.js',
               './rank/phrasing-data.js', './rank/phrasing.js',
               './v14.html', './transformer.js', './story.js', './transformer.bin?v=13', './voice/voice.js?v=room2',
               './voice/LICENSE', './voice/NOTICE.txt',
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
  event.respondWith(caches.open(version).then(cache => cache.match(event.request,{ignoreSearch:event.request.mode==='navigate'}))
    .then(hit => hit || fetch(event.request)));
});
