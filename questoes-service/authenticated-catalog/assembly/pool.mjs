import {deny,scopeValues} from '../authority.mjs';
import {ELIGIBLE_CTES} from '../composer/eligibility-v2.mjs';
import {selectOfficial} from '../../../plataforma/salta-questoes/core/assembly.mjs';

const MAX=128;
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const topic=/^[a-z][a-z0-9-]{0,63}$/u,bncc=/^(EF\d{2}MA\d{2}|EM\d{2}MAT\d{3})$/u;
const clean=x=>typeof x==='string'&&x.length>0&&x.trim()===x&&x.length<=150&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const difficulties=['facil','media','dificil','avancada'];
export function criteria(input){
 if(!exact(input,['draftId','version','discipline','pointsMills','quotas'])||!uuid.test(input.draftId??'')||
    !integer(input.version,1,499)||input.discipline!=='matematica'||!integer(input.pointsMills,1,1000000)||
    !Array.isArray(input.quotas)||input.quotas.length<1||input.quotas.length>12)deny(400,'invalid_assembly_criteria');
 const quotas=input.quotas.map((q,i)=>{
   if(!exact(q,['count','topic','difficulty','skill'])||!integer(q.count,1,24)||(q.topic!==null&&(typeof q.topic!=='string'||!topic.test(q.topic)))||
      (q.difficulty!==null&&!difficulties.includes(q.difficulty)))deny(400,'invalid_assembly_criteria');
   const skill=q.skill;
   if(skill!==null&&(!exact(skill,['system','code','matrix','revision'])||skill.system!=='bncc'||!bncc.test(skill.code??'')||
     !clean(skill.matrix)||!clean(skill.revision)))deny(400,'invalid_assembly_skill');
   const filter={...(q.topic!==null?{topic:q.topic}:{}),...(q.difficulty!==null?{difficulty:q.difficulty}:{}),
    ...(skill!==null?{curriculum:{system:'bncc',code:skill.code,matrix:skill.matrix,revision:skill.revision}}:{})};
   return {id:'quota-'+(i+1),count:q.count,filter};
 });
 const count=quotas.reduce((n,x)=>n+x.count,0);
 if(count>24)deny(400,'assembly_draft_capacity');
 return {draftId:input.draftId,version:input.version,discipline:'matematica',pointsMills:input.pointsMills,quotas,count};
}
// First intersect exact publication/scope + all requested official classification tuples.
// The canonical body stays in D1/Worker; no browser DTO includes it or witness details.
const BASE=`WITH verified_candidates AS NOT MATERIALIZED (
 SELECT v.institution_id,v.class_id,v.period_id,v.id,v.revision,v.title,e.question
 FROM qac_live l JOIN qac_versions v USING(institution_id,class_id,period_id,id,revision)
 JOIN qed_events e ON e.institution_id=v.institution_id AND e.class_id=v.class_id AND e.period_id=v.period_id
   AND e.item_id=v.id AND e.revision=v.revision AND e.affected_revision=v.revision AND e.action='publish'
 JOIN qed_witnesses w ON w.id=e.witness AND w.institution_id=e.institution_id AND w.class_id=e.class_id AND w.period_id=e.period_id
   AND w.item_id=e.item_id AND w.revision=e.revision AND w.digest=e.digest
 WHERE l.institution_id=? AND l.class_id=? AND l.period_id=? AND l.state='active'
  AND json_extract(e.projection,'$.publicDoc')=v.public_doc AND json_extract(e.question,'$.discipline')='matematica'
  AND json_extract(e.question,'$.scope')='official'
  AND EXISTS(SELECT 1 FROM qac_scopes g WHERE g.institution_id=l.institution_id AND g.class_id=l.class_id AND g.period_id=l.period_id AND g.generation=?)
 ), matched_candidates AS MATERIALIZED (
 SELECT v.* FROM verified_candidates v
 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) skip WHERE skip.value=v.id)
 AND EXISTS(SELECT 1 FROM json_each(?) quota 
  JOIN json_each(v.question,'$.classifications') c
  WHERE (json_type(quota.value,'$.filter.topic') IS NULL OR json_extract(quota.value,'$.filter.topic')=json_extract(c.value,'$.topic'))
   AND (json_type(quota.value,'$.filter.difficulty') IS NULL OR json_extract(quota.value,'$.filter.difficulty')=json_extract(v.question,'$.difficulty'))
   AND EXISTS(SELECT 1 FROM json_each(c.value,'$.curriculum') k
    WHERE json_extract(k.value,'$.system')='bncc' AND json_extract(k.value,'$.status')='verified'
     AND (json_type(quota.value,'$.filter.curriculum') IS NULL OR (
       json_extract(k.value,'$.code')=json_extract(quota.value,'$.filter.curriculum.code')
       AND json_extract(k.value,'$.matrix')=json_extract(quota.value,'$.filter.curriculum.matrix')
       AND json_extract(k.value,'$.revision')=json_extract(quota.value,'$.filter.curriculum.revision')))))
 ORDER BY v.id LIMIT ?
 ), requested AS MATERIALIZED (
 SELECT institution_id,class_id,period_id,id,revision FROM matched_candidates
 ), ${ELIGIBLE_CTES}
 SELECT v.id,v.revision,v.title,v.question,p.attachment,NULL AS poolCount FROM matched_candidates v
 JOIN eligible_pins p USING(id,revision) WHERE (?=1 OR p.attachment='legacy')
 UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,COUNT(*) FROM matched_candidates ORDER BY id`;
