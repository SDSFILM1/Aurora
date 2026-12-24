const {Pool}=require('pg'),crypto=require('node:crypto')
const db=new Pool({connectionString:process.env.DATABASE_URL,max:4,connectionTimeoutMillis:10000})
db.on('error',()=>{})
const random=()=>crypto.randomBytes(6).toString('hex').toUpperCase()
const hash=x=>crypto.createHash('sha256').update(x).digest('hex')
const rates=new Map()
setInterval(()=>rates.clear(),60000).unref()
function check(b,m='Dati non validi'){if(!b)throw new RangeError(m)}
function change(g,b,key){
 const {op,date,text,id,emoji}=b
 check(/^\d{4}-\d\d-\d\d$/.test(date)&&typeof date==='string')
 let me=g.members.find(m=>m.key===key)
 if(!me&&(op==='create'||op==='join')){
 let name=[b.first,b.last].map(v=>{check(typeof v==='string'&&v.trim().length>0&&v.length<=45,'Inserisci nome e cognome');return v.trim()}).join(' ')
 check(!g.members.some(m=>m.name.toLowerCase()===name.toLowerCase()),'Nome già presente. Usa il dispositivo originale o aggiungi un secondo nome.')
 check(g.members.length<60,'Gruppo pieno')
 me={key,name,id:random()};g.members.push(me)
 }
 check(me,'Accesso non disponibile')
 const mine=g.posts.find(p=>p.date===date&&p.author===me.id)
 if(op==='save'){
 check(typeof text==='string'&&text.trim()&&text.length<=1500,'Scrivi da 1 a 1500 caratteri')
 if(mine)mine.text=text.trim()
 else g.posts.push({date,id:random(),author:me.id,text:text.trim(),votes:{}})
 }else if(op==='react'){
 const p=g.posts.find(p=>p.id===id&&p.date===date)
 check(p&&p.author!==me.id&&['🙏','❤️','🕊️'].includes(emoji))
 if(p.votes[me.id]===emoji)delete p.votes[me.id];else p.votes[me.id]=emoji
 }else if(op==='delete')g.posts=g.posts.filter(p=>p!==mine)
 else if(op==='leave'){
 g.members=g.members.filter(m=>m!==me)
 g.posts=g.posts.filter(p=>p.author!==me.id)
 for(const p of g.posts)delete p.votes[me.id]
 return {left:true}
 }else check(['create','join','list'].includes(op))
 return {name:me.name,total:g.members.length,posts:g.posts.filter(p=>p.date===date).map(p=>({id:p.id,name:g.members.find(m=>m.id===p.author).name,mine:p.author===me.id,text:p.text,votes:Object.values(p.votes),selected:p.votes[me.id]}))}
}
async function group(req,res){
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store')
 let c
 try{
 check(req.method==='POST'&&req.headers['content-type']==='application/json')
 let ip=req.headers['cf-connecting-ip']||req.socket.remoteAddress
 let n=(rates.get(ip)||0)+1;rates.set(ip,n);check(n<150,'Attendi un minuto')
 let raw='';req.setEncoding('utf8');for await(const s of req){raw+=s;check(raw.length<6000)}
 const b=JSON.parse(raw)
 check(typeof b.token==='string'&&/^[a-f0-9]{64}$/.test(b.token))
 const code=b.op==='create'?random():b.code
 check(typeof code==='string'&&/^[A-F0-9]{12}$/.test(code),'Controlla il codice')
 const k=hash(code)
 c=await db.connect();await c.query('BEGIN')
 if(b.op==='create')await c.query('insert into circles values ($1,$2)',[k,{members:[],posts:[]}])
 const g=(await c.query('select data from circles where k=$1 for update',[k])).rows[0]?.data
 check(g,'Codice non valido')
 const result=change(g,b,hash(b.token))
 if(!g.members.length)await c.query('delete from circles where k=$1',[k])
 else if(b.op!=='list')await c.query('update circles set data=$2 where k=$1',[k,g])
 await c.query('COMMIT');res.end(JSON.stringify({...result,code}))
 }catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});res.end(JSON.stringify({error:e instanceof RangeError?e.message:'Servizio non disponibile, riprova.'}))}finally{c?.release()}
}
module.exports={group,change,init:()=>db.query('create table if not exists circles(k text primary key,data jsonb not null)')}