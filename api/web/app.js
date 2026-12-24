const $=id=>document.getElementById(id), A=window.Android, L=localStorage
const now=()=>new Date().toLocaleDateString('sv-SE')
let d,data={},buttons=document.querySelectorAll('nav button')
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
 $('quote').textContent=data[mode]||data.ref||'Vangelo del giorno'
 $('ref').textContent=mode==='ref'?'Vatican News':data.ref||''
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
 data=x||JSON.parse(L[d]||'{}')
 if(x)L[d]=JSON.stringify(x)
 $('body').textContent=data.body||'Apri Vatican News per leggere il testo.'
 $('pope').textContent=data.pope||'Consulta il commento su Vatican News.'
 $('msg').textContent=x?'Vatican News · Tocca la frase per leggere':data.body?'Copia salvata':'Lettura non disponibile. Riprova con Oggi o apri la fonte.'
 render()
}
async function load(day){
 if(!day)return
 d=day;$('date').value=d;$('note').value=L['note'+d]||''
 $('source').href='https://www.vaticannews.va/it/vangelo-del-giorno-e-parola-del-giorno/'+d.split('-').join('/')+'.html'
 receive(day,null);$('msg').textContent='Aggiornamento…'
 if(A)return A.read(day)
 try{let r=await fetch('/day/'+d);receive(day,r.ok?await r.json():null)}catch{receive(day,null)}
}
$('note').oninput=()=>L['note'+d]=$('note').value
$('date').onchange=e=>load(e.target.value)
$('prev').onclick=()=>{$('date').stepDown();load($('date').value)}
$('next').onclick=()=>{$('date').stepUp();load($('date').value)}
$('today').onclick=()=>{page(0);load(now())}
$('card').onclick=()=>{page(0);$('gospel').open=true;$('gospel').scrollIntoView()}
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
 if(!on)await s.unsubscribe()
 }
 statusText(on?'Attivi alle '+time:'Avvisi disattivati')
 }catch{$('result').textContent='Modifica non riuscita. Verifica installazione sulla Home, permessi e connessione al server.'}
}
$('enable').onclick=()=>toggle(true);$('disable').onclick=()=>toggle(false)
if(!A&&navigator.serviceWorker)navigator.serviceWorker.register('/sw.js')
let last=now()
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&last!==now()){if(d===last)load(now());last=now()}})
load(now())

if(A){$('test').hidden=false;$('test').onclick=()=>{A.test();$('result').textContent='Prova richiesta. Controlla che le notifiche siano abilitate.'}}
