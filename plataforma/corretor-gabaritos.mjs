import {definitionFromKeySet} from '../corretor/v2/assessments/private-contract-adapter.mjs?v=20261202e303';
// COR-E3-02 local-only academic bridge. No transport, DOM storage or scoring formula.
import {createKeySet,projectPrivateKeySet} from '../corretor/v2/assessments/key-set.mjs?v=20261202e303';
import {scorePlanPreview} from '../corretor/v2/scan-safe/score-preview.mjs';
import {formatScore} from '../corretor/v2/assessments/score-format.mjs';
import {POINT_SCALE} from '../corretor/v2/assessments/block-scoring.mjs';

const need=(ok,message)=>{if(!ok)throw Error(message)};
const sameToken=(a,b)=>Boolean(a&&b&&['sessionId','captureId','templateId','templateRevision','contentHash','page'].every(k=>a[k]===b[k]));
const sameModel=(a,b)=>Boolean(a&&b&&['sessionId','templateId','templateRevision','contentHash','page'].every(k=>a[k]===b[k]));
const scoringInput=({values,display,scoreDecimals})=>({values,display,scoreDecimals});
export const PENDING_EDIT_MESSAGE='Edição acadêmica pendente: corrija e aplique ou descarte explicitamente no editor.';
export const LOCAL_ONLY_MESSAGE='Gabaritos locais: todas as versões ficam somente nesta sessão. O salvamento de múltiplos gabaritos ainda não está disponível.';
export function createLocalKeyBridge({idFactory=()=>crypto.randomUUID(),onChange=()=>{}}={}){
 const pending=new Map();
 let core=null,state=null,model=null,readerTemplate=null,editorId=null,capture=null,open=false,privateDirty=false,privateReadOnly=false;
 const requireCore=()=>need(core,'Ative os gabaritos locais.');
 const assertEditable=()=>{requireCore();need(!privateReadOnly,'Avaliação somente leitura.');};
 const canEdit=()=>active()&&!privateReadOnly;
 const key=id=>state?.keys.find(k=>k.keyId===id);
 const edited=()=>{requireCore();const k=key(editorId);need(k,'Selecione um gabarito no editor.');return k;};
 const update=(academic=false)=>{state=core?.view()??null;if(academic&&isPrivate())privateDirty=true;onChange();return state;};
 const current=()=>state;
 const active=()=>core!==null;
 // Object identity is intentional: a new physical model must not silently
 // inherit versions. Full manifest/template comparison is also done by key-set.
 const compatible=manifest=>active()&&manifest===model;
 const canCapture=manifest=>compatible(manifest)&&pending.size===0&&!privateDirty&&!open&&key(state.selectedKeyId)?.status.valid===true;
 const assertCanCapture=manifest=>{
  need(pending.size===0,PENDING_EDIT_MESSAGE);
  need(!privateDirty,'Salve as alterações dos gabaritos antes de uma nova captura.');
  need(canCapture(manifest),'Selecione um gabarito completo e compatível; feche a lista antes da captura.');
 };
 const pendingEdits=()=>Object.freeze([...pending.values()].map(p=>Object.freeze({...p,keyName:key(p.keyId)?.name??p.keyName})));
 // Rejected submissions are distinct from the core's applied (possibly incomplete)
 // drafts. Never mutate the applied key or invalidate a photograph already in flight.
 function submit(fields,action,input){
  assertEditable();
  const k=edited(),ids=fields.map(field=>k.keyId+':'+field);
  try{action();}
  catch(error){
   fields.forEach((field,i)=>pending.set(ids[i],Object.freeze({keyId:k.keyId,keyName:k.name,field,message:error.message,...(typeof input==='string'?{input}:{})})));
   onChange();throw error;
  }
  for(const id of ids)pending.delete(id);return update(true);
 }
 const scoringFields=patch=>Object.keys(patch??{}).flatMap(field=>field==='values'&&patch.values&&typeof patch.values==='object'?Object.keys(patch.values).map(id=>'value:'+id):[field]);
 function discardPendingEdits(confirm){requireCore();need(confirm===true,'Confirme o descarte da edição pendente.');pending.clear();onChange();}

 function start({manifest,template,metadata,values,answers,scoreDecimals=2}){
  need(!core,'Já existe uma avaliação local.');const next=createKeySet({draftId:idFactory(),manifest,metadata,sharedScoring:{values,display:'both',scoreDecimals}});
  const canonical=next.view().template;
  const academicShape=t=>JSON.stringify({templateId:t?.templateId,revision:t?.revision,version:t?.version,layoutVersion:t?.layoutVersion,mode:t?.mode,widthMm:t?.widthMm,heightMm:t?.heightMm,pageCount:t?.pageCount,questionCount:t?.questionCount,identityMode:t?.identity?.mode,questions:t?.questions?.map(q=>[q.questionId,q.number,q.type,q.sectionId,q.choices])});
  need(academicShape(template)===academicShape(canonical),'Template do editor incompatível com o manifesto.');
  const id=idFactory();next.create({keyId:id,name:'Gabarito A'});next.replaceAnswers(id,answers);
  core=next;model=manifest;readerTemplate=template;editorId=id;capture=null;open=false;return update();
 }
 function restorePrivate(record,manifest,template,{readOnly=false}={}){
  need(!core,'Encerre o contexto anterior antes de restaurar.');
  const next=projectPrivateKeySet(record);
  const shape=t=>JSON.stringify([t?.templateId,t?.revision,t?.widthMm,t?.heightMm,t?.mode,t?.pageCount,t?.identity?.mode,t?.questions?.map(q=>[q.questionId,q.number,q.type,q.sectionId,q.choices])]);
  need(shape(template)===shape(next.view().template),'Template óptico incompatível com o conjunto.');
  privateReadOnly=Boolean(record.archived||readOnly);privateDirty=false;core=next;model=manifest;readerTemplate=template;editorId=next.view().keys[0]?.keyId??null;capture=null;open=false;return update();
 }
 function exportDefinition(snapshot){requireCore();need(pending.size===0,'Corrija ou descarte a edição pendente.');need(compatible(model),'Modelo incompatível.');return definitionFromKeySet(state,snapshot);}
 const isPrivate=()=>state?.source?.kind==='private-draft';
 function edit(id){requireCore();need(key(id),'Gabarito inexistente.');editorId=id;onChange();}
 function create(name){assertEditable();const k=core.create({keyId:idFactory(),name});editorId=k.keyId;return update(true);}
 function duplicate(name){assertEditable();const k=edited(),next=core.duplicate(k.keyId,{keyId:idFactory(),name});editorId=next.keyId;return update(true);}
 function rename(name){assertEditable();core.rename(edited().keyId,name);return update(true);}
 function remove(confirm){assertEditable();const id=edited().keyId;core.remove(id,{confirm});editorId=null;return update(true);}
 function toggle(id,choice){return submit(['answer:'+id],()=>core.toggleAnswer(edited().keyId,id,choice));}
 function paste(raw){return submit(['answers'],()=>core.paste(edited().keyId,raw),raw);}
 function scoring(mode){return submit(['scoringMode'],()=>core.setKeyScoring(edited().keyId,mode));}
 function changeScoring(patch){return applyScoring(patch,scoringFields(patch));}
 function applyScoring(patch,fields){
  const k=edited(),prior=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;
  const next={...scoringInput(prior),...patch};
  return submit(fields,()=>{if(k.scoringMode==='shared')core.setSharedScoring(next);else core.setKeyScoring(k.keyId,'custom',next);});
 }
 function amount(id,value){const k=edited(),prior=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;return applyScoring({values:{...prior.values,[id]:value}},['value:'+id]);}
 function select(id,manifest){requireCore();need(compatible(manifest)&&key(id)?.status.valid,'Gabarito incompleto ou estrutura incompatível.');core.select(id);open=false;return update();}
 function expand(value){open=Boolean(value);}
 function begin(token,manifest,template,binding){
  assertCanCapture(manifest);need(template===readerTemplate,'Template óptico substituído.');const snapshot=core.beginCapture({sessionId:token.sessionId,captureId:token.captureId,manifest,template:state.template,...(isPrivate()?{binding}:{})});
  capture={token,snapshot};return snapshot;
 }
 // Manual alignment belongs to the original photograph, not the next key.
 // The new optical token is accepted only for the same model/session/page.
 function realign(previous,next,manifest){
  need(compatible(manifest)&&capture&&sameToken(capture.token,previous)&&sameModel(previous,next),'A captura original não está disponível.');
  capture={token:next,snapshot:capture.snapshot};
 }
 function score(token,manifest,template,observations,identityState,binding){
  need(compatible(manifest)&&template===readerTemplate&&capture&&sameToken(capture.token,token),'Contexto acadêmico da captura indisponível.');
  const s=capture.snapshot,reading={sessionId:s.sessionId,captureId:s.captureId,manifest,template:state.template,page:token.page,pageCount:template.pageCount,observations,identityState};
  const result=core.scoreCapture(s,reading,isPrivate()?{binding}:{});
  const score=identityState==='review'?scorePlanPreview(s.plan,observations,{manifest,template,identityState,identityMode:template.identity.mode,pageCount:template.pageCount,...token}):result.score;
  return Object.freeze({...result,score});
 }
 function invalidate(){capture=null;open=false;}
 function blockModel(){if(core){model=null;invalidate();onChange();}}
 function dispose(){privateReadOnly=false;privateDirty=false;pending.clear();core?.dispose();core=null;state=null;model=null;readerTemplate=null;editorId=null;capture=null;open=false;onChange();}
 // Explicit conversion only, after user consent. Never call this to serialize
 // a multi-key save or to change an authorized private record.
 function singleDraft(){
  need(pending.size===0,'Corrija ou descarte a edição pendente antes de converter.');
  const k=edited(),s=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;
  need(k.status.valid,'Complete o gabarito escolhido antes de voltar ao salvamento único.');
  return {answers:{...k.answers},values:{...s.values},scoreDecimals:s.scoreDecimals};
 }
 function label(k){
  const s=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;
  const max=k.status.totalUnits===null?'valor inválido':formatScore(BigInt(k.status.totalUnits),POINT_SCALE,s.scoreDecimals)+' pts';
  return k.name+' · '+k.status.filled+'/'+k.status.count+' · '+max;
 }
 return Object.freeze({active,current,isPrivate,canEdit,restorePrivate,exportDefinition,pendingEdits,discardPendingEdits,editorId:()=>editorId,edited,compatible,canCapture,assertCanCapture,start,edit,create,duplicate,rename,remove,toggle,paste,scoring,changeScoring,amount,select,expand,begin,realign,score,invalidate,blockModel,dispose,singleDraft,label});
}
