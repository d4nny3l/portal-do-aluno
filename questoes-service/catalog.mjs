// Q2-A local catalogue over the approved Q1 schema. No transport or production auth.
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {ContractError,DIFFICULTIES,TYPES,freeze,shape,validId,stimulusRefs} from '../plataforma/salta-questoes/core/contract.mjs';
import {mediaReadSQL} from './media-witness.mjs';
import {createLocalRepository,RepositoryError} from './repository.mjs';

const VERSION=1, MAX_HEADS=128, MAX_PAGE=25, MAX_BYTES=512*1024, MAX_TOTAL=16*1024*1024;
const TTL=5*60*1000;
const dims=['stage','schoolYear','mode','unit','topic','subtopic'];
const scopeKeys=['institutionId','classId','periodId'];
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/gu,' ').trim();
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const fail=(code,status=400)=>{throw new RepositoryError(code,status);};
const req=(ok,code='catalog_query_invalid',status=400)=>{if(!ok)fail(code,status);};
const checked=fn=>{try{return fn();}catch(e){if(e instanceof ContractError)fail('catalog_query_invalid');throw e;}};
function normalizeScope(scope){
 shape(scope,scopeKeys,[],'scope');req(scopeKeys.every(k=>validId(scope[k])));
 return Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,scope[k]])));
}
function queryOf(args){
 shape(args,['scope'],['id','text','filters','sort','limit','cursor'],'catalog.query');
 const scope=normalizeScope(args.scope),{id=null,text='',sort='relevance',limit=16,cursor=null}=args;
 req(id===null||validId(id));req(typeof text==='string'&&text.length<=160&&!/[\u0000-\u001f\u007f]/.test(text));
 const terms=[...new Set(fold(text).split(' ').filter(Boolean))].sort();req(terms.length<=10);
 req(['relevance','id-asc','id-desc','title-asc'].includes(sort));
 req(Number.isInteger(limit)&&limit>=1&&limit<=MAX_PAGE);
 req(cursor===null||typeof cursor==='string'&&cursor.length<=8192&&/^[A-Za-z0-9_-]+$/.test(cursor));
 const filters=args.filters??{};
 shape(filters,[],[...dims,'discipline','difficulty','type','curriculum'],'catalog.filters');
 const f={};
 for(const k of [...dims,'discipline','difficulty','type'])if(Object.hasOwn(filters,k)){req(validId(filters[k]));f[k]=filters[k];}
 if(f.difficulty!==undefined)req(DIFFICULTIES.includes(f.difficulty));
 if(f.type!==undefined)req(TYPES.includes(f.type));
 if(Object.hasOwn(filters,'curriculum')){
   const c=filters.curriculum;shape(c,['system','code','matrix','revision'],[],'catalog.filters.curriculum');
   req(['bncc','descriptor'].includes(c.system)&&validId(c.code));
   req([c.matrix,c.revision].every(v=>typeof v==='string'&&v.length<=150&&v.trim().length>0));
   f.curriculum={system:c.system,code:c.code,matrix:c.matrix,revision:c.revision};
 }
 return {scope,id,terms,sort,limit,cursor,filters:f};
}
function matchedClassification(c,f){
 return dims.every(k=>!Object.hasOwn(f,k)||c[k]===f[k])&&(!f.curriculum||
   c.curriculum.some(x=>x.status==='verified'&&['system','code','matrix','revision'].every(k=>x[k]===f.curriculum[k])));
}
function visibleText(o,words){
 if(!o||typeof o!=='object')return;
 if(o.kind==='text'||o.kind==='math')words.push(o.value);
 if(o.kind==='image')words.push(o.alt);
 if(o.kind==='graph')words.push(o.caption);
 for(const value of Object.values(o))visibleText(value,words);
}
function typesFor(c){
 const out=new Set(c.children?c.children.map(x=>x.response.kind):[c.response.kind]);
 if(c.interpretation||c.children?.some(x=>x.interpretation))out.add('text_interpretation');
 if(c.children)out.add('items');
 if(c.stimulus||c.children?.some(x=>x.stimulus))out.add('shared_stimulus');
 return [...out];
}
function ranked(q,x){
 const f=x.filters;
 if((f.discipline&&q.discipline!==f.discipline)||(f.difficulty&&q.difficulty!==f.difficulty)||(f.type&&!typesFor(q.content).includes(f.type)))return null;
 if((f.curriculum||dims.some(k=>Object.hasOwn(f,k)))&&!q.classifications.some(c=>matchedClassification(c,f)))return null;
 const title=fold(q.title??''), classification=fold(q.classifications.flatMap(c=>[c.topic,c.subtopic,...c.tags]).join(' '));
 const words=[];visibleText(q.content,words);
 const content=fold(words.join(' '));
 if(!x.terms.every(t=>title.includes(t)||classification.includes(t)||content.includes(t)))return null;
 const score=x.terms.reduce((n,t)=>n+(title.includes(t)?3:classification.includes(t)?2:1),0);
 return {key:x.sort==='relevance'?[-score,q.id]:x.sort==='title-asc'?[title,q.id]:[q.id,q.id],
   item:{id:q.id,revision:q.revision,title:q.title,discipline:q.discipline,difficulty:q.difficulty,types:typesFor(q.content),
     classifications:q.classifications.map(c=>Object.fromEntries([...dims,'tags','curriculum'].map(k=>[k,k==='curriculum'?
       c.curriculum.filter(v=>v.status==='verified').map(({system,code,matrix,revision})=>({system,code,matrix,revision})):c[k]])))}};
}
const compareKey=(a,b,sort)=>(sort==='id-desc'?-1:1)*(cmp(a[0],b[0])||cmp(a[1],b[1]));
function seal(key,context,value){
 const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',key,iv);
 c.setAAD(Buffer.from(context));
 const ciphertext=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);
 return Buffer.concat([iv,c.getAuthTag(),ciphertext]).toString('base64url');
}
function unseal(key,context,token,now){
 try{
   const b=Buffer.from(token,'base64url');
   if(b.length<29||b.toString('base64url')!==token)throw Error();
   const d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
   d.setAAD(Buffer.from(context));d.setAuthTag(b.subarray(12,28));
   const v=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'));
   if(!Array.isArray(v.after)||v.after.length!==2||!validId(v.after[1])||!/^[a-f0-9]{64}$/.test(v.digest)||!Number.isSafeInteger(v.exp)||v.exp<=now)throw Error();
   return v;
 }catch{fail('catalog_cursor_invalid');}
}
export function createLocalCatalog({db,resolvePrincipal,owner,clock=Date.now,cursorKey,mediaMode=false}={}){
 req(cursorKey instanceof Uint8Array&&cursorKey.byteLength===32,'catalog_key_required',503);
 const key=Buffer.from(cursorKey);
 if(typeof resolvePrincipal!=='function')fail('trusted_adapters_required',503);
 let latest,pinned,probe;
 // Bind Q1's exact read to the byte-budgeted immutable revision. The facade
 // is read-only apart from Q1's verified FK pragma. Unexpected Q1 reads fail
 // closed so a changed repository SQL contract cannot bypass this boundary.
 const pointerSQL='SELECT question_id AS id,revision,epoch,state FROM q1_publications WHERE question_id=?';
 const readable=new Set([
   ...(mediaMode===true?mediaReadSQL:[]),
   'PRAGMA foreign_keys',
   'SELECT r.body,r.body_sha256,e.state FROM q1_revisions r JOIN q1_review_state e USING(question_id,revision) WHERE r.question_id=? AND r.revision=?',
   'SELECT body,body_sha256 FROM q1_stimulus_revisions WHERE stimulus_id=? AND revision=?',
   `SELECT 1 AS live FROM q1_publications p
        JOIN q1_review_state e USING (question_id,revision)
        WHERE p.question_id=? AND p.revision=? AND p.epoch=? AND p.state='active' AND e.state='published'`
 ]);
 const boundedDb={
   exec(sql){req(sql==='PRAGMA foreign_keys = ON','catalog_schema_changed',503);db.exec(sql);},
   prepare(sql){
     if(sql!==pointerSQL){req(readable.has(sql),'catalog_schema_changed',503);return db.prepare(sql);}
     return {get(id){
       req(pinned?.id===id||probe===id,'catalog_schema_changed',503);
       if(probe===id)return undefined; // No catalogue rows are read in the proof path.
       const now=db.prepare(sql).get(id);
       if(!now||now.revision!==pinned.revision||now.epoch!==pinned.epoch||now.state!==pinned.state)fail('catalog_changed',409);
       return now;
     }};
   }
 };
 // In legacy mode still fail closed for media; opt-in reads persisted Q2-M witnesses.
 // Never authorize catalogue media via a mutable callback.
 const repo=createLocalRepository({db:boundedDb,owner,clock,mediaMode,assetReady:()=>false,resolvePrincipal(credential){
   const actor=resolvePrincipal(credential);
   // This capture binds cursors *after* Q1 validates the actor, never grants access.
   latest=actor&&structuredClone(actor);
   return actor;
 }});
 const headSQL="SELECT question_id AS id,revision,epoch,state FROM q1_publications";
 const find=db.prepare(pointerSQL), list=db.prepare(headSQL+" ORDER BY question_id LIMIT ?");
 const question=db.prepare(`SELECT length(CAST(body AS BLOB)) AS size,
   CASE WHEN length(CAST(body AS BLOB))<=? THEN body END AS body
   FROM q1_revisions WHERE question_id=? AND revision=?`);
 const stimulus=db.prepare('SELECT length(CAST(body AS BLOB)) AS size FROM q1_stimulus_revisions WHERE stimulus_id=? AND revision=?');
 const live=db.prepare(`SELECT count(*) AS n FROM json_each(?) a
   JOIN q1_publications p ON p.question_id=json_extract(a.value,'$[0]')
     AND p.revision=json_extract(a.value,'$[1]') AND p.epoch=json_extract(a.value,'$[2]')
   JOIN q1_review_state e USING (question_id,revision)
   WHERE p.state='active' AND e.state='published'`);
 function proof(credential,scope){
   // Q1 validates principal/grant before its pointer read, which is deliberately
   // suppressed on this proof-only path. No DB rows are consulted before auth.
   const previous=probe;
   probe='catalog-scope-'+randomBytes(18).toString('hex');
   try{repo.getOfficial(credential,{scope,id:probe});}
   finally{probe=previous;}
   const a=latest;
   const g=a.grants.find(x=>x?.enabled===true&&scopeKeys.every(k=>x[k]===scope[k])&&
     Number.isSafeInteger(x.epoch)&&x.epoch>0&&x.expiresAt>clock());
   if(!g)fail('scope_denied',403);
   return JSON.stringify([a.issuer,a.subject,a.id,a.role,a.epoch,g.epoch]);
 }
 function cap(p,budget){
   const q=question.get(MAX_BYTES,p.id,p.revision);
   if(!q)return false;
   budget(q.size);
   if(q.body===null)fail('catalog_capacity',503);
   for(const r of stimulusRefs(JSON.parse(q.body))){
     const s=stimulus.get(r.id,r.revision);
     if(!s)return false;
     budget(s.size);
   }
   return true;
 }
 function projected(credential,scope,p,showAnswers=false){
   const prev=pinned;pinned=p;
   try{return repo.getOfficial(credential,{scope,id:p.id,showAnswers});}
   finally{pinned=prev;}
 }
 function sameLive(rows){
   if(rows.length&&live.get(JSON.stringify(rows.map(p=>[p.id,p.revision,p.epoch]))).n!==rows.length)fail('catalog_changed',409);
 }
 return Object.freeze({
   search(credential,args){
     const x=checked(()=>queryOf(args)), initial=proof(credential,x.scope), now=clock();
     const context=JSON.stringify([VERSION,initial,x.scope,x.id,x.terms,x.filters,x.sort,x.limit]);
     const page=x.cursor===null?null:unseal(key,context,x.cursor,now);
     const candidates=x.id===null?list.all(MAX_HEADS+1):[find.get(x.id)].filter(Boolean);
     if(candidates.length>MAX_HEADS)fail('catalog_capacity',503);
     let consumed=0;
     const rows=[];
     for(const p of candidates){
       if(p.state!=='active')continue;
       if(!cap(p,size=>{consumed+=size;if(size>MAX_BYTES||consumed>MAX_TOTAL)fail('catalog_capacity',503);}))continue;
       const q=projected(credential,x.scope,p);
       if(!q)continue;
       if(q.revision!==p.revision)fail('catalog_changed',409);
       const r=ranked(q,x);if(r)rows.push({...r,p});
     }
     rows.sort((a,b)=>compareKey(a.key,b.key,x.sort));
     // Fingerprint only eligible matches, for exact continuation across mutations
     // without letting hidden rows influence the cursor or disclose an ID.
     const digest=createHash('sha256').update(JSON.stringify(rows.map(({p})=>[p.id,p.revision,p.epoch]))).digest('hex');
     if(page&&page.digest!==digest)fail('catalog_changed',409);
     const available=page?rows.filter(r=>compareKey(r.key,page.after,x.sort)>0):rows;
     const chunk=available.slice(0,x.limit), hasNext=available.length>chunk.length;
     const nextCursor=hasNext?seal(key,context,{after:chunk.at(-1).key,digest,exp:page?.exp??now+TTL}):null;
     const result=freeze({items:chunk.map(x=>x.item),nextCursor});
     if(proof(credential,x.scope)!==initial)fail('actor_changed',403);
     sameLive(rows.map(r=>r.p));
     return result;
   },
   getQuestion(credential,args){
     const {scope,id,showAnswers}=checked(()=>{
       shape(args,['scope','id'],['showAnswers'],'catalog.detail');
       req(validId(args.id)&&(!Object.hasOwn(args,'showAnswers')||typeof args.showAnswers==='boolean'));
       return {...args,scope:normalizeScope(args.scope)};
     });
     const initial=proof(credential,scope);
     const p=find.get(id);
     if(p?.state!=='active')return null;
     let consumed=0;
     if(!cap(p,size=>{consumed+=size;if(size>MAX_BYTES||consumed>MAX_TOTAL)fail('catalog_capacity',503);}))return null;
     const item=projected(credential,scope,p,showAnswers===true);
     if(!item)return null;
     if(item.revision!==p.revision)fail('catalog_changed',409);
     if(proof(credential,scope)!==initial)fail('actor_changed',403);
     sameLive([p]);
     return item;
   }
 });
}
