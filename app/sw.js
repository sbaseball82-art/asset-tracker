// Cache only static app shell; never cache personal inputs or portfolio JSON.
const CACHE='asset-log-pro-shell-v30';
const SHELL=['./','./index.html','./app.css','./app.js','./model.mjs','./private-storage.mjs','./income.mjs','./annual.mjs','./charts.mjs','./share-lab-model.mjs','./share-lab.mjs','./replay-model.mjs','./replay-image.mjs','./replay.mjs','./purchase-model.mjs','./purchase.mjs','./life.mjs','./life-model.mjs','./payouts.mjs','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('asset-log-pro-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
const allowed=new Set(SHELL.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!allowed.has(e.request.url))return;
 e.respondWith((async()=>{const cache=await caches.open(CACHE);try{const response=await fetch(e.request);if(response.ok)await cache.put(e.request,response.clone());return response;}catch(err){return (await cache.match(e.request))||Response.error();}})());
});