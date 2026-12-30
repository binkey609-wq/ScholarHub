const CACHE='scholarhub-shell-v21';
const SHELL=['/css/style.css','/js/app.js','/manifest.webmanifest','/icons/scholarhub.svg','/icons/scholarhub-newyear-128.png','/icons/notification-badge.svg'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>{}));});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const req=event.request, url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 if(SHELL.includes(url.pathname)){event.respondWith(caches.match(req).then(hit=>hit||fetch(req)));return;}
 if(req.mode==='navigate'){event.respondWith(fetch(req));}
});
self.addEventListener('push',event=>{let data={title:'ScholarHub',body:'There is a new academic update.',url:'/dashboard'};try{if(event.data)data={...data,...event.data.json()};}catch(_){}event.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:'/icons/scholarhub-newyear-128.png',badge:'/icons/notification-badge.svg',tag:data.tag||'scholarhub-update',data:{url:data.url||'/dashboard'},renotify:false}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const target=new URL(event.notification.data?.url||'/dashboard',self.location.origin).href;event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{for(const client of clients){if(client.url.startsWith(self.location.origin)){client.focus();client.navigate(target);return;}}return self.clients.openWindow(target);}));});