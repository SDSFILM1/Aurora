const {init,group}=require('./groups.cjs')
init().then(()=>require('node:http').createServer((req,res)=>{
 if(req.url==='/group')return group(req,res)
 if(req.url==='/health')return res.end('Aurora OK')
 res.writeHead(404).end()
}).listen(process.env.PORT||3000,'0.0.0.0')).catch(()=>process.exit(1))