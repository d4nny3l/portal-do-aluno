import {createServer,request} from 'node:https';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Disposable HTTPS loopback for native tests. No public URL, upload or object-store route.
export async function httpsFixture(dir,dispatch){
 const cert=join(dir,'test-cert.pem'),key=join(dir,'test-key.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
  '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000});
 const certificate=await readFile(cert);let origin;
 const paths=new Set(['/questoes/v2/catalog/media','/questoes/v2/catalog/item','/questoes/v2/catalog/search']);
 const server=createServer({cert:certificate,key:await readFile(key)},async(req,res)=>{
   try{
     const url=new URL(req.url,origin);
     if(url.origin!==origin||req.headers.host!==new URL(origin).host||req.headers.origin!==origin||!paths.has(url.pathname)||req.method!=='GET'){
       res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;
     }
     const body=await dispatch(url,req.headers.cookie??null);
     res.writeHead(body.status,Object.fromEntries(body.headers));res.end(Buffer.from(await body.arrayBuffer()));
   }catch{res.writeHead(503,{'Cache-Control':'no-store'});res.end();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 origin='https://127.0.0.1:'+server.address().port;
 return {close:()=>{server.closeAllConnections();return new Promise(r=>server.close(r));},get(path,cookie,from=origin){
   return new Promise((resolve,reject)=>{
     const q=request(new URL(path,origin),{ca:certificate,headers:{Origin:from,...(cookie?{Cookie:cookie}:{})}},r=>{
       const out=[];r.on('data',b=>out.push(b));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,bytes:Buffer.concat(out)}));
     });
     q.once('error',reject);q.end();
   });
 }};
}
