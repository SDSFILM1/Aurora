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
 $('quote').textContent=mode==='ref'?data.ref||'Vangelo del giorno':phrases[data.topic>=0?data.topic:tile(d,-1)]+(mode==='long'?' Prenditi un momento per scriverlo.':'')
 $('picker').hidden=$('theme').value!=='photo'
 background()
 $('ref').textContent=mode==='ref'?'Vatican News':data.ref||'Spunto di Aurora'
}
for(let id of ['theme','mode','show','big','time']){
 const el=$(id),key=el.type==='checkbox'?'checked':'value'
 if(L[id])el[key]=JSON.parse(L[id])
 el.onchange=()=>{L[id]=JSON.stringify(el[key]);render();if(A)A.style($('theme').value,$('mode').value,$('show').checked,$('big').checked)}
}
$('pin').hidden=!A
$('pin').onclick=()=>A.pin()
$('hint').textContent=A?'Le modifiche valgono per tutti i widget. Puoi ridimensionarli sulla Home.':'Personalizza la scheda dentro Aurora. Su iPhone aggiungi Aurora alla Home dal menu Condividi di Safari.'
function receive(day,x){
 if(day!==d)return
 data=x||JSON.parse(L['reading14'+day]||'{}')
 if(x)L['reading14'+day]=JSON.stringify({ref:x.ref,topic:x.topic})
 $('msg').textContent='Spunto di Aurora per la riflessione. '+(x?'':'Riferimento in aggiornamento. ')
 render()
}
async function load(day){
 if(!day)return
 d=day;$('date').value=d;$('note').value=L['note'+d]||''
 const url='https://www.vaticannews.va/it/vangelo-del-giorno-e-parola-del-giorno/'+d.split('-').join('/')+'.html'
 $('source').href=url+'#:~:text=Dal%20Vangelo%20secondo'
 $('commentary').href=url+'#:~:text=Le%20Parole%20dei%20Papi'
 for(const id of ['source','commentary'])$(id).onclick=e=>{
 if(A&&typeof A.reader==='function'){e.preventDefault();A.reader(d,id==='commentary')}
 }
 receive(day,null);$('msg').textContent='Aggiornamento…'
 if(A)return A.read(day)
 try{let r=await fetch('/day/'+d);receive(day,r.ok?await r.json():null)}catch{receive(day,null)}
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
