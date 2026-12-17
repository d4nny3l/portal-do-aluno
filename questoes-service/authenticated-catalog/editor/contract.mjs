import {validateQuestion,publicationBlocks,shape,ContractError} from '../../../plataforma/salta-questoes/core/contract.mjs';
import {CatalogFault,deny} from '../authority.mjs';
import {detail} from '../queries.mjs';

export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const itemId=x=>typeof x==='string'&&x.startsWith('qe-')&&uuid.test(x.slice(3));
const limits={create:['question'],revise:['question'],review:['witnessId'],publish:[],withdraw:[]};
const scopeName='https://questoes-editorial-fixture.invalid';
export const verifiedOrigin=u=>typeof u==='string'&&u.startsWith(scopeName+'/')&&new URL(u).origin===scopeName;

const canonical=o=>o===null||typeof o!=='object'?JSON.stringify(o):
 Array.isArray(o)?'['+o.map(canonical).join(',')+']':
 '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
export async function digest(o){
 const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(o)));
 return Array.from(new Uint8Array(h),n=>n.toString(16).padStart(2,'0')).join('');
}
export function command(o,op){
 try{shape(o,['id','requestId','expectedVersion',...limits[op]],[],'editor');}catch{deny(400,'invalid_editorial_command');}
 if(!itemId(o.id)||typeof o.requestId!=='string'||!uuid.test(o.requestId)||!Number.isSafeInteger(o.expectedVersion)||
   (op==='create'?o.expectedVersion!==0:o.expectedVersion<1||o.expectedVersion>=100)||
   (op==='review'&&(typeof o.witnessId!=='string'||!uuid.test(o.witnessId))))deny(400,'invalid_editorial_command');
 return o;
}
export async function readBody(request){
 if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!request.body)deny(400,'invalid_editorial_command');
 const r=request.body.getReader(), d=new TextDecoder('utf-8',{fatal:true});let size=0,raw='';
 try{
   for(;;){const {done,value}=await r.read();if(done)break;size+=value.length;if(size>24000){await r.cancel();deny(413,'editorial_body_too_large');}raw+=d.decode(value,{stream:true});}
   return JSON.parse(raw+d.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'invalid_editorial_command');}finally{r.releaseLock();}
}
export function prepareQuestion(input,id,revision,{types=['multiple_choice','discursive'],project=null}={}){
 try{
   shape(input,['title','difficulty','content','resolution','sources','classifications','issues'],typeof project==='function'?['assets']:[],'questão.editor');
   const q=validateQuestion({...input,schema:'salta.questao.v1',id,revision,scope:'official',assessmentId:null,state:'draft',discipline:'matematica',assets:input.assets??[]});
   const root=q.content, grouped=Object.hasOwn(root,'children');
   const structured=typeof project==='function'&&(grouped||Object.hasOwn(root,'interpretation')||Object.hasOwn(root,'stimulus'));
   if(structured){
     shape(root,['stem',grouped?'children':'response'],['interpretation','stimulus'],'questão.conteúdo');
     for(const child of root.children??[])shape(child,['id','stem','response'],['interpretation','stimulus'],'questão.subitem');
   }else shape(root,['stem','response'],[],'questão.conteúdo');
   const responseKinds=grouped?(root.children??[]).map(child=>child.response.kind):[root.response.kind];
   if(!responseKinds.every(kind=>types.includes(kind))||q.sources.length!==1||q.classifications.length!==1)
     deny(400,'unsupported_editorial_shape');
   const origin=q.sources[0],c=q.classifications[0];
   if(origin.author===null||origin.institution===null||origin.adapted||!verifiedOrigin(origin.url)||
      (origin.rights.evidence!==null&&!verifiedOrigin(origin.rights.evidence))||c.stage!=='ef'||
      c.curriculum.length!==1||c.curriculum[0].system!=='bncc'||c.curriculum[0].status!=='verified'||
      !verifiedOrigin(c.curriculum[0].evidence))deny(400,'invalid_synthetic_provenance');
   const response=q.content.response,baserow={id,revision,title:q.title,stage:c.stage,topic:c.topic,difficulty:q.difficulty,bncc:c.curriculum[0].code};
   // Reuse the unchanged catalog's strict public adapter and reject what it can't faithfully represent.
   const legacy=!structured&&!q.assets.length&&['multiple_choice','discursive'].includes(response.kind);
   const publicDoc=JSON.stringify(legacy?{kind:response.kind,stem:q.content.stem,
    choices:response.kind==='multiple_choice'?response.options.map(o=>({id:o.id,content:o.body})):[]}:project(q,baserow));
   if(typeof baserow.bncc!=='string'||!/^EF\d{2}MA\d{2}$/u.test(baserow.bncc))deny(400,'invalid_editorial_question');
   if(legacy)detail({...baserow,public_doc:publicDoc});
   const projection=JSON.stringify({title:q.title,stage:c.stage,topic:c.topic,difficulty:q.difficulty,bncc:c.curriculum[0].code,publicDoc});
   if(projection.length>16000)deny(400,'unsupported_editorial_shape');
   const terms=JSON.stringify([...new Set(q.title.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z0-9]{2,32}/gu)??[])].slice(0,64));
   return {q,projection,terms};
 }catch(e){
   if(e instanceof ContractError||e instanceof TypeError||e?.code==='catalog_record_invalid'||e?.message==='catalog_record_invalid')deny(400,'invalid_editorial_question');
   throw e;
 }
}
export function ready(q){
 // Review/publish D1 append remains the authority for exact stimulus readiness.
 // Pre-0007 triggers reject all refs, and 0007 installs the replacement and witness gate atomically.
 const liveRef=!!q.content.stimulus||q.content.children?.some(x=>!!x.stimulus);
 if(publicationBlocks(q).some(x=>!liveRef||x!=='stimulus_unavailable_or_unlicensed'))deny(409,'publication_blocked');
}
