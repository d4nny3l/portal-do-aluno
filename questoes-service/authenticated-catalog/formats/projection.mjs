import {detail,summary} from '../queries.mjs';
import {deny} from '../authority.mjs';
import {RESPONSE_PRIMITIVES,publicPrimitive,preparePrimitive} from './response-primitives.mjs';

export const LEGACY=['multiple_choice','discursive'];
export const EXTENDED=['right_wrong','true_false','short_text','numeric','text_production',...RESPONSE_PRIMITIVES];
const schema='salta.questao.publica.v2';
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.trim().length>0&&v.length<=max&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v);
const fail=()=>deny(503,'catalog_record_invalid');
function stem(nodes){
 if(!Array.isArray(nodes)||nodes.length<1||nodes.length>20)fail();
 return nodes.map(n=>{
   if(exact(n,['kind','value'])&&n.kind==='text'&&text(n.value,2000))return {kind:'text',value:n.value};
   if(exact(n,['kind','syntax','value'])&&n.kind==='math'&&n.syntax==='plain'&&text(n.value,160)&&/^[-\p{L}\p{N} .,+*/^%=<>()≤≥≠−]+$/u.test(n.value))return {kind:'math',syntax:'plain',value:n.value};
   return fail();
 });
}
function safeShape(p,kind){
 if(RESPONSE_PRIMITIVES.includes(kind))return publicPrimitive(kind,p,stem);
 if(kind==='numeric'){
   if(!exact(p,['unit'])||(p.unit!==null&&!text(p.unit,80)))fail();
   return p.unit===null?{}:{unit:p.unit};
 }
 if(kind==='text_production'){
   if(!exact(p,['space'])||!exact(p.space,['kind','amount']))fail();
   const {kind:k,amount}=p.space;
   if(k==='open'?amount!==null:!['lines','box'].includes(k)||!Number.isSafeInteger(amount)||amount<1||amount>100)fail();
   return {space:{kind:k,amount}};
 }
 if(!exact(p,[]))fail();
 if(kind==='right_wrong')return {labels:['Certo','Errado']};
 if(kind==='true_false')return {labels:['Verdadeiro','Falso']};
 return {};
}
export function detailV2(r){
 let doc;try{doc=JSON.parse(r.public_doc);}catch{return fail();}
 if(!Object.hasOwn(doc??{},'schema')&&LEGACY.includes(doc?.kind))return detail(r);
 if(!exact(doc,['schema','kind','stem','presentation'])||doc.schema!==schema||!EXTENDED.includes(doc.kind))return fail();
 return {...summary(r),kind:doc.kind,stem:stem(doc.stem),presentation:safeShape(doc.presentation,doc.kind)};
}
export function projectV2(q,row){
 const r=q.content.response,kind=r.kind;
 if(!EXTENDED.includes(kind))fail();
 const presentation=RESPONSE_PRIMITIVES.includes(kind)?preparePrimitive(r,stem):kind==='numeric'?{unit:r.unit}:kind==='text_production'?{space:{kind:r.space.kind,amount:r.space.amount}}:{};
 const doc={schema,kind,stem:stem(q.content.stem),presentation};
 detailV2({...row,public_doc:JSON.stringify(doc)});
 return doc;
}
export function family(event){
 const projection=JSON.parse(event.projection);
 const doc=JSON.parse(projection.publicDoc);
 if(!Object.hasOwn(doc??{},'schema')&&LEGACY.includes(doc?.kind))return 'v1';
 if(doc?.schema===schema&&EXTENDED.includes(doc.kind))return 'v2';
 return fail();
}
