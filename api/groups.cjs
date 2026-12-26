'use strict'
const {Pool}=require('pg'),crypto=require('node:crypto'),push=require('web-push')
const db=new Pool({connectionString:process.env.DATABASE_URL,max:4,connectionTimeoutMillis:10000})
db.on('error',()=>{})
const key=Buffer.from(process.env.GROUP_KEY||'','hex')
const random=(n=6)=>crypto.randomBytes(n).toString('hex').toUpperCase()
const hash=x=>crypto.createHash('sha256').update(x).digest('hex')
const now=()=>Date.now(),ttl=14*86400000
function seal(g,k){
 const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv)
 c.setAAD(Buffer.from(k))
 return {box:Buffer.concat([iv,c.update(JSON.stringify(g),'utf8'),c.final(),c.getAuthTag()]).toString('base64')}
}
function open(obj,k){
 if(!obj.box){
 obj.name='Gruppo '+k.slice(0,5);obj.description='';obj.owner=obj.members[0]?.id;obj.reports=[]
 for(let p of obj.posts){p.votes=p.votes||{};p.at=Math.min(now(),Date.parse(p.date+'T12:00:00Z')||now())}
 return obj
 }
 let b=Buffer.from(obj.box,'base64'),d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12))
 d.setAAD(Buffer.from(k));d.setAuthTag(b.subarray(-16))
 return JSON.parse(Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString('utf8'))
}
function prune(g){
 const fresh=p=>p.at>now()-ttl
 g.posts=g.posts.filter(fresh);g.reports=g.reports.filter(fresh)
 for(let r of g.reports)r.messages=r.messages.filter(fresh)
}
const recent=new Map()
function keep(k,revision,data){
 if(recent.size>=64)recent.delete(recent.keys().next().value)
 if(data.box.length<500000)recent.set(k,{revision,data,at:now()})
}
setInterval(()=>{for(let [k,item] of recent)if(item.at<now()-600000)recent.delete(k)},60000).unref()
async function write(c,k,g){
 if(!g.members.length)return c.query('DELETE FROM circles WHERE k=$1',[k])
 const expiry=[...g.posts,...g.reports].reduce((t,p)=>Math.min(t,p.at+ttl),Infinity)
 const data=seal(g,k)
 const result=await c.query('UPDATE circles SET data=$2,expires=$3,changed=$4 WHERE k=$1 RETURNING xmin::text AS rev',[k,data,isFinite(expiry)?new Date(expiry):null,g.changed||0])
 if(result.rows[0])keep(k,result.rows[0].rev,data)
}
async function transaction(fn){
 const c=await db.connect()
 try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value}
 catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
}
async function clean(){
 await transaction(async c=>{
 for(const {k,data} of (await c.query("SELECT k,data FROM circles WHERE expires<=now() OR NOT(data ? 'box') FOR UPDATE SKIP LOCKED")).rows){
 let g=open(data,k);prune(g);await write(c,k,g)
 }})
}
async function init(){
 if(key.length!==32||!process.env.ADMIN_HASH)throw Error('Missing configuration')
 await db.query('CREATE TABLE IF NOT EXISTS circles(k text primary key,data jsonb not null)')
 await db.query('ALTER TABLE circles ADD COLUMN IF NOT EXISTS expires timestamptz, ADD COLUMN IF NOT EXISTS changed bigint DEFAULT 0')
 await db.query('CREATE INDEX IF NOT EXISTS circles_expiry ON circles(expires)')
 await db.query('CREATE TABLE IF NOT EXISTS aurora_recovery(uid text primary key, label text not null, lookup text unique not null, payload jsonb not null, failures int default 0, since timestamptz default now())')
 await db.query('CREATE INDEX IF NOT EXISTS recovery_label ON aurora_recovery(label)')
 await db.query('CREATE TABLE IF NOT EXISTS aurora_sessions(id text primary key,uid text REFERENCES aurora_recovery(uid) ON DELETE CASCADE, expires timestamptz NOT NULL)')
 await db.query('DELETE FROM aurora_sessions WHERE expires<=now()')
 await db.query('CREATE TABLE IF NOT EXISTS aurora_legacy_links(k text primary key REFERENCES circles(k) ON DELETE CASCADE,link text UNIQUE NOT NULL, payload jsonb NOT NULL)')
 await db.query('CREATE TABLE IF NOT EXISTS aurora_single_grant(slot int primary key check(slot=1), label text, payload jsonb)')
 await clean()
 setInterval(()=>clean().catch(()=>{}),3600000).unref()
}
const limits=new Map(),sessions=new Map()
setInterval(()=>{limits.clear();for(const [k,t] of sessions)if(t<now())sessions.delete(k)},60000).unref()
function check(v,m='Dati non validi'){if(!v)throw new RangeError(m)}
function str(v,max,required=true){check(typeof v==='string'&&v.length<=max&&(!required||v.trim()),'Verifica i campi obbligatori e la lunghezza.');return v.trim()}
function sub(s){
 const u=new URL(s.endpoint)
 check(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com'].includes(u.hostname))
 return {endpoint:u.href,keys:{auth:str(s.keys.auth,128),p256dh:str(s.keys.p256dh,256)}}
}
const system='Qualcuno ha premuto Segnala'
function change(g,b,user){
 const {op,date,id,emoji}=b
 check(typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date)))
 let me=g.members.find(m=>m.key===user)
 if(!me&&(op==='create'||op==='join')){
 check(b.pact===true,'Accetta il patto per partecipare.')
 let name=str(b.first,45)+' '+str(b.last,45)
 check(!g.members.some(m=>m.name.toLowerCase()===name.toLowerCase()),'Nome già presente. Usa il dispositivo originale o aggiungi un secondo nome.')
 check(g.members.length<60,'Gruppo pieno')
 me={key:user,name,id:random(),pact:now(),notify:false};g.members.push(me)
 if(op==='create')g.owner=me.id
 }
 check(me,'Accesso non disponibile. Controlla il codice.')
 if(me.banned&&op!=='leave')return {restricted:true,name:g.name}
 if(op==='leave'){
 if(!me.banned)g.members=g.members.filter(m=>m!==me)
 else{me.name='Profilo bloccato';delete me.sub;me.notify=false;me.left=true}
 g.posts=g.posts.filter(p=>p.author!==me.id)
 for(const p of g.posts)delete p.votes[me.id]
 for(const r of g.reports){r.messages=r.messages.filter(m=>m.author!==me.id);if(r.by===me.id)r.by=null}
 if(g.owner===me.id)g.owner=g.members.find(m=>!m.banned)?.id
 return {left:true}
 }
 if(!me.pact&&b.pact===true)me.pact=now()
 if(!me.pact)return {needsPact:true,name:g.name}
 if(op==='rename'){check(g.owner===me.id);g.name=str(b.title,60);g.description=str(b.description,300,false)}
 else if(op==='notify'){me.notify=!!b.on;if(me.notify&&b.sub)me.sub=sub(b.sub);else delete me.sub}
 else if(op==='save'){
 let text=str(b.text,1500)
 if(id){const p=g.posts.find(p=>p.id===id&&p.author===me.id&&p.date===date);check(p,'Messaggio non modificabile');p.text=text;p.edited=true}
 else{check(g.posts.length<4000,'Questo gruppo ha raggiunto il limite temporaneo.');g.changed=now();g.posts.push({id:random(),date,author:me.id,at:g.changed,text,votes:{}})}
 }else if(op==='delete'){g.posts=g.posts.filter(p=>!(p.author===me.id&&p.id===id))}
 else if(op==='react'){
 const p=g.posts.find(p=>p.id===id&&p.date===date)
 check(p&&p.author&&p.author!==me.id&&['🙏','❤️','🕊️'].includes(emoji))
 if(p.votes[me.id]===emoji)delete p.votes[me.id];else p.votes[me.id]=emoji
 }else if(op==='report'){
 check(!g.reports.some(r=>r.by===me.id&&now()-r.at<600000),'Hai già segnalato di recente. Attendi 10 minuti.')
 const messages=g.posts.filter(p=>p.date===date&&p.author).map(({id,at,author,text})=>({id,at,author,text}))
 check(messages.length,'Non ci sono messaggi per questa data.')
 check(g.reports.length<120,'Limite temporaneo delle segnalazioni raggiunto.')
 g.reports.push({id:random(),date,by:me.id,at:now(),messages})
 g.posts.push({id:random(),date,at:now(),text:system,votes:{}})
 }else check(['list','join','create','accept','summary'].includes(op))
 const nameOf=id=>g.members.find(m=>m.id===id)?.name||'Aurora'
 const base={name:g.name,description:g.description,notify:!!me.notify,changed:g.changed||0,total:g.members.filter(m=>!m.banned).length}
 if(op==='summary')return base
 return {...base,me:me.name,owner:me.id===g.owner,members:g.members.filter(m=>!m.banned).map(m=>m.name),posts:g.posts.filter(p=>p.date===date).map(p=>({id:p.id,at:p.at,edited:p.edited,system:!p.author,name:nameOf(p.author),mine:p.author===me.id,text:p.text,votes:Object.values(p.votes),selected:p.votes[me.id]}))}
}
async function read(req,res){
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store')
 check(req.method==='POST'&&req.headers['content-type']==='application/json')
 const ip=req.headers['cf-connecting-ip']||req.socket.remoteAddress
 let n=(limits.get(ip)||0)+1;limits.set(ip,n);check(n<=240,'Attendi un minuto')
 let raw='';req.setEncoding('utf8');for await(const s of req){raw+=s;check(raw.length<9000)}
 return JSON.parse(raw)
}
const alias=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
const mac=s=>crypto.createHmac('sha256',key).update('aurora-pin-v1/'+s).digest('hex')
const vault=uid=>'profile:'+uid
async function syncCodes(c,user,code,remove){
 const row=(await c.query('SELECT payload FROM aurora_recovery WHERE uid=$1 FOR UPDATE',[user])).rows[0]
 if(!row)return
 const x=open(row.payload,vault(user))
 x.codes=remove?x.codes.filter(v=>v!==code):[...new Set([...x.codes,code])]

 await c.query('UPDATE aurora_recovery SET payload=$2 WHERE uid=$1',[user,seal(x,vault(user))])
}
async function owned(c,user,list,name){
 check(Array.isArray(list)&&list.length<=200&&list.every(v=>typeof v==='string'&&/^[A-F0-9]{12}$/.test(v)),'Controlla i gruppi sul dispositivo originale.')
 const ids=new Map(list.map(v=>[hash(v),v])),codes=[]
 let matches=false
 const missing=[]
 const rows=ids.size?await c.query('SELECT k,data FROM circles WHERE k=ANY($1::text[])',[[...ids.keys()]]):await c.query('SELECT k,data FROM circles ORDER BY k LIMIT 201')
 check(ids.size||rows.rows.length<=200,'Per recuperare il profilo contatta l’assistenza.')
 for(const {k,data} of rows.rows){
 const m=open(data,k).members.find(m=>m.key===user&&!m.left)
 if(m){
 if(ids.has(k))codes.push(ids.get(k))
 else missing.push(k)
 if(alias(m.name)===name)matches=true
 }
 }
 return {codes,matches,missing}
}
async function recoverLink(c,k){
 const code=random()
 const row=(await c.query('INSERT INTO aurora_legacy_links(k,link,payload) VALUES ($1,$2,$3) ON CONFLICT(k) DO UPDATE SET k=excluded.k RETURNING payload',[k,hash(code),seal({code},'link:'+k)])).rows[0]
 return open(row.payload,'link:'+k).code
}
async function resolveLinks(keys){
 const rows=(await db.query('SELECT link,k FROM aurora_legacy_links WHERE link=ANY($1::text[])',[keys])).rows
 const links=new Map(rows.map(r=>[r.link,r.k]))
 return keys.map(k=>links.get(k)||k)
}
function validPin(pin){
 check(typeof pin==='string'&&/^\d{6}$/.test(pin)&&!/^(\d)\1{5}$|^(123456|654321|012345|543210)$/.test(pin),'Scegli un PIN personale di sei cifre meno prevedibile.')
}
function publicProfile(x){return {codes:x.codes,first:x.first,last:x.last}}
async function session(c,uid,x){
 const token=random(32).toLowerCase()
 await c.query("DELETE FROM aurora_sessions WHERE uid=$1 AND expires<=now()",[uid])
 await c.query("INSERT INTO aurora_sessions(id,uid,expires) VALUES($1,$2,now()+interval '30 days')",[hash(token),uid])
 return {...publicProfile(x),session:token}
}
const grants=new Map()
setInterval(()=>{for(const [id,g] of grants)if(g.until<=now())grants.delete(id)},60000).unref()
async function issueReset(b){
 const uid=str(b.uid,64)
 const r=(await db.query('SELECT label,lookup,payload FROM aurora_recovery WHERE uid=$1',[uid])).rows[0];check(r,'Profilo non disponibile.')
 const x=open(r.payload,vault(uid))
 let pin
 do{pin=String(crypto.randomInt(100000,1000000))}while(['123456','654321'].includes(pin)||new Set(pin).size<3||mac(r.label+':'+pin)===r.lookup)
 grants.set(r.label,{reset:true,uid,previous:r.lookup,proof:mac(r.label+':'+pin),until:now()+600000,tries:0})
 return {pin,name:x.first?x.first+' '+x.last:'Profilo precedente'}
}
async function resetAccount(c,b,user,label,g,r){
 check(g.device===undefined||g.device===user,'Continua sul dispositivo che ha iniziato il recupero.')
 g.device=user
 if(!b.nextPin)return {changeRequired:true}
 validPin(b.nextPin)
 const next=mac(label+':'+b.nextPin)
 check(next!==r.lookup&&next!==g.proof,'Scegli un PIN diverso dal precedente e dal codice temporaneo.')
 const x=open(r.payload,vault(r.uid))
 if(!x.first){x.first=b.first.trim();x.last=b.last.trim()}
 x.policy='2026-12-24';x.consent=now()
 check(grants.get(label)===g&&g.until>now(),'Codice scaduto.')
 await c.query('UPDATE aurora_recovery SET lookup=$2,payload=$3,failures=0,since=now() WHERE uid=$1',[r.uid,next,seal(x,vault(r.uid))])
 await c.query('DELETE FROM aurora_sessions WHERE uid=$1',[r.uid])
 const result=await session(c,r.uid,x)
 grants.delete(label)
 return result
}
async function issueGrant(b){
 const k=str(b.k,64)
 const row=(await db.query('SELECT data FROM circles WHERE k=$1',[k])).rows[0];check(row)
 const m=open(row.data,k).members.find(v=>v.id===b.id&&!v.left&&!v.banned)
 check(m,'Membro non disponibile.')
 const label=mac(alias(m.name))
 check(!(await db.query('SELECT 1 FROM aurora_recovery WHERE label=$1 OR uid=$2',[label,m.key])).rowCount,'Account già attivo. Usa il PIN personale.')
 let pin
 do{pin=String(crypto.randomInt(100000,1000000))}while(['123456','654321'].includes(pin)||new Set(pin).size<3)
 const g={k,id:m.id,uid:m.key,proof:mac(label+':'+pin),tries:0}
 if(b.single===true){
 const created=await db.query('INSERT INTO aurora_single_grant(slot,label,payload) VALUES(1,$1,$2) ON CONFLICT DO NOTHING',[label,seal(g,'single:'+label)])
 check(created.rowCount,'Eccezione già utilizzata.')
 grants.delete(label)
 return {pin,name:m.name,single:true}
 }
 await db.query('UPDATE aurora_single_grant SET label=NULL,payload=NULL WHERE label=$1',[label])
 grants.set(label,{...g,until:now()+600000})
 return {pin,name:m.name}
}
async function claim(c,b,user,label,lookup,g,persistent=false){
 const fail='Codice non valido o scaduto. Richiedine uno nuovo in Moderazione.'
 if(g.until<=now()||g.tries>=5){grants.delete(label);throw new RangeError(fail)}
 if(g.proof!==lookup||g.device&&g.device!==user){g.tries++;throw new RangeError(fail)}
 g.device=user
 if(!b.nextPin)return {changeRequired:true}
 validPin(b.nextPin)
 check(b.nextPin!==b.pin,'Scegli un PIN diverso dal codice temporaneo.')
 const row=(await c.query('SELECT data FROM circles WHERE k=$1 FOR UPDATE',[g.k])).rows[0];check(row,fail)
 const room=open(row.data,g.k),m=room.members.find(x=>x.id===g.id&&x.key===g.uid&&!x.left&&!x.banned)
 check(m&&mac(alias(m.name))===label&&(persistent||grants.get(label)===g)&&g.until>now(),fail)
 check(!(await c.query('SELECT 1 FROM aurora_recovery WHERE uid=$1 OR uid=$2',[m.key,user])).rowCount,'Profilo già associato a un account.')
 check(!room.members.some(v=>v.key===user&&v.id!==m.id),'Dispositivo associato a un altro membro.')
 const token=random(32).toLowerCase(),uid=hash(token)
 const code=await recoverLink(c,g.k)
 const x={token,codes:[code],first:b.first.trim(),last:b.last.trim(),policy:'2026-12-24',consent:now()}
 m.key=uid;delete m.sub;m.notify=false
 await c.query('INSERT INTO aurora_recovery(uid,label,lookup,payload) VALUES ($1,$2,$3,$4)',[uid,label,mac(label+':'+b.nextPin),seal(x,vault(uid))])
 prune(room);await write(c,g.k,room)
 const result=await session(c,uid,x)
 grants.delete(label)
 return result
}
async function recovery(b,user,ip){
 let bucket='pin:'+ip,n=(limits.get(bucket)||0)+1;limits.set(bucket,n)
 check(n<=10,'Troppi tentativi. Attendi un minuto.')
 const name=alias(str(b.first,45)+' '+str(b.last,45)),label=mac(name)
 check(typeof b.pin==='string'&&/^[0-9]{6}$/.test(b.pin),'Inserisci sei cifre.')
 const lookup=mac(label+':'+b.pin)
 const fail='Nome, cognome o PIN errati, oppure recupero non attivo.'
 return transaction(async c=>{
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[label])
 const rows=(await c.query("SELECT uid,lookup,payload,failures,since>now()-interval '30 minutes' AS active FROM aurora_recovery WHERE label=$1 FOR UPDATE",[label])).rows
 const reset=grants.get(label)
 if(reset?.reset){
 const target=rows.find(v=>v.uid===reset.uid&&v.lookup===reset.previous)
 if(!target||reset.until<=now()||reset.tries>=5)grants.delete(label)
 else if(b.op==='login'){
 if(lookup===reset.proof)return resetAccount(c,b,user,label,reset,target)
 if(!rows.some(v=>v.lookup===lookup))reset.tries++
 }
 }
 if(!rows.length){
 const saved=(await c.query('SELECT payload FROM aurora_single_grant WHERE label=$1 FOR UPDATE',[label])).rows[0]
 if(saved){
 check(b.op==='login','Usa Accedi per il recupero del profilo.')
 const g=open(saved.payload,'single:'+label)
 const finish=()=>c.query('UPDATE aurora_single_grant SET label=NULL,payload=NULL WHERE label=$1',[label])
 const save=()=>c.query('UPDATE aurora_single_grant SET payload=$2 WHERE label=$1',[label,seal(g,'single:'+label)])
 if(g.proof!==lookup||g.device&&g.device!==user){
 if(++g.tries>=5)await finish();else await save()
 return {error:'Codice non valido. Verifica il codice con la moderazione.'}
 }
 g.device=user
 if(!b.nextPin){await save();return {changeRequired:true}}
 const result=await claim(c,b,user,label,lookup,{...g,until:Infinity},true)
 await finish()
 return result
 }
 const grant=grants.get(label)
 if(grant&&grant.until<=now())grants.delete(label)
 if(grants.has(label)){
 check(b.op==='login','Usa Accedi e il codice personale ricevuto dalla moderazione.')
 return claim(c,b,user,label,lookup,grant)
 }
 check(!((await c.query('SELECT 1 FROM aurora_recovery WHERE uid=$1',[user])).rowCount),'Hai già un account. Accedi con il tuo nome e PIN.')
 const mine=await owned(c,user,b.codes,name)
 if(b.codes.length||mine.missing.length)check(mine.matches,'Usa il nome e il cognome dei tuoi gruppi sul dispositivo originale.')
 const initial=mine.matches&&/^(stefano|federico) /.test(name)
 if(initial){
 check(b.pin==='123456','Usa il PIN temporaneo assegnato sul dispositivo originale.')
 if(!b.nextPin)return {changeRequired:true}
 }else{
 check(b.pin!=='123456','Dispositivo non riconosciuto. Chiedi alla moderazione un codice di recupero per il tuo nome. Inseriscilo in Accedi al posto del PIN.')
 check(b.op==='signup','Nessun account con questi dati. Se non avevi un PIN, scegli Iscriviti sul telefono originale.')
 }
 const pin=initial?b.nextPin:b.pin
 validPin(pin)
 for(const k of mine.missing)mine.codes.push(await recoverLink(c,k))
 const token=mine.matches?b.token:random(32).toLowerCase()
 const uid=hash(token),x={token,codes:mine.codes,first:b.first.trim(),last:b.last.trim(),policy:'2026-12-24',consent:now()}
 await c.query('INSERT INTO aurora_recovery(uid,label,lookup,payload) VALUES ($1,$2,$3,$4)',[uid,label,mac(label+':'+pin),seal(x,vault(uid))])
 return session(c,uid,x)
 }
 check(b.op!=='signup','Nome già registrato. Usa Accedi con il PIN esistente.')
 if(rows.some(r=>r.active&&r.failures>=5))return {error:'Troppi tentativi. Riprova tra 30 minuti.'}
 const r=rows.find(x=>crypto.timingSafeEqual(Buffer.from(x.lookup),Buffer.from(lookup)))
 if(!r){
 if(rows.length)await c.query("UPDATE aurora_recovery SET failures=CASE WHEN since>now()-interval '30 minutes' THEN failures+1 ELSE 1 END,since=CASE WHEN since>now()-interval '30 minutes' THEN since ELSE now() END WHERE label=$1",[label])
 return {error:fail}
 }
 const x=open(r.payload,vault(r.uid))
 await c.query('UPDATE aurora_recovery SET failures=0,since=now() WHERE uid=$1',[r.uid])
 if(b.codes.length)check(user===r.uid,'Questo dispositivo ha gruppi precedenti. Usa il profilo originale.')
 if(!x.first){x.first=b.first.trim();x.last=b.last.trim()}
 x.policy='2026-12-24';x.consent=now()
 await c.query('UPDATE aurora_recovery SET payload=$2 WHERE uid=$1',[r.uid,seal(x,vault(r.uid))])
 return session(c,r.uid,x)
 })
}
async function group(req,res){
 try{
 const b=await read(req,res)
 check(b.v===2,'Aggiorna Aurora alla versione 1.4 per entrare nelle chat.')
 check(typeof b.token==='string'&&/^[a-f0-9]{64}$/.test(b.token))
 const sid=hash(b.token)
 if(['login','signup'].includes(b.op)){
 check(b.consent===true,'Leggi e conferma privacy e condizioni.')
 return res.end(JSON.stringify(await recovery(b,sid,req.headers['cf-connecting-ip']||req.socket.remoteAddress)))
 }
 const auth=(await db.query('SELECT s.uid,s.expires,r.payload,r.label FROM aurora_sessions s JOIN aurora_recovery r ON s.uid=r.uid WHERE s.id=$1 AND s.expires>now()',[sid])).rows[0]
 if(!auth)return res.end(JSON.stringify({expired:true,error:'Accedi ai gruppi con Aurora 1.11 o successiva.'}))
 const user=auth.uid,profile=open(auth.payload,vault(user))
 b.first=profile.first;b.last=profile.last
 if(b.op==='profile')return res.end(JSON.stringify({...publicProfile(profile),expires:new Date(auth.expires).getTime()}))
 if(b.op==='logout'){
 await db.query('DELETE FROM aurora_sessions WHERE id=$1',[sid]);return res.end('{}')
 }
 if(b.op==='changePin'||b.op==='erase'){
 if(b.op==='changePin'){validPin(b.nextPin);check(b.pin!==b.nextPin,'Scegli un PIN diverso.')}
 const result=await transaction(async c=>{
 const r=(await c.query("SELECT lookup,failures,since>now()-interval '30 minutes' AS active FROM aurora_recovery WHERE uid=$1 FOR UPDATE",[user])).rows[0]
 check(r&&!(r.active&&r.failures>=5),'Troppi tentativi. Attendi 30 minuti.')
 if(!/^\d{6}$/.test(b.pin)||mac(auth.label+':'+b.pin)!==r.lookup){
 await c.query("UPDATE aurora_recovery SET failures=CASE WHEN since>now()-interval '30 minutes' THEN failures+1 ELSE 1 END,since=CASE WHEN since>now()-interval '30 minutes' THEN since ELSE now() END WHERE uid=$1",[user])
 return {error:'PIN attuale errato.'}
 }
 if(b.op==='erase'){
 check(!profile.codes.length,'Esci prima da tutti i gruppi usando Esci e cancella.')
 await c.query('DELETE FROM aurora_recovery WHERE uid=$1',[user])
 }else{
 await c.query('UPDATE aurora_recovery SET lookup=$2,failures=0,since=now() WHERE uid=$1',[user,mac(auth.label+':'+b.nextPin)])
 await c.query('DELETE FROM aurora_sessions WHERE uid=$1 AND id<>$2',[user,sid])
 }
 return {ok:true}
 })
 return res.end(JSON.stringify(result))
 }
 if(b.op==='poll'){
 check(Array.isArray(b.codes)&&b.codes.length<=80&&b.codes.every(x=>typeof x==='string'&&/^[A-F0-9]{12}$/.test(x)))
 const keys=await resolveLinks(b.codes.map(hash)),updates=[]
 const cached=new Map(keys.map(k=>[k,recent.get(k)]))
 const rows=await db.query('SELECT k,xmin::text as rev,case when xmin::text=($3::jsonb->>k) then null else data end as data FROM circles WHERE k=ANY($1::text[]) AND changed>$2',[keys,Number(b.after)||0,Object.fromEntries(keys.map(k=>[k,cached.get(k)?.revision||'']))])
 for(let row of rows.rows){
 if(row.data)keep(row.k,row.rev,row.data);const g=open(row.data||cached.get(row.k).data,row.k);prune(g)
 const m=g.members.find(m=>m.key===user&&!m.banned&&m.notify&&m.pact)
 if(m&&g.posts.some(p=>p.author&&p.author!==m.id&&p.at>b.after))updates.push({code:b.codes[keys.indexOf(row.k)],at:g.changed})
 }
 return res.end(JSON.stringify({updates}))
 }
 let code=b.op==='create'?random():b.code
 check(typeof code==='string'&&/^[A-F0-9]{12}$/.test(code),'Controlla il codice')
 const k=b.op==='create'?hash(code):(await resolveLinks([hash(code)]))[0]
 if(b.op==='join'&&!profile.codes.includes(code)&&profile.codes.length){
 const already=(await resolveLinks(profile.codes.map(hash))).indexOf(k)
 if(already>=0)code=profile.codes[already]
 }
 let targets=[]
 const result=await transaction(async c=>{
 if(b.op==='create')await c.query('insert into circles(k,data) values ($1,$2)',[k,seal({name:str(b.title,60),description:str(b.description,300,false),members:[],posts:[],reports:[]},k)])
 const old=recent.get(k)
 const row=(await c.query('select xmin::text as rev,case when xmin::text=$2 then null else data end as data from circles where k=$1 for update',[k,old?.revision||''])).rows[0]
 check(row,'Codice non valido')
 if(row.data)keep(k,row.rev,row.data)
 const g=open(row.data||old.data,k);prune(g)
 const answer=change(g,b,user)
 if(['create','join','leave'].includes(b.op)&&!answer.restricted)await syncCodes(c,user,code,b.op==='leave')
 if(b.op!=='list'&&b.op!=='summary')await write(c,k,g)
 if(b.op==='save'&&!b.id&&!answer.restricted&&!answer.needsPact)targets=g.members.filter(m=>m.key!==user&&!m.banned&&m.notify&&m.sub).map(m=>m.sub)
 return answer
 })
 res.end(JSON.stringify({...result,code}))
 for(const s of targets)push.sendNotification(s,JSON.stringify({chat:true,tag:k.slice(0,12)}),{TTL:3600,timeout:10000}).catch(()=>{})
 }catch(e){res.end(JSON.stringify({error:e instanceof RangeError?e.message:'Connessione non disponibile. Riprova.'}))}
}

