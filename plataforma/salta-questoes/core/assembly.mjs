import {validateQuestion,validateStimulus,stimulusRefs,stimulusReady,publicationBlocks,availableRights,ensure,shape,id,validId,list,freeze,own,plain} from './contract.mjs';

// Policy for authenticated, repository-resolved actors/resources; not routing or server authorization.
const admins=['create','update','publish','unpublish','delete','indicators'].map(s=>'official.'+s);
const scoped=['read','write','answers','duplicate','finalize','author','stats'].map(s=>'assessment.'+s);
export function can(action,actor,resource){
  if(!validId(actor?.id)||!['owner','teacher'].includes(actor?.role))return false;
  if(admins.includes(action))return actor.role==='owner';
  if(['official.read','official.answers'].includes(action))return resource?.scope==='official'&&(actor.role==='owner'||resource.state==='published');
  if(['references.read','references.write'].includes(action))return resource?.ownerId===actor.id;
  if(scoped.includes(action))return validId(resource?.assessmentId)&&resource?.ownerId===actor.id;
  return false;
}
const transitions={draft:['review','archived'],review:['published','draft','archived'],published:['review','archived'],archived:['draft']};
export function mayTransition({actor,question,to,stimuli=[]}){
  if(!can('official.update',actor))return false;
  let q;
  try {q=validateQuestion(question);}
  catch {return false;}
  return q.scope==='official'&&own(transitions,q.state)&&transitions[q.state].includes(to)&&
    (to!=='published'||publicationBlocks(q,{stimuli}).length===0);
}
function publicationMap(entries){
  const records=new Map();
  for(const r of list(entries,'catálogo.publicações',0,5000)){
    shape(r,['id','revision','state'],[],'catálogo.publicação');id(r.id,'catálogo.publicação.id');
    ensure(['active','withdrawn','held'].includes(r.state)&&
      (Number.isSafeInteger(r.revision)&&r.revision>0||r.state!=='active'&&r.revision===null),'catálogo.publicação.estado');
    ensure(!records.has(r.id),'catálogo.publicação.duplicada');records.set(r.id,r);
  }
  return records;
}
function live(q,pointer){return pointer?.state==='active'&&pointer.id===q.id&&pointer.revision===q.revision&&q.state==='published';}
function visibleAssets(tree,refs=new Map()){
  if(!tree||typeof tree!=='object')return refs;
  if(tree.kind==='image')refs.set(tree.assetId,tree.sha256);
  else for(const value of Object.values(tree))visibleAssets(value,refs);
  return refs;
}
function redact(response){
  const {correct,answer,expected,criteria,accepted,pairs,value,tolerance,...publicPart}=response;
  if(response.kind==='blanks')publicPart.fields=response.fields.map(({accepted,...x})=>x);
  return publicPart;
}
export function officialView(raw,actor,{showAnswers=false,stimuli=[],publication}={}){
  if(!can('official.read',actor,{scope:'official',state:'published'}))return null;
  const q=validateQuestion(raw);
  if(!can('official.read',actor,q))return null;
  if(actor.role!=='owner'&&(!live(q,publicationMap(publication===undefined?[]:[publication]).get(q.id))||publicationBlocks(q,{stimuli}).length))return null;
  const result=structuredClone(q);delete result.issues;
  if(showAnswers!==true||!can('official.answers',actor,q)){
    delete result.resolution;
    if(result.content.response)result.content.response=redact(q.content.response);
    if(result.content.children)result.content.children=result.content.children.map(x=>({...x,response:redact(x.response)}));
  }
  // A projected question has only its own visible assets; separately resolved stimulus
  // media must be projected from its canonical, authorized stimulus, never from an arbitrary asset list.
  const reachable=visibleAssets([result.content,result.resolution]);
  result.assets=result.assets.filter(x=>reachable.get(x.id)===x.sha256);
  return freeze(result);
}
const pin=x=>x.id+'@'+x.revision;
function hash(seed,s){
  let h=2166136261;
  for(const x of seed+'|'+s){h^=x.codePointAt(0);h=Math.imul(h,16777619);}
  return h>>>0;
}
const dims=['topic','subtopic','stage','schoolYear','mode'];
function quota(x){
  shape(x,['id','count','filter'],[],'cota');id(x.id,'cota.id');
  ensure(Number.isSafeInteger(x.count)&&x.count>=1&&x.count<=200,'cota.quantidade');
  shape(x.filter,[],[...dims,'difficulty','curriculum'],'cota.filtro');
  for(const k of [...dims,'difficulty'])if(own(x.filter,k))id(x.filter[k],'cota.'+k);
  if(own(x.filter,'curriculum')){
    const c=x.filter.curriculum;shape(c,['system','code','matrix','revision'],[],'cota.currículo');
    ensure(['bncc','descriptor'].includes(c.system),'cota.sistema');
    for(const v of [c.code,c.matrix,c.revision])ensure(typeof v==='string'&&v.trim().length>0&&v.length<=150,'cota.currículo');
  }
}
function matches(q,f){
  if(own(f,'difficulty')&&q.difficulty!==f.difficulty)return false;
  const used=dims.filter(k=>own(f,k));
  if(!used.length&&!own(f,'curriculum'))return true;
  return q.classifications.some(c=>used.every(k=>c[k]===f[k])&&(!own(f,'curriculum')||
    c.curriculum.some(k=>k.status==='verified'&&Object.entries(f.curriculum).every(([a,b])=>k[a]===b))));
}
export function selectOfficial({actor,candidates,quotas,seed,existingIds=[],stimuli=[],publications=[]}){
  if(!can('official.read',actor,{scope:'official',state:'published'}))return null;
  ensure(typeof seed==='string'&&seed.length>0&&seed.length<=120,'seleção.seed');
  list(quotas,'seleção.cotas',1,120).forEach(quota);
  ensure(new Set(quotas.map(q=>q.id)).size===quotas.length&&quotas.reduce((n,q)=>n+q.count,0)<=200,'seleção.cotas');
  list(existingIds,'seleção.existentes',0,200).forEach(x=>id(x,'seleção.existentes.id'));
  const skipped=new Set(existingIds),seen=new Set(),active=publicationMap(publications),selected=[];
  for(const raw of list(candidates,'seleção.candidatas',0,5000)){
    const q=validateQuestion(raw);
    if(q.scope!=='official'||skipped.has(q.id)||!live(q,active.get(q.id)))continue;
    ensure(!seen.has(pin(q)),'seleção.snapshot-duplicado');seen.add(pin(q));selected.push(q);
  }
  // Only an authoritative active publication pointer can make a revision live.
  // Drafts, withdrawals, holds and missing pointers never select old archived content.
  const available=selected.filter(q=>publicationBlocks(q,{stimuli}).length===0)
    .sort((a,b)=>hash(seed,a.id)-hash(seed,b.id)||(a.id<b.id?-1:a.id>b.id?1:0));
  const slots=quotas.flatMap(q=>Array.from({length:q.count},()=>q));
  const relations=slots.map(s=>available.filter(q=>matches(q,s.filter)));
  const matched=new Map(),picked=[];
  function find(i,visited){
    for(const q of relations[i]){
      if(visited.has(q.id))continue;visited.add(q.id);
      const prior=matched.get(q.id);
      if(prior===undefined||find(prior,visited)){matched.set(q.id,i);picked[i]=q;return true;}
    }
    return false;
  }
  for(let i=0;i<slots.length;i++)find(i,new Set());
  const missing=new Map(),items=[];
  slots.forEach(({id:quotaId},i)=>{
    const q=picked[i];if(q)items.push({quotaId,id:q.id,revision:q.revision});
    else missing.set(quotaId,(missing.get(quotaId)||0)+1);
  });
  return freeze({complete:missing.size===0,items,shortages:[...missing].map(([quotaId,count])=>({quotaId,count}))});
}
export const SNAPSHOT='salta.avaliacao.questoes.snapshot.v1';
const positive=x=>Number.isSafeInteger(x)&&x>0;
const kinds=q=>q.content.children?.map(x=>x.response.kind)??[q.content.response.kind];
const isDiscursive=kind=>['discursive','text_production'].includes(kind);
// Q0 proves no OMR route. Single-choice and binary responses are only candidates.
const manualInQ0=kind=>!['multiple_choice','right_wrong','true_false'].includes(kind);
function canonical(v){
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(v!==null&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return JSON.stringify(v);
}
export function createSnapshot({actor,resource,assessmentId,revision,headerRevision,items,scoring,stimuli=[],publications=[]}){
  ensure(resource?.assessmentId===assessmentId&&can('assessment.finalize',actor,resource),'avaliação.acesso');
  id(assessmentId,'avaliação.id');id(headerRevision,'avaliação.cabeçalho');ensure(positive(revision),'avaliação.revisão');
  ensure(plain(scoring)&&['shared','individual'].includes(scoring.mode),'avaliação.pontuação');
  shape(scoring,scoring.mode==='shared'?['mode','pointsMilli']:['mode'],[],'avaliação.pontuação');
  const pool=list(stimuli,'avaliação.estímulos',0,512).map(validateStimulus),byKey=new Map(),used=new Map(),active=publicationMap(publications);
  for(const s of pool){ensure(!byKey.has(pin(s)),'avaliação.estímulo.duplicado');byKey.set(pin(s),s);}
  const seen=new Set(),questions=new Map(),groups=new Map();let totalPointsMilli=0,requiresManual=false,seenDiscursive=false;
  const rows=list(items,'avaliação.itens',1,200).map((entry,i)=>{
    shape(entry,scoring.mode==='shared'?['slotId','question']:['slotId','question','pointsMilli'],[],'avaliação.item');
    id(entry.slotId,'avaliação.slotId');ensure(!seen.has(entry.slotId),'avaliação.slotId.duplicado');seen.add(entry.slotId);
    const question=validateQuestion(entry.question),official=question.scope==='official';
    if(official)ensure(live(question,active.get(question.id))&&publicationBlocks(question,{stimuli:pool}).length===0,'avaliação.questão-oficial-bloqueada');
    else{
      ensure(question.assessmentId===assessmentId&&can('assessment.author',actor,resource),'avaliação.autoral.escopo');
      ensure(!question.issues.some(x=>x.severity==='critical')&&question.sources.every(availableRights)&&question.assets.every(a=>a.print==='grayscale'&&availableRights(a)), 'avaliação.autoral.direitos-ou-pendência');
    }
    const questionPin=pin(question), bytes=canonical(question);
    ensure(!questions.has(questionPin)||questions.get(questionPin)===bytes,'avaliação.mesma-revisão-conflitante');
    questions.set(questionPin,bytes);
    const modes=kinds(question), containsDiscursive=modes.some(isDiscursive), onlyDiscursive=modes.every(isDiscursive);
    ensure(!containsDiscursive||onlyDiscursive,'avaliação.grupo-misto-incompatível');
    ensure(!seenDiscursive||onlyDiscursive,'avaliação.objetivas-antes-de-discursivas');
    seenDiscursive ||= onlyDiscursive;
    const needsManual=modes.some(manualInQ0);requiresManual ||= needsManual;
    for(const r of stimulusRefs(question)){
      const key=pin(r),s=byKey.get(key);
      ensure(s&&stimulusReady(s,{allowOriginal:!official}),'avaliação.estímulo');
      ensure(!groups.has(key)||groups.get(key)===onlyDiscursive,'avaliação.grupo-misto-incompatível');
      groups.set(key,onlyDiscursive);used.set(key,s);
    }
    const pointsMilli=scoring.mode==='shared'?scoring.pointsMilli:entry.pointsMilli;
    ensure(positive(pointsMilli),'avaliação.pontuação.'+i);totalPointsMilli+=pointsMilli;
    ensure(Number.isSafeInteger(totalPointsMilli),'avaliação.pontuação-total');
    return {slotId:entry.slotId,position:i+1,pointsMilli,discursive:onlyDiscursive,requiresManual:needsManual,question};
  });
  return freeze({schema:SNAPSHOT,assessmentId,revision,headerRevision,scoring:scoring.mode,totalPointsMilli,requiresManual,
    items:rows,stimuli:[...used.values()]});
}
