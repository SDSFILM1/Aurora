self.onpush=e=>{let b=e.data.text(),chat;try{chat=JSON.parse(b)}catch{}e.waitUntil(self.registration.showNotification(chat?'Aurora • Gruppi':'Aurora • Vangelo del giorno',{body:chat?'Hai un nuovo messaggio in un gruppo.':b,tag:chat?chat.tag:'vangelo',icon:'/icon.png',data:{chat:!!chat}}))}
self.onnotificationclick=e=>{e.notification.close();e.waitUntil(clients.openWindow(e.notification.data?.chat?'/#gruppi':'/'))}
const version='aurora113b',shell=['/','/app.js','/social.js','/visual.js','/scene.jpg','/icon.png','/app.webmanifest','/installa','/admin']
async function update(path,cache){
 const r=await fetch(path,{cache:'no-store'})
 if(!r.ok||r.redirected)throw Error('offline')
 if(['/','/admin','/installa'].includes(path)){
 const html=await r.clone().text()
 if(!html.includes(path==='/admin'?'id=login':path==='/'?'id=group':'id=inizio'))throw Error('avvio')
 }
 await cache.put(path,r.clone());return r
}
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>Promise.all(shell.map(p=>update(p,c)))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>/^aurora[0-9]+$/.test(k)&&k!==version).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 const u=new URL(e.request.url),p=u.pathname.replace(/^(\/admin|\/installa)\/$/,'$1')
 if(e.request.method!=='GET'||u.origin!==location.origin||!shell.includes(p))return
 const cache=caches.open(version),saved=cache.then(c=>c.match(p))
 const network=cache.then(c=>update(p,c))
 e.waitUntil(network.catch(()=>{}))
 e.respondWith(saved.then(r=>r||network))
}