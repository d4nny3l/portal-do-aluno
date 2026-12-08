import {custodyCall,prepareCustody} from './custody-client.mjs';
import {exact,uuid,validateDefinition,printArtifact,MULTI_KEY_CAPABILITY} from './definition.mjs';
import {keyring,open,operationMac} from './crypto.mjs';
import {SCORE_FORMAT_VERSION} from '../corretor/v2/assessments/score-format.mjs';
import {EDITOR_SNAPSHOT_CAPABILITY} from '../corretor/v2/assessments/editor-snapshot.mjs';
import {ASSESSMENT_LIFECYCLE_VERSION,LIFECYCLE_HEADER} from '../corretor/v2/assessments/lifecycle.mjs';
import {Failure,deny,json,rowScope,checkRevision,checkScope,body,principal,grant,root,guard,load,replay,commit,save,
 checkPurgeDependencies,purgeGuard,fenceStatement,publicFilter,assertOrdinary} from './native-persistence.mjs';
async function erase(db,actor,ring,id,p){
 exact(p,['requestId','expectedRevision','lifecycleVersion']);checkRevision(p.expectedRevision);
 if(!ring.lifecycle||p.lifecycleVersion!==ASSESSMENT_LIFECYCLE_VERSION)deny(409,'lifecycle_required','Exclusão indisponível neste servidor.');
 const operation={kind:'delete',id,p}, repeated=await replay(db,actor,ring,p.requestId,operation);if(repeated)return repeated;
 const a=await root(db,actor,id,{purposed:ring.purposed});
 await checkPurgeDependencies(db);
 if(a.current_revision!==p.expectedRevision)deny(409,'revision_conflict','A avaliação mudou. Reabra antes de excluir.');
 const held=await db.prepare('SELECT 1 FROM av_retention_holds WHERE assessment_id=?').bind(id).first();
 if(held)deny(409,'retention_hold','Exclusão bloqueada por vínculo acadêmico ou obrigação de guarda.');
 const scope=rowScope(a),begun=await prepareCustody(ring,actor,p,operation,id,a.current_revision,scope);
 if(begun&&!begun.newAttempt){
  for(let retry=0;retry<40;retry++){const repeated=await replay(db,actor,ring,p.requestId,operation);if(repeated)return repeated;await new Promise(resolve=>setTimeout(resolve,25));}
  deny(503,'custody_pending','Exclusão pendente de confirmação independente. Reenvie a mesma operação.');
 }
 const statements=[purgeGuard(db,actor,{...scope,...p},a.grant,id,p.requestId,'delete',ring.deadline),
  fenceStatement(db,actor,scope,id,a.current_revision,1,new Date().toISOString()),
  db.prepare('DELETE FROM av_selections WHERE assessment_id=?').bind(id),
  db.prepare('DELETE FROM av_revisions WHERE assessment_id=?').bind(id),
  db.prepare('DELETE FROM av_purge_guards WHERE assessment_id=?').bind(id),
  db.prepare('DELETE FROM av_assessments WHERE id=? AND owner_id=?').bind(id,actor.id)];
 return commit(db,actor,ring,p,operation,statements,{ok:true,id,revision:a.current_revision,deleted:true});
}
async function archive(db,actor,ring,id,p) {
 if(ring.lifecycle)deny(410,'archive_removed','Arquivamento não é exclusão.');
 exact(p,['requestId','expectedRevision']); checkRevision(p.expectedRevision);
 const operation={kind:'archive',id,p}, repeated=await replay(db,actor,ring,p.requestId,operation); if (repeated) return repeated;
 if(ring.lifecycle)deny(410,'archive_removed','Arquivamento não é exclusão.');
 const a=await root(db,actor,id,{purposed:ring.purposed}), gate=guard(actor,rowScope(a),a.grant);
 if (a.state==='archived'||a.current_revision!==p.expectedRevision) deny(409,'revision_conflict','A avaliação mudou ou já está arquivada.');
 const receipt={ok:true,id,revision:a.current_revision,archived:true}, version=ring.active, mac=await operationMac(ring,version,operation);
 const statements=[db.prepare(`INSERT INTO av_requests(owner_id,request_id,body_mac,key_version,assessment_id,revision,receipt_json) VALUES(?,?,?,?,?,(SELECT CASE WHEN current_revision=? AND state='active' AND ${gate.sql} THEN current_revision ELSE NULL END FROM av_assessments WHERE id=? AND owner_id=?),?)`).bind(actor.id,p.requestId,mac,version,id,p.expectedRevision,...gate.args,id,actor.id,JSON.stringify(receipt)),
  db.prepare("UPDATE av_assessments SET state='archived',updated_at=? WHERE id=? AND owner_id=? AND current_revision=?").bind(new Date().toISOString(),id,actor.id,p.expectedRevision)];
 try { await db.batch(statements); } catch (error) {
  const r=await replay(db,actor,ring,p.requestId,operation); if (r) return r;
  if (/unique constraint failed|not null constraint failed|selection must be current|replacement contract required|deleted assessment/i.test(String(error?.message))) deny(409,'concurrent_change','A avaliação ou autorização mudou.');
  deny(503,'save_unconfirmed','Arquivamento não confirmado. Reenvie a mesma operação.');
 }
 return json(receipt);
}
async function select(db,actor,ring,p) {
 exact(p,['requestId','selectionId','assessmentId','revision']);
 if (!uuid(p.selectionId)||!uuid(p.assessmentId)) throw new TypeError('Identificação inválida.');
 checkRevision(p.revision);
 const operation={kind:'select',p}, repeated=await replay(db,actor,ring,p.requestId,operation); if (repeated) return repeated;
 const a=await root(db,actor,p.assessmentId,{purposed:ring.purposed}), record=await load(db,actor,ring,p.assessmentId,p.revision), gate=guard(actor,rowScope(a),a.grant);
 if (a.state==='archived'||record.status!=='issued') deny(409,'not_issued','Selecione uma revisão emitida e não arquivada.');
 const now=new Date().toISOString(), receipt={ok:true,id:p.assessmentId,revision:p.revision,selectionId:p.selectionId,manifestHash:record.manifestHash};
 const statements=[db.prepare(`INSERT INTO av_selections(id,owner_id,assessment_id,revision,manifest_hash,created_at) VALUES(?,?,?,(SELECT CASE WHEN a.state='active' AND r.status='issued' ${ring.lifecycle?'AND a.current_revision=r.revision ':''}AND ${gate.sql} THEN r.revision ELSE NULL END FROM av_assessments a JOIN av_revisions r ON r.assessment_id=a.id WHERE a.id=? AND a.owner_id=? AND r.revision=?),?,?)`).bind(p.selectionId,actor.id,p.assessmentId,...gate.args,p.assessmentId,actor.id,p.revision,record.manifestHash,now)];
 return commit(db,actor,ring,p,operation,statements,receipt);
}
async function route(request,env) {
 if (env.ENABLE_ASSESSMENTS!=='true') deny(503,'disabled','Banco integrado ainda não habilitado.');
 if (!env.ASSESSMENTS_DB) deny(503,'database_unavailable','Banco indisponível.');
 if (!env.PORTAL_ORIGIN || request.headers.get('Origin')!==env.PORTAL_ORIGIN) deny(403,'origin_denied','Origem não autorizada.');
 const db=env.ASSESSMENTS_DB, actor=await principal(request,env,db), ring=keyring(env), url=new URL(request.url), path=url.pathname;
 ring.lifecycle=env.ENABLE_ASSESSMENT_LIFECYCLE==='true';ring.custody=env.ASSESSMENT_CUSTODY;
 const schemaTables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name='av_lifecycle_schema' OR name='avs_native_seals')").all()).results;
 const tableNames=new Set(schemaTables.map(x=>x.name));
 if(!ring.lifecycle&&(tableNames.has('av_lifecycle_schema')||tableNames.has('avs_native_seals')))deny(503,'lifecycle_downgrade_blocked','Biblioteca fechada: protocolo compatível obrigatório.');
 if(ring.lifecycle){
  if(env.ASSESSMENT_RETENTION_POLICY!==ASSESSMENT_LIFECYCLE_VERSION)deny(503,'retention_policy_required','Política de retenção ainda não aprovada.');
  if(!tableNames.has('av_lifecycle_schema')||!(await db.prepare('SELECT version FROM av_lifecycle_schema WHERE version=?').bind(ASSESSMENT_LIFECYCLE_VERSION).first()))deny(503,'lifecycle_schema_required','Atualização estrutural pendente.');
  if(request.headers.get(LIFECYCLE_HEADER)!==ASSESSMENT_LIFECYCLE_VERSION)deny(503,'lifecycle_gateway_required','Gateway compatível ainda indisponível.');
 }
 if(ring.lifecycle&&(request.method==='GET'||path==='/assessments/v1/selections'))await custodyCall(ring,{action:'guard'});
 ring.purposed=tableNames.has('avs_native_seals');
 if (path==='/assessments/v1/session'&&request.method==='GET') return json({authenticated:true,principalId:actor.id,epoch:actor.epoch,cryptoModel:'server-managed',multiKeyLibraryVersion:MULTI_KEY_CAPABILITY,scoreFormatVersion:SCORE_FORMAT_VERSION,embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:EDITOR_SNAPSHOT_CAPABILITY,catalogProjectionVersion:'salta-catalog-projection-v1',...(ring.lifecycle?{assessmentLifecycleVersion:ASSESSMENT_LIFECYCLE_VERSION}:{})});
 if (path==='/assessments/v1/grants'&&request.method==='GET') return json({grants:(await db.prepare('SELECT institution_id AS institutionId,class_id AS classId,period_id AS periodId FROM av_grants WHERE principal_id=? AND enabled=1 AND expires_at>? ORDER BY institution_id,class_id,period_id').bind(actor.id,Date.now()).all()).results});
 if (path==='/assessments/v1/assessments'&&request.method==='GET') {
  const allowed=['after','institutionId','classId','periodId'];
  if ([...url.searchParams.keys()].some(k=>!allowed.includes(k))||
      allowed.some(k=>url.searchParams.getAll(k).length>1))
   throw new TypeError('Parâmetros de catálogo inválidos.');
  const after=url.searchParams.get('after')||''; if (after&&!uuid(after)) throw new TypeError('Cursor inválido.');
  const hasScope=['institutionId','classId','periodId'].map(k=>url.searchParams.has(k));
  if (hasScope.some(Boolean)&&!hasScope.every(Boolean)) throw new TypeError('Informe o escopo completo.');
  const scope=hasScope.every(Boolean)?Object.fromEntries(['institutionId','classId','periodId'].map(k=>[k,url.searchParams.get(k)])):null;
  if (scope){checkScope(scope);await grant(db,actor,scope);}
  // One scoped, owner-filtered read of 10 entries plus lookahead. The latest
  // revisions remain encrypted in D1 and are authenticated/decrypted only
  // after the query. LEFT JOIN fails closed if an expected revision is missing.
  const rows=(await db.prepare(`
   SELECT a.id,a.owner_id,a.institution_id,a.class_id,a.period_id,a.current_revision,a.state,
    r.revision,r.status,r.manifest_hash,r.key_version,r.encrypted_json
   FROM av_assessments a
   JOIN av_grants g ON g.principal_id=a.owner_id AND g.institution_id=a.institution_id
    AND g.class_id=a.class_id AND g.period_id=a.period_id
   LEFT JOIN av_revisions r ON r.assessment_id=a.id AND r.revision=a.current_revision
   WHERE a.owner_id=? AND a.id>? AND g.enabled=1 AND g.expires_at>?
   ${scope?'AND a.institution_id=? AND a.class_id=? AND a.period_id=?':''}
   ${publicFilter(ring.purposed,'a.id')}
   ORDER BY a.id LIMIT 11`).bind(actor.id,after,Date.now(),
    ...(scope?[scope.institutionId,scope.classId,scope.periodId]:[])).all()).results;
  const assessments=[];
  for (const a of rows.slice(0,10)) {
   const record={id:a.id,ownerId:actor.id,...rowScope(a),revision:a.current_revision,
    status:a.status,manifestHash:a.manifest_hash,keyVersion:a.key_version};
   let checked;
   try {
    if (a.owner_id!==actor.id||a.revision!==a.current_revision||!a.encrypted_json) throw Error('Revision missing');
    const definition=await open(ring,record,JSON.parse(a.encrypted_json));
    checked=validateDefinition(definition);
    if (checked.definition.manifest.contentHash!==record.manifestHash) throw Error('Manifest binding mismatch');
   } catch { deny(503,'record_unavailable','Não foi possível autenticar ou recuperar esta revisão.'); }
   assessments.push({id:a.id,...rowScope(a),revision:a.current_revision,state:a.state,
    title:checked.definition.title,subject:checked.definition.subject,className:checked.definition.manifest.header?.className??'',...(checked.totalUnits===null?{}:{totalUnits:checked.totalUnits}),scoreScale:checked.scoreScale});
  }
  return json({assessments,nextCursor:rows.length>10?rows[9].id:null});
 }
 if (path==='/assessments/v1/selections'&&request.method==='POST') return select(db,actor,ring,await body(request));
 const selection=path.match(/^\/assessments\/v1\/selections\/([0-9a-f-]{36})$/i);
 if (selection&&uuid(selection[1])&&request.method==='GET') {
  const s=await db.prepare('SELECT * FROM av_selections WHERE id=? AND owner_id=?').bind(selection[1],actor.id).first(); if (!s) deny(404,'not_found','Sessão de correção não encontrada.');
  const record=await load(db,actor,ring,s.assessment_id,s.revision);
  if (record.manifestHash!==s.manifest_hash) throw Error('Selection binding mismatch');
  return json({selectionId:s.id,record});
 }
 const match=path.match(/^\/assessments\/v1\/assessments\/([0-9a-f-]{36})(?:\/(archive|duplicate|revisions|delete|status)(?:\/([1-9][0-9]*)(?:\/(print))?)?)?$/i);
 if (!match||!uuid(match[1])) deny(404,'not_found','Rota não encontrada.');
 const [,id,action,n,print]=match;
 await assertOrdinary(db,ring,id);
 if (n&&action!=='revisions') deny(404,'not_found','Rota não encontrada.');
 if (!action&&request.method==='PUT') return save(db,actor,ring,id,await body(request));
 if(action==='delete'&&request.method==='POST')return erase(db,actor,ring,id,await body(request));
 if(action==='status'&&request.method==='GET'&&ring.lifecycle){
  const fence=await db.prepare('SELECT * FROM av_lifecycle_fences WHERE assessment_id=? AND owner_id=?'+publicFilter(ring.purposed,'av_lifecycle_fences.assessment_id')).bind(id,actor.id).first();
  if(!fence)deny(404,'not_found','Avaliação não encontrada.');await grant(db,actor,rowScope(fence));
  return json({id,revision:fence.revision_floor,deleted:Boolean(fence.deleted)});
 }
 if (action==='archive'&&request.method==='POST') return archive(db,actor,ring,id,await body(request));
 if (action==='duplicate'&&request.method==='POST') {
  const p=await body(request); exact(p,['requestId','newId','sourceRevision']); if (!uuid(p.newId)) throw new TypeError('Novo ID inválido.'); checkRevision(p.sourceRevision); if (!p.sourceRevision) throw new TypeError('Selecione uma revisão explícita.');
  const operation={kind:'duplicate',id,p}; const repeated=await replay(db,actor,ring,p.requestId,operation); if (repeated) return repeated;
  const source=await load(db,actor,ring,id,p.sourceRevision);
  await assertOrdinary(db,ring,p.newId);
  return save(db,actor,ring,p.newId,{requestId:p.requestId,expectedRevision:0,institutionId:source.institutionId,classId:source.classId,periodId:source.periodId,status:'draft',definition:source.definition,...(ring.lifecycle?{lifecycleVersion:ASSESSMENT_LIFECYCLE_VERSION}:{})},operation);
 }
 if (request.method==='GET') {
  if(action==='revisions'&&!n&&ring.lifecycle)deny(410,'history_removed','Histórico de definições indisponível.');
  if (action==='revisions'&&!n) { await root(db,actor,id,{purposed:ring.purposed}); return json({revisions:(await db.prepare('SELECT revision,status,manifest_hash AS manifestHash,created_at AS createdAt FROM av_revisions WHERE assessment_id=? ORDER BY revision').bind(id).all()).results}); }
  if (!action || action==='revisions'&&n) { if (n) checkRevision(Number(n)); const record=await load(db,actor,ring,id,n?Number(n):null);
   if (print) { if (record.status!=='issued') deny(409,'not_issued','Emita a revisão antes de gerar o arquivo de impressão.'); return json(printArtifact(record)); }
   return json({record});
  }
 }
 deny(405,'method_denied','Operação não permitida.');
}
export default {async fetch(request,env) {
 try { return await route(request,env); }
 catch (error) {
  if(error?.custodyCode)return json({error:'Custódia independente indisponível. Operação sem confirmação; reenvie a mesma solicitação.',code:error.custodyCode},error.custodyStatus||503);
  if (error instanceof Failure) return json({error:error.message,code:error.code},error.status);
  if (error instanceof TypeError) return json({error:'Revise os campos e o contrato da avaliação.',code:'invalid_contract'},400);
  // Never log raw exception, body, cookies, plaintext, keys or SQL parameters.
  return json({error:'A operação não foi confirmada. Tente novamente.',code:'service_unavailable'},503);
 }
}};
