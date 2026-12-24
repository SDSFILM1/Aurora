const group=$('group'),checkin=$('personal')
let rooms=JSON.parse(L.rooms||'[]'),meta=JSON.parse(L.roomMeta||'{}'),active='',edit='',joining='join',stamp='',seq=0,waiting=new Map(),pending=false
function answer(x){let f=waiting.get(x.request);if(f){waiting.delete(x.request);f(x)}}
function feedback(t){$('feedback').textContent=t}
function ask(t,f){$('confirmText').textContent=t;$('confirmBox').hidden=false;$('yes').onclick=()=>{$('confirmBox').hidden=true;f()}}
$('no').onclick=()=>$('confirmBox').hidden=true
function show(id){for(let k of ['auth','inbox','enter','inside','blocked'])$(k).hidden=k!==id;feedback('')}
function add(parent,tag,t,f){let el=document.createElement(tag);el.textContent=t;if(f)el.onclick=f;parent.append(el);return el}
async function rpc(op,extra={}){
 const signing=op==='login'||op==='signup'
 if(!signing&&!L.chatSession)throw Error('Accedi prima di aprire le chat.')
 if(signing&&!L.identity)L.identity=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
 const session=L.chatSession
 let request=++seq,body=JSON.stringify({op,v:2,request,date:stamp||d,code:active,token:signing?L.identity:session,...extra})
 try{
 let r=A?await new Promise(ok=>{waiting.set(request,ok);A.group(body);setTimeout(()=>answer({request,error:'Connessione lenta, riprova.'}),95000)}):await (await fetch('/group',{method:'POST',headers:{'Content-Type':'application/json'},body})).json()
 if(!signing&&session!==L.chatSession)throw Error('Sessione cambiata.')
 if(r.expired)clearSession()
 if(r.error)throw Error(r.error);return r
 }catch(e){throw Error(e.message||'Riprova tra un minuto.')}
}
function persist(){
 L.rooms=JSON.stringify(rooms);L.roomMeta=JSON.stringify(meta)
 if(A){A.member(rooms.length>0);A.watch(JSON.stringify({token:L.chatSession||'',codes:rooms.filter(c=>meta[c]?.notify)}))}
}
function remember(r){
 meta[r.code]={name:r.name,description:r.description,notify:r.notify,total:r.total,restricted:r.restricted}
 if(!rooms.includes(r.code))rooms.unshift(r.code)
 persist()
}
function drawList(){

 let e=$('roomList');e.replaceChildren()
 if(!rooms.length)add(e,'p','Tocca + per creare un gruppo o entrare con il codice che hai ricevuto.')
 for(let c of rooms){
 const m=meta[c]||{},name=m.name||'Gruppo '+c.slice(-4)
 let b=add(e,'button','',()=>openRoom(c));b.className='room'
 add(b,'span',name.slice(0,1).toUpperCase()).className='avatar'
 let s=add(b,'span','');add(s,'b',name);add(s,'em',m.restricted?'Accesso sospeso':(m.total?m.total+' membri • ':'')+(m.description||'Apri chat'))
 }
}
async function displayGroup(){
 active='';stamp=d;show('auth')
 if(!L.chatSession){$('authPanel').hidden=false;return}
 $('authPanel').hidden=true
 feedback('Apertura gruppi…')
 try{
 const x=await rpc('profile')
 rooms=x.codes;persist()
 $('myAccount').textContent=x.first+' '+x.last
 }catch(e){feedback(e.message);$('authPanel').hidden=false;return}
 show('inbox');drawList();$('reflection').value='';edit=''
 for(let c of [...rooms]){if(active||group.hidden||$('inbox').hidden)break
 try{let x=await rpc('summary',{code:c});if(rooms.includes(c)&&!active){remember(x);drawList()}}catch{feedback('Alcuni gruppi non sono aggiornati. Tocca il gruppo per riprovare.')}}
}
function entry(type){
 joining=type;show('enter');$('joinFields').hidden=type==='accept';$('decline').hidden=type!=='accept'
 $('enterTitle').textContent=type==='accept'?meta[active].name:'Nuova chat'
 $('tabJoin').className=type==='join'?'on':'';$('tabCreate').className=type==='create'?'on':''
 $('joinCode').hidden=type!=='join';$('createFields').hidden=type!=='create'
 $('submitGroup').textContent=type==='join'?'Entra con codice':type==='create'?'Crea il gruppo':'Accetta e continua'
 $('shareOK').checked=$('agree').checked=false
}
$('plus').onclick=()=>entry('join');$('tabJoin').onclick=()=>entry('join');$('tabCreate').onclick=()=>entry('create')
$('submitGroup').onclick=()=>{
 if(!$('agree').checked||!$('shareOK').checked)return feedback('Leggi e conferma entrambe le scelte prima di entrare.')
 const v={pact:true}
 if(joining!=='accept')Object.assign(v,{title:$('groupName').value,description:$('description').value,code:$('joinCode').value.toUpperCase().replace(/\s/g,'')})
 perform(joining,v)
}
function reset(){edit='';$('reflection').value='';$('cancelEdit').hidden=true;$('send').textContent='↑'}
function openRoom(c){
 if(pending)return
 active=c;stamp=d;$('info').open=false;$('renameBox').open=false;reset()
 $('feed').replaceChildren();$('roomName').textContent=meta[c]?.name||'Gruppo'
 perform('list')
}
function renderChat(r){
 let initial=$('inside').hidden
 show('inside');$('chatDate').value=stamp
 $('roomName').textContent=r.name;$('memberCount').textContent=r.total+(r.total===1?' membro':' membri')+' / '+r.me
 $('members').textContent=r.members.join(', ');$('about').textContent=r.description||'Nessuna descrizione'
 $('access').textContent=active;$('notify').checked=r.notify;$('renameBox').hidden=!r.owner
 if(!$('renameBox').open){$('newName').value=r.name;$('newDesc').value=r.description}
 $('notifyHelp').textContent=A?'Android controlla periodicamente i nuovi messaggi. Gli avvisi possono arrivare in ritardo.':'Su iPhone apri Aurora dalla Home e consenti le notifiche.'
 let feed=$('feed'),bottom=initial||feed.scrollHeight-feed.scrollTop-feed.clientHeight<60
 feed.replaceChildren()
 if(!r.posts.length)add(feed,'p','Nessun messaggio per questa data. Scrivi tu il primo.')
 for(let p of r.posts){
 let a=add(feed,'article','');a.className=p.system?'event':p.mine?'mine':''
 if(!p.system)add(a,'strong',p.mine?'Tu':p.name)
 add(a,'p',p.text)
 add(a,'div',new Date(p.at).toLocaleString('it',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+(p.edited?' / modificato':'')).className='muted'
 if(p.system)continue
 for(let e of ['🙏','❤️','🕊️']){
 let n=p.votes.filter(v=>v===e).length
 if(!p.mine)add(a,'button',e+(n?' '+n:''),()=>perform('react',{id:p.id,emoji:e})).className=p.selected===e?'on':''
 else if(n)add(a,'span',e+' '+n+' ')
 }
 if(p.mine){
 add(a,'button','Modifica',()=>{edit=p.id;$('reflection').value=p.text;$('cancelEdit').hidden=false;$('send').textContent='✓';$('reflection').focus()})
 add(a,'button','Elimina',()=>ask('Eliminare il messaggio? Una copia già segnalata resta solo per la moderazione fino alla scadenza.',()=>perform('delete',{id:p.id})))
 }
 }
 if(bottom)feed.scrollTop=feed.scrollHeight
}
async function perform(op,v={},silent=false){
 if(pending)return
 pending=true;let old=active,day=stamp
 if(!silent)feedback('Connessione…')
 $('send').disabled=true;$('chatDate').disabled=true
 try{
 let r=await rpc(op,v)
 if(r.left){rooms=rooms.filter(c=>c!==old);delete meta[old];persist();displayGroup();return}
 remember(r)
 if(active!==old||day!==stamp)return
 active=r.code
 if(r.restricted){show('blocked');return}
 if(r.needsPact){entry('accept');return}
 if(op==='save'||(op==='delete'&&edit===v.id))reset()
 if(op==='rename')$('renameBox').open=false
 renderChat(r)
 if(op==='create')$('info').open=true
 if(op==='save')$('feed').scrollTop=$('feed').scrollHeight
 }catch(e){feedback(e.message);$('notify').checked=!!meta[active]?.notify}
 finally{pending=false;$('send').disabled=false;$('chatDate').disabled=false}
}
$('roomHead').onclick=()=>$('info').open=!$('info').open
$('chatDate').onchange=()=>{if(!$('chatDate').value)return;stamp=$('chatDate').value;reset();$('feed').replaceChildren();perform('list')}
$('rename').onclick=()=>perform('rename',{title:$('newName').value,description:$('newDesc').value})
$('refresh').onclick=()=>perform('list')
$('send').onclick=()=>perform('save',{id:edit,text:$('reflection').value})
$('cancelEdit').onclick=reset
$('report').onclick=()=>ask('Inviare all’amministratore tutti i messaggi di questo gruppo per il Vangelo del '+new Date(stamp+'T12:00').toLocaleDateString('it')+'? In chat apparirà “Qualcuno ha premuto Segnala”.',()=>perform('report'))
$('copy').onclick=async()=>{try{if(A)A.copyCode(active);else await navigator.clipboard.writeText(active);feedback('Codice copiato')}catch{feedback('Seleziona il codice e copialo manualmente.')}}
for(let i of ['back','allRooms','returnList'])$(i).onclick=()=>displayGroup()
for(let i of ['leave','decline','forget'])$(i).onclick=()=>ask('Uscire dal gruppo ed eliminare i tuoi messaggi e le reazioni? Un blocco attivo resta valido.',()=>perform('leave'))
$('notify').onchange=async()=>{
 let on=$('notify').checked,sub=null,c=active
 try{
 if(on&&A)A.allowChat()
 if(on&&!A){
 if(!window.PushManager||await Notification.requestPermission()!=='granted')throw Error()
 let pm=(await navigator.serviceWorker.ready).pushManager
 sub=await pm.getSubscription()||await pm.subscribe({userVisibleOnly:true,applicationServerKey:await (await fetch('/key')).text()})
 }
 if(active===c)await perform('notify',{on,sub})
 }catch{$('notify').checked=false;feedback('Controlla i permessi di notifica e avvia Aurora dalla Home.')}
}
setInterval(()=>{if(!document.hidden&&!group.hidden&&active&&!$('inside').hidden&&!$('info').open&&$('confirmBox').hidden&&!pending)perform('list',{},true)},30000)
function privacy(){checkin.checked=L.adaptive==='1';$('consent').hidden=false}
function choose(v){L.consent14='yes';L.adaptive=v?'1':'0';$('consent').hidden=true;if(A)A.consent(v);$('choice').textContent=v?'Inviti personali attivi':'Solo dati necessari'}
$('accept').onclick=()=>choose(true);$('reject').onclick=()=>choose(false)
$('custom').onclick=()=>{$('customBox').hidden=false}
$('saveChoice').onclick=()=>choose(checkin.checked)
$('privacy').onclick=privacy
if(!L.consent14)privacy()
$('choice').textContent=L.adaptive==='1'?'Inviti personali attivi':'Solo dati necessari'
function versionInfo(msg,v){$('progress').textContent=msg;$('install').hidden=!v;$('check').disabled=false}
$('check').onclick=()=>{$('check').disabled=true;versionInfo('Controllo su GitHub…',false);A.update(false)}
$('install').onclick=()=>{versionInfo('Scaricamento e verifica…',false);A.update(true)}
$('updates').hidden=!A
if(!A){$('reject').textContent='Continua';$('accept').hidden=true;$('custom').hidden=true;$('webnote').textContent='Sul web usiamo solo dati tecnici e preferenze locali. Gli inviti adattivi sono disponibili su Android.'}

function announceUpdate(version){
 $('newVersion').textContent='È disponibile Aurora '+version+'. Vuoi installarla adesso?'
 $('upgrade').hidden=false
}
$('later').onclick=()=>$('upgrade').hidden=true
$('upgradeNow').onclick=()=>{
 $('upgrade').hidden=true
 page(2)
 $('install').click()
 $('updates').scrollIntoView()
}
if(A){
 A.checkLaunch()
 document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&$('upgrade').hidden&&$('install').hidden)A.checkLaunch()
 })
}


