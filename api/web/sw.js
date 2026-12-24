self.onpush=e=>e.waitUntil(self.registration.showNotification('Aurora · Vangelo del giorno',{body:e.data.text(),icon:'/icon.png',tag:'vangelo'}))
self.onnotificationclick=e=>{e.notification.close();e.waitUntil(clients.openWindow('/'))}
self.oninstall=e=>e.waitUntil(caches.open('aurora1').then(c=>c.addAll(['/','/app.js','/social.js','/icon.png','/app.webmanifest'])))
self.onfetch=e=>{if(e.request.method==='GET')e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))}
