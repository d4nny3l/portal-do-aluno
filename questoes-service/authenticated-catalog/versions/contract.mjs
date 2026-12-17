import {deny,CatalogFault} from '../authority.mjs';
import {exact,integer,uuid,qid} from '../authoring/contract.mjs';
export const modes=['original','questions','alternatives','both'];
export const letters=['A','B','C'];
async function json(req){
 if(!req.body||req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')deny(400,'version_input_invalid');
 const reader=req.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let data='',size=0,x;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;
  if(size>32000){await reader.cancel();deny(413,'version_input_too_large');}data+=dec.decode(value,{stream:true});}x=JSON.parse(data+dec.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'version_input_invalid');}finally{reader.releaseLock();}
 return x;
}
export function normalize(x){
 const str=(value,pattern)=>typeof value==='string'&&pattern.test(value);
 if(!exact(x,['seed','modes','fixedSlots','optionLocks'])||typeof x.seed!=='string'||!x.seed.trim()||x.seed.length>128||
 /[\p{Cc}\p{Cf}\p{Cs}]/u.test(x.seed)||!exact(x.modes,letters)||!letters.every(l=>modes.includes(x.modes[l]))||
 !Array.isArray(x.fixedSlots)||x.fixedSlots.length>24||
 !x.fixedSlots.every(f=>exact(f,['slotId','position'])&&str(f.slotId,uuid)&&integer(f.position,1,24))||
 !Array.isArray(x.optionLocks)||x.optionLocks.length>256||!x.optionLocks.every(f=>
 exact(f,['slotId','childId','optionId','position'])&&str(f.slotId,uuid)&&f.childId===null&&str(f.optionId,qid)&&integer(f.position,1,32)))deny(400,'version_input_invalid');
 return {...x,seed:x.seed.normalize('NFC').trim()};
}

export async function config(req){return normalize(await json(req));}
export async function saveCommand(req){
 const x=await json(req);
 if(!exact(x,['id','requestId','proposal'])||typeof x.id!=='string'||!uuid.test(x.id)||typeof x.requestId!=='string'||
  !uuid.test(x.requestId)||typeof x.proposal!=='string'||x.proposal.length>14400)deny(400,'recipe_input_invalid');
 return x;
}
