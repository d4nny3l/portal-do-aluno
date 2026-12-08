import {custodyCall,prepareCustody,confirmCustody,finishCustody,certifyRollback} from './custody-client.mjs';
import {exact,opaqueId,uuid,validateDefinition,MULTI_KEY_SCHEMA} from './definition.mjs';
import {seal,open,operationMac} from './crypto.mjs';

import {ASSESSMENT_LIFECYCLE_VERSION} from '../corretor/v2/assessments/lifecycle.mjs';

class Failure extends Error { constructor(status,code,message) { super(message); this.status=status; this.code=code; } }
const deny = (status,code,message) => { throw new Failure(status,code,message); };
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const rowScope = row => ({institutionId:row.institution_id,classId:row.class_id,periodId:row.period_id});
const checkRevision = n => { if (!Number.isSafeInteger(n) || n<0) throw new TypeError('Revisão inválida.'); };
function checkScope(p) { for (const field of ['institutionId','classId','periodId']) if (!opaqueId(p[field])) throw new TypeError('Escopo inválido.'); }
async function body(request) {
 if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') deny(415,'json_required','Envie JSON.');
 const reader=request.body?.getReader(); if (!reader) throw new TypeError('Corpo ausente.');
 const chunks=[]; let size=0;
 for (;;) { const {done,value}=await reader.read(); if (done) break; size+=value.length; if (size>1_000_000) { await reader.cancel(); deny(413,'too_large','A avaliação excede o limite.'); } chunks.push(value); }
 const bytes=new Uint8Array(size); let offset=0; for (const c of chunks) { bytes.set(c,offset); offset+=c.length; }
 try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); } catch { throw new TypeError('JSON inválido.'); }
}
async function principal(request,env,db) {
 if (!env.AUTH?.fetch) deny(503,'auth_unavailable','A autenticação está indisponível.');
 const cookie=request.headers.get('Cookie');
 if (!cookie || cookie.length>8192) deny(401,'session_required','Entre pela SALTA.');
 let response;
 try { response=await env.AUTH.fetch(new Request(env.PORTAL_ORIGIN+'/session',{headers:{Cookie:cookie,Origin:env.PORTAL_ORIGIN},signal:AbortSignal.timeout(4000)})); }
 catch { deny(503,'auth_unavailable','Não foi possível verificar a sessão.'); }
 if (response.status===401) deny(401,'session_expired','A sessão SALTA expirou.');
 if (!response.ok) deny(503,'auth_unavailable','Não foi possível verificar a sessão.');
 const result=await response.json().catch(()=>null);
 if (result?.ok!==true || result.authenticated!==true || typeof result.user!=='string' || !result.user || result.user.length>120) deny(401,'invalid_session','Sessão inválida.');
 const actor=await db.prepare("SELECT id,epoch FROM av_principals WHERE issuer='salta-auth' AND auth_user=? AND role='teacher' AND enabled=1 AND expires_at>?").bind(result.user,Date.now()).first();
 if (!actor) deny(403,'teacher_not_provisioned','Docente sem autorização para o banco.');
 return actor;
}
async function grant(db,actor,scope) {
 const result=await db.prepare('SELECT epoch FROM av_grants WHERE principal_id=? AND institution_id=? AND class_id=? AND period_id=? AND enabled=1 AND expires_at>?').bind(actor.id,scope.institutionId,scope.classId,scope.periodId,Date.now()).first();
 if (!result) deny(403,'scope_denied','Instituição, turma ou período não autorizado.');
 return result;
}
async function purposeReady(db) {
 const row=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE name IN ('avs_native_seals','avs_seal_no_update','avs_seal_no_delete','avs_seal_no_replace','avs_sealed_selection','avs_sealed_source_update','avs_sealed_revision_delete','avs_sealed_root_delete')").first();
 if(row?.n!==0&&row?.n!==8)deny(503,'purpose_schema_incomplete','Proteção de finalidade indisponível.');
 return row?.n===8;
}
const publicFilter=(purposed,col)=>purposed?` AND NOT EXISTS(SELECT 1 FROM avs_native_seals h WHERE h.assessment_id=${col})`:'';
async function assertOrdinary(db,ring,id) {
 if(ring.purposed&&await db.prepare('SELECT 1 FROM avs_native_seals WHERE assessment_id=?').bind(id).first())deny(404,'not_found','Avaliação não encontrada.');
}
async function root(db,actor,id,{purposed=false,internal=false}={}) {
 const result=await db.prepare('SELECT * FROM av_assessments WHERE id=? AND owner_id=?'+publicFilter(purposed&&!internal,'av_assessments.id')).bind(id,actor.id).first();
 if (!result) deny(404,'not_found','Avaliação não encontrada.');
 result.grant=await grant(db,actor,rowScope(result)); return result;
}
// Evaluated again INSIDE every mutation batch. Auth sessions remain owned by Auth;
// there is no cross-service distributed transaction with logout (see contract).
function guard(actor,scope,g,deadline=null) {
 return {sql:`${deadline!==null?"CAST(unixepoch('subsec')*1000 AS INTEGER)<=? AND ":''}EXISTS(SELECT 1 FROM av_principals p JOIN av_grants g ON g.principal_id=p.id WHERE p.id=? AND p.role='teacher' AND p.enabled=1 AND p.epoch=? AND p.expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER) AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.enabled=1 AND g.epoch=? AND g.expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER))`,
  args:[...(deadline!==null?[deadline]:[]),actor.id,actor.epoch,scope.institutionId,scope.classId,scope.periodId,g.epoch]};
}
async function load(db,actor,ring,id,revision,internal=false) {
 const a=await root(db,actor,id,{purposed:ring.purposed,internal}), n=revision??a.current_revision;
 if(ring.lifecycle&&n!==a.current_revision) deny(410,'revision_replaced','Esta definição foi substituída. Reabra e selecione a avaliação.');
 const r=await db.prepare('SELECT * FROM av_revisions WHERE assessment_id=? AND revision=?').bind(id,n).first();
 if (!r) deny(404,'revision_not_found','Revisão não encontrada.');
 const record={id,ownerId:actor.id,...rowScope(a),revision:r.revision,status:r.status,manifestHash:r.manifest_hash,keyVersion:r.key_version};
 let checked;
 try {
  const definition=await open(ring,record,JSON.parse(r.encrypted_json));
  checked=validateDefinition(definition);
  if (checked.definition.manifest.contentHash!==record.manifestHash) throw Error('Manifest binding mismatch');
 } catch { deny(503,'record_unavailable','Não foi possível autenticar ou recuperar esta revisão.'); }
 return {...record,...checked,archived:a.state==='archived'};
}
async function replay(db,actor,ring,requestId,operation,internal=false) {
 if (!uuid(requestId)) throw new TypeError('Identificador de operação inválido.');
 const previous=await db.prepare('SELECT * FROM av_requests WHERE owner_id=? AND request_id=?').bind(actor.id,requestId).first();
 if (!previous) return null;
 if (previous.body_mac!==await operationMac(ring,previous.key_version,operation)) deny(409,'idempotency_conflict','Esta operação já foi usada com outro conteúdo.');
 await confirmCustody(ring,actor,previous,operation);
 const receipt=JSON.parse(previous.receipt_json);
 if(ring.lifecycle){
  const fence=await db.prepare('SELECT * FROM av_lifecycle_fences WHERE assessment_id=? AND owner_id=?').bind(previous.assessment_id,actor.id).first();
  if(fence){await grant(db,actor,rowScope(fence));
   if(fence.deleted&&!receipt.deleted)deny(410,'assessment_deleted','Esta avaliação foi excluída.');
   if(!receipt.deleted&&previous.revision<fence.revision_floor)deny(409,'operation_superseded','A operação foi substituída. Reabra a avaliação atual.');
  }
  if(!receipt.deleted)await root(db,actor,previous.assessment_id,{purposed:ring.purposed,internal});
 }else await root(db,actor,previous.assessment_id,{purposed:ring.purposed,internal});
 return json({...receipt,replayed:true});
}
async function commit(db,actor,ring,p,operation,statements,receipt) {
 const version=ring.active, mac=await operationMac(ring,version,operation);
 statements.push(db.prepare('INSERT INTO av_requests(owner_id,request_id,body_mac,key_version,assessment_id,revision,receipt_json) VALUES(?,?,?,?,?,?,?)').bind(actor.id,p.requestId,mac,version,receipt.id,receipt.revision,JSON.stringify(receipt)));
 try { await db.batch(statements); }
 catch (error) {
  const repeated=await replay(db,actor,ring,p.requestId,operation,Boolean(operation.synthetic)); if (repeated) return repeated;
  await certifyRollback(ring,error);
  if (/unique constraint failed|not null constraint failed|selection must be current|replacement contract required|deleted assessment/i.test(String(error?.message))) deny(409,'concurrent_change','A versão ou autorização mudou. Reabra antes de tentar novamente.');
  deny(503,'save_unconfirmed','O salvamento não foi confirmado. Reenvie a mesma operação.');
 }
 await finishCustody(ring,operation);
 return json(receipt,201);
}
function sameUndated(a,b){
 const view=x=>{
  const copy=structuredClone(x);
  delete copy.date;delete copy.manifest.contentHash;
  delete copy.manifest.header.date;delete copy.editorSnapshot.header.date;delete copy.editorSnapshot.fields.assessmentDate;
  return copy;
 };
 return JSON.stringify(view(a))===JSON.stringify(view(b));
}
async function save(db,actor,ring,id,p,operation={kind:'save',id,p},privateProof=null) {
 if(ring.lifecycle&&p.lifecycleVersion!==ASSESSMENT_LIFECYCLE_VERSION)deny(409,'lifecycle_required','Atualize a biblioteca antes de salvar.');
 exact(p,['requestId','expectedRevision','institutionId','classId','periodId','status','definition',...(ring.lifecycle?['lifecycleVersion']:[])]);
 checkScope(p); checkRevision(p.expectedRevision);
 if (!['draft','issued'].includes(p.status)) throw new TypeError('Estado inválido.');
 const {definition}=validateDefinition(p.definition);
 if (p.status==='issued'&&!definition.date) throw new TypeError('Informe a data antes de emitir.');
 const g=await grant(db,actor,p), repeated=await replay(db,actor,ring,p.requestId,operation,Boolean(privateProof)); if (repeated) return repeated;
 if(privateProof) {
   if(g.epoch!==privateProof.grantEpoch||!ring.lifecycle||!ring.purposed||p.status!=='issued'||p.expectedRevision!==0||privateProof.expires<=Date.now()){
    console.error('synthetic_issue_stale_grant');deny(409,'synthetic_issue_stale','A autorização sintética expirou ou mudou.');
   }
   const source=await load(db,actor,ring,privateProof.sourceId,privateProof.sourceRevision);
   const sourceChecks={draft:source.status==='draft',manifest:source.manifestHash===privateProof.sourceManifest,definition:sameUndated(source.definition,definition),scope:!['institutionId','classId','periodId'].some(k=>source[k]!==p[k])};
   if(Object.values(sourceChecks).some(ok=>!ok)){console.error('synthetic_issue_stale_source',JSON.stringify(sourceChecks));deny(409,'synthetic_issue_stale','A origem sintética mudou.');}
 }else await assertOrdinary(db,ring,id);
 if(ring.lifecycle){const fence=await db.prepare('SELECT deleted,owner_id FROM av_lifecycle_fences WHERE assessment_id=?').bind(id).first();if(fence?.deleted&&fence.owner_id!==actor.id)deny(404,'not_found','Avaliação não encontrada.');if(fence?.deleted)deny(409,'assessment_deleted','Identificador indisponível. Crie uma nova avaliação.');}
 const a=await db.prepare('SELECT * FROM av_assessments WHERE id=?').bind(id).first();
 if(privateProof&&a)deny(409,'synthetic_target_exists','Use um identificador novo.');
 if (a&&(a.owner_id!==actor.id || ['institutionId','classId','periodId'].some(k=>rowScope(a)[k]!==p[k]))) deny(404,'not_found','Avaliação não encontrada.');
 if ((a?.current_revision??0)!==p.expectedRevision || a?.state==='archived') deny(409,'revision_conflict','A avaliação mudou ou foi arquivada. Reabra antes de salvar.');
 // Replay has already been resolved above: an old successful operation may be
 // replayed, but a fresh old-client write must never erase a v4 key set.
 const previous=a?await load(db,actor,ring,id,a.current_revision):null;
 if(a){
  if(previous.definition.schemaVersion===MULTI_KEY_SCHEMA&&definition.schemaVersion!==MULTI_KEY_SCHEMA)
   deny(409,'multi_key_required','Reabra com um cliente compatível com todos os gabaritos.');
 }
 // An older client must not silently erase saved presentation/editor choices.
 if (a&&definition.schemaVersion!==MULTI_KEY_SCHEMA&&(!Object.hasOwn(definition.display,'scoreDecimals')||!Object.hasOwn(definition,'editorSnapshot'))) {
  if (!Object.hasOwn(definition,'editorSnapshot')&&Object.hasOwn(previous.definition,'editorSnapshot'))
   deny(409,'editor_snapshot_required','Reabra com um cliente compatível antes de salvar as configurações completas.');
  if (!Object.hasOwn(definition.display,'scoreDecimals')&&Object.hasOwn(previous.definition.display,'scoreDecimals'))
   deny(409,'score_format_required','Reabra com um cliente compatível antes de salvar o formato da nota.');
 }
 if(ring.lifecycle&&a)await checkPurgeDependencies(db);
 if(ring.lifecycle&&a&&await db.prepare('SELECT 1 FROM av_retention_holds WHERE assessment_id=?').bind(id).first())deny(409,'retention_hold','Substituição bloqueada por vínculo acadêmico ou obrigação de guarda.');
 const revision=p.expectedRevision+1, now=new Date().toISOString(), record={id,ownerId:actor.id,institutionId:p.institutionId,classId:p.classId,periodId:p.periodId,revision,status:p.status,manifestHash:definition.manifest.contentHash,keyVersion:ring.active};
 const encrypted=await seal(ring,record,definition);
 const begun=await prepareCustody(ring,actor,p,operation,id,revision,p);
 if(begun&&!begun.newAttempt){
  for(let retry=0;retry<40;retry++){const repeated=await replay(db,actor,ring,p.requestId,operation,Boolean(privateProof));if(repeated)return repeated;await new Promise(resolve=>setTimeout(resolve,25));}
  deny(503,'custody_pending','Operação pendente de confirmação independente. Reenvie a mesma solicitação.');
 }
 const statements=[],gate=guard(actor,p,g,privateProof?Math.min(ring.deadline,privateProof.expires):ring.lifecycle?ring.deadline:null);
 if (!a) statements.push(db.prepare('INSERT INTO av_assessments(id,owner_id,institution_id,class_id,period_id,updated_at) VALUES(?,?,?,?,?,?)').bind(id,actor.id,p.institutionId,p.classId,p.periodId,now));
 if(ring.lifecycle&&a)statements.push(purgeGuard(db,actor,p,g,id,p.requestId,'replace',ring.deadline));
 // NULL revision aborts the entire transaction if the CAS or grant changed.
 statements.push(db.prepare(`INSERT INTO av_revisions(assessment_id,revision,status,manifest_hash,key_version,encrypted_json,created_at) VALUES(?,(SELECT CASE WHEN current_revision=? AND state='active' AND ${gate.sql} THEN ? ELSE NULL END FROM av_assessments WHERE id=? AND owner_id=?),?,?,?,?,?)`).bind(id,p.expectedRevision,...gate.args,revision,id,actor.id,p.status,record.manifestHash,ring.active,JSON.stringify(encrypted),now));
 statements.push(db.prepare('UPDATE av_assessments SET current_revision=?,updated_at=? WHERE id=? AND owner_id=? AND current_revision=?').bind(revision,now,id,actor.id,p.expectedRevision));
 if(ring.lifecycle){
  statements.push(fenceStatement(db,actor,p,id,revision,0,now));
  if(a){
   statements.push(db.prepare('DELETE FROM av_selections WHERE assessment_id=?').bind(id));
   statements.push(db.prepare('DELETE FROM av_revisions WHERE assessment_id=? AND revision<?').bind(id,revision));
   statements.push(db.prepare('DELETE FROM av_purge_guards WHERE assessment_id=?').bind(id));
  }
 }
 if(privateProof)statements.push(db.prepare(`INSERT INTO avs_native_seals
  (assessment_id,revision,source_id,source_revision,owner_id,institution_id,class_id,period_id,request_id,purpose,manifest_hash,source_manifest_hash,proof_hash,sealed_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,revision,privateProof.sourceId,privateProof.sourceRevision,actor.id,
    p.institutionId,p.classId,p.periodId,p.requestId,privateProof.purpose,record.manifestHash,privateProof.sourceManifest,privateProof.proofHash,now));
 return commit(db,actor,ring,p,operation,statements,{ok:true,id,revision,manifestHash:record.manifestHash,
  ...(privateProof?{purpose:privateProof.purpose,proofHash:privateProof.proofHash}:{})});
}
// Unknown incoming FKs (including CASCADE) must never erase independent results.
async function checkPurgeDependencies(db){
 const expected=new Set(['av_revisions:av_assessments:assessment_id:id','av_selections:av_revisions:assessment_id:assessment_id','av_selections:av_revisions:revision:revision','av_retention_holds:av_assessments:assessment_id:id','av_purge_guards:av_assessments:assessment_id:id']);
 const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results;
 for(const {name} of tables){
  // D1 exposes this provider-owned metadata table in sqlite_master but rejects
  // foreign_key_list on it (SQLITE_AUTH). Exclude only this exact reserved name;
  // all application tables, including unfamiliar names, remain fail-closed.
  if(name==='_cf_KV')continue;
  const foreign=(await db.prepare('PRAGMA foreign_key_list("'+name.replaceAll('"','""')+'")').all()).results;
  if(foreign.some(f=>['av_assessments','av_revisions'].includes(f.table)&&!expected.has([name,f.table,f.from,f.to].join(':'))))
   deny(409,'unreviewed_dependency','Operação bloqueada por vínculo não homologado. Solicite conferência.');
 }
}
// A NULL guard aborts the batch on concurrent CAS, revocation or retention hold.
function purgeGuard(db,actor,p,g,id,requestId,kind,deadline){
 const gate=guard(actor,p,g,deadline);
 return db.prepare(`INSERT INTO av_purge_guards(assessment_id,owner_id,expected_revision,request_id,kind) VALUES(?,(SELECT CASE WHEN current_revision=? AND ${gate.sql} AND NOT EXISTS(SELECT 1 FROM av_retention_holds WHERE assessment_id=?) THEN owner_id ELSE NULL END FROM av_assessments WHERE id=? AND owner_id=?),?,?,?)`).bind(id,p.expectedRevision,...gate.args,id,id,actor.id,p.expectedRevision,requestId,kind);
}
function fenceStatement(db,actor,p,id,revision,deleted,now){
 return db.prepare('INSERT INTO av_lifecycle_fences VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(assessment_id) DO UPDATE SET revision_floor=excluded.revision_floor,deleted=excluded.deleted,updated_at=excluded.updated_at').bind(id,actor.id,p.institutionId,p.classId,p.periodId,revision,deleted,now);
}

export {Failure,deny,json,rowScope,checkRevision,checkScope,body,principal,grant,root,guard,load,replay,commit,save,
 checkPurgeDependencies,purgeGuard,fenceStatement,purposeReady,publicFilter,assertOrdinary};
