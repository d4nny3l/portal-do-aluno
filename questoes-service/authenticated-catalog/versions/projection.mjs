import {deny} from '../authority.mjs';
const choice=new Set(['multiple_choice','multiple_answers']);
function textRuns(nodes){
 if(!Array.isArray(nodes)||nodes.some(n=>!['text','math'].includes(n.kind)))deny(409,'version_format_unsupported');
 return nodes.map(n=>({kind:n.kind,text:n.value}));
}
const record=r=>{
 const q=r.question,x=q.content.response;
 return {id:q.id,revision:q.revision,sourceKind:q.scope==='official'?'official':'authored',slotId:r.slotId,
   position:r.position,title:q.title,pointsMilli:r.pointsMilli,kind:x.kind,
   options:choice.has(x.kind)?x.options.map((o,i)=>({id:o.id,position:i+1,fixed:o.fixed===true,body:textRuns(o.body)})):[]};
};
export const context=s=>({draftId:s.assessmentId,draftVersion:s.revision,totalPointsMilli:s.totalPointsMilli,items:s.items.map(record)});
export function publicPlan(s,plan){
 const bySlot=new Map(s.items.map(item=>[item.slotId,record(item)]));
 return {draftId:s.assessmentId,draftVersion:s.revision,totalPointsMilli:s.totalPointsMilli,layout:plan.q4.status,
  warnings:plan.warnings.map(w=>({letter:w.letter,code:w.code})),
  versions:plan.versions.map(v=>({letter:v.letter,mode:v.mode,items:v.items.map(r=>{
   const original=bySlot.get(r.slotId);
   if(!original||original.id!==r.id||original.revision!==r.revision||original.pointsMilli!==r.pointsMilli)deny(409,'version_snapshot_invalid');
   const mapped=choice.has(original.kind)?r.responses[0].options.map(x=>{
    const o=original.options.find(y=>y.id===x.id);
    if(!o)deny(409,'version_snapshot_invalid');
    return {id:x.id,marker:x.marker,body:o.body};
   }):[];
   return {id:original.id,revision:original.revision,sourceKind:original.sourceKind,slotId:original.slotId,position:r.position,
    title:original.title,pointsMilli:original.pointsMilli,kind:original.kind,options:mapped};
  })}))};
}
