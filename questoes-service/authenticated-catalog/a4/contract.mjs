import {deny,CatalogFault} from '../authority.mjs';
import {exact,uuid,integer} from '../authoring/contract.mjs';
export const mode='technical-liberation-serif-9pt-v1';
export const letters=['A','B','C'];
export async function json(req,max=12000){
 if(!req.body||req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')deny(400,'a4_input');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let raw='',n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;
  if(n>max){await reader.cancel();deny(413,'a4_input');}raw+=decoder.decode(value,{stream:true});}
  return JSON.parse(raw+decoder.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'a4_input');}finally{reader.releaseLock();}
}
export async function measurements(req){
 const x=await json(req);
 if(!exact(x,['measurements','ticket','fontMode'])||typeof x.ticket!=='string'||x.ticket.length>2200||x.fontMode!==mode||
 !Array.isArray(x.measurements)||x.measurements.length<1||x.measurements.length>24||x.measurements.some(r=>
 !exact(r,['slotId','heightUm'])||typeof r.slotId!=='string'||!uuid.test(r.slotId)||!integer(r.heightUm,1,2970000)))deny(400,'a4_input');
 return x;
}
