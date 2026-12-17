import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:https';
import {startApp} from './shell-loopback.mjs';

test('Professor local usa o Auth nativo, limita a origem e mantém a sessão exclusiva do host',async t=>{
 const stage=await startApp({enabled:true,optIn:true,nativeLogin:true});
 t.after(()=>stage.close());
 const {user:username,password,challenge:turnstileToken}=stage.account;
 const signIn=(origin)=>new Promise((resolve,reject)=>{
  const req=request(stage.origin+'/auth/login',{method:'POST',rejectUnauthorized:false,
    headers:{Origin:origin,'Content-Type':'application/json'}},res=>{
    res.resume();
    res.on('end',()=>resolve({status:res.statusCode,cookies:res.headers['set-cookie']??[]}));
  });
  req.on('error',reject);
  req.end(JSON.stringify({username,password,turnstileToken}));
 });
 const foreign=await signIn('https://other.invalid');
 assert.equal(foreign.status,403);
 assert.equal(foreign.cookies.length,0);
 const own=await signIn(stage.origin);
 assert.equal(own.status,200);
 const current=own.cookies.filter(c=>c.startsWith('__Host-salta_session='));
 assert.equal(current.length,1);
 const attributes=current[0].split('; ').slice(1);
 for(const attr of ['HttpOnly','Secure','Partitioned','Path=/','SameSite=None'])assert(attributes.includes(attr));
 assert(!attributes.some(attr=>/^domain=/i.test(attr)));
});
