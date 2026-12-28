const http=require('http'),fs=require('fs'),path=require('path');
const UP=process.env.UPSTREAM||'https://last-checkpoint-caprc.sprites.app';
const PORT=process.env.PORT||8080;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
  try{
    if(req.url.startsWith('/api/')){
      const chunks=[];for await(const c of req)chunks.push(c);
      const body=Buffer.concat(chunks);
      const r=await fetch(UP+req.url,{method:req.method,headers:{'content-type':req.headers['content-type']||'application/json'},body:['GET','HEAD'].includes(req.method)?undefined:body});
      const buf=Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status,{'content-type':r.headers.get('content-type')||'application/json','cache-control':'no-store'});
      return res.end(buf);
    }
    let p=req.url.split('?')[0]; if(p==='/')p='/index.html';
    const file=path.join(__dirname,'public',path.normalize(p));
    if(!file.startsWith(path.join(__dirname,'public'))||!fs.existsSync(file)){res.writeHead(404);return res.end('not found');}
    res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream','cache-control':'no-cache'});
    fs.createReadStream(file).pipe(res);
  }catch(e){res.writeHead(502,{'content-type':'application/json'});res.end(JSON.stringify({error:'proxy upstream failed',detail:String(e)}));}
}).listen(PORT,()=>console.log('mirror proxy on',PORT,'->',UP));
