import {scopeValues} from '../authority.mjs';
import {summary,V1_KIND_SQL} from '../queries.mjs';
import {PUBLISHED_KINDS} from './projection.mjs';
import {mediaEligible} from './media/reader.mjs';
import {usableStimuli,refSQL} from './stimulus-read.mjs';

const scopeSQL='v.institution_id=? AND v.class_id=? AND v.period_id=?';
const joins=` JOIN qac_live l ON l.institution_id=v.institution_id AND l.class_id=v.class_id AND l.period_id=v.period_id AND l.id=v.id AND l.revision=v.revision AND l.state='active'
 JOIN qac_scopes s ON s.institution_id=v.institution_id AND s.class_id=v.class_id AND s.period_id=v.period_id
 JOIN qac_grants g ON g.institution_id=v.institution_id AND g.class_id=v.class_id AND g.period_id=v.period_id
 JOIN qac_principals a ON a.id=g.principal_id`;
// Trusted build-time enum; no request or database value is interpolated as SQL.
const v2Kinds=PUBLISHED_KINDS.map(x=>"'"+x+"'").join(',');
const extendedSQL="(json_extract(v.public_doc,'$.schema')='salta.questao.publica.v2' AND json_type(v.public_doc,'$.stem')='array' AND json_type(v.public_doc,'$.presentation')='object' AND json_extract(v.public_doc,'$.kind') IN ("+v2Kinds+"))";
const lane="("+V1_KIND_SQL+" OR "+extendedSQL+")";
const gate=`s.generation=? AND g.principal_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>? AND a.epoch=? AND a.enabled=1 AND a.expires_at>?`;
const gated=(actor,grant)=>[grant.generation,actor.id,grant.epoch,Date.now(),actor.epoch,Date.now()];
const select='v.id,v.revision,v.title,v.stage,v.topic,v.difficulty,v.bncc';
export async function searchV2(db,actor,scope,grant,query,after,adopted=false,media=false){
 const indexed=['bncc','topic','stage','difficulty'].find(name=>query[name]!==null);
 const clauses=[scopeSQL,gate,lane,usableStimuli(adopted),mediaEligible(media,adopted,refSQL('v.public_doc')),'v.id>?'], args=[...scopeValues(scope),...gated(actor,grant),after];
 for(const name of ['stage','topic','difficulty','bncc']){
   if(query[name]!==null){clauses.push('v.'+name+'=?');args.push(query[name]);}
 }
 if(query.permanentId!==null){clauses.push('v.id=?');args.push(query.permanentId);}
 for(const term of query.terms){
  clauses.push(`EXISTS (SELECT 1 FROM qac_terms t WHERE t.institution_id=v.institution_id
    AND t.class_id=v.class_id AND t.period_id=v.period_id AND t.id=v.id AND t.revision=v.revision
    AND t.term>=? AND t.term<?)`);
  args.push(term,term+'\uffff');
 }
 const index=indexed?' INDEXED BY qac_'+indexed:'';
 const {results}=await db.prepare(`SELECT ${select},json_extract(v.public_doc,'$.kind') AS kind FROM qac_versions v${index}${joins} WHERE ${clauses.join(' AND ')} ORDER BY v.id LIMIT ?`)
  .bind(...args,query.limit+1).all();
 return {items:results.slice(0,query.limit).map(r=>({...summary(r),kind:r.kind})),more:results.length>query.limit};
}
export function pinnedV2(db,actor,scope,grant,pin,adopted=false,media=false){
 return db.prepare(`SELECT ${select},v.public_doc FROM qac_versions v${joins}
    WHERE ${scopeSQL} AND ${gate} AND ${lane} AND ${usableStimuli(adopted)} AND ${mediaEligible(media,adopted,refSQL('v.public_doc'))} AND v.id=? AND v.revision=? LIMIT 1`)
   .bind(...scopeValues(scope),...gated(actor,grant),pin.item,pin.revision).first();
}
