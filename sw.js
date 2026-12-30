const CACHE="veltrix-ai-static-v1";
const ASSETS=["./","./index.html","./styles.css","./manifest.webmanifest","./src/main.js","./src/indicators.js","./src/storage.js","./assets/icon.svg","./version.json"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("message",event=>{if(event.data?.type==="SKIP_WAITING")self.skipWaiting();});
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(url.origin!==location.origin)return;
  if(url.pathname.endsWith("/version.json")){event.respondWith(fetch(event.request,{cache:"no-store"}));return;}
  if(event.request.mode==="navigate"){event.respondWith(fetch(event.request).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put("./index.html",copy));return r;}).catch(()=>caches.match("./index.html")));return;}
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
});
