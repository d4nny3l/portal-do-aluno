// COR-E3-02 local-only academic bridge. No transport, DOM storage or scoring formula.
import {createKeySet} from '../corretor/v2/assessments/key-set.mjs?v=20261201e301';
import {scorePlanPreview} from '../corretor/v2/scan-safe/score-preview.mjs';
import {formatScore} from '../corretor/v2/assessments/score-format.mjs';
import {POINT_SCALE} from '../corretor/v2/assessments/block-scoring.mjs';

const need=(ok,message)=>{if(!ok)throw Error(message)};
const sameToken=(a,b)=>Boolean(a&&b&&['sessionId','captureId','templateId','templateRevision','contentHash','page'].every(k=>a[k]===b[k]));
const sameModel=(a,b)=>Boolean(a&&b&&['sessionId','templateId','templateRevision','contentHash','page'].every(k=>a[k]===b[k]));
const scoringInput=({values,display,scoreDecimals})=>({values,display,scoreDecimals});
export const LOCAL_ONLY_MESSAGE='Gabaritos locais: todas as versões ficam somente nesta sessão. O salvamento de múltiplos gabaritos ainda não está disponível.';
export function createLocalKeyBridge({idFactory=()=>crypto.randomUUID(),onChange=()=>{}}={}){
 let core=null,state=null,model=null,readerTemplate=null,editorId=null,capture=null,open=false;
 const requireCore=()=>need(core,'Ative os gabaritos locais.');
 const key=id=>state?.keys.find(k=>k.keyId===id);
 const edited=()=>{requireCore();const k=key(editorId);need(k,'Selecione um gabarito no editor.');return k;};
 const update=()=>{state=core?.view()??null;onChange();return state;};
 const current=()=>state;
 const active=()=>core!==null;
 // Object identity is intentional: a new physical model must not silently
 // inherit versions. Full manifest/template comparison is also done by key-set.
 const compatible=manifest=>active()&&manifest===model;
 const canCapture=manifest=>compatible(manifest)&&!open&&key(state.selectedKeyId)?.status.valid===true;
 const assertCanCapture=manifest=>need(canCapture(manifest),'Selecione um gabarito completo e compatível; feche a lista antes da captura.');
 function start({manifest,template,metadata,values,answers,scoreDecimals=2}){
  need(!core,'Já existe uma avaliação local.');const next=createKeySet({draftId:idFactory(),manifest,metadata,sharedScoring:{values,display:'both',scoreDecimals}});
  const canonical=next.view().template;
  const academicShape=t=>JSON.stringify({templateId:t?.templateId,revision:t?.revision,version:t?.version,layoutVersion:t?.layoutVersion,mode:t?.mode,widthMm:t?.widthMm,heightMm:t?.heightMm,pageCount:t?.pageCount,questionCount:t?.questionCount,identityMode:t?.identity?.mode,questions:t?.questions?.map(q=>[q.questionId,q.number,q.type,q.sectionId,q.choices])});
  need(academicShape(template)===academicShape(canonical),'Template do editor incompatível com o manifesto.');
  const id=idFactory();next.create({keyId:id,name:'Gabarito A'});next.replaceAnswers(id,answers);
  core=next;model=manifest;readerTemplate=template;editorId=id;capture=null;open=false;return update();
 }
 function edit(id){requireCore();need(key(id),'Gabarito inexistente.');editorId=id;onChange();}
 function create(name){requireCore();const k=core.create({keyId:idFactory(),name});editorId=k.keyId;return update();}
 function duplicate(name){const k=edited(),next=core.duplicate(k.keyId,{keyId:idFactory(),name});editorId=next.keyId;return update();}
 function rename(name){core.rename(edited().keyId,name);return update();}
 function remove(confirm){const id=edited().keyId;core.remove(id,{confirm});editorId=null;return update();}
 function toggle(id,choice){core.toggleAnswer(edited().keyId,id,choice);return update();}
 function paste(raw){core.paste(edited().keyId,raw);return update();}
 function scoring(mode){core.setKeyScoring(edited().keyId,mode);return update();}
 function changeScoring(patch){
  const k=edited(),prior=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;
  const next={...scoringInput(prior),...patch};
  if(k.scoringMode==='shared')core.setSharedScoring(next);else core.setKeyScoring(k.keyId,'custom',next);
  return update();
 }
 function amount(id,value){const k=edited(),prior=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;return changeScoring({values:{...prior.values,[id]:value}});}
 function select(id,manifest){requireCore();need(compatible(manifest)&&key(id)?.status.valid,'Gabarito incompleto ou estrutura incompatível.');core.select(id);open=false;return update();}
 function expand(value){open=Boolean(value);}
 function begin(token,manifest,template){
  assertCanCapture(manifest);need(template===readerTemplate,'Template óptico substituído.');const snapshot=core.beginCapture({sessionId:token.sessionId,captureId:token.captureId,manifest,template:state.template});
  capture={token,snapshot};return snapshot;
 }
 // Manual alignment belongs to the original photograph, not the next key.
 // The new optical token is accepted only for the same model/session/page.
 function realign(previous,next,manifest){
  need(compatible(manifest)&&capture&&sameToken(capture.token,previous)&&sameModel(previous,next),'A captura original não está disponível.');
  capture={token:next,snapshot:capture.snapshot};
 }
 function score(token,manifest,template,observations,identityState){
  need(compatible(manifest)&&template===readerTemplate&&capture&&sameToken(capture.token,token),'Contexto acadêmico da captura indisponível.');
  const s=capture.snapshot,reading={sessionId:s.sessionId,captureId:s.captureId,manifest,template:state.template,page:token.page,pageCount:template.pageCount,observations,identityState};
  const result=core.scoreCapture(s,reading);
  const score=identityState==='review'?scorePlanPreview(s.plan,observations,{manifest,template,identityState,identityMode:template.identity.mode,pageCount:template.pageCount,...token}):result.score;
  return Object.freeze({...result,score});
 }
 function invalidate(){capture=null;open=false;}
 function blockModel(){if(core){model=null;invalidate();onChange();}}
 function dispose(){core?.dispose();core=null;state=null;model=null;readerTemplate=null;editorId=null;capture=null;open=false;onChange();}
 // Explicit conversion only, after user consent. Never call this to serialize
 // a multi-key save or to change an authorized private record.
 function singleDraft(){
  const k=edited(),s=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;
  need(k.status.valid,'Complete o gabarito escolhido antes de voltar ao salvamento único.');
  return {answers:{...k.answers},values:{...s.values},scoreDecimals:s.scoreDecimals};
 }
 function label(k){
  const s=k.scoringMode==='shared'?state.sharedScoring:k.customScoring;
  const max=k.status.totalUnits===null?'valor inválido':formatScore(BigInt(k.status.totalUnits),POINT_SCALE,s.scoreDecimals)+' pts';
  return k.name+' · '+k.status.filled+'/'+k.status.count+' · '+max;
 }
 return Object.freeze({active,current,editorId:()=>editorId,edited,compatible,canCapture,assertCanCapture,start,edit,create,duplicate,rename,remove,toggle,paste,scoring,changeScoring,amount,select,expand,begin,realign,score,invalidate,blockModel,dispose,singleDraft,label});
}
