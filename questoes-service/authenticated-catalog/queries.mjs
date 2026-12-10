import {deny,scopeValues} from './authority.mjs';

const utf8=new TextEncoder(), ascii=/^[A-Za-z0-9_-]+$/u, id=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim().length>0&&!/[\u0000-\u001f\u007f]/u.test(v);
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/u,'');
function unpack(value){
 if(typeof value!=='string'||value.length>2048||!ascii.test(value))throw Error('base64');
 const b=Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 if(b64(b)!==value)throw Error('base64');return b;
}
export function configuredCursorSecret(value){
 try{return typeof value==='string'&&value.length===43&&unpack(value).length===32;}catch{return false;}
}
const digest=async s=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(s))));
const key=secret=>crypto.subtle.importKey('raw',unpack(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const pack=async(secret,data)=>{
 const payload=b64(utf8.encode(JSON.stringify(data)));
 return payload+'.'+b64(new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),utf8.encode(payload))));
};
export async function cursorContext(actor,scope,grant,query,cookie){
 return digest(JSON.stringify([actor.id,actor.epoch,await digest(cookie),scopeValues(scope),grant.epoch,grant.generation,
   query.permanentId,query.stage,query.topic,query.difficulty,query.bncc,query.terms,query.limit]));
}
export async function cursorRead(secret,code,binding){
 if(code===null)return '';
 try{
   if(typeof code!=='string'||code.length>650)throw Error('cursor');
   const parts=code.split('.');
   if(parts.length!==2||!await crypto.subtle.verify('HMAC',await key(secret),unpack(parts[1]),utf8.encode(parts[0])))throw Error('cursor');
   const p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(unpack(parts[0])));
   if(!exact(p,['a','b','e'])||!id.test(p.a)||typeof p.b!=='string'||
      !Number.isSafeInteger(p.e)||p.e<=Date.now()||p.e>Date.now()+600000)throw Error('cursor');
   if(p.b!==binding)deny(409,'catalog_cursor_context_changed');
   return p.a;
 }catch(error){if(error?.status===409)throw error;deny(400,'invalid_cursor');}
}
export function cursorWrite(secret,after,binding){return pack(secret,{a:after,b:binding,e:Date.now()+600000});}

function choice(v,regexp){if(v!==null&&!regexp.test(v))deny(400,'invalid_filter');return v;}
function num(v,max){if(!/^[1-9]\d{0,15}$/u.test(v??'')||!Number.isSafeInteger(Number(v))||Number(v)>max)deny(400,'invalid_filter');return Number(v);}
const kinds=['multiple_choice','discursive'];
const filters={stage:/^(ef|em|eja)$/u,topic:/^[a-z][a-z0-9-]{0,63}$/u,difficulty:/^(facil|media|dificil|avancada)$/u,bncc:/^(EF\d{2}MA\d{2}|EM\d{2}MAT\d{3})$/u};
const exact=(value,names)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===names.length&&names.every(k=>Object.hasOwn(value,k));
export function parseSearch(p){
 const raw=p.get('q');
 if(raw!==null&&(!text(raw,100)||!/^[-\p{L}\p{N} .]+$/u.test(raw)))deny(400,'invalid_filter');
 const terms=raw===null?[]:[...new Set(raw.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z0-9]+/g)||[])].sort();
 if(raw!==null&&(!terms.length||terms.length>5||terms.some(t=>t.length<2||t.length>24)))deny(400,'invalid_filter');
 return {permanentId:choice(p.get('id'),id),stage:choice(p.get('stage'),filters.stage),topic:choice(p.get('topic'),filters.topic),
   difficulty:choice(p.get('difficulty'),filters.difficulty),bncc:choice(p.get('bncc'),filters.bncc),terms,
   limit:p.has('limit')?num(p.get('limit'),20):10,cursor:p.get('cursor')};
}
export function parseRef(p){
 const item=choice(p.get('id'),id);if(!item)deny(400,'invalid_filter');return {item,revision:num(p.get('revision'),Number.MAX_SAFE_INTEGER)};
}
export function summary(r){
 if(typeof r.id!=='string'||!id.test(r.id)||!Number.isSafeInteger(r.revision)||r.revision<1||
  !text(r.title,160)||!Object.entries(filters).every(([k,rule])=>typeof r[k]==='string'&&rule.test(r[k])))deny(503,'catalog_record_invalid');
 return {id:r.id,revision:r.revision,title:r.title,discipline:'matematica',stage:r.stage,topic:r.topic,difficulty:r.difficulty,bncc:r.bncc};
}
function nodes(v){
 if(!Array.isArray(v)||!v.length||v.length>20)deny(503,'catalog_record_invalid');
 return v.map(n=>{
   const plain=exact(n,['kind','value'])&&n.kind==='text'&&text(n.value,2000);
   const math=exact(n,['kind','syntax','value'])&&n.kind==='math'&&n.syntax==='plain'&&text(n.value,160)&&/^[-\p{L}\p{N} .,+*/^%=<>()≤≥≠−]+$/u.test(n.value);
   if(!(plain||math))deny(503,'catalog_record_invalid');
   return plain?{kind:'text',value:n.value}:{kind:'math',syntax:'plain',value:n.value};
 });
}
export function detail(r){
 let content;try{content=JSON.parse(r.public_doc);}catch{deny(503,'catalog_record_invalid');}
 if(!exact(content,['kind','stem','choices'])||!kinds.includes(content.kind)||!Array.isArray(content.choices)||
   (content.kind==='discursive'?content.choices.length!==0:![4,5].includes(content.choices.length)))deny(503,'catalog_record_invalid');
 const ids=new Set();
 const choices=content.choices.map(c=>{
   if(!exact(c,['id','content'])||typeof c.id!=='string'||!id.test(c.id)||ids.has(c.id))deny(503,'catalog_record_invalid');
   ids.add(c.id);return {id:c.id,content:nodes(c.content)};
 });
 return {...summary(r),kind:content.kind,stem:nodes(content.stem),choices};
}
const scopeSQL='v.institution_id=? AND v.class_id=? AND v.period_id=?';
const joins=` JOIN qac_live l ON l.institution_id=v.institution_id AND l.class_id=v.class_id AND l.period_id=v.period_id AND l.id=v.id AND l.revision=v.revision AND l.state='active'
 JOIN qac_scopes s ON s.institution_id=v.institution_id AND s.class_id=v.class_id AND s.period_id=v.period_id
 JOIN qac_grants g ON g.institution_id=v.institution_id AND g.class_id=v.class_id AND g.period_id=v.period_id
 JOIN qac_principals a ON a.id=g.principal_id`;
