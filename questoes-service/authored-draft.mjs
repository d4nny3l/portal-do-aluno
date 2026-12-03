// Q3-C1 private teacher-authored revision kernel. No official bank, UI, files or rendering.
import {createHash,randomUUID} from 'node:crypto';
import {ContractError,list,plain,shape,validId,validateQuestion,stimulusRefs,freeze} from '../plataforma/salta-questoes/core/contract.mjs';
import {createDraftRepository} from './draft-repository.mjs';
import {RepositoryError} from './repository.mjs';

const dims=['institutionId','classId','periodId'];
const MAX_BODY=128*1024,MAX_ITEMS=24,MAX_REVISION=100;
const positive=x=>Number.isSafeInteger(x)&&x>0;
const person=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f]/u.test(x);
const discursive=new Set(['discursive','text_production']);
const latex=new Set(('frac dfrac tfrac sqrt times cdot le leq ge geq neq ne pm mp div alpha beta gamma delta theta sigma pi sin cos tan log ln sum prod min max lim infty left right overline underline mathrm mathbb mathbf vec binom quad qquad ldots cdots vdots angle parallel perp approx sim in notin cup cap subset supset land lor neg').split(' '));
const need=(ok,code='author_input_invalid',status=400)=>{if(!ok)throw new RepositoryError(code,status);};
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?
 '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const checked=fn=>{try{return fn();}catch(e){if(e instanceof ContractError)throw new RepositoryError('author_input_invalid',400);throw e;}};
