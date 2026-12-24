const $=id=>document.getElementById(id), A=window.Android, L=localStorage
const now=()=>new Date().toLocaleDateString('sv-SE')
let d,data={},buttons=document.querySelectorAll('nav button')
if(!L.theme||L.theme==='"sage"')L.theme='"auto"'
function page(i){
 buttons.forEach((b,j)=>b.classList.toggle('on',i===[0,3][j]))
 const config=i===1||i===2
 $('prefs').hidden=$('settings').hidden=!config
 $('gear').setAttribute('aria-expanded',String(config))
 $('widgetSettings').classList.toggle('on',i===1)
 $('alertSettings').classList.toggle('on',i===2)
 window.scrollTo(0,0)
 ;['day','read','widgets','alerts','card'].forEach((id,j)=>$(id).hidden=![ [0],[0],[1],[2],[0,1] ][j].includes(i))
 $('ref').hidden=i===1; $('card').style.display=i>=2?'none':'block';$('group').hidden=i!==3;if(i===3)displayGroup()
}
buttons.forEach((b,i)=>b.onclick=()=>page([0,3][i]))
let previous=0
$('gear').onclick=()=>{
 if(!$('settings').hidden)return page(previous)
 previous=$('group').hidden?0:3
 page(1)
}
$('widgetSettings').onclick=()=>page(1)
$('alertSettings').onclick=()=>page(2)
function render(){
 let mode=$('mode').value
 $('stamp').textContent=$('show').checked?new Date(d+'T12:00').toLocaleDateString('it',{weekday:'long',day:'numeric',month:'long'}):''
 $('card').className=$('theme').value
 $('card').style.setProperty('--size',$('big').checked?'31px':'24px')
 $('quote').textContent=mode==='ref'?data.ref||'Vangelo del giorno':data[mode]||data.ref||'Vangelo del giorno'
 $('picker').hidden=$('theme').value!=='photo'
 background()
 $('ref').textContent=mode==='ref'?'Vatican News':data.at||data.ref||'Vangelo del giorno'
}
for(let id of ['theme','mode','show','big','time']){
 const el=$(id),key=el.type==='checkbox'?'checked':'value'
 if(L[id])el[key]=JSON.parse(L[id])
 el.onchange=()=>{L[id]=JSON.stringify(el[key]);render();if(A)A.style($('theme').value,$('mode').value,$('show').checked,$('big').checked)}
}
$('pin').hidden=!A
$('pin').onclick=()=>A.pin()
$('hint').textContent=A?'Le modifiche valgono per tutti i widget. Puoi ridimensionarli sulla Home.':'Personalizza la scheda dentro Aurora. Su iPhone aggiungi Aurora alla Home dal menu Condividi di Safari.'
function tomorrow(){
 let t=new Date();t.setDate(t.getDate()+1);return t.toLocaleDateString('sv-SE')
}
function saved(day){try{return JSON.parse(L['daily18'+day]||'{}')}catch{return {}}}
function stock(){
 $('stock').textContent=[now(),tomorrow()].map((day,i)=>{
 const x=saved(day)
 return (i?'Domani':'Oggi')+' — '+(x.body?(x.pope?'Vangelo e commento offline':'Vangelo offline'):x.pope?'Commento offline':'da scaricare')
 }).join(' / ')
}
function receive(day,x){
 let prev=saved(day)
 if(x?.verses?.length){
 let all=x.verses
 let parts=all.flatMap(v=>v.text.split(/(?<=[.!?;:,])\s+/).map(text=>({text,at:v.at})))
 let rank=v=>v.text.length+(/pace|amore|gioia|salvezza|luce|misericordia|fede|speranza|beati|verità/i.test(v.text)?200:0)
 let pick=n=>parts.filter(v=>v.text.length>=15&&v.text.length<=n).sort((a,b)=>rank(b)-rank(a))[0]||{text:all[0].text.slice(0,n).replace(/\s+\S*$/,'')+'…',at:all[0].at}
 let q=pick(80),v=all.find(v=>v.at===q.at)
 x={...x,body:all.map(v=>v.text).join(' '),short:q.text,long:v.text.length<=165?v.text:q.text,at:q.at}
 }
 const item={...prev,...x}
 if(prev.manual){item.pope=prev.pope;item.manual=true}
 if([now(),tomorrow()].includes(day)&&(item.body||item.pope)){
 try{L['daily18'+day]=JSON.stringify(item)}catch{}
 }
 stock()
 if(day!==d)return
 data=item
 $('msg').textContent=item.body?'':x?'Testo non disponibile. Riprova con Oggi.':'In attesa della lettura.'
 $('full').hidden=!item.body
 $('edition').textContent=(A?'Vatican News':'Riveduta 1927 · eBible.org')+' — '+(item.ref||'')
 $('passage').textContent=item.body||''
 $('popeText').textContent=item.pope||'Commento non ancora salvato per questa data.'
 $('origin').textContent=item.manual?'Copia personale inserita da te':'Vatican News'
 $('manual').hidden=!!item.pope||![now(),tomorrow()].includes(day)
 $('meditate').hidden=!item.body
 $('thought').textContent=phrases[item.topic>=0?item.topic:5]
 render()
}
$('keep').onclick=()=>{let pope=$('pasteComment').value.trim();if(pope){receive(d,{pope,manual:true});$('pasteComment').value=''}}
function requestDay(day){
 if(A)return A.read(day)
 const old=saved(day)
 if(!old.body)fetch('/day/'+day).then(r=>r.json()).then(x=>receive(day,x)).catch(()=>receive(day,{}))
 if(!old.pope&&[now(),tomorrow()].includes(day)){
 fetch('https://www.vaticannews.va/it/vangelo-del-giorno-e-parola-del-giorno/'+day.replaceAll('-','/')+'.html',{credentials:'omit',referrerPolicy:'no-referrer'}).then(r=>r.text()).then(html=>{
 const plain=html.replace(/<(script|style|footer|nav)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ')
 const pope=plain.split(/Le parole (?:dei Papi|del Papa|del Santo Padre)/i)[1]?.split(/©|&copy;|La riproduzione in formato/i)[0].trim()
 if(pope?.length>35&&pope.length<18000){let t=document.createElement('textarea');t.innerHTML=pope;receive(day,{pope:t.value})}
 }).catch(()=>{})
 }
}
function refreshDays(){
 const days=new Set([now(),tomorrow(),d])
 for(const k of Object.keys(L))if(k.startsWith('daily18')&&![now(),tomorrow()].includes(k.slice(7)))L.removeItem(k)
 for(const day of days)if(day)requestDay(day)
}
window.addEventListener('online',refreshDays)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDays()})
setInterval(()=>{if(!document.hidden&&last!==now()){if(d===last)load(now());else refreshDays();last=now()}},60000)
async function load(day){
 if(!day)return
 d=day;$('date').value=d;$('note').value=L['note'+d]||''
 const url='https://www.vaticannews.va/it/vangelo-del-giorno-e-parola-del-giorno/'+d.split('-').join('/')+'.html'
 $('source').href=url+'#:~:text=Dal%20Vangelo%20secondo'
 $('commentary').href=url+'#:~:text=Le%20Parole%20dei%20Papi'
 for(const id of ['source','commentary'])$(id).onclick=e=>{
 if(A&&typeof A.reader==='function'){e.preventDefault();A.reader(d,id==='commentary')}
 }
 $('pasteComment').value=''
 receive(day,null)
 if(day===now())refreshDays();else requestDay(day)
}
$('note').oninput=()=>{L['note'+d]=$('note').value;L['savednote'+d]=Date.now()}
$('date').onchange=e=>load(e.target.value)
$('prev').onclick=()=>{$('date').stepDown();load($('date').value)}
$('next').onclick=()=>{$('date').stepUp();load($('date').value)}
$('today').onclick=()=>{page(0);load(now())}
$('card').onclick=()=>{page(0);$('gospel').scrollIntoView({block:'center'})}
function statusText(t){$('result').textContent=t;L.active=t}
$('result').textContent=L.active||'Avvisi disattivati'
async function toggle(on){
 let time=$('time').value
 if(on&&!time)return
 if(A)return A.alarm(on?time:'')
 try{
 if(!window.PushManager||!navigator.serviceWorker)throw Error()
 if(on&&await Notification.requestPermission()!=='granted')throw Error()
 let pm=(await navigator.serviceWorker.ready).pushManager,s=await pm.getSubscription()
 if(on&&!s)s=await pm.subscribe({userVisibleOnly:true,applicationServerKey:await (await fetch('/key')).text()})
 if(s){
 let r=await fetch('/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({s,time:on?time:'',zone:Intl.DateTimeFormat().resolvedOptions().timeZone})})
 if(!r.ok)throw Error()
 
 }
 statusText(on?'Attivi alle '+time:'Avvisi disattivati')
 }catch{$('result').textContent='Modifica non riuscita. Verifica installazione sulla Home, permessi e connessione al server.'}
}
$('enable').onclick=()=>toggle(true);$('disable').onclick=()=>toggle(false)
if(!A&&navigator.serviceWorker)navigator.serviceWorker.register('/sw.js')
let last=now()
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&last!==now()){if(d===last)load(now());last=now()}})
if(A){$('test').hidden=false;$('test').onclick=()=>{A.test();$('result').textContent='Prova richiesta. Controlla che le notifiche siano abilitate.'}}