// Outer SELECT alias must be v. Existing immutable unversioned envelopes are the v1 family.
export const V1_KIND_SQL="(json_type(v.public_doc,'$.schema') IS NULL AND json_type(v.public_doc,'$.stem')='array' AND json_type(v.public_doc,'$.choices')='array' AND json_extract(v.public_doc,'$.kind') IN ('multiple_choice','discursive'))";
const V2_KIND_SQL="(json_extract(v.public_doc,'$.schema')='salta.questao.publica.v2' AND json_type(v.public_doc,'$.stem')='array' AND json_type(v.public_doc,'$.presentation')='object' AND json_extract(v.public_doc,'$.kind') IN ('right_wrong','true_false','short_text','numeric','text_production'))";
const laneSQL=extended=>extended===true?'('+V1_KIND_SQL+' OR '+V2_KIND_SQL+')':V1_KIND_SQL;
const gate=`s.generation=? AND g.principal_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>? AND a.epoch=? AND a.enabled=1 AND a.expires_at>?`;
const gated=(actor,grant)=>[grant.generation,actor.id,grant.epoch,Date.now(),actor.epoch,Date.now()];
const select='v.id,v.revision,v.title,v.stage,v.topic,v.difficulty,v.bncc';
export async function search(db,actor,scope,grant,query,after,extended=false){
 const indexed=['bncc','topic','stage','difficulty'].find(name=>query[name]!==null);
 const clauses=[scopeSQL,gate,laneSQL(extended),'v.id>?'], args=[...scopeValues(scope),...gated(actor,grant),after];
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
 const {results}=await db.prepare(`SELECT ${select}${extended===true?",json_extract(v.public_doc,'$.kind') AS kind":""} FROM qac_versions v${index}${joins} WHERE ${clauses.join(' AND ')} ORDER BY v.id LIMIT ?`)
  .bind(...args,query.limit+1).all();
 return {items:results.slice(0,query.limit).map(r=>extended===true?{...summary(r),kind:r.kind}:summary(r)),more:results.length>query.limit};
}
export function pinned(db,actor,scope,grant,pin,extended=false){
 return db.prepare(`SELECT ${select},v.public_doc FROM qac_versions v${joins}
    WHERE ${scopeSQL} AND ${gate} AND ${laneSQL(extended)} AND v.id=? AND v.revision=? LIMIT 1`)
   .bind(...scopeValues(scope),...gated(actor,grant),pin.item,pin.revision).first();
}
