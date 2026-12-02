// Explicitly configured private client. The public Corretor never enables this.
// Do not put credentials, correct answers or student records in browser storage.
import {validateDefinition} from '../../../assessments-service/definition.mjs?v=20261202e303';
import {isUUID,definitionFromLocalPlan,pinnedSelection,planFromPrivateRecord} from './private-contract-adapter.mjs?v=20261202e303';

import {ASSESSMENT_LIFECYCLE_VERSION} from './lifecycle.mjs';

export class PrivateAssessmentError extends Error {
 constructor(message,{status=0,code='network',retryable=false,retryAfterMs=null}={}){
  super(message);this.name='PrivateAssessmentError';this.status=status;this.code=code;this.retryable=retryable;this.retryAfterMs=retryAfterMs;
 }
}
const fail=(message,code='invalid_contract')=>{throw new PrivateAssessmentError(message,{code})};
const state=error=>error?.status===401?'session':error?.status===403?'forbidden':
 error?.status===404?'missing':error?.status===409?'conflict':error?.status===429?'rate-limited':error?.status===503?'unavailable':
 error?.code==='disabled'?'unavailable':'failed';
// Only explicitly transient read failures are eligible for retry. A generic
// 503 is not evidence of transient unavailability (custody/integrity/config).
export const transientLibraryRead=e=>e?.status===429||
 (e?.status===0&&['network','timeout'].includes(e?.code))||
 (e?.status===503&&['auth_unavailable','private_backend_unavailable','temporary_unavailable'].includes(e?.code));
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
 Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const scopeFields=['institutionId','classId','periodId'];
const scopeEquals=(a,b)=>scopeFields.every(field=>a?.[field]===b?.[field]);
const scopeOkay=scope=>scopeFields.every(field=>typeof scope?.[field]==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(scope[field]));

