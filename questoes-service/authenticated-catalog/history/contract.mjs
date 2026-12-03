import {CatalogFault,deny} from '../authority.mjs';
import {hash} from '../assembly/proposal.mjs';
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const number=(text,max)=>{const n=Number(text);if(!Number.isSafeInteger(n)||n<1||n>max||String(n)!==text)deny(400,'invalid_history_version');return n;};
const fields=['sourceId','sourceVersion','id','requestId','title','consentV2'];
export const TECHNICAL='60b199430e962a214f8fcbafe8c16004ddc48e505a62c2950078895d7e4588ab';
export async function cloneCommand(request){
 if(!request.body||request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')deny(400,'invalid_history_clone');
 const reader=request.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let raw='',size=0,x;
 try{ for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000){await reader.cancel();deny(413,'history_body_too_large');}raw+=dec.decode(value,{stream:true});}
 x=JSON.parse(raw+dec.decode());}
 catch(e){ if(e instanceof CatalogFault)throw e;deny(400,'invalid_history_clone');}
 finally{reader.releaseLock();}
 if(!x||Array.isArray(x)||typeof x!=='object'||Object.keys(x).length!==fields.length||fields.some(k=>!Object.hasOwn(x,k))||
 ['sourceId','id','requestId'].some(k=>typeof x[k]!=='string'||!uuid.test(x[k]))||x.sourceId===x.id||
 !Number.isSafeInteger(x.sourceVersion)||x.sourceVersion<1||x.sourceVersion>500||typeof x.consentV2!=='boolean'||typeof x.title!=='string')deny(400,'invalid_history_clone');
 const title=x.title.normalize('NFC').trim();
 if(!title||[...title].length>120||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(title))deny(400,'invalid_history_clone');
 const fingerprint=await hash(['salta.draft.clone.v1',x.sourceId,x.sourceVersion,x.id,title,x.consentV2]);
 const bootstrap=(await hash(['salta.draft.clone.bootstrap.v1',x.requestId])).slice(0,32);
 const bootstrapId=bootstrap.replace(/^(........)(....).(...).(...)(............)$/u,'$1-$2-4$3-8$4-$5');
 if(bootstrapId===x.requestId)deny(409,'history_clone_conflict');
 return {...x,title,fingerprint,bootstrapId};
}
