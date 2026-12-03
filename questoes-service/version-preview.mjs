// Read-only Q3-B. Never writes drafts or the native assessment library.
import {createHash} from 'node:crypto';
import {ContractError,list,shape,validId,validateQuestion,validateStimulus,stimulusRefs,freeze} from '../plataforma/salta-questoes/core/contract.mjs';
import {createSnapshot} from '../plataforma/salta-questoes/core/assembly.mjs';
import {simulateVersions,VersionPlanError} from '../plataforma/salta-questoes/core/version-plan.mjs';
import {createDraftRepository} from './draft-repository.mjs';
import {createLocalCatalog} from './catalog.mjs';
import {RepositoryError} from './repository.mjs';
import {createMixedLayout} from './mixed-draft-layout.mjs';

const scopeKeys=['institutionId','classId','periodId'];
const MAX_BODY=512*1024, MAX_TOTAL=16*1024*1024, MAX_REFS=512;
const positive=x=>Number.isSafeInteger(x)&&x>0;
const req=(ok,code='version_input_invalid',status=400)=>{if(!ok)throw new RepositoryError(code,status);};
const sha=x=>createHash('sha256').update(x).digest('hex');
function normalize(input){
 try{
   shape(input,['scope','id','expectedRevision','seed','modes'],['fixedSlots','optionLocks','includeKeys'],'version.preview');
   shape(input.scope,scopeKeys,[],'version.scope');
   const {scope,id,expectedRevision,seed,modes,includeKeys=false,fixedSlots=[],optionLocks=[]}=input;
   req(validId(id)&&positive(expectedRevision)&&expectedRevision<=500&&scopeKeys.every(k=>validId(scope[k]))&&typeof includeKeys==='boolean');
   req(typeof seed==='string'&&seed.trim().length>0&&seed.length<=128&&!/[\x00-\x1f\x7f]/u.test(seed));
   const letters=['A','B','C'];shape(modes,letters,[],'version.modes');
   req(letters.every(l=>['original','questions','alternatives','both'].includes(modes[l])));
   list(fixedSlots,'version.fixedSlots',0,24);
   for(const f of fixedSlots){
     shape(f,['slotId','position'],[],'version.fixed');
     req(validId(f.slotId)&&positive(f.position)&&f.position<=24);
   }
   list(optionLocks,'version.optionLocks',0,256);
   for(const f of optionLocks){
     shape(f,['slotId','childId','optionId','position'],[],'version.optionLock');
     req(validId(f.slotId)&&(f.childId===null||validId(f.childId))&&validId(f.optionId)&&positive(f.position)&&f.position<=32);
   }
   return freeze(structuredClone({scope,id,expectedRevision,seed,modes,includeKeys,fixedSlots,optionLocks}));
 }catch(e){if(e instanceof ContractError)throw new RepositoryError('version_input_invalid',400);throw e;}
}
export function createLocalVersionPreview({db,resolvePrincipal,owner,cursorKey,clock=Date.now,mixedMode=false}={}){
 req(db&&typeof db.prepare==='function'&&typeof resolvePrincipal==='function'&&typeof clock==='function','version_adapters_required',503);
 const options={db,resolvePrincipal,owner,cursorKey,clock,mediaMode:true,mixedMode};
 const drafts=createDraftRepository(options),catalog=createLocalCatalog(options);
 const trustIssuer=owner.issuer;
 const mixed=createMixedLayout(db,{enabled:mixedMode===true});
 function authority(credential,scope){
   const a=resolvePrincipal(credential),now=clock();
   req(positive(now),'version_clock_invalid',503);
   req(a?.enabled===true&&validId(a.id)&&validId(a.issuer)&&typeof a.subject==='string'&&a.subject.length>0&&
     positive(a.epoch)&&positive(a.expiresAt)&&a.expiresAt>now,'session_required',401);
   req(a.role==='teacher'&&a.issuer===trustIssuer,'draft_teacher_required',403);
   const gs=Array.isArray(a.grants)?a.grants.filter(g=>g?.enabled===true&&positive(g.epoch)&&
     positive(g.expiresAt)&&g.expiresAt>now&&scopeKeys.every(k=>g[k]===scope[k])):[];
   req(gs.length===1,'scope_denied',403);
   return Object.freeze({id:a.id,issuer:a.issuer,subject:a.subject,role:a.role,epoch:a.epoch,grantEpoch:gs[0].epoch});
 }
 const question=db.prepare(`SELECT r.body_sha256,e.state,length(CAST(r.body AS BLOB)) AS size,
   CASE WHEN length(CAST(r.body AS BLOB))<=? THEN r.body END AS body
   FROM q1_revisions r JOIN q1_review_state e USING(question_id,revision)
   WHERE r.question_id=? AND r.revision=?`);
 const stimulus=db.prepare(`SELECT body_sha256,length(CAST(body AS BLOB)) AS size,
   CASE WHEN length(CAST(body AS BLOB))<=? THEN body END AS body
   FROM q1_stimulus_revisions WHERE stimulus_id=? AND revision=?`);
 // A1's slots/owner/revision are sealed. The last SELECT checks both this exact
 // head and every original epoch, after all auth and projection callbacks.
 const current=db.prepare(`SELECT d.head,
   (SELECT count(*) FROM q3_slots s
     JOIN q1_publications p ON p.question_id=s.question_id AND p.revision=s.question_revision
       AND p.epoch=s.publication_epoch AND p.state='active'
     JOIN q1_review_state e ON e.question_id=p.question_id AND e.revision=p.revision AND e.state='published'
     WHERE s.draft_id=d.id AND s.version=d.head) AS liveCount
   FROM q3_drafts d WHERE d.id=? AND d.head=? AND d.actor_id=? AND d.issuer=? AND d.subject=?
   AND d.institution_id=? AND d.class_id=? AND d.period_id=?`);
 function witness(x,a,n){
   const read=current.get(x.id,x.expectedRevision,a.id,a.issuer,a.subject,...scopeKeys.map(k=>x.scope[k]));
   req(read?.head===x.expectedRevision&&read.liveCount===n,'version_draft_changed',409);
 }
 return Object.freeze({
   preview(credential,input){
     const x=normalize(input),a=authority(credential,x.scope);
     const draft=drafts.getDraft(credential,{id:x.id,scope:x.scope});
     req(draft.revision===x.expectedRevision,'version_draft_changed',409);
     req(draft.slots.length>0,'version_empty_draft',409);
     req(draft.slots.every(s=>s.available),'version_draft_changed',409);
     const officialCount=draft.slots.filter(s=>s.sourceKind!=='authored').length;
     witness(x,a,officialCount);
     let budget=0;
     const stims=new Map(),publication=[];
     const verified=(r,test)=>{
       req(r,'version_canonical_absent',409);
       budget+=r.size;
       req(r.body!==null&&r.size<=MAX_BODY&&budget<=MAX_TOTAL,'version_capacity',503);
       req(sha(r.body)===r.body_sha256,'version_canonical_integrity',503);
       try{return test(JSON.parse(r.body));}catch{throw new RepositoryError('version_canonical_integrity',503);}
     };
     // Complete authorization for each immutable official question first. The
     // teacher-facing projection is not a canonical snapshot and is never used
     // as a substitute for the verified immutable body/rights/stimulus records.
     const items=draft.slots.map(s=>{
       if(s.sourceKind==='authored'){
         const question=mixed.authorizedLocalRef(draft.id,s.id,s.revision);
         budget+=Buffer.byteLength(JSON.stringify(question));
         req(budget<=MAX_TOTAL,'version_capacity',503);
         return {slotId:s.slotId,question,...(draft.scoring.mode==='individual'?{pointsMilli:s.pointsMilli}:{})};
       }
       const permission=catalog.getQuestion(credential,{scope:x.scope,id:s.id,showAnswers:x.includeKeys});
       req(permission?.revision===s.revision,'version_draft_changed',409);
       if(x.includeKeys)req(Object.hasOwn(permission,'resolution'),'version_keys_denied',403);
       const raw=question.get(MAX_BODY,s.id,s.revision), stored=verified(raw,validateQuestion);
       req(stored.id===s.id&&stored.revision===s.revision&&stored.scope==='official'&&stored.state==='draft',
         'version_canonical_integrity',503);
       req(raw.state==='published','version_draft_changed',409);
       const q={...stored,state:'published'};
       for(const ref of stimulusRefs(q)){
         const k=ref.id+'@'+ref.revision;
         if(stims.has(k))continue;
         req(stims.size<MAX_REFS,'version_capacity',503);
         const v=verified(stimulus.get(MAX_BODY,ref.id,ref.revision),validateStimulus);
         req(v.id===ref.id&&v.revision===ref.revision,'version_canonical_integrity',503);
         stims.set(k,v);
       }
       publication.push({id:q.id,revision:q.revision,state:'active'});
       return {slotId:s.slotId,question:q,...(draft.scoring.mode==='individual'?{pointsMilli:s.pointsMilli}:{})};
     });
     let result;
     try{
       const snapshot=createSnapshot({
         actor:a,resource:{assessmentId:draft.id,ownerId:a.id},assessmentId:draft.id,revision:draft.revision,
         headerRevision:'synthetic-no-print-v1',items,scoring:draft.scoring,stimuli:[...stims.values()],publications:publication
       });
       result=simulateVersions({snapshot,seed:x.seed,modes:x.modes,
         fixedSlots:x.fixedSlots??[],optionLocks:x.optionLocks??[],includeKeys:x.includeKeys,allowAuthored:mixedMode===true});
     }catch(e){
       if(e instanceof VersionPlanError)throw new RepositoryError(e.code,e.code==='version_input_invalid'?400:409);
       if(e instanceof ContractError)throw new RepositoryError('version_snapshot_blocked',409);
       throw e;
     }
     const final=authority(credential,x.scope);
     req(Object.keys(a).every(k=>a[k]===final[k]),'actor_changed',403);
     witness(x,a,officialCount);
     return result;
   }
 });
}
