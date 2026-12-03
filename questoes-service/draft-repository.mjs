// Q3-A1 working drafts. Trusted local adapters, no production auth/route or assessment library.
import {createHash,randomUUID} from 'node:crypto';
import {ContractError,freeze,shape,list,validId} from '../plataforma/salta-questoes/core/contract.mjs';
import {createLocalCatalog} from './catalog.mjs';
import {RepositoryError} from './repository.mjs';
import {createMixedLayout} from './mixed-draft-layout.mjs';

const dims=['institutionId','classId','periodId'];
const MAX_SLOTS=24,MAX_VERSION=500,MAX_POINTS=1000000;
const positive=x=>Number.isSafeInteger(x)&&x>0;
const points=x=>positive(x)&&x<=MAX_POINTS;
const person=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f]/.test(x);
const titleOk=x=>typeof x==='string'&&x.length<=180&&x===x.normalize('NFC')&&
 !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(x);
const fail=(code,status=400)=>{throw new RepositoryError(code,status);};
const req=(yes,code='draft_input_invalid',status=400)=>{if(!yes)fail(code,status);};
const checked=fn=>{try{return fn();}catch(e){if(e instanceof ContractError)fail('draft_input_invalid');throw e;}};
const ordered=x=>Array.isArray(x)?x.map(ordered):x&&typeof x==='object'?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
const hash=x=>createHash('sha256').update(JSON.stringify(ordered(x))).digest('hex');
const scopeOf=s=>{
 shape(s,dims,[],'draft.scope');
 req(dims.every(k=>validId(s[k])));
 return freeze(Object.fromEntries(dims.map(k=>[k,s[k]])));
};
function command(raw,mixedMode){
 shape(raw,['type'],['refs','slotId','position','title','mode','pointsMilli'],'draft.command');
 req(typeof raw.type==='string');
 switch(raw.type){
  case 'add':
   shape(raw,['type','refs'],mixedMode?['position']:[],'draft.add');
   if(Object.hasOwn(raw,'position'))req(positive(raw.position)&&raw.position<=MAX_SLOTS);
   list(raw.refs,'draft.refs',1,15);
   for(const r of raw.refs){
     shape(r,['id','revision'],mixedMode?['sourceKind']:[],'draft.ref');
     req(validId(r.id)&&positive(r.revision)&&(!Object.hasOwn(r,'sourceKind')||['official','authored'].includes(r.sourceKind)));
   }
   req(new Set(raw.refs.map(r=>(r.sourceKind??'official')+'|'+r.id)).size===raw.refs.length,'draft_question_duplicate',409);
   break;
  case 'remove':
   shape(raw,['type','slotId'],[],'draft.remove');req(validId(raw.slotId));break;
  case 'move':
   shape(raw,['type','slotId','position'],[],'draft.move');req(validId(raw.slotId)&&positive(raw.position)&&raw.position<=MAX_SLOTS);break;
  case 'title':
   shape(raw,['type','title'],[],'draft.title');req(titleOk(raw.title));break;
  case 'scoring':
   shape(raw,raw.mode==='shared'?['type','mode','pointsMilli']:['type','mode'],[],'draft.scoring');
   req(raw.mode==='individual'||raw.mode==='shared'&&points(raw.pointsMilli));break;
  case 'points':
   shape(raw,['type','slotId','pointsMilli'],[],'draft.points');req(validId(raw.slotId)&&points(raw.pointsMilli));break;
  case 'undo': case 'redo':
   shape(raw,['type'],[],'draft.history');break;
  default:fail('draft_input_invalid');
 }
 return freeze(structuredClone(raw));
}
export function createDraftRepository({db,resolvePrincipal,owner,cursorKey,clock=Date.now,mixedMode=false,allowManagedHeader=false}={}){
 req(db&&typeof db.prepare==='function'&&typeof db.exec==='function'&&typeof resolvePrincipal==='function'&&typeof clock==='function','draft_adapters_required',503);
 const catalog=createLocalCatalog({db,resolvePrincipal,owner,cursorKey,clock,mediaMode:true});
 const issuer=owner.issuer;
 const mixed=createMixedLayout(db,{enabled:mixedMode===true});
 const now=()=>{const t=clock();req(positive(t),'draft_clock_invalid',503);return t;};
 function actor(credential,scope){
   const a=resolvePrincipal(credential),t=now();
   req(a?.enabled===true&&validId(a.id)&&validId(a.issuer)&&person(a.subject)&&
     positive(a.epoch)&&positive(a.expiresAt)&&a.expiresAt>t,'session_required',401);
   req(a.role==='teacher'&&a.issuer===issuer,'draft_teacher_required',403);
   const g=Array.isArray(a.grants)?a.grants.filter(x=>x?.enabled===true&&positive(x.epoch)&&positive(x.expiresAt)&&x.expiresAt>t&&dims.every(k=>x[k]===scope[k])):[];
   req(g.length===1,'scope_denied',403);
   return freeze({id:a.id,issuer:a.issuer,subject:a.subject,epoch:a.epoch,grantEpoch:g[0].epoch});
 }
 const same=(a,b)=>['id','issuer','subject','epoch','grantEpoch'].every(k=>a[k]===b[k]);
 const verify=(credential,scope,a)=>req(same(a,actor(credential,scope)),'actor_changed',403);
 const identity=(a,scope)=>[a.id,a.issuer,a.subject,...dims.map(k=>scope[k])];
 const find=(sql,...args)=>db.prepare(sql).get(...args);
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 const run=(sql,...args)=>db.prepare(sql).run(...args);
 const actorWhere='actor_id=? AND issuer=? AND subject=? AND institution_id=? AND class_id=? AND period_id=?';
 const owned=(id,a,s)=>find('SELECT head FROM q3_drafts WHERE id=? AND '+actorWhere,id,...identity(a,s));
 const receipt=(a,s,r)=>find('SELECT request_id AS requestId,command_sha AS commandSha,action,draft_id AS id,revision,at FROM q3_receipts WHERE '+actorWhere+' AND request_id=?',...identity(a,s),r);
 const currentPublication=id=>find("SELECT revision,epoch FROM q1_publications WHERE question_id=? AND state='active'",id);
 const available=slot=>find(`SELECT 1 AS ok FROM q1_publications p JOIN q1_review_state e USING(question_id,revision)
   WHERE p.question_id=? AND p.revision=? AND p.epoch=? AND p.state='active' AND e.state='published'`,
   slot.id,slot.revision,slot.publicationEpoch)?.ok===1;
 const tx=fn=>{
   db.exec('BEGIN IMMEDIATE');
   try{const result=fn();db.exec('COMMIT');return result;}
   catch(e){db.exec('ROLLBACK');throw e;}
 };
 function version(id,rev){
   const r=find('SELECT * FROM q3_versions WHERE draft_id=? AND revision=?',id,rev);
   req(r,'draft_integrity',503);
   const slots=all(`SELECT slot_id AS slotId,question_id AS id,question_revision AS revision,
     publication_epoch AS publicationEpoch,points_milli AS pointsMilli FROM q3_slots WHERE draft_id=? AND version=? ORDER BY position`,id,rev);
   return {cursor:r.cursor_revision,prev:r.previous_content,redo:JSON.parse(r.redo),
     title:r.title, mode:r.scoring,shared:r.shared_milli,slots:mixed.load(id,rev,slots.map(s=>({...s})))};
 }
 function persist(id,rev,s){
   run('INSERT INTO q3_versions VALUES(?,?,?,?,?,?,?,?,?)',id,rev,rev===1?null:rev-1,s.cursor,s.prev,JSON.stringify(s.redo),s.title,s.mode,s.shared);
   s.slots.filter(f=>f.sourceKind!=='authored').forEach((f,i)=>run('INSERT INTO q3_slots VALUES(?,?,?,?,?,?,?,?)',id,rev,i+1,
     f.slotId,f.id,f.revision,f.publicationEpoch,f.pointsMilli));
   mixed.persist(id,rev,s.slots);
 }
 function confirmed(row,replayed){
   const {requestId,action,id,revision,at}=row;
   return freeze({requestId,action,id,revision,at,replayed});
 }
 function write(credential,scope,requestId,action,body,effect){
   const initial=actor(credential,scope),digest=hash({action,body});
   return tx(()=>{
     verify(credential,scope,initial);
     const prev=receipt(initial,scope,requestId);
     if(prev){
       mixed.guard(prev.id);
       req(prev.commandSha===digest,'draft_request_conflict',409);
       verify(credential,scope,initial);
       return confirmed(prev,true);
     }
     const {id,revision,verifyRefs=[]}=effect(initial);
     const at=now();
     run('INSERT INTO q3_receipts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
       ...identity(initial,scope),requestId,digest,action,id,revision,at);
     verify(credential,scope,initial);
     req(verifyRefs.every(available),'draft_catalog_changed',409);
     return confirmed({requestId,action,id,revision,at},false);
   });
 }
 return freeze({
  createDraft(credential,input){
    const x=checked(()=>{
      shape(input,['scope','requestId'],['title'],'draft.create');req(validId(input.requestId));
      const title=Object.hasOwn(input,'title')?input.title:'';req(titleOk(title));return {scope:scopeOf(input.scope),requestId:input.requestId,title};
    });
    return write(credential,x.scope,x.requestId,'create',{title:x.title},a=>{
      const count=find('SELECT count(*) AS n FROM (SELECT id FROM q3_drafts WHERE '+actorWhere+' LIMIT 100)',...identity(a,x.scope));
      req(count.n<100,'draft_capacity',409);
      const id='draft-'+randomUUID();
      run('INSERT INTO q3_drafts VALUES(?,?,?,?,?,?,?,1)',id,...identity(a,x.scope));
      persist(id,1,{cursor:1,prev:null,redo:[],title:x.title,mode:'shared',shared:1000,slots:[]});
      return {id,revision:1};
    });
  },
  apply(credential,input){
    const x=checked(()=>{
      shape(input,['scope','requestId','id','expectedRevision','command'],[],'draft.apply');
      req(validId(input.requestId)&&validId(input.id)&&positive(input.expectedRevision)&&input.expectedRevision<=MAX_VERSION);
      return {scope:scopeOf(input.scope),requestId:input.requestId,id:input.id,expectedRevision:input.expectedRevision,command:command(input.command,mixedMode===true)};
    });
    return write(credential,x.scope,x.requestId,x.command.type,{id:x.id,expectedRevision:x.expectedRevision,command:x.command},a=>{
      const got=owned(x.id,a,x.scope);req(got,'draft_absent',404);
      mixed.guard(x.id);
      req(got.head===x.expectedRevision,'draft_revision_conflict',409);
      req(got.head<MAX_VERSION,'draft_capacity',409);
      const rev=got.head+1,c=x.command,before=version(x.id,got.head);
      let state=before;const verifyRefs=[];
      if(c.type==='undo'||c.type==='redo'){
        const undo=c.type==='undo',target=undo?before.prev:before.redo[0];
        req(positive(target),'draft_history_empty',409);
        state=version(x.id,target);
        req(state.cursor===target&&(!undo?state.prev===before.cursor:true),'draft_integrity',503);
        state.redo=undo?[before.cursor,...before.redo]:before.redo.slice(1);
      }else{
        state={...before,cursor:rev,prev:before.cursor,redo:[]};const pos=state.slots.findIndex(f=>f.slotId===c.slotId);
        if(c.type==='add'){
          req(state.slots.length+c.refs.length<=MAX_SLOTS,'draft_capacity',409);
          const at=c.position??state.slots.length+1;
          req(at<=state.slots.length+1);
          const used=new Set(state.slots.map(s=>(s.sourceKind??'official')+'|'+s.id)), added=[];
          for(const r of c.refs){
            const kind=r.sourceKind??'official', key=kind+'|'+r.id;
            req(!used.has(key),'draft_question_duplicate',409);
            const slot={slotId:'slot-'+randomUUID(),id:r.id,revision:r.revision,pointsMilli:state.shared};
            if(kind==='authored'){
              mixed.authorizedLocalRef(x.id,r.id,r.revision);
              slot.sourceKind='authored';
            }else{
              const p=currentPublication(r.id);
              req(p?.revision===r.revision,'draft_catalog_changed',409);
              const q=catalog.getQuestion(credential,{scope:x.scope,id:r.id,showAnswers:false});
              req(q?.revision===r.revision,'draft_catalog_changed',409);
              slot.publicationEpoch=p.epoch;
              verifyRefs.push(slot);
            }
            added.push(slot);used.add(key);
          }
          state.slots.splice(at-1,0,...added);
        }else if(c.type==='remove'){
          req(pos>=0,'draft_slot_absent',404);state.slots.splice(pos,1);
        }else if(c.type==='move'){
          req(pos>=0,'draft_slot_absent',404);req(c.position<=state.slots.length);
          req(c.position!==pos+1,'draft_no_change',409);
          state.slots.splice(c.position-1,0,state.slots.splice(pos,1)[0]);
        }else if(c.type==='title'){
          req(c.title!==state.title,'draft_no_change',409);state.title=c.title;
        }else if(c.type==='scoring'){
          req(c.mode!==state.mode||c.mode==='shared'&&c.pointsMilli!==state.shared,'draft_no_change',409);
          if(c.mode==='shared')state.shared=c.pointsMilli;
          state.mode=c.mode;
          for(const s of state.slots)s.pointsMilli=state.shared;
        }else if(c.type==='points'){
          req(pos>=0,'draft_slot_absent',404);req(state.mode==='individual','draft_scoring_mode',409);
          req(c.pointsMilli!==state.slots[pos].pointsMilli,'draft_no_change',409);
          state.slots[pos].pointsMilli=c.pointsMilli;
        }
      }
      persist(x.id,rev,state);
      req(run('UPDATE q3_drafts SET head=? WHERE id=? AND head=?',rev,x.id,got.head).changes===1,'draft_revision_conflict',409);
      return {id:x.id,revision:rev,verifyRefs};
    });
  },
  getDraftHeader(credential,input){
    const {scope,id}=checked(()=>{
      shape(input,['scope','id'],[],'draft.header');req(validId(input.id));return {scope:scopeOf(input.scope),id:input.id};
    });
    const a=actor(credential,scope);
    req(owned(id,a,scope),'draft_absent',404);
    verify(credential,scope,a);
    if(allowManagedHeader!==true)mixed.guard(id);
    const current=owned(id,a,scope);
    req(current,'draft_absent',404);
    // This explicit authority read does not resolve or project any slots, titles or scores.
    return freeze({id,revision:current.head});
  },
  getDraft(credential,input){
    const {scope,id}=checked(()=>{
      shape(input,['scope','id'],[],'draft.get');req(validId(input.id));return {scope:scopeOf(input.scope),id:input.id};
    });
    const a=actor(credential,scope),got=owned(id,a,scope);
    req(got,'draft_absent',404);
    mixed.guard(id);
    const r=version(id,got.head);
    verify(credential,scope,a);
    // Single final SQLite statement sees head and referenced publication states
    // together, with no external adapter invocation after the SELECT.
    const checkedRefs=all(`SELECT s.slot_id AS slotId,
       CASE WHEN p.question_id IS NOT NULL AND e.state='published' THEN 1 ELSE 0 END AS enabled
       FROM q3_drafts d LEFT JOIN q3_slots s ON s.draft_id=d.id AND s.version=d.head
       LEFT JOIN q1_publications p ON p.question_id=s.question_id AND p.revision=s.question_revision AND p.epoch=s.publication_epoch AND p.state='active'
       LEFT JOIN q1_review_state e ON e.question_id=p.question_id AND e.revision=p.revision
       WHERE d.id=? AND d.head=? ORDER BY s.position`,id,got.head);
    req(checkedRefs.length>0,'draft_revision_conflict',409);
    const confirmed=new Map(checkedRefs.map(x=>[x.slotId,x.enabled===1]));
    const slots=r.slots.map(({publicationEpoch,sourceKind='official',...s},i)=>({
      ...s,position:i+1,available:sourceKind==='authored'||confirmed.get(s.slotId)===true,
      ...(mixedMode===true?{sourceKind}:{})
    }));
    return freeze({id,revision:got.head,title:r.title,scoring:r.mode==='shared'?{mode:r.mode,pointsMilli:r.shared}:{mode:r.mode},
      slots,totalPointsMilli:slots.reduce((sum,s)=>sum+s.pointsMilli,0),canUndo:r.prev!==null,canRedo:r.redo.length>0});
  },
  getReceipt(credential,input){
    const {scope,requestId}=checked(()=>{
      shape(input,['scope','requestId'],[],'draft.receipt');req(validId(input.requestId));
      return {scope:scopeOf(input.scope),requestId:input.requestId};
    });
    const a=actor(credential,scope);verify(credential,scope,a);
    const r=receipt(a,scope,requestId);if(r)mixed.guard(r.id);return r?confirmed(r,true):null;
  },
  listDrafts(credential,input){
    const scope=checked(()=>{
      shape(input,['scope'],[],'draft.list');return scopeOf(input.scope);
    });
    const a=actor(credential,scope);verify(credential,scope,a);
    // No titles/body: resolve exact head with getDraft when the teacher resumes.
    const rows=all('SELECT id,head AS revision FROM q3_drafts WHERE '+actorWhere+' ORDER BY id LIMIT 100',...identity(a,scope));
    for(const r of rows)mixed.guard(r.id);
    return freeze(rows.map(r=>({...r})));
  }
 });
}
