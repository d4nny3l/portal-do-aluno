import {WorkerEntrypoint} from 'cloudflare:workers';
import {ASSESSMENT_LIFECYCLE_VERSION} from '../corretor/v2/assessments/lifecycle.mjs';
import {exact,uuid,validateDefinition,MULTI_KEY_SCHEMA} from './definition.mjs';
import {keyring} from './crypto.mjs';
import {custodyCall} from './custody-client.mjs';
import {Failure,body,deny,json,principal,grant,load,save,purposeReady,rowScope} from './native-persistence.mjs';

const purpose='synthetic-objective-first-issue-v1',origin='https://synthetic-issue-private.invalid';
const encoder=new TextEncoder();
const bytes=x=>encoder.encode(JSON.stringify(x));
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async x=>hex(await crypto.subtle.digest('SHA-256',bytes(x)));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const scopeFields=['institutionId','classId','periodId'];
const scopeOf=o=>Object.fromEntries(scopeFields.map(k=>[k,o[k]]));
const unavailable=()=>deny(503,'synthetic_issue_off','Emissão sintética indisponível.');
function opaqueSignature(h){
 if(typeof h!=='string'||!/^[0-9a-f]{64}$/u.test(h))throw new TypeError('Assinatura sintética inválida.');
 return Uint8Array.from(h.match(/../gu),x=>parseInt(x,16));
}
async function context(env,request,method){
 if(new URL(request.url).origin!==origin||new URL(request.url).pathname!=='/'||request.method!==method)deny(404,'not_found','Rota não encontrada.');
 const db=env.ASSESSMENTS_DB;
 if(env.ENABLE_ASSESSMENTS!=='true'||env.ENABLE_ASSESSMENT_LIFECYCLE!=='true'||env.ASSESSMENT_RETENTION_POLICY!==ASSESSMENT_LIFECYCLE_VERSION||
  env.AVS_NATIVE_ALLOWED!==purpose||!db?.batch||!env.ASSESSMENT_CUSTODY||!await purposeReady(db))unavailable();
 const a=await principal(request,env,db),ring=keyring(env);
 if(a.id!==env.AVS_SYNTHETIC_ACTOR)deny(403,'synthetic_scope','Docente sintético não provisionado.');
 ring.lifecycle=true;ring.custody=env.ASSESSMENT_CUSTODY;ring.purposed=true;
 return {db,a,ring};
}
function ensureScope(env,o){
 if(scopeFields.map(k=>o[k]).join('/')!==env.AVS_SYNTHETIC_SCOPE)deny(403,'synthetic_scope','Escopo sintético não provisionado.');
}
async function issue(env,request){
 const {db,a,ring}=await context(env,request,'POST');
 if(env.AVS_SYNTHETIC_ISSUE!=='true'||typeof env.AVS_SYNTHETIC_KEY!=='string'||env.AVS_SYNTHETIC_KEY.length<40)unavailable();
 const {id,sourceId,sourceRevision,sourceManifest,expires,permit,command}=exact(await body(request),
  ['id','sourceId','sourceRevision','sourceManifest','expires','permit','command']);
 exact(command,['requestId','expectedRevision','institutionId','classId','periodId','status','definition','lifecycleVersion']);
 ensureScope(env,command);const currentGrant=await grant(db,a,command);
 if(!uuid(id)||!uuid(sourceId)||id===sourceId||!uuid(command.requestId)||!Number.isSafeInteger(sourceRevision)||sourceRevision<1||
  typeof sourceManifest!=='string'||!Number.isSafeInteger(expires)||expires<=0||expires>Date.now()+300000||
  command.expectedRevision!==0||command.status!=='issued'||command.lifecycleVersion!==ASSESSMENT_LIFECYCLE_VERSION)throw new TypeError('Comando sintético inválido.');
 const {definition}=validateDefinition(command.definition);
 if(definition.schemaVersion!==MULTI_KEY_SCHEMA||!definition.date||definition.manifest.mode!=='full-page'||definition.manifest.identity.mode!=='none'||
  !same(definition.keys.map(k=>k.name),['A','B','C'])||definition.manifest.questions.some(q=>!['A-D','A-E'].includes(q.type)))
  deny(409,'synthetic_optical_only','Somente o recorte óptico sintético A-D/A-E é permitido.');
 const claim=[purpose,a.id,a.epoch,currentGrant.epoch,scopeOf(command),id,sourceId,sourceRevision,sourceManifest,expires,command.requestId,await hash(definition)];
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.AVS_SYNTHETIC_KEY),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 let signatureValid=false;
 try{signatureValid=await crypto.subtle.verify('HMAC',key,opaqueSignature(permit),bytes(claim))}catch{signatureValid=false}
 if(!signatureValid)deny(403,'synthetic_permit_invalid','Prova sintética inválida.');
 const privateProof={purpose,grantEpoch:currentGrant.epoch,sourceId,sourceRevision,sourceManifest,expires,proofHash:await hash(claim)};
 const response=await save(db,a,ring,id,command,{kind:'save',id,p:command,synthetic:privateProof},privateProof);
 const again=await principal(request,env,db);if(again.id!==a.id||again.epoch!==a.epoch)deny(403,'synthetic_scope','Docente sintético mudou.');
 await grant(db,again,command);return response;
}
async function inspect(env,request,id,revision){
 const {db,a,ring}=await context(env,request,'GET');
 if(!uuid(id)||revision!==1)deny(404,'not_found','Avaliação não encontrada.');
 await custodyCall(ring,{action:'guard'});
 const seal=await db.prepare('SELECT * FROM avs_native_seals WHERE assessment_id=? AND owner_id=? AND revision=?').bind(id,a.id,revision).first();
 if(!seal)deny(404,'not_found','Avaliação não encontrada.');
 ensureScope(env,rowScope(seal));
 const record=await load(db,a,ring,id,revision,true);
 if(record.status!=='issued'||record.manifestHash!==seal.manifest_hash)unavailable();
 return json({id,revision,purpose:seal.purpose,manifestHash:record.manifestHash,status:record.status,proofHash:seal.proof_hash});
}
const safe=fn=>fn().catch(e=>e instanceof Failure?json({code:e.code},e.status):e instanceof TypeError?(console.error('synthetic_issue_type_error',e.message),json({code:'invalid_contract'},400)):
 json({code:e?.custodyCode??'synthetic_unconfirmed'},e?.custodyStatus??503));
// Only the disposable Workerd integration grants this named service capability; no fetch route.
export class SyntheticIssuer extends WorkerEntrypoint {
 issue(request){return safe(()=>issue(this.env,request));}
 inspect(request,id,revision){return safe(()=>inspect(this.env,request,id,revision));}
}