async function admin(req,res){
 try{
 const b=await read(req,res)
 check(req.headers.origin==='https://'+req.headers.host)
 const sid=(req.headers.cookie||'').match(/(?:^|; )__Host-aurora=([A-F0-9]{64})/)?.[1]
 const cookie='; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='
 if(b.op==='login'){
 const ip='login'+(req.headers['cf-connecting-ip']||req.socket.remoteAddress)
 let count=1+(limits.get(ip)||0);limits.set(ip,count)
 check(count<=5,'Riprova tra un minuto.')
 const [salt,digest]=process.env.ADMIN_HASH.split(':')
 const actual=await new Promise((ok,no)=>crypto.scrypt(str(b.pass,160),salt,64,(err,x)=>err?no(err):ok(x)))
 check(crypto.timingSafeEqual(actual,Buffer.from(digest,'hex'))&&b.user==='admin','Accesso negato')
 const token=random(32);sessions.set(token,now()+1800000)
 res.setHeader('Set-Cookie','__Host-aurora='+token+cookie+'1800')
 }else{
 if(!sid||!(sessions.get(sid)>now()))return res.writeHead(401).end('{"error":"Accedi di nuovo"}')
 if(b.op==='logout'){sessions.delete(sid);res.setHeader('Set-Cookie','__Host-aurora='+cookie+'0');return res.end('{}')}
 if(b.op==='resetAccount')return res.end(JSON.stringify(await issueReset(b)))
 if(b.op==='revokeSingle'){
 await db.query('UPDATE aurora_single_grant SET label=NULL,payload=NULL WHERE slot=1')
 return res.end('{"revoked":true}')
 }
 if(b.op==='recoverMember')return res.end(JSON.stringify(await issueGrant(b)))
 if(b.op==='ban'||b.op==='restore')await transaction(async c=>{
 let k=str(b.k,64),row=(await c.query('SELECT data FROM circles WHERE k=$1 FOR UPDATE',[k])).rows[0];check(row)
 let g=open(row.data,k),m=g.members.find(m=>m.id===b.id);check(m)
 m.banned=b.op==='ban'
 if(m.banned){m.notify=false;delete m.sub}
 else if(m.left)g.members=g.members.filter(x=>x!==m)
 prune(g);await write(c,k,g)
 })
 }
 const accounts=new Map((await db.query('SELECT uid,payload FROM aurora_recovery')).rows.map(r=>{
 const x=open(r.payload,vault(r.uid))
 return [r.uid,{uid:r.uid,name:x.first?x.first+' '+x.last:''}]
 }))
 const rooms=(await db.query('SELECT k,data FROM circles ORDER BY changed DESC')).rows.map(({k,data})=>{
 const g=open(data,k);prune(g)
 return {k,name:g.name,members:g.members.map(({id,name,banned,key})=>{
 const profile=accounts.get(key)
 if(profile&&!profile.name)profile.name=name
 return {id,name,banned,registered:!!profile,uid:profile?.uid}
 }),reports:g.reports.map(({id,at,date,messages})=>({id,at,date,messages}))}
 })
 const one=(await db.query('SELECT label FROM aurora_single_grant WHERE slot=1')).rows[0]
 res.end(JSON.stringify({rooms,accounts:[...accounts.values()],single:!one?'unused':one.label?'active':'used'}))
 }catch(e){res.end(JSON.stringify({error:e instanceof RangeError?e.message:'Operazione non riuscita'}))}
}
module.exports={init,group,admin,change,prune,seal,open}
