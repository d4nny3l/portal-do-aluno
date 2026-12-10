import {validId} from '../../../plataforma/salta-questoes/core/contract.mjs';
import {deny} from '../authority.mjs';
export const STRUCTURED_KIND='structured_question';
const has=(o,k)=>!!o&&typeof o==='object'&&Object.hasOwn(o,k);
function shape(value,required,optional=[]){
 if(!value||typeof value!=='object'||Array.isArray(value)||!required.every(k=>has(value,k))||
    !Object.keys(value).every(k=>required.includes(k)||optional.includes(k)))fail();
}
const fail=()=>deny(503,'catalog_record_invalid');
function ref(x){
 shape(x,['id','revision']);if(!validId(x.id)||!Number.isSafeInteger(x.revision)||x.revision<1||x.revision>100)fail();
 return {id:x.id,revision:x.revision};
}
const pin=o=>has(o,'stimulus')?{stimulus:ref(o.stimulus)}:{};
const hints=(root,group)=>[...(has(root,'interpretation')||(group&&root.items.some(x=>has(x,'interpretation')))?['text_interpretation']:[]),...(group?['items']:[]),...(has(root,'stimulus')||(group&&root.items.some(x=>has(x,'stimulus')))?['shared_stimulus']:[])];

export function decodeStructured(input,{nodes,response}){
 const grouped=input?.form==='ordered_items';
 if(!grouped&&input?.form!=='root_response')fail();
 shape(input,['form','wrappers',grouped?'items':'response'],['interpretation','stimulus']);
 if(grouped&&(!Array.isArray(input.items)||input.items.length<1||input.items.length>32))fail();
 const wrappers=hints(input,grouped);
 if(!wrappers.length||!Array.isArray(input.wrappers)||input.wrappers.length!==wrappers.length||
    !wrappers.every((v,i)=>v===input.wrappers[i]))fail();
 const view={form:input.form,wrappers,...pin(input),...(has(input,'interpretation')?{interpretation:nodes(input.interpretation)}:{})};
 function typed(x){
   shape(x,['kind','presentation']);
   return {kind:x.kind,presentation:response(x.kind,x.presentation)};
 }
 if(grouped){
   const ids=new Set();
   return {...view,items:input.items.map(child=>{
     shape(child,['id','stem','response'],['interpretation','stimulus']);
     if(!validId(child.id)||ids.has(child.id))fail();
     ids.add(child.id);
     return {id:child.id,stem:nodes(child.stem),...pin(child),...(has(child,'interpretation')?{interpretation:nodes(child.interpretation)}:{}),
       response:typed(child.response)};
   })};
 }
 return {...view,response:typed(input.response)};
}
export function encodeStructured(content,{nodes,response,decodeResponse}){
 const group=has(content,'children');
 const build=r=>({kind:r.kind,presentation:response(r)});
 const draft={form:group?'ordered_items':'root_response',...pin(content),
   ...(has(content,'interpretation')?{interpretation:nodes(content.interpretation)}:{}),
   ...(group?{items:content.children.map(child=>({id:child.id,stem:nodes(child.stem),...pin(child),
      ...(has(child,'interpretation')?{interpretation:nodes(child.interpretation)}:{}),response:build(child.response)}))}:{response:build(content.response)})};
 draft.wrappers=hints(draft,group);
 return decodeStructured(draft,{nodes,response:decodeResponse});
}
