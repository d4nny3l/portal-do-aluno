// Transactional SQLite Q1 prototype. Not wired to SALTA routes, Auth, Workers or production storage.
import {createHash} from 'node:crypto';
import {STIMULUS,validateQuestion,validateStimulus,publicationBlocks,stimulusRefs,validId,shape} from '../plataforma/salta-questoes/core/contract.mjs';
import {createMediaWitness} from './media-witness.mjs';
import {officialView,mayTransition} from '../plataforma/salta-questoes/core/assembly.mjs';

export class RepositoryError extends Error {
  constructor(code,status){super(code);this.name='RepositoryError';this.code=code;this.status=status;}
}
const fail=(code,status)=>{throw new RepositoryError(code,status);};
const req=(ok,code='invalid_input',status=400)=>{if(!ok)fail(code,status);};
const positive=x=>Number.isSafeInteger(x)&&x>0;
const epoch=x=>Number.isSafeInteger(x)&&x>=0;
const subject=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[\u0000-\u001f\u007f]/.test(x);
const keys=['institutionId','classId','periodId'];
function knownScope(scope){
  shape(scope,keys,[],'escopo');req(keys.every(k=>validId(scope[k])),'scope_invalid');
}
function canon(x){
  if(Array.isArray(x))return '['+x.map(canon).join(',')+']';
  if(x!==null&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
const hash=s=>createHash('sha256').update(s).digest('hex');
const immutable=x=>Object.freeze(x);
const pinned=x=>x.id+'@'+x.revision;

export function createLocalRepository({db, resolvePrincipal, owner, clock=Date.now, assetReady=()=>false, mediaMode=false}={}){
  req(db&&typeof db.prepare==='function'&&typeof db.exec==='function'&&typeof resolvePrincipal==='function'&&typeof clock==='function'&&typeof assetReady==='function','trusted_adapters_required',503);
  req(validId(owner?.id)&&validId(owner?.issuer)&&subject(owner?.subject),'owner_binding_required',503);
  const designated=immutable({id:owner.id,issuer:owner.issuer,subject:owner.subject});
  db.exec('PRAGMA foreign_keys = ON');
  req(db.prepare('PRAGMA foreign_keys').get().foreign_keys===1,'foreign_keys_required',503);
  const media=mediaMode===true?createMediaWitness(db,req):null;
  const now=()=>{
    const t=clock();req(positive(t),'clock_invalid',503);return t;
  };
  function actor(credential){
    // Only the injected trusted server-side identity adapter can resolve a claim.
    const a=resolvePrincipal(credential),t=now();
    if(!a||a.enabled!==true||!validId(a.id)||!validId(a.issuer)||!subject(a.subject)||
      !positive(a.epoch)||!positive(a.expiresAt)||a.expiresAt<=t)fail('session_required',401);
    if(!['owner','teacher'].includes(a.role)||a.issuer!==designated.issuer)fail('role_denied',403);
    return immutable({id:a.id,issuer:a.issuer,subject:a.subject,role:a.role,epoch:a.epoch,
      grants:Array.isArray(a.grants)?a.grants.map(g=>g&&({...g})):[]});
  }
  function editorial(credential){
    const a=actor(credential);
    req(a.role==='owner'&&['id','issuer','subject'].every(k=>a[k]===designated[k]),'owner_required',403);
    return a;
  }
  function teacher(credential,scope){
    const a=actor(credential),t=now();knownScope(scope);
    if(a.role==='owner')req(['id','issuer','subject'].every(k=>a[k]===designated[k]),'owner_required',403);
    const matches=a.grants.filter(g=>g&&g.enabled===true&&positive(g.epoch)&&positive(g.expiresAt)&&g.expiresAt>t&&keys.every(k=>g[k]===scope[k]));
    req(matches.length===1,'scope_denied',403);return {...a,grantEpoch:matches[0].epoch};
  }
  const same=(a,b)=>['id','issuer','subject','role','epoch','grantEpoch'].every(k=>a[k]===b[k]);
  const head=id=>db.prepare('SELECT head_revision FROM q1_questions WHERE id=?').get(id)?.head_revision??0;
  const pointer=id=>db.prepare('SELECT question_id AS id,revision,epoch,state FROM q1_publications WHERE question_id=?').get(id);
  function verified(row,validator){
    if(!row)fail('revision_absent',404);
    req(hash(row.body)===row.body_sha256,'snapshot_integrity',503);
    try{return validator(JSON.parse(row.body));}catch{fail('snapshot_integrity',503);}
  }
  function official(id,revision){
    const row=db.prepare('SELECT r.body,r.body_sha256,e.state FROM q1_revisions r JOIN q1_review_state e USING(question_id,revision) WHERE r.question_id=? AND r.revision=?').get(id,revision);
    const q=verified(row,validateQuestion);
    req(q.id===id&&q.revision===revision&&q.scope==='official'&&q.state==='draft','snapshot_integrity',503);
    // Editorial transitions never mutate the immutable original content body.
    return immutable({...q,state:row.state});
  }
  function stimuliFor(q){
    const found=new Map();
    for(const x of stimulusRefs(q)){
      if(found.has(pinned(x)))continue;
      const row=db.prepare('SELECT body,body_sha256 FROM q1_stimulus_revisions WHERE stimulus_id=? AND revision=?').get(x.id,x.revision);
      if(row){const s=verified(row,validateStimulus);req(s.id===x.id&&s.revision===x.revision,'snapshot_integrity',503);found.set(pinned(s),s);}
    }
    return [...found.values()];
  }
  function mediaVerified(q,stimuli){
    return [q,...stimuli].every(x=>x.assets.every(a=>assetReady({id:a.id,sha256:a.sha256})===true));
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const x=fn();db.exec('COMMIT');return x;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  function write(credential,action,input,effect){
    req(validId(input.requestId),'request_id');
    const initial=editorial(credential),bodyHash=hash(canon(input));
    return transaction(()=>{
      const a=editorial(credential);req(same(initial,a),'actor_changed',403);
      const prev=db.prepare('SELECT action,actor_id,body_sha256,receipt FROM q1_receipts WHERE issuer=? AND subject=? AND request_id=?')
        .get(a.issuer,a.subject,input.requestId);
      if(prev){
        req(prev.actor_id===a.id&&prev.action===action&&prev.body_sha256===bodyHash,'request_conflict',409);
        const r=JSON.parse(prev.receipt);req(same(a,editorial(credential)),'actor_changed',403);
        return immutable({...r,replayed:true});
      }
      const result=effect(), at=now();
      const event=db.prepare('INSERT INTO q1_audit(actor_id,issuer,subject,request_id,action,object_id,revision,at) VALUES(?,?,?,?,?,?,?,?)')
        .run(a.id,a.issuer,a.subject,input.requestId,action,result.id,result.revision,at);
      const r={...result,auditSeq:Number(event.lastInsertRowid)};
      db.prepare('INSERT INTO q1_receipts VALUES(?,?,?,?,?,?,?,?)')
        .run(a.issuer,a.subject,input.requestId,a.id,action,bodyHash,JSON.stringify(r),r.auditSeq);
      req(same(a,editorial(credential)),'actor_changed',403);
      return immutable({...r,replayed:false});
    });
  }
  function reviewSet(id,revision,from,to){
    const u=db.prepare('UPDATE q1_review_state SET state=? WHERE question_id=? AND revision=? AND state=?').run(to,id,revision,from);
    req(u.changes===1,'state_conflict',409);
  }
  function typedRef(input){
    req(validId(input.id)&&positive(input.revision),'revision_invalid');
  }
  return immutable({
    saveQuestion(credential,input){
      shape(input,['requestId','expectedHead','question'],[],'salvar');
      const q=validateQuestion(input.question);
      req(q.scope==='official'&&q.state==='draft'&&epoch(input.expectedHead)&&q.revision===input.expectedHead+1,'revision_invalid');
      return write(credential,'official.save',{...input,question:q},()=>{
        req(head(q.id)===input.expectedHead,'revision_conflict',409);
        if(!input.expectedHead)db.prepare('INSERT INTO q1_questions VALUES(?,?)').run(q.id,q.revision);
        else req(db.prepare('UPDATE q1_questions SET head_revision=? WHERE id=? AND head_revision=?').run(q.revision,q.id,input.expectedHead).changes===1,'revision_conflict',409);
        const body=canon(q); db.prepare('INSERT INTO q1_revisions VALUES(?,?,?,?,?)').run(q.id,q.revision,body,hash(body),now());
        db.prepare("INSERT INTO q1_review_state VALUES(?,?,'draft')").run(q.id,q.revision);
        return {id:q.id,revision:q.revision,state:'draft'};
      });
    },
    saveStimulus(credential,input){
      shape(input,['requestId','expectedHead','stimulus'],[],'estímulo');
      const s=validateStimulus(input.stimulus);
      req(s.schema===STIMULUS&&epoch(input.expectedHead)&&s.revision===input.expectedHead+1,'revision_invalid');
      return write(credential,'stimulus.save',{...input,stimulus:s},()=>{
        const latest=db.prepare('SELECT MAX(revision) AS revision FROM q1_stimulus_revisions WHERE stimulus_id=?').get(s.id)?.revision??0;
        req(latest===input.expectedHead,'revision_conflict',409);
        const body=canon(s);
        db.prepare('INSERT INTO q1_stimulus_revisions VALUES(?,?,?,?,?)').run(s.id,s.revision,body,hash(body),now());
        return {id:s.id,revision:s.revision,state:'registered'};
      });
    },
    requestReview(credential,input){
      shape(input,['requestId','id','revision'],[],'conferência');typedRef(input);
      return write(credential,'official.review',input,()=>{
        req(head(input.id)===input.revision,'revision_conflict',409);
        reviewSet(input.id,input.revision,'draft','review');
        return {id:input.id,revision:input.revision,state:'review'};
      });
    },
    publish(credential,input){
      shape(input,['requestId','id','revision','expectedEpoch'],[],'publicar');typedRef(input);req(epoch(input.expectedEpoch),'epoch_invalid');
      return write(credential,'official.publish',input,()=>{
        req(head(input.id)===input.revision,'revision_conflict',409);
        const prior=pointer(input.id);
        req((prior?.epoch??0)===input.expectedEpoch,'publication_conflict',409);
        const q=official(input.id,input.revision),stimuli=stimuliFor(q),a=editorial(credential);
        req(q.state==='review'&&mayTransition({actor:a,question:q,to:'published',stimuli}),'publication_blocked',409);
        if(!media)req(mediaVerified(q,stimuli),'assets_not_verified',409);
        if(prior&&prior.revision!==q.revision)db.prepare("UPDATE q1_review_state SET state='archived' WHERE question_id=? AND revision=? AND state='published'").run(q.id,prior.revision);
        reviewSet(q.id,q.revision,'review','published');
        const next=input.expectedEpoch+1;
        if(media)media.bind(q,stimuli,officialView({...q,state:'published'},a,{stimuli})?.assets??[],next);
        if(prior){
          req(db.prepare("UPDATE q1_publications SET revision=?,epoch=?,state='active' WHERE question_id=? AND epoch=?")
            .run(q.revision,next,q.id,input.expectedEpoch).changes===1,'publication_conflict',409);
        }else db.prepare("INSERT INTO q1_publications VALUES(?,?,?,'active')").run(q.id,q.revision,next);
        return {id:q.id,revision:q.revision,state:'active',epoch:next};
      });
    },
    suspend(credential,input){
      shape(input,['requestId','id','revision','expectedEpoch','state'],[],'retirar');typedRef(input);
      req(positive(input.expectedEpoch)&&['held','withdrawn'].includes(input.state),'publication_state_invalid');
      return write(credential,'official.'+input.state,input,()=>{
        const prior=pointer(input.id);
        req(prior&&prior.revision===input.revision&&prior.epoch===input.expectedEpoch&&
          (prior.state==='active'||prior.state==='held'&&input.state==='withdrawn'),'publication_conflict',409);
        const next=prior.epoch+1;
        req(db.prepare('UPDATE q1_publications SET epoch=?,state=? WHERE question_id=? AND epoch=?').run(next,input.state,input.id,prior.epoch).changes===1,'publication_conflict',409);
        if(input.state==='withdrawn')reviewSet(input.id,input.revision,'published','archived');
        return {id:input.id,revision:input.revision,state:input.state,epoch:next};
      });
    },
    attestMedia(credential,input){
      req(media,'media_mode_disabled',503);
      editorial(credential);
      const att=media.prepare(input);
      return write(credential,'media.attest',{requestId:input.requestId,id:att.id},()=>{
        media.save(att);
        return {id:att.id,revision:1,state:'attested'};
      });
    },
    revokeMedia(credential,input){
      req(media,'media_mode_disabled',503);
      shape(input,['requestId','id'],[],'media.revoke');
      return write(credential,'media.revoke',input,()=>{
        const held=media.revoke(input.id);
        return {id:input.id,revision:1,state:'revoked',held};
      });
    },
    getOfficial(credential,{scope,id,showAnswers=false}={}){
      knownScope(scope);req(validId(id)&&typeof showAnswers==='boolean');
      const requestedScope=immutable(Object.fromEntries(keys.map(k=>[k,scope[k]])));
      const a=teacher(credential,requestedScope);
      const p=pointer(id);if(p?.state!=='active')return null;
      const q=official(id,p.revision),stimuli=stimuliFor(q);
      if(q.state!=='published'||publicationBlocks(q,{stimuli}).length||!media&&!mediaVerified(q,stimuli))return null;
      const view={publication:{id:p.id,revision:p.revision,state:p.state},stimuli};
      const projection=officialView(q,a,{...view,showAnswers});
      let result=projection;
      if(media&&projection){
        const visible=showAnswers?officialView(q,a,view):projection;
        const refs=media.read(p,q,stimuli,visible.assets,projection.assets);
        if(refs===null)return null;
        // Keep evidence/URLs and local PNG bytes outside both disclosure roles.
        const hide=x=>Array.isArray(x)?x.map(hide):x&&typeof x==='object'?
          Object.fromEntries(Object.entries(x).filter(([k])=>!['rights','url','evidence'].includes(k)).map(([k,v])=>[k,hide(v)])):x;
        result=Object.freeze({...hide(projection),media:refs});
      }
      req(same(a,teacher(credential,requestedScope)),'actor_changed',403);
      // Last local validation point: never call an external adapter after this SELECT.
      const current=db.prepare(`SELECT 1 AS live FROM q1_publications p
        JOIN q1_review_state e USING (question_id,revision)
        WHERE p.question_id=? AND p.revision=? AND p.epoch=? AND p.state='active' AND e.state='published'`)
        .get(id,p.revision,p.epoch);
      return current ? result : null;
    },
    getEditorialRevision(credential,{id,revision}={}){
      editorial(credential);typedRef({id,revision});
      return official(id,revision);
    },
    listAudit(credential,{after=0,limit=25}={}){
      editorial(credential);req(epoch(after)&&positive(limit)&&limit<=100);
      return Object.freeze(db.prepare('SELECT seq, actor_id,issuer,subject,request_id,action,object_id,revision,at FROM q1_audit WHERE seq>? ORDER BY seq LIMIT ?').all(after,limit).map(immutable));
    },
  });
}