let authMode='login'
function clearSession(){
 L.removeItem('chatSession');L.removeItem('identity')
 rooms=[];meta={};active='';edit=''
 $('confirmBox').hidden=true;$('roomList').replaceChildren();$('feed').replaceChildren()
 for(const k of ['reflection','members','roomName','about','access','myAccount','newName','newDesc','joinCode','groupName','description','authFirst','authLast','oldPin','nextPin','againPin','loginPin','loginAgain']){
 const el=$(k);if(el){if('value' in el)el.value='';else el.textContent=''}
 }
 $('accountBox').open=false;$('accountStatus').textContent=''
 $('acceptPolicy').checked=$('acceptTerms').checked=false
 persist();show('auth');$('authPanel').hidden=false;authForm('login')
}
function authForm(mode){
 authMode=mode
 $('tabLogin').setAttribute('aria-pressed',mode==='login')
 $('tabSignup').setAttribute('aria-pressed',mode==='signup')
 $('confirmPinRow').hidden=mode==='login';$('newPinRow').hidden=true
 $('loginPin').value=$('loginAgain').value=$('initialNew').value=$('initialAgain').value=''
 $('authGo').textContent=mode==='login'?'Accedi':'Iscriviti'
 $('authHint').textContent=mode==='login'?'Hai già un PIN? Usalo per ritrovare i gruppi. Se non lo avevi, iscriviti sul telefono originale.':'Scegli un PIN personale di sei cifre. Se partecipavi già ai gruppi, usa lo stesso telefono e gli stessi dati.'
 feedback('')
}
$('tabLogin').onclick=()=>authForm('login')
$('tabSignup').onclick=()=>authForm('signup')
$('authGo').onclick=async()=>{
 const b={first:$('authFirst').value.trim(),last:$('authLast').value.trim(),pin:$('loginPin').value,codes:L.chatSession?[]:rooms,consent:$('acceptPolicy').checked&&$('acceptTerms').checked}
 if(!b.first||!b.last||!/^\d{6}$/.test(b.pin))return feedback('Inserisci nome, cognome e un PIN di sei cifre.')
 if(authMode==='signup'&&b.pin!==$('loginAgain').value)return feedback('I PIN non coincidono.')
 if(!b.consent)return feedback('Leggi e conferma privacy e condizioni per usare le chat.')
 if(!$('newPinRow').hidden){
 b.nextPin=$('initialNew').value
 if(!/^\d{6}$/.test(b.nextPin)||b.nextPin!==$('initialAgain').value)return feedback('Verifica il nuovo PIN.')
 }
 $('authGo').disabled=true;feedback('Verifica in corso…')
 try{
 const x=await rpc(authMode,b)
 if(x.changeRequired){$('newPinRow').hidden=false;$('initialNew').focus();feedback('Prima di continuare scegli un PIN personale.');return}
 if(!/^[a-f0-9]{64}$/.test(x.session)||!Array.isArray(x.codes))throw Error('Aggiorna Aurora e riprova.')
 L.chatSession=x.session;L.removeItem('identity');rooms=x.codes;meta={};persist();authForm('login');displayGroup()
 }catch(e){feedback(e.message)}finally{$('authGo').disabled=false}
}
$('signOut').onclick=async()=>{
 try{await rpc('logout');clearSession()}catch(e){feedback(e.message)}
}
async function accountAction(op){
 const pin=$('oldPin').value,nextPin=$('nextPin').value
 if(!/^\d{6}$/.test(pin))return $('accountStatus').textContent='Inserisci il PIN attuale.'
 if(op==='changePin'&&(nextPin!==$('againPin').value||nextPin===pin))return $('accountStatus').textContent='Controlla il nuovo PIN e la conferma.'
 try{
 await rpc(op,{pin,nextPin})
 if(op==='erase'){clearSession();feedback('Account eliminato.');return}
 $('accountStatus').textContent='PIN aggiornato. Gli altri dispositivi dovranno accedere di nuovo.'
 }catch(e){$('accountStatus').textContent=e.message}
 finally{$('oldPin').value=$('nextPin').value=$('againPin').value=''}
}
$('savePin').onclick=()=>accountAction('changePin')
$('eraseProfile').onclick=()=>ask('Eliminare definitivamente il tuo account Aurora? Le note locali resteranno sul telefono.',()=>accountAction('erase'))
$('manageProfile').onclick=async()=>{page(3);if(L.chatSession){$('accountBox').open=true;$('accountBox').scrollIntoView()}}
authForm('login')
if(location.hash==='#gruppi')page(3)
