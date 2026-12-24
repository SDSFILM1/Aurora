const fs=require('node:fs'),http=require('node:http'),push=require('web-push'),cheerio=require('cheerio')
const {Pool}=require("pg")
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:2})
pool.on("error",()=>{})
let keys,subs={}
async function setup(){
 await pool.query("CREATE TABLE IF NOT EXISTS aurora_config (k text primary key, v jsonb not null)")
 await pool.query("INSERT INTO aurora_config VALUES ('vapid',$1) ON CONFLICT DO NOTHING",[push.generateVAPIDKeys()])
 keys=(await pool.query("SELECT v FROM aurora_config WHERE k='vapid'")).rows[0].v
 subs=(await pool.query("SELECT v FROM aurora_config WHERE k='subs'")).rows[0]?.v||{}
 push.setVapidDetails("https://github.com/SDSFILM1/Aurora",keys.publicKey,keys.privateKey)
 await require('./groups.cjs').init()
}
async function save(){await pool.query("INSERT INTO aurora_config VALUES ('subs',$1) ON CONFLICT(k) DO UPDATE SET v=excluded.v",[subs])}
let cache=new Map()
async function day(d){
 if(cache.has(d))return cache.get(d)
 const r=await fetch('https://www.vaticannews.va/it/vangelo-del-giorno-e-parola-del-giorno/'+d.replaceAll('-','/')+'.html',{signal:AbortSignal.timeout(9000)})
 if(!r.ok)throw Error('Vatican News')
 const $=cheerio.load(await r.text());$('script,style,svg,nav,footer').remove();$('br,p,h2,h3').before('\n');$('h2,h3').before('@@')
 const txt=$('body').text().replace(/\s*\n\s*/g,'\n').replace(/[ \t\u00a0]+/g,' ')
 const pos=txt.search(/Dal (?:santo )?Vangelo secondo/i)
 if(pos<0)throw Error('Lettura')
 const [body,comment='']=txt.slice(pos).split('@@')
 const ref=body.match(/(?:Mt|Mc|Lc|Gv)\.?\s*\d+\s*,\s*[0-9a-d.,;– -]+/)?.[0]||body.split('\n')[0]
 const themes=[/barca|pescator|lago|mare/i,/uliv|oliv/i,/pane|mangi|fame/i,/nascita|betlemme|stella|mangiatoia/i,/pastore|pecor|gregge/i,/lampad|scrittur|luce/i,/croce|crocif/i,/cammin|strada|seguimi/i,/vigna|tralci|frutt/i,/spirito|colomba|battesim/i,/gigli|fiore|semin/i,/risort|sepolcro|risuscit/i]
 const topic=themes.findIndex(re=>re.test(body))
 const x={ref:/^(Mt|Mc|Lc|Gv)\.?\s*\d/.test(ref)?ref.trim().slice(0,40):'Vangelo del giorno',topic}
 if(cache.size>=90)cache.delete(cache.keys().next().value)
 cache.set(d,x);return x
}
const files={'/scene.jpg':'image/jpeg','/visual.js':'text/javascript; charset=utf-8','/':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/social.js':'text/javascript; charset=utf-8','/sw.js':'text/javascript; charset=utf-8','/app.webmanifest':'application/manifest+json','/icon.png':'image/png'}
setup().then(()=>http.createServer(async(req,res)=>{
 try{
 let u=req.url.split('?')[0]
 if(u==='/installa'||u==='/installa/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync('web/installa.html'))}
 if(u==='/admin'||u==='/admin/'){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Type','text/html; charset=utf-8')
 return res.end(fs.readFileSync('admin.html'))}
 if(u==='/moderate')return require('./groups.cjs').admin(req,res)
 if(u==='/health')return res.end('Aurora OK')
 if(u==='/group')return require('./groups.cjs').group(req,res)
 if(Object.hasOwn(files,u)){res.setHeader('Content-Type',files[u]);return res.end(fs.readFileSync('web'+(u==='/'?'/index.html':u)))}
 if(u==='/key')return res.end(keys.publicKey)
 if(/^\/day\/\d{4}-\d\d-\d\d$/.test(u)){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(await day(u.slice(5))))}
 if(u==='/subscribe'&&req.method==='POST'&&req.headers['content-type']==='application/json'&&req.headers.origin==='https://'+req.headers.host){
 let b='';for await(const chunk of req){b+=chunk;if(b.length>5000)throw Error()}
 const {s,time,zone}=JSON.parse(b),url=new URL(s.endpoint)
 if(url.protocol!=='https:'||url.port||!['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com'].includes(url.hostname))throw Error()
 new Intl.DateTimeFormat('it',{timeZone:zone})
 if(!time)delete subs[s.endpoint]
 else if(/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&s.keys?.auth&&s.keys?.p256dh)subs[s.endpoint]={s,time,zone}
 else throw Error()
 await save();return res.end('ok')}
 res.writeHead(404).end()
 }catch{res.writeHead(503).end()}
}).listen(process.env.PORT||3000))
let busy=false
setInterval(async()=>{
 if(busy)return;busy=true
 try{for(let [id,v] of Object.entries(subs)){
 let [d,t]=new Date().toLocaleString('sv-SE',{timeZone:v.zone}).split(' ')
 if(t.slice(0,5)!==v.time||v.last===d)continue
 let x=await day(d).catch(()=>null)
 try{await push.sendNotification(v.s,x?'Apri la lettura di oggi — '+x.ref:'Apri il Vangelo di oggi',{TTL:3600,timeout:10000});v.last=d;await save()}
 catch(e){if([404,410].includes(e.statusCode)){delete subs[id];await save()}}
 }}catch{}finally{busy=false}
},20000)
