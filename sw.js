const CACHE='hesabyar-v2-shell-v16';const FILES=['./','./index.html','./style-v4.css','./app-v6.js','./excel-import.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./ocr-import-v4.mjs','./pdf.min.mjs','./pdf.worker.min.mjs','./tesseract.min.js','./worker.min.js','./tesseract-core-lstm.js','./tesseract-core-lstm.wasm','./eng.traineddata.gz','./fas.traineddata.gz','./receipt-ocr-v4.mjs'];self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('hesabyar-v2-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);if(u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(cached=>cached||fetch(e.request).then(resp=>{if(resp.ok){const copy=resp.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return resp})))})