function scopeOf(x){
 shape(x,dims,[],'author.scope');need(dims.every(k=>validId(x[k])));
 return freeze(Object.fromEntries(dims.map(k=>[k,x[k]])));
}
function bodyQuota(input){
 let nodes=0,bytes=0;
 const active=new Set();
 function visit(x,depth){
   need(++nodes<=3500&&depth<=20,'author_capacity',400);
   if(typeof x==='string'){
     bytes+=Buffer.byteLength(x);need(bytes<=MAX_BODY,'author_capacity',400);
     need(!/<(?:\/?[a-z][\w:-]*(?:\s[^<>]*?)?\/?|![^<>]*|\?[^<>]*)>/iu.test(x),'author_markup_forbidden');
     return;
   }
   if(x===null||typeof x==='boolean'||Number.isSafeInteger(x))return;
   need(!active.has(x),'author_input_invalid');
   active.add(x);
   if(Array.isArray(x)){
     list(x,'author.body.array',0,128);for(const v of x)visit(v,depth+1);
   }else{
     need(plain(x));
     const keys=Reflect.ownKeys(x);
     need(keys.length<=40&&keys.every(k=>typeof k==='string'&&k.length<=64&&'value' in Object.getOwnPropertyDescriptor(x,k)));
     for(const k of keys){bytes+=Buffer.byteLength(k);visit(x[k],depth+1);}
   }
   active.delete(x);
 }
 visit(input,0);
}
function expressions(node){
 if(!node||typeof node!=='object')return;
 if(node.kind==='image')need(false,'author_media_unavailable');
 if(node.kind==='math'&&node.syntax==='latex'){
   const v=node.value;
   need(typeof v==='string'&&!/[#$%&]/u.test(v),'author_formula_unavailable');
   let remainder=v.replace(/\\([A-Za-z]+|[{} ,!;:])/gu,(_m,name)=>{
     need(name.length===1&&!/[A-Za-z]/u.test(name)||latex.has(name),'author_formula_unavailable');
     return '';
   });
   need(!remainder.includes('\\'),'author_formula_unavailable');
 }
 for(const v of Object.values(node))expressions(v);
}
function makePayload(item,draftId,id,revision){
 shape(item,['content'],['title','resolution'],'author.item');
 bodyQuota(item);
 const content=item.content;
 const resolution=Object.hasOwn(item,'resolution')?item.resolution:null;
 const title=Object.hasOwn(item,'title')?item.title:null;
 expressions(content);expressions(resolution);
 const q=validateQuestion({schema:'salta.questao.v1',id,revision,scope:'assessment',state:'draft',assessmentId:draftId,
   discipline:'matematica',difficulty:null,title,content,resolution,sources:[],assets:[],classifications:[],issues:[]});
 need(stimulusRefs(q).length===0,'author_stimulus_unavailable');
 const kinds=q.content.children?.map(x=>x.response.kind)??[q.content.response.kind];
 need(kinds.every(k=>discursive.has(k))||kinds.every(k=>!discursive.has(k)),'author_group_mixed',409);
 need(Buffer.byteLength(canonical(q))<=MAX_BODY,'author_capacity',400);
 return q;
}
function inputFor(input,action){
 const common=['scope','draftId','expectedDraftRevision','requestId','item'];
 const revise=action==='author.revise';
 shape(input,revise?[...common,'id','expectedRevision']:common,[],'author.command');
 need(validId(input.draftId)&&positive(input.expectedDraftRevision)&&input.expectedDraftRevision<=500&&validId(input.requestId));
 if(revise)need(validId(input.id)&&positive(input.expectedRevision)&&input.expectedRevision<=MAX_REVISION);
 const scope=scopeOf(input.scope);
 // The validated item has a temporary identity that never reaches storage.
 // Hash only its semantic content; server assigns persisted identity and revision.
 const check=makePayload(input.item,input.draftId,'author-validation',1);
 return freeze({scope,draftId:input.draftId,expectedDraftRevision:input.expectedDraftRevision,requestId:input.requestId,
   item:{title:check.title,content:check.content,resolution:check.resolution},
   ...(revise?{id:input.id,expectedRevision:input.expectedRevision}:{})});
}
export function createLocalAuthoredDraft({db,resolvePrincipal,owner,cursorKey,clock=Date.now}={}){
 need(db&&typeof db.prepare==='function'&&typeof resolvePrincipal==='function'&&typeof clock==='function','author_adapters_required',503);
 const drafts=createDraftRepository({db,resolvePrincipal,owner,cursorKey,clock,allowManagedHeader:true});
 const issuer=owner.issuer;
 const now=()=>{const t=clock();need(positive(t),'author_clock_invalid',503);return t;};
 function actor(credential,scope){
   const a=resolvePrincipal(credential),t=now();
   need(a?.enabled===true&&validId(a.id)&&validId(a.issuer)&&person(a.subject)&&positive(a.epoch)
     &&positive(a.expiresAt)&&a.expiresAt>t,'session_required',401);
   need(a.role==='teacher'&&a.issuer===issuer,'draft_teacher_required',403);
   const grants=Array.isArray(a.grants)?a.grants.filter(g=>g?.enabled===true&&positive(g.epoch)
     &&positive(g.expiresAt)&&g.expiresAt>t&&dims.every(k=>g[k]===scope[k])):[];
   need(grants.length===1,'scope_denied',403);
   return Object.freeze({id:a.id,issuer:a.issuer,subject:a.subject,epoch:a.epoch,grantEpoch:grants[0].epoch});
 }
 const find=(sql,...args)=>db.prepare(sql).get(...args);
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 const run=(sql,...args)=>db.prepare(sql).run(...args);
 const identity=(a,s)=>[a.id,a.issuer,a.subject,...dims.map(k=>s[k])];
 const condition='actor_id=? AND issuer=? AND subject=? AND institution_id=? AND class_id=? AND period_id=?';
 const actualDraft=(id,a,scope)=>find('SELECT head FROM q3_drafts WHERE id=? AND '+condition,id,...identity(a,scope));
 const actualItem=(draft,id,a,scope)=>find('SELECT head FROM q3c_authored_questions WHERE draft_id=? AND id=? AND '+condition,draft,id,...identity(a,scope));
 const receipt=(draft,a,scope,requestId)=>find(`SELECT request_id AS requestId,command_sha AS commandSha,action,draft_id AS draftId,
   item_id AS id,revision,draft_revision AS draftRevision,at FROM q3c_author_receipts
   WHERE draft_id=? AND ${condition} AND request_id=?`,draft,...identity(a,scope),requestId);
 const verify=(credential,scope,initial)=>{
   const a=actor(credential,scope);
   need(Object.keys(initial).every(k=>a[k]===initial[k]),'actor_changed',403);
 };
 const witness=(draft,a,scope,expected)=>{
   const r=actualDraft(draft,a,scope);
   need(r,'draft_absent',404);
   if(expected!==undefined)need(r.head===expected,'author_draft_changed',409);
   return r.head;
 };
 const tx=fn=>{
   db.exec('BEGIN IMMEDIATE');
   try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}
 };
 function confirmed(row,replayed){
   const {requestId,action,draftId,id,revision,draftRevision,at}=row;
   return freeze({requestId,action,draftId,id,revision,draftRevision,at,replayed});
 }
 function mutate(credential,input,action){
   const x=checked(()=>inputFor(input,action)), a=actor(credential,x.scope);
   drafts.getDraftHeader(credential,{scope:x.scope,id:x.draftId});
   const digest=sha(canonical({action,draftId:x.draftId,expectedDraftRevision:x.expectedDraftRevision,item:x.item,
     ...(x.id?{id:x.id,expectedRevision:x.expectedRevision}:{})}));
   return tx(()=>{
     verify(credential,x.scope,a);
     witness(x.draftId,a,x.scope);
     const prior=receipt(x.draftId,a,x.scope,x.requestId);
     if(prior){
       need(prior.commandSha===digest,'author_request_conflict',409);
       verify(credential,x.scope,a);
       witness(x.draftId,a,x.scope);
       return confirmed(prior,true);
     }
     witness(x.draftId,a,x.scope,x.expectedDraftRevision);
     let id=x.id,revision=1;
     if(action==='author.create'){
       const full=find('SELECT count(*) AS n FROM q3c_authored_questions WHERE draft_id=?',x.draftId);
       need(full.n<MAX_ITEMS,'author_capacity',409);
       id='authored-'+randomUUID();
       run('INSERT INTO q3c_authored_questions VALUES(?,?,?,?,?,?,?,?,1)',x.draftId,id,...identity(a,x.scope));
     }else{
       const head=actualItem(x.draftId,id,a,x.scope);
       need(head,'author_item_absent',404);
       need(head.head===x.expectedRevision,'author_revision_conflict',409);
       need(head.head<MAX_REVISION,'author_capacity',409);
       revision=head.head+1;
     }
     const body=canonical({...x.item,id,revision,assessmentId:x.draftId,schema:'salta.questao.v1',scope:'assessment',state:'draft',
       discipline:'matematica',difficulty:null,sources:[],assets:[],classifications:[],issues:[]});
     need(Buffer.byteLength(body)<=MAX_BODY,'author_capacity',400);
     const at=now();
     run('INSERT INTO q3c_authored_revisions VALUES(?,?,?,?,?,?,?)',x.draftId,id,revision,x.expectedDraftRevision,body,sha(body),at);
     if(revision>1)need(run('UPDATE q3c_authored_questions SET head=? WHERE draft_id=? AND id=? AND head=?',
       revision,x.draftId,id,x.expectedRevision).changes===1,'author_revision_conflict',409);
     run('INSERT INTO q3c_author_receipts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
       x.draftId,id,revision,...identity(a,x.scope),x.requestId,digest,action,x.expectedDraftRevision,at);
     verify(credential,x.scope,a);
     witness(x.draftId,a,x.scope,x.expectedDraftRevision);
     return confirmed({requestId:x.requestId,action,draftId:x.draftId,id,revision,draftRevision:x.expectedDraftRevision,at},false);
   });
 }
 function readArgs(input,required){
   return checked(()=>{
     shape(input,['scope','draftId',...required],[],'author.read');need(validId(input.draftId));
     if(required.includes('id'))need(validId(input.id)&&positive(input.revision)&&input.revision<=MAX_REVISION);
     if(required.includes('requestId'))need(validId(input.requestId));
     return freeze({...input,scope:scopeOf(input.scope)});
   });
 }
 function readAccess(credential,x){
   const a=actor(credential,x.scope);
   drafts.getDraftHeader(credential,{scope:x.scope,id:x.draftId});
   verify(credential,x.scope,a);witness(x.draftId,a,x.scope);return a;
 }
 return freeze({
   create(credential,input){return mutate(credential,input,'author.create');},
   revise(credential,input){return mutate(credential,input,'author.revise');},
   getAuthoredRevision(credential,input){
     const x=readArgs(input,['id','revision']),a=readAccess(credential,x);
     need(actualItem(x.draftId,x.id,a,x.scope),'author_item_absent',404);
     const stored=find(`SELECT r.body,r.body_sha AS bodySha,r.draft_revision AS draftRevision,q.actor_id AS actorId,q.issuer,q.subject
       FROM q3c_authored_revisions r JOIN q3c_authored_questions q ON q.draft_id=r.draft_id AND q.id=r.item_id
       WHERE r.draft_id=? AND r.item_id=? AND r.revision=?`,x.draftId,x.id,x.revision);
     need(stored,'author_revision_absent',404);
     need(sha(stored.body)===stored.bodySha,'author_integrity',503);
     let question;
     try{question=validateQuestion(JSON.parse(stored.body));}catch{throw new RepositoryError('author_integrity',503);}
     need(question.id===x.id&&question.revision===x.revision&&question.assessmentId===x.draftId&&question.scope==='assessment',
       'author_integrity',503);
     return freeze({draftId:x.draftId,id:x.id,revision:x.revision,draftRevision:stored.draftRevision,
       author:{id:stored.actorId,issuer:stored.issuer,subject:stored.subject},question});
   },
   getReceipt(credential,input){
     const x=readArgs(input,['requestId']),a=readAccess(credential,x),r=receipt(x.draftId,a,x.scope,x.requestId);
     return r?confirmed(r,true):null;
   },
   listAuthored(credential,input){
     const x=readArgs(input,[]),a=readAccess(credential,x);
     return freeze(all('SELECT id,head AS revision FROM q3c_authored_questions WHERE draft_id=? AND '+condition+' ORDER BY id LIMIT 24',
       x.draftId,...identity(a,x.scope)).map(r=>({...r})));
   }
 });
}
