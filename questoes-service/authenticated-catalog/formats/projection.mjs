import {detail,summary} from '../queries.mjs';
import {deny} from '../authority.mjs';
import {STRUCTURED_KIND,decodeStructured,encodeStructured} from './structured-projection.mjs';
import {RESPONSE_PRIMITIVES,publicPrimitive,preparePrimitive} from './response-primitives.mjs';

export const LEGACY=['multiple_choice','discursive'];
export const EXTENDED=['right_wrong','true_false','short_text','numeric','text_production',...RESPONSE_PRIMITIVES];
import {MEDIA_KIND,inventory,mediaNodes} from './media/projection.mjs';
const schema='salta.questao.publica.v2';
export const PUBLISHED_KINDS=Object.freeze([...EXTENDED,STRUCTURED_KIND,MEDIA_KIND]);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.trim().length>0&&v.length<=max&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v);
const fail=()=>deny(503,'catalog_record_invalid');
export function stem(nodes){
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
 if(!exact(doc,['schema','kind','stem','presentation'])||doc.schema!==schema||!PUBLISHED_KINDS.includes(doc.kind))return fail();
 if(doc.kind===MEDIA_KIND){
   const checked=checkMediaShape(doc.presentation);
   return {...summary(r),kind:doc.kind,stem:mediaNodes(doc.stem,stem,{stored:true}),presentation:checked};
 }
 const presentation=doc.kind===STRUCTURED_KIND?decodeStructured(doc.presentation,{nodes:stem,response:decodeResponse}):safeShape(doc.presentation,doc.kind);
 return {...summary(r),kind:doc.kind,stem:stem(doc.stem),presentation};
}
function decodeResponse(kind,presentation){
 if(kind==='multiple_choice'){
   if(!exact(presentation,['options'])||![4,5].includes(presentation.options?.length))return fail();
   return publicPrimitive('multiple_answers',presentation,stem);
 }
 if(kind==='discursive')return safeShape(presentation,'text_production');
 if(!EXTENDED.includes(kind))return fail();
 if(kind==='right_wrong'||kind==='true_false'){
   const labels=kind==='right_wrong'?['Certo','Errado']:['Verdadeiro','Falso'];
   if(!exact(presentation,['labels'])||!Array.isArray(presentation.labels)||presentation.labels.length!==2||
     !labels.every((x,i)=>presentation.labels[i]===x))return fail();
   return {labels};
 }
 if(kind==='numeric'&&exact(presentation,[]))return {};
 return safeShape(presentation,kind);
}
function encodeResponse(r){
 if(r.kind==='multiple_choice')return decodeResponse(r.kind,{options:r.options.map(x=>({id:x.id,body:x.body}))});
 if(r.kind==='discursive')return decodeResponse(r.kind,{space:{kind:r.space.kind,amount:r.space.amount}});
 if(r.kind==='right_wrong'||r.kind==='true_false')return safeShape({},r.kind);
 if(!EXTENDED.includes(r.kind))return fail();
 if(RESPONSE_PRIMITIVES.includes(r.kind))return preparePrimitive(r,stem);
 if(r.kind==='numeric')return safeShape({unit:r.unit},r.kind);
 if(r.kind==='text_production')return safeShape({space:{kind:r.space.kind,amount:r.space.amount}},r.kind);
 return safeShape({},r.kind);
}
function checkMediaShape(p){
 if(Array.isArray(p?.wrappers)&&p.wrappers.length===0){
   if(!exact(p,['form','wrappers','response'])||p.form!=='root_response'||!exact(p.response,['kind','presentation']))return fail();
   return {form:'root_response',wrappers:[],response:{kind:p.response.kind,presentation:decodeResponse(p.response.kind,p.response.presentation)}};
 }
 return decodeStructured(p,{nodes:stem,response:decodeResponse});
}
export function projectV2(q,row){
 if(q.assets.length){
   inventory(q,'question');
   const c=q.content;
   const wrapped=['interpretation','children','stimulus'].some(k=>Object.hasOwn(c,k));
   const presentation=wrapped?encodeStructured(c,{nodes:stem,response:encodeResponse,decodeResponse}):
     {form:'root_response',wrappers:[],response:{kind:c.response.kind,presentation:encodeResponse(c.response)}};
   const doc={schema,kind:MEDIA_KIND,stem:mediaNodes(c.stem,stem),presentation};
   detailV2({...row,public_doc:JSON.stringify(doc)});
   return doc;
 }
 if(Object.hasOwn(q.content,'children')||Object.hasOwn(q.content,'interpretation')||Object.hasOwn(q.content,'stimulus')){
   const doc={schema,kind:STRUCTURED_KIND,stem:stem(q.content.stem),
     presentation:encodeStructured(q.content,{nodes:stem,response:encodeResponse,decodeResponse})};
   detailV2({...row,public_doc:JSON.stringify(doc)});
   return doc;
 }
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
 if(doc?.schema===schema&&PUBLISHED_KINDS.includes(doc.kind))return 'v2';
 return fail();
}
