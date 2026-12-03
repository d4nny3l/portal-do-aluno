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
export function mayTransition({actor,from,to,blockers}){
  return can('official.update',actor)&&own(transitions,from)&&transitions[from].includes(to)&&
    (to!=='published'||Array.isArray(blockers)&&blockers.length===0);
}
function redact(response){
  const {correct,answer,expected,criteria,accepted,pairs,value,tolerance,...publicPart}=response;
  if(response.kind==='blanks')publicPart.fields=response.fields.map(({accepted,...x})=>x);
  return publicPart;
}
export function officialView(raw,actor,{showAnswers=false,stimuli=[]}={}){
  if(!can('official.read',actor,{scope:'official',state:'published'}))return null;
  const q=validateQuestion(raw);
  if(!can('official.read',actor,q))return null;
  if(actor.role!=='owner'&&publicationBlocks(q,{stimuli}).length)return null;
  const result=structuredClone(q);delete result.issues;
  if(showAnswers!==true||!can('official.answers',actor,q)){
    delete result.resolution;
    if(result.content.response)result.content.response=redact(q.content.response);
    if(result.content.children)result.content.children=result.content.children.map(x=>({...x,response:redact(x.response)}));
  }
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
export function selectOfficial({actor,candidates,quotas,seed,existingIds=[],stimuli=[]}){
  if(!can('official.read',actor,{scope:'official',state:'published'}))return null;
  ensure(typeof seed==='string'&&seed.length>0&&seed.length<=120,'seleção.seed');
  list(quotas,'seleção.cotas',1,120).forEach(quota);
  ensure(new Set(quotas.map(q=>q.id)).size===quotas.length&&quotas.reduce((n,q)=>n+q.count,0)<=200,'seleção.cotas');
  list(existingIds,'seleção.existentes',0,200).forEach(x=>id(x,'seleção.existentes.id'));
  const skipped=new Set(existingIds),seen=new Set(),latest=new Map();
  for(const raw of list(candidates,'seleção.candidatas',0,5000)){
    const q=validateQuestion(raw);
    if(q.scope!=='official'||q.state!=='published'||skipped.has(q.id))continue;
    ensure(!seen.has(pin(q)),'seleção.snapshot-duplicado');seen.add(pin(q));
    if((latest.get(q.id)?.revision??0)<q.revision)latest.set(q.id,q);
  }
  // Strictly selects existing records, not substitutes. Highest published held revision cannot fall back.
  const available=[...latest.values()].filter(q=>publicationBlocks(q,{stimuli}).length===0)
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
const manual=q=>((c)=>c.children?.some(x=>['discursive','text_production'].includes(x.response.kind))??['discursive','text_production'].includes(c.response.kind))(q.content);
export function createSnapshot({actor,resource,assessmentId,revision,headerRevision,items,scoring,stimuli=[]}){
  ensure(resource?.assessmentId===assessmentId&&can('assessment.finalize',actor,resource),'avaliação.acesso');
  id(assessmentId,'avaliação.id');id(headerRevision,'avaliação.cabeçalho');ensure(positive(revision),'avaliação.revisão');
  ensure(plain(scoring)&&['shared','individual'].includes(scoring.mode),'avaliação.pontuação');
  shape(scoring,scoring.mode==='shared'?['mode','pointsMilli']:['mode'],[],'avaliação.pontuação');
  const pool=list(stimuli,'avaliação.estímulos',0,512).map(validateStimulus),byKey=new Map(),used=new Map();
  for(const s of pool){ensure(!byKey.has(pin(s)),'avaliação.estímulo.duplicado');byKey.set(pin(s),s);}
  const seen=new Set();let totalPointsMilli=0,requiresManual=false;
  const rows=list(items,'avaliação.itens',1,200).map((entry,i)=>{
    shape(entry,scoring.mode==='shared'?['slotId','question']:['slotId','question','pointsMilli'],[],'avaliação.item');
    id(entry.slotId,'avaliação.slotId');ensure(!seen.has(entry.slotId),'avaliação.slotId.duplicado');seen.add(entry.slotId);
    const question=validateQuestion(entry.question),official=question.scope==='official';
    if(official)ensure(question.state==='published'&&publicationBlocks(question,{stimuli:pool}).length===0,'avaliação.questão-oficial-bloqueada');
    else{
      ensure(question.assessmentId===assessmentId&&can('assessment.author',actor,resource),'avaliação.autoral.escopo');
      ensure(!question.issues.some(x=>x.severity==='critical')&&question.sources.every(availableRights)&&question.assets.every(a=>a.print==='grayscale'&&availableRights(a)), 'avaliação.autoral.direitos-ou-pendência');
    }
    const needsManual=manual(question);
    ensure(!requiresManual||needsManual,'avaliação.objetivas-antes-de-discursivas');requiresManual ||= needsManual;
    for(const r of stimulusRefs(question)){const s=byKey.get(pin(r));ensure(s&&stimulusReady(s,{allowOriginal:!official}),'avaliação.estímulo');used.set(pin(r),s);}
    const pointsMilli=scoring.mode==='shared'?scoring.pointsMilli:entry.pointsMilli;
    ensure(positive(pointsMilli),'avaliação.pontuação.'+i);totalPointsMilli+=pointsMilli;
    ensure(Number.isSafeInteger(totalPointsMilli),'avaliação.pontuação-total');
    return {slotId:entry.slotId,position:i+1,pointsMilli,requiresManual:needsManual,question};
  });
  return freeze({schema:SNAPSHOT,assessmentId,revision,headerRevision,scoring:scoring.mode,totalPointsMilli,requiresManual,
    items:rows,stimuli:[...used.values()]});
}
