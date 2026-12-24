const group=$('group'), invite=$('invite'),checkin=$('personal')
let rooms=JSON.parse(L.rooms||'[]'), active=rooms[0]||'',busy=false,lastRoom='',editing=false
function menu(){
 $('rooms').replaceChildren()
 for(let c of rooms)$('rooms').add(new Option(c,c))
 $('rooms').value=active;$('rooms').hidden=rooms.length<2
 if(!active){$('feed').replaceChildren();$('access').textContent='';$('reflection').value='';$('identity').textContent='';editing=false;lastRoom=''}$('enter').hidden=!!active;$('inside').hidden=!active;$('back').hidden=!rooms.length
 $('gdate').textContent=new Date(d+'T12:00').toLocaleDateString('it',{dateStyle:'long'})
 if(A)A.member(rooms.length>0)
}
function displayGroup(){
 menu();if(active)sendGroup('list')
}
function answer(x){
 busy=false;$('feedback').textContent=x.error||''
 if(x.error)return
 if(x.left){$('shareOK').checked=false;$('feed').replaceChildren();$('reflection').value='';$('access').textContent='';$('identity').textContent='';rooms=rooms.filter(c=>c!==x.code);L.rooms=JSON.stringify(rooms);active=rooms[0]||'';lastRoom='';displayGroup();return}
 active=x.code;rooms=[active,...rooms.filter(c=>c!==active)]
 L.rooms=JSON.stringify(rooms);menu()
 $('identity').textContent=x.name+' / '+x.total+(x.total===1?' partecipante':' partecipanti')
 $('access').textContent=active
 let key=active+d
 if(key!==lastRoom||!editing){$('reflection').value=x.posts.find(p=>p.mine)?.text||'';editing=false}
 lastRoom=key
 $('feed').replaceChildren()
 if(!x.posts.length)$('feed').textContent='Ancora nessun pensiero per questa giornata.'
 for(let p of x.posts){
 let a=document.createElement('article')
 function add(tag,t,f){let el=document.createElement(tag);el.textContent=t;if(f)el.onclick=f;a.append(el);return el}
 add('strong',p.name+(p.mine?' (tu)':''));add('p',p.text)
 for(let e of ['🙏','❤️','🕊️']){
 let n=p.votes.filter(v=>v===e).length
 if(!p.mine)add('button',e+' '+n,()=>sendGroup('react',{id:p.id,emoji:e})).className=p.selected===e?'on':''
 else if(n)add('span',e+' '+n+' ')
 }
 if(p.mine){add('button','Modifica',()=>$('reflection').focus());add('button','Elimina',()=>ask('Eliminare il tuo pensiero?',()=>sendGroup('delete')))}
 $('feed').append(a)
 }
 $('publish').textContent=x.posts.some(p=>p.mine)?'Salva modifiche':'Condividi con il gruppo'
}
function ask(t,f){$('confirmText').textContent=t;$('confirmBox').hidden=false;$('yes').onclick=()=>{$('confirmBox').hidden=true;f()}}
$('no').onclick=()=>$('confirmBox').hidden=true
async function sendGroup(op,extra={}){
 if(busy)return
 if(['join','create'].includes(op)&&!$('shareOK').checked){$('feedback').textContent='Conferma la condivisione per entrare.';return}
 busy=true;$('feedback').textContent='Sincronizzazione…'
 if(!L.identity)L.identity=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
 if(op==='save')editing=false;let body=JSON.stringify({op,date:d,code:active,token:L.identity,...extra})
 if(A)return A.group(body)
 try{answer(await (await fetch('/group',{method:'POST',headers:{'Content-Type':'application/json'},body})).json())}catch{answer({error:'Connessione non disponibile'})}
}
for(let op of ['join','create'])$(op).onclick=()=>sendGroup(op,{first:$('first').value,last:$('last').value,code:$('joinCode').value.toUpperCase().replace(/\s/g,'')})
$('rooms').onchange=()=>{if(busy){menu();return}active=$('rooms').value;$('feed').replaceChildren();$('reflection').value='';$('access').textContent=active;$('identity').textContent='';displayGroup()}
$('another').onclick=()=>{if(!busy){active='';menu()}}
$('back').onclick=()=>{if(!busy){active=rooms[0];displayGroup()}}
$('refresh').onclick=displayGroup
$('reflection').oninput=()=>editing=true
$('publish').onclick=()=>{if(!busy){editing=false;sendGroup('save',{text:$('reflection').value})}}
$('leave').onclick=()=>ask('Uscire e cancellare tutti i tuoi pensieri e reazioni da questo gruppo?',()=>sendGroup('leave'))
$('copy').onclick=()=>{if(A)A.copyCode(active);else navigator.clipboard.writeText(active);$('feedback').textContent='Codice copiato'}
setInterval(()=>{if(!document.hidden&&!group.hidden&&active&&!busy&&!editing&&$('confirmBox').hidden)sendGroup('list')},45000)
function privacy(){checkin.checked=L.adaptive==='1';$('consent').hidden=false}
function choose(v){L.adaptive=v?'1':'0';$('consent').hidden=true;if(A)A.consent(v);$('choice').textContent=v?'Inviti personali attivi':'Solo dati necessari'}
$('accept').onclick=()=>choose(true);$('reject').onclick=()=>choose(false)
$('custom').onclick=()=>{$('customBox').hidden=false}
$('saveChoice').onclick=()=>choose(checkin.checked)
$('privacy').onclick=privacy
if(!L.adaptive)privacy()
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
