import {deny} from '../authority.mjs';
function runs(nodes){
 if(!Array.isArray(nodes)||!nodes.length||nodes.some(n=>n.kind!=='text'&&(n.kind!=='math'||n.syntax!=='plain')))deny(409,'a4_format_unsupported');
 return nodes.map(n=>({kind:n.kind,text:n.value,...(n.kind==='text'&&n.emphasis?{emphasis:n.emphasis}:{})}));
}
export function display(read,letter){
 const variant=read.logical.versions.find(x=>x.letter===letter),map=new Map(read.snapshot.items.map(x=>[x.slotId,x.question]));
 const items=variant.items.map((row,i)=>{
  const q=map.get(row.slotId),r=q?.content.response,shown=row.responses[0];
  if(!r||!['multiple_choice','discursive'].includes(r.kind)||r.kind==='discursive'&&r.space?.kind!=='lines')deny(409,'a4_format_unsupported');
  const choices=r.kind==='multiple_choice'?shown.options.map(o=>{
   const match=r.options.find(a=>a.id===o.id);if(!match)deny(409,'a4_format_unsupported');
   return {marker:o.marker,body:runs(match.body)};
  }):[];
  return {slotId:row.slotId,stem:runs(q.content.stem),marker:String(i+1).padStart(2,'0')+'.',
    choices,lines:r.kind==='discursive'?r.space.amount:0};
 });
 if(new TextEncoder().encode(JSON.stringify(items)).length>220000)deny(409,'a4_capacity');
 return {variant,items};
}
