// DEC80: local transport contract only. No binding, session store or upstream.
import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';

const prefix='/salta-questoes/api/';
export const capability=prefix+'capability';
export const search=prefix+'catalog/search';

export function localReadPolicy(request,portal,service,enabled=false){
 const deny=status=>new Response(null,{status,headers:{'Cache-Control':'no-store','Vary':'Origin'}});
 const url=new URL(request.url);
 if(!enabled||url.origin!==service||![capability,search].includes(url.pathname))return deny(404);
 if(!/^https:\/\/127\.0\.0\.1:\d+$/.test(portal)||!/^https:\/\/127\.0\.0\.2:\d+$/.test(service)
   ||request.headers.get('Origin')!==portal||request.headers.has('Authorization'))return deny(403);
 const headers={'Access-Control-Allow-Origin':portal,'Access-Control-Allow-Credentials':'true',
  'Cache-Control':'no-store','Vary':'Origin'};
 if(request.method==='OPTIONS'){
  const asked=request.headers.get('Access-Control-Request-Headers')?.trim().toLowerCase();
  if(url.pathname!==search||request.headers.get('Access-Control-Request-Method')!=='GET'
    ||asked!=='x-salta-continuity')return deny(403);
  return new Response(null,{status:204,headers:{...headers,
   'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'X-Salta-Continuity',
   Vary:'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'}});
 }
 if(request.method!=='GET')return deny(405);
 // No authenticated path in this laboratory. CORS alone grants nothing.
 return Response.json({error:'session_required'},{status:401,headers});
}

export async function openLab(){
 const dir=mkdtempSync(join(tmpdir(),'salta-origins-'));
 const servers=[],events=[];
 async function close(){
  await Promise.all(servers.map(server=>new Promise(resolve=>{
   server.close(resolve);
   server.closeAllConnections();
  })));
  rmSync(dir,{recursive:true,force:true});
 }
 try{
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
   '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1,IP:127.0.0.2',
   '-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000});
  const tls={key:readFileSync(key),cert:readFileSync(cert)};
  async function listen(ip,handle){
   const server=createServer(tls,handle);
   servers.push(server);
   server.listen(0,ip);
   await once(server,'listening');
   return 'https://'+ip+':'+server.address().port;
  }
  const portal=await listen('127.0.0.1',(req,res)=>{
   res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
   res.end('<!doctype html><title>DEC80</title>');
  });
  const service=await listen('127.0.0.2',async(req,res)=>{
   try{
    if(req.headers.host!==new URL(service).host||!req.url.startsWith('/'))throw Error();
    const request=new Request(service+req.url,{method:req.method,headers:req.headers});
    const response=localReadPolicy(request,portal,service,true);
    events.push([req.method,new URL(request.url).pathname,response.status]);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
   }catch{res.writeHead(400);res.end();}
  });
  return {portal,service,events,close};
 }catch(e){await close();throw e;}
}