export async function candidatePool(db,scope,grant,existing,quotas,extended,ceiling=MAX){
 if(!Number.isSafeInteger(ceiling)||ceiling<1||ceiling>MAX)throw Error('candidate_limit_configuration');
 const {results}=await db.prepare(BASE).bind(...scopeValues(scope),grant.generation,JSON.stringify(existing),JSON.stringify(quotas),ceiling+1,extended?1:0).all();
 const totals=results.filter(r=>r.id===null);
 if(totals.length!==1)deny(503,'assembly_catalog_incoherent');
 if(totals[0].poolCount>ceiling)deny(409,'assembly_pool_bound');
 const rows=results.filter(r=>r.id!==null);
 if(new Set(rows.map(r=>r.id)).size!==rows.length)deny(503,'assembly_catalog_incoherent');
 return rows;
}
export function choices(rows){
 const topics=new Set(),skills=new Map();
 for(const r of rows){
   const q=JSON.parse(r.question);
   for(const c of q.classifications){
     if(typeof c.topic==='string'&&topic.test(c.topic))topics.add(c.topic);
     for(const k of c.curriculum)if(k.status==='verified'&&k.system==='bncc'&&bncc.test(k.code)&&clean(k.matrix)&&clean(k.revision)){
       const p={system:'bncc',code:k.code,matrix:k.matrix,revision:k.revision};skills.set(JSON.stringify(p),p);
     }
   }
 }
 return {topics:[...topics].sort(),skills:[...skills.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>v),
  difficulties:[...difficulties]};
}
export function match({actor,rows,criteria,existing,seed}){
 const byId=new Map(rows.map(r=>[r.id,r]));
 const out=selectOfficial({actor,candidates:rows.map(x=>({...JSON.parse(x.question),state:'published'})),
  publications:rows.map(x=>({id:x.id,revision:x.revision,state:'active'})),quotas:criteria.quotas,seed,existingIds:existing});
 if(!out)deny(403,'teacher_required');
 const found=out.items.map(x=>({quotaId:x.quotaId,id:x.id,revision:x.revision,title:byId.get(x.id).title,attachment:byId.get(x.id).attachment}));
 const counts=criteria.quotas.map(q=>{
   const n=found.filter(i=>i.quotaId===q.id).length;return {id:q.id,requested:q.count,found:n,missing:q.count-n};
 });
 return {complete:out.complete,found,counts};
}
