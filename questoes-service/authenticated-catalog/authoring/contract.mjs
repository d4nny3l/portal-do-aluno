import {deny,CatalogFault} from '../authority.mjs';
import {validateQuestion,ContractError} from '../../../plataforma/salta-questoes/core/contract.mjs';
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const qid=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
export const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const text=(value,max,{empty=false,formula=false}={})=>{
 if(typeof value!=='string')deny(400,'authored_input_invalid');
 let s=value.normalize('NFC').trim();
 if((!empty&&!s)||[...s].length>max||/[\p{Cf}\p{Cs}]/u.test(s))deny(400,'authored_input_invalid');
 if(formula){
  s=s.replace(/\s*([<>])\s*/gu,' $1 ').trim().replace(/\s+/gu,' ');
  if(s.length>max||!/^[\p{L}\p{N} .,+*/^%=<>()≤≥≠−-]*$/u.test(s))deny(400,'authored_formula_invalid');
 }else if(/[<>\p{Cc}]/u.test(s))deny(400,'authored_input_invalid');
 return s;
};
const tx=value=>({kind:'text',value});
export function authored(input,draftId,id,revision){
 if(!exact(input,['title','stem','math','response']))deny(400,'authored_input_invalid');
 const title=text(input.title,120),stem=[tx(text(input.stem,1200))],math=text(input.math,160,{empty:true,formula:true});
 if(math)stem.push({kind:'math',syntax:'plain',value:math});
 const r=input.response;
 let response;
 if(r?.kind==='multiple_choice'){
   if(!exact(r,['kind','options','correct'])||!Array.isArray(r.options)||r.options.length<2||r.options.length>5||
      !integer(r.correct,0,r.options.length-1))deny(400,'authored_key_required');
   const optionIds=r.options.map((_,i)=>'op-'+(i+1));
   response={kind:r.kind,options:r.options.map((value,i)=>({id:optionIds[i],body:[tx(text(value,320))]})),correct:[optionIds[r.correct]]};
 }else if(r?.kind==='discursive'){
   if(!exact(r,['kind','expected','criteria','space'])||!Array.isArray(r.criteria)||r.criteria.length>12||!exact(r.space,['kind','amount'])||
    !['open','lines','box'].includes(r.space.kind)||(r.space.kind==='open'?r.space.amount!==null:!integer(r.space.amount,1,30)))deny(400,'authored_space_invalid');
   const expected=text(r.expected,900,{empty:true}),criteria=r.criteria.map(v=>text(v,180));
   if(!expected&&!criteria.length)deny(400,'authored_rubric_required');
   response={kind:r.kind,expected:expected?[tx(expected)]:null,criteria,space:{kind:r.space.kind,amount:r.space.amount}};
 }else deny(400,'authored_type_invalid');
 try{
  return validateQuestion({schema:'salta.questao.v1',id,revision,scope:'assessment',assessmentId:draftId,state:'draft',
   discipline:'matematica',difficulty:null,title,content:{stem,response},resolution:null,sources:[],assets:[],classifications:[],issues:[]});
 }catch(e){if(e instanceof ContractError)deny(400,'authored_input_invalid');throw e;}
}
export function safeEdit(record){
 const q=JSON.parse(record.body),s=q.content.stem,r=q.content.response;
 return {id:q.id,revision:q.revision,title:q.title,stem:s[0].value,math:s[1]?.value??'',
  response:r.kind==='multiple_choice'?{kind:r.kind,options:r.options.map(x=>x.body[0].value)}:
  {kind:r.kind,space:{kind:r.space.kind,amount:r.space.amount}}};
}
export async function json(req){
 if(!req.body||req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')deny(400,'authored_input_invalid');
 const reader=req.body.getReader(),d=new TextDecoder('utf-8',{fatal:true});let raw='',n=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;
   if(n>23000){await reader.cancel();deny(413,'authored_body_large');}raw+=d.decode(value,{stream:true});}
  return JSON.parse(raw+d.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'authored_input_invalid');}finally{reader.releaseLock();}
}
export const hash=async x=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x))))]
 .map(v=>v.toString(16).padStart(2,'0')).join('');
