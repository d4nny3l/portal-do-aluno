import {deny,scopeValues} from '../authority.mjs';
import {stem} from './projection.mjs';
import {MEDIA_KIND,mediaNodes} from './media/projection.mjs';
export async function stimulusSchema(db){
 const marker=await db.prepare("SELECT 1 AS ready WHERE EXISTS(SELECT 1 FROM sqlite_schema WHERE type='view' AND name='qst_current') AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='qst_question_guard')").first();
 return marker?.ready===1;
}
export const refSQL=(doc)=>"SELECT json_extract("+doc+",'$.presentation.stimulus.id') AS id,json_extract("+doc+",'$.presentation.stimulus.revision') AS rev WHERE json_type("+doc+",'$.presentation.stimulus')='object' UNION SELECT json_extract(c.value,'$.stimulus.id'),json_extract(c.value,'$.stimulus.revision') FROM json_each("+doc+",'$.presentation.items') c WHERE json_type(c.value,'$.stimulus')='object'";
export const usableStimuli=(adopted)=>adopted
 ? "NOT EXISTS(SELECT 1 FROM ("+refSQL("v.public_doc")+") pin WHERE NOT EXISTS(SELECT 1 FROM qst_current s WHERE s.institution_id=v.institution_id AND s.class_id=v.class_id AND s.period_id=v.period_id AND s.stimulus_id=pin.id AND s.revision=pin.rev))"
 : "NOT EXISTS(SELECT 1 FROM json_each(v.public_doc,'$.presentation.wrappers') wrapper WHERE wrapper.value='shared_stimulus')";
export async function materializeStimuli(db,scope,item,adopted){
 if(!['structured_question',MEDIA_KIND].includes(item.kind)||!item.presentation.wrappers.includes('shared_stimulus'))return item;
 if(!adopted)deny(404,'item_not_found');
 const root=item.presentation,children=root.items??[];
 const refs=[...new Map([root,...children].filter(x=>x.stimulus).map(x=>{
   const s=x.stimulus;return [JSON.stringify([s.id,s.revision]),s];
 })).values()];
 const {results}=await db.prepare("SELECT stimulus_id,revision,public_body FROM qst_current s JOIN json_each(?) j ON s.stimulus_id=json_extract(j.value,'$.id') AND s.revision=json_extract(j.value,'$.revision') WHERE s.institution_id=? AND s.class_id=? AND s.period_id=?")
  .bind(JSON.stringify(refs),...scopeValues(scope)).all();
 if(results.length!==refs.length)deny(404,'item_not_found');
 const add=x=>{
   if(!x.stimulus)return x;
   const s=results.find(r=>r.stimulus_id===x.stimulus.id&&r.revision===x.stimulus.revision);
   if(!s)deny(404,'item_not_found');
   return {...x,stimulus:{id:s.stimulus_id,revision:s.revision,body:mediaNodes(JSON.parse(s.public_body),stem,{stored:true})}};
 };
 return {...item,presentation:add({...root,...(root.items?{items:children.map(add)}:{})})};
}
