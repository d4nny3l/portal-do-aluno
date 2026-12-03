import {scopeValues} from '../authority.mjs';
import {snapshotSql,snapshotBind,sealSql} from './snapshot.mjs';
import {configured} from '../assembly/proposal.mjs';
export const algo='salta-q3-v1';
const key='owner_id=? AND institution_id=? AND class_id=? AND period_id=?';
const tuple=(a,s)=>[a.id,...scopeValues(s)];
const auth=`EXISTS(SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const proof=(a,s,g,now=Date.now())=>[a.id,a.epoch,now,...scopeValues(s),g.epoch,now];
export async function recipesEnabled(env,db){
 if(env.QUESTOES_VERSION_RECIPES_ENABLED!=='true'||env.QUESTOES_VERSION_PREVIEW_ENABLED!=='true'||!db?.batch||!configured(env.QUESTOES_VERSION_RECIPE_KEY))return false;
 const r=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE name IN ('qvp_recipes','qvp_draft_recent','qvp_no_replace','qvp_no_update','qvp_no_delete')").first();
 return r?.n===5;
}
export const publicMeta=x=>({id:x.id,draftId:x.draft_id,draftVersion:x.draft_version,savedAt:x.saved_at});
export const receipt=(db,a,s,g,id)=>db.prepare(`SELECT id,draft_id,draft_version,saved_at,fingerprint,request_id FROM qvp_recipes WHERE ${key} AND request_id=? AND ${auth}`)
 .bind(...tuple(a,s),id,...proof(a,s,g)).first();
export const item=(db,a,s,g,id)=>db.prepare(`SELECT * FROM qvp_recipes WHERE ${key} AND id=? AND ${auth}`)
 .bind(...tuple(a,s),id,...proof(a,s,g)).first();
export async function list(db,a,s,g,draft,before){
 const sql=`SELECT id,draft_id,draft_version,saved_at FROM qvp_recipes WHERE ${key} AND draft_id=? AND ${auth}
 ${before?'AND (saved_at,id)<(?,?)':''} ORDER BY saved_at DESC,id DESC LIMIT 11`;
 return (await db.prepare(sql).bind(...tuple(a,s),draft,...proof(a,s,g),...(before?[before.savedAt,before.id]:[])).all()).results;
}
export async function appendRecipe(db,a,s,g,x){
 // Actual atomic boundary: exact verified head snapshot CTE and immutable reference seals are conditions
 // of the single INSERT, not observations from an earlier asynchronous pass.
 const args=tuple(a,s), seals=JSON.stringify(x.seal), now=Date.now();
 const stmt=db.prepare(`${snapshotSql(false)}, incoming AS MATERIALIZED (SELECT * FROM json_each(?))
 INSERT INTO qvp_recipes(owner_id,institution_id,class_id,period_id,id,draft_id,draft_version,request_id,fingerprint,
  algorithm,config,sealed,canonical_hash,order_hash,ordering,saved_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM draft d
 WHERE d.version=? AND d.lane=? AND d.slot_schema=? AND (SELECT COUNT(*) FROM checked)=?
 AND NOT EXISTS(SELECT 1 FROM checked c LEFT JOIN incoming i ON c.ord=CAST(i.key AS INTEGER)
  WHERE i.key IS NULL OR ${sealSql}<>json(i.value) OR c.canonical IS NULL)
 AND NOT EXISTS(SELECT 1 FROM qvp_recipes WHERE ${key} AND (id=? OR request_id=?))
 AND (SELECT COUNT(*) FROM qvp_recipes WHERE ${key})<96`);
 return stmt.bind(...snapshotBind(a,s,g,x.draftId),seals,
  ...args,x.id,x.draftId,x.version,x.requestId,x.fingerprint,algo,JSON.stringify(x.config),seals,x.canonicalHash,x.orderHash,JSON.stringify(x.order),now,
  x.version,x.seal[0][1],x.seal[0][2],x.seal.length,...args,x.id,x.requestId,...args).run();
}
// Only logical coordinates survive. Public text is rehydrated from newly authorized exact content.
export function minimal(publicPlan){
 return {layout:publicPlan.layout,warnings:publicPlan.warnings,
 versions:publicPlan.versions.map(v=>({letter:v.letter,mode:v.mode,items:v.items.map(x=>({
  slotId:x.slotId,id:x.id,revision:x.revision,pointsMilli:x.pointsMilli,sourceKind:x.sourceKind,position:x.position,
  options:x.options.map(o=>({id:o.id,marker:o.marker}))
 }))}))};
}
