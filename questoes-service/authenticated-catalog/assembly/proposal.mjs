import {deny} from '../authority.mjs';
const e=new TextEncoder(),d=new TextDecoder('utf-8',{fatal:true});
const b64=x=>btoa(String.fromCharCode(...x)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/u,'');
function bytes(x){
 if(!/^[A-Za-z0-9_-]+$/u.test(x)||x.length>16000)throw Error('token');
 const buf=Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),s=>s.charCodeAt(0));
 if(b64(buf)!==x)throw Error('token');return buf;
}
export function configured(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/u.test(value);}
const key=secret=>crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
export const hash=async x=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',e.encode(JSON.stringify(x))))]
 .map(v=>v.toString(16).padStart(2,'0')).join('');
export const TTL=5*60*1000;
export async function sign(secret,value){
 const content=b64(e.encode(JSON.stringify(value)));
 const sig=b64(new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),e.encode(content))));
 return content+'.'+sig;
}
export async function unsign(secret,token){
 if(typeof token!=='string'||token.length>14400)deny(400,'invalid_assembly_proposal');
 try{
   const p=token.split('.');
   if(p.length!==2||!await crypto.subtle.verify('HMAC',await key(secret),bytes(p[1]),e.encode(p[0])))throw Error('token');
   return JSON.parse(d.decode(bytes(p[0])));
 }catch{deny(400,'invalid_assembly_proposal');}
}