export function createPrivateAssessmentClient({enabled=false,baseUrl=null,fetchFn=null,uuidFn=null,readTimeoutMs=15000,retryDelayMs=300,maxRetryWaitMs=2000,now=()=>Date.now()}={}){
 let retryNotBefore=0;
 const rateError=ms=>new PrivateAssessmentError('Limite temporário de solicitações. Aguarde antes de tentar novamente.',{status:429,code:'rate_limited',retryable:true,retryAfterMs:ms});
 const retryAfter=response=>{const raw=response.headers.get('Retry-After');if(raw==null)return 60000;const n=/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-now();return Number.isFinite(n)?Math.max(0,n):60000;};
 const canceled=()=>new PrivateAssessmentError('Consulta cancelada.',{code:'aborted'});
 const wait=(ms,signal)=>new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(canceled());return;}
  const cancel=()=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);reject(canceled());};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},ms);
  signal?.addEventListener('abort',cancel,{once:true});
 });
 const makeId=uuidFn||(()=>crypto.randomUUID());
 // Never infer the production Stats URL or rely on published workers.
 let base=null;
 if(enabled){
  if(!baseUrl)fail('Integração privada sem rota autorizada. Serviço indisponível.','disabled');
  const url=new URL(baseUrl);
  if(!['https:','http:'].includes(url.protocol)||url.pathname!=='/assessments/v1'||
     url.search||url.hash||(url.protocol==='http:'&&!['localhost','127.0.0.1'].includes(url.hostname)))
    fail('Endpoint privado não autorizado ou fora do contrato.');
  base=url;
 }
 const id=()=>{const value=makeId();if(!isUUID(value))fail('UUID v4 inválido.');return value};
 const request=async(method,path,payload,{signal}={})=>{
  if(!enabled||!base)throw new PrivateAssessmentError('Banco privado indisponível. Nenhum dado foi salvo.',{status:503,code:'disabled'});
  if(!path.startsWith('/')||path.startsWith('//')||path.includes('://'))fail('Caminho da API inválido.');
  const url=new URL(base.href+path);
  if(url.origin!==base.origin||!url.pathname.startsWith('/assessments/v1/'))fail('Rota fora do domínio privado.');
  let response;
  try{
   const f=fetchFn||fetch;
   response=await f(url.href,{method,credentials:'include',cache:'no-store',redirect:'error',signal,
    headers:payload===undefined?{'Accept':'application/json'}:{'Accept':'application/json','Content-Type':'application/json'},
    ...(payload===undefined?{}:{body:JSON.stringify(payload)})});
  }catch(error){
   if(error?.name==='AbortError')throw new PrivateAssessmentError(method==='GET'?'Consulta cancelada.':'Operação cancelada; confira o estado remoto antes de continuar.',{code:'aborted',retryable:method!=='GET'});
   throw new PrivateAssessmentError(method==='GET'?'Não foi possível consultar o servidor.':'Sem confirmação do servidor. Reenvie a mesma operação, sem criar outra.',{code:'network',retryable:true});
  }
  if(signal?.aborted)throw canceled();
  const retryAfterMs=response.status===429?retryAfter(response):null;
  let body=null;try{body=await response.json()}catch{
   if([401,403,404,410,429].includes(response.status))body={};
   else throw new PrivateAssessmentError('Resposta do servidor inválida, operação sem confirmação.',{status:503,code:'invalid_response',retryable:false});
  }
  if(signal?.aborted)throw canceled();
  if(!response.ok)throw new PrivateAssessmentError(
   response.status===401?'Sessão SALTA expirada. Entre novamente pela SALTA.':
   response.status===403?'Acesso ou concessão revogada. Não altere o cofre.':
   response.status===404?'Avaliação, revisão ou seleção indisponível neste contexto.':
   response.status===409?'Conflito de revisão. Reabra a avaliação; não sobrescreva automaticamente.':
   response.status===429?'Limite temporário de solicitações. Aguarde e tente consultar novamente; não há salvamento confirmado.':
   response.status===503?'Serviço privado indisponível. Nenhuma gravação foi confirmada.':
   'Operação rejeitada pelo contrato privado.',
   {status:response.status,code:typeof body?.code==='string'?body.code:'http_error',
    retryable:[429,503].includes(response.status),retryAfterMs});
  return {data:body,httpStatus:response.status};
 };
 const read=async(path,{signal,retry=false}={})=>{
  if(!retry)return (await request('GET',path,undefined,{signal})).data;
  for(let attempt=0;attempt<2;attempt++){
   if(signal?.aborted)throw canceled();
   // Cooldown applies to resilient reads only: independent authorization and receipt GETs retain the original protocol.
   if(retryNotBefore>now())throw rateError(retryNotBefore-now());
   const abort=new AbortController();let timedOut=false,timer,abortListener;
   let err;
   try{
    const stopped=new Promise((_,reject)=>{
     abortListener=()=>{abort.abort();reject(canceled());};
     signal?.addEventListener('abort',abortListener,{once:true});
     timer=setTimeout(()=>{timedOut=true;abort.abort();reject(new PrivateAssessmentError('Tempo de consulta esgotado.',{code:'timeout',retryable:true}));},readTimeoutMs);
    });
    const result=await Promise.race([request('GET',path,undefined,{signal:abort.signal}),stopped]);
    if(signal?.aborted)throw canceled();
    return result.data;
   }catch(error){err=signal?.aborted?canceled():timedOut?new PrivateAssessmentError('Tempo de consulta esgotado.',{code:'timeout',retryable:true}):error;}
   finally{clearTimeout(timer);signal?.removeEventListener('abort',abortListener);}
   if(err?.status===429&&err.retryAfterMs!==null)retryNotBefore=Math.max(retryNotBefore,now()+err.retryAfterMs);
   if(attempt||!transientLibraryRead(err))throw err;
   const delay=Math.max(retryDelayMs,err.retryAfterMs??0,retryNotBefore-now());
   if(delay>maxRetryWaitMs)throw err; // manual retry remains subject to cooldown
   await wait(delay,signal);
  }
 };
 const operation=(method,path,payload)=>Object.freeze({method,path,payload:structuredClone(payload)});
 async function confirmOperation(op){
  const result=await request(op.method,op.path,op.payload);
  if(!result.data?.ok||!isUUID(result.data?.id)||!Number.isSafeInteger(result.data?.revision))fail('Recibo incompleto.');
  return result.data;
 }
 async function saveAndVerify(op){
  const receipt=await confirmOperation(op);
  if(receipt.id!==op.path.slice('/assessments/'.length)||receipt.revision!==op.payload.expectedRevision+1)
    fail('Recibo de gravação não corresponde à solicitação.');
  const opened=await read('/assessments/'+receipt.id+'/revisions/'+receipt.revision);
  const record=opened?.record;
  if(record?.id!==receipt.id||record.revision!==receipt.revision||record.manifestHash!==receipt.manifestHash||
    record.status!==op.payload.status||!scopeEquals(record,op.payload))
    fail('Identidade, escopo ou hash do recibo e revisão recuperada divergentes. Não declarar salvo.');
  if(!same(record.definition,op.payload.definition))
    fail('Definição da revisão recuperada difere da operação. Não declarar salvo.');
  planFromPrivateRecord(record);
  return Object.freeze({receipt,record});
 }
 const scopeCheck=scope=>{if(!scopeOkay(scope))fail('Escopo da turma inválido.');return scope};
 const idCheck=value=>{if(!isUUID(value))fail('Identificador de avaliação inválido.');return value};
 return Object.freeze({
  enabled,
  newId:id,
  request,
  async session(options={}){const data=await read('/session',{...options,retry:true});if(data?.authenticated!==true||typeof data.principalId!=='string')fail('Sessão inválida.');return data},
  async grants(options={}){const data=await read('/grants',{...options,retry:true});return (data?.grants||[]).map(scopeCheck)},
  async list(after=null,scope=null,options={}){if(after)idCheck(after);
   if(scope)scopeCheck(scope);
   const query=new URLSearchParams();
   if(after)query.set('after',after);
   if(scope)for(const k of scopeFields)query.set(k,scope[k]);
   const data=await read('/assessments'+(query.size?'?'+query.toString():''),{...options,retry:true});
   if(!Array.isArray(data?.assessments)||data.assessments.length>10||
     (data.nextCursor!=null&&!isUUID(data.nextCursor))||
     (data.nextCursor!==null&&data.nextCursor!==undefined&&
       (data.assessments.length!==10||data.nextCursor!==data.assessments[9]?.id)))
    fail('Página ou cursor do catálogo privado inválido.');
   const fields=new Set(['id','institutionId','classId','periodId','revision','state','title','subject','className','totalUnits','scoreScale']);
   if(new Set(data.assessments.map(r=>r?.id)).size!==data.assessments.length||data.assessments.some(r=>!r||!isUUID(r.id)||!scopeOkay(r)||!Number.isSafeInteger(r.revision)||r.revision<1||typeof r.title!=='string'||r.title.length>160||Object.keys(r).some(k=>!fields.has(k))||['subject','className','state'].some(k=>Object.hasOwn(r,k)&&typeof r[k]!=='string')||(Object.hasOwn(r,'totalUnits')&&!/^\d+$/.test(String(r.totalUnits)))||(Object.hasOwn(r,'scoreScale')&&r.scoreScale!==10000)))fail('Projeção de catálogo privado inválida.');
   return data},
  async open(assessmentId,revision=null,options={}){idCheck(assessmentId);if(revision!==null&&(!Number.isInteger(revision)||revision<1))fail('Revisão inválida.');
   const data=await read('/assessments/'+assessmentId+(revision===null?'':'/revisions/'+revision),{...options,retry:true});
   if(data?.record?.id!==assessmentId||(revision!==null&&data.record.revision!==revision))fail('Revisão recuperada divergente.');
   planFromPrivateRecord(data.record);return data.record},
  async history(assessmentId){idCheck(assessmentId);const data=await read('/assessments/'+assessmentId+'/revisions');if(!Array.isArray(data?.revisions))fail('Histórico inválido.');return data.revisions},
  prepareSave({plan,manifest,editorSnapshot,definition:providedDefinition,scope,assessmentId=null,expectedRevision=0,status='draft',lifecycleVersion=null}){
   scopeCheck(scope);if(!['draft','issued'].includes(status)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)fail('Situação de revisão inválida.');
   const idValue=assessmentId?idCheck(assessmentId):id(),definition=providedDefinition?validateDefinition(providedDefinition).definition:definitionFromLocalPlan(plan,manifest,editorSnapshot);
   if(status==='issued'&&!definition.date)fail('A data é obrigatória antes de emitir.');
   return operation('PUT','/assessments/'+idValue,{requestId:id(),expectedRevision,...scope,status,definition,...(lifecycleVersion?{lifecycleVersion}:{})});
  },
  saveAndVerify,
  prepareDuplicate(assessmentId,sourceRevision){
   idCheck(assessmentId);if(!Number.isSafeInteger(sourceRevision)||sourceRevision<1)fail('Revisão de origem inválida.');
   return operation('POST','/assessments/'+assessmentId+'/duplicate',{requestId:id(),newId:id(),sourceRevision});
  },
  async duplicateAndVerify(op){
   const receipt=await confirmOperation(op);
   if(receipt.id!==op.payload.newId||receipt.revision!==1)fail('Cópia não confirmada.');
   const record=await this.open(receipt.id,1);
   if(record.status!=='draft'||record.manifestHash!==receipt.manifestHash)fail('Cópia incompatível.');
   return {receipt,record};
  },
  prepareDelete(assessmentId,expectedRevision){
   idCheck(assessmentId);if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('Revisão inválida.');
   return operation('POST','/assessments/'+assessmentId+'/delete',{requestId:id(),expectedRevision,lifecycleVersion:ASSESSMENT_LIFECYCLE_VERSION});
  },
  async deleteAndVerify(op){
   const receipt=await confirmOperation(op),assessmentId=op.path.split('/')[2];
   if(receipt.id!==assessmentId||receipt.revision!==op.payload.expectedRevision||receipt.deleted!==true)fail('Exclusão não confirmada.');
   const status=await read('/assessments/'+assessmentId+'/status');
   if(status.id!==assessmentId||status.deleted!==true||status.revision!==receipt.revision)fail('A remoção ainda não foi confirmada.');
   try{await read('/assessments/'+assessmentId)}catch(e){if(e.status===404)return {receipt};throw e}
   fail('O conteúdo excluído ainda está acessível.');
  },
  prepareArchive(assessmentId,expectedRevision){
   idCheck(assessmentId);if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('Revisão inválida.');
   return operation('POST','/assessments/'+assessmentId+'/archive',{requestId:id(),expectedRevision});
  },
  async archiveAndVerify(op){
   const receipt=await confirmOperation(op);
   if(receipt.archived!==true||receipt.id!==op.path.split('/')[2]||receipt.revision!==op.payload.expectedRevision)fail('Arquivamento não confirmado.');
   const data=await read('/assessments/'+receipt.id);
   if(data.record?.archived!==true)fail('Arquivamento ainda não confirmado na consulta.');
   return {receipt,record:data.record};
  },
  prepareSelection(assessmentId,revision){
   idCheck(assessmentId);if(!Number.isSafeInteger(revision)||revision<1)fail('Revisão inválida.');
   return operation('POST','/selections',{requestId:id(),selectionId:id(),assessmentId,revision});
  },
  async selectAndVerify(op){
   const receipt=await confirmOperation(op);
   if(receipt.id!==op.payload.assessmentId||receipt.revision!==op.payload.revision||receipt.selectionId!==op.payload.selectionId)
    fail('Recibo da seleção divergente.');
   const selected=await this.resumeSelection(receipt.selectionId,{assessmentId:receipt.id,revision:receipt.revision,manifestHash:receipt.manifestHash});
   return Object.freeze({receipt,selection:selected});
  },
  async resumeSelection(selectionId,expect={}){idCheck(selectionId);
   const snapshot=await read('/selections/'+selectionId);
   return pinnedSelection(snapshot,{...expect,selectionId});
  },
  classifyError:state
 });
}
