const CACHE='scholarhub-shell-v1';
const SHELL=['/css/style.css','/js/app.js','/manifest.webmanifest','/icons/scholarhub.svg'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const req=event.request, url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 if(SHELL.includes(url.pathname)){event.respondWith(caches.match(req).then(hit=>hit||fetch(req)));return;}
 if(req.mode==='navigate'){event.respondWith(fetch(req));}
});