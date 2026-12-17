import {validId} from '../../../plataforma/salta-questoes/core/contract.mjs';
import {deny} from '../authority.mjs';

export const RESPONSE_PRIMITIVES=Object.freeze(['multiple_answers','ordering','blanks','matching']);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const fail=()=>deny(503,'catalog_record_invalid');

function sequence(values,min,max,project){
 if(!Array.isArray(values)||values.length<min||values.length>max)fail();
 const ids=new Set();
 return values.map(x=>{
   const out=project(x);
   if(!validId(out.id)||ids.has(out.id))fail();
   ids.add(out.id);
   return out;
 });
}
const optionProjection=(values,nodes)=>sequence(values,2,32,item=>{
 if(!exact(item,['id','body']))fail();
 return {id:item.id,body:nodes(item.body)};
});
export function publicPrimitive(kind,presentation,nodes){
 if(kind==='multiple_answers'||kind==='ordering'){
   if(!exact(presentation,['options']))fail();
   return {options:optionProjection(presentation.options,nodes)};
 }
 if(kind==='matching'){
   if(!exact(presentation,['left','right']))fail();
   return {left:optionProjection(presentation.left,nodes),right:optionProjection(presentation.right,nodes)};
 }
 if(kind==='blanks'){
   if(!exact(presentation,['fields']))fail();
   return {fields:sequence(presentation.fields,1,24,field=>{
     if(!exact(field,['id','label'])||typeof field.label!=='string'||field.label.trim().length===0||field.label.length>240||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(field.label))fail();
     return {id:field.id,label:field.label};
   })};
 }
 return fail();
}
export function preparePrimitive(response,nodes){
 const choices=x=>x.map(o=>({id:o.id,body:o.body}));
 if(response.kind==='multiple_answers'||response.kind==='ordering')
   return publicPrimitive(response.kind,{options:choices(response.options)},nodes);
 if(response.kind==='matching')
   return publicPrimitive(response.kind,{left:choices(response.left),right:choices(response.right)},nodes);
 if(response.kind==='blanks')
   return publicPrimitive(response.kind,{fields:response.fields.map(x=>({id:x.id,label:x.label}))},nodes);
 return fail();
}
