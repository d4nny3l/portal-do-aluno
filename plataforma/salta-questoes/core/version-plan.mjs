// Logical Q3-B simulation only. Not an exporter, issuance or a physical OMR manifest.
import {freeze,list,shape,validId,validateQuestion,validateStimulus,stimulusRefs,ContractError} from './contract.mjs';
import {SNAPSHOT} from './assembly.mjs';

const LETTERS=['A','B','C'], MODES=['original','questions','alternatives','both'];
const MAX_ATTEMPTS=24, MAX_SLOTS=24;
const choice=new Set(['multiple_choice','multiple_answers']);
const discursive=new Set(['discursive','text_production']);
const objectiveCandidate=new Set(['multiple_choice','right_wrong','true_false']);
const pin=x=>x.id+'@'+x.revision;
const positive=x=>Number.isSafeInteger(x)&&x>0;
export class VersionPlanError extends Error {
 constructor(code){super(code);this.name='VersionPlanError';this.code=code;}
}
const need=(ok,code='version_input_invalid')=>{if(!ok)throw new VersionPlanError(code);};
const path=(slot,child)=>JSON.stringify([slot,child]);
function seedState(key){
 let n=2166136261;
 for(const ch of key)n=Math.imul(n^ch.codePointAt(0),16777619);
 return (n>>>0)||0x6d2b79f5;
}
function shuffled(input, key){
 const out=[...input];let n=seedState(key);
 for(let i=out.length-1;i>0;i--){
   n^=n<<13;n^=n>>>17;n^=n<<5;
   const j=(n>>>0)%(i+1);[out[i],out[j]]=[out[j],out[i]];
 }
 return out;
}
function marker(i){
 let label='';for(let n=i+1;n;n=Math.floor((n-1)/26))label=String.fromCharCode(97+(n-1)%26)+label;
 return label+')';
}
const responses=q=>q.content.children?q.content.children.map(x=>[x.id,x.response]):[[null,q.content.response]];
function validateRows(s,allowAuthored){
 need(s.schema===SNAPSHOT&&validId(s.assessmentId)&&positive(s.revision)&&validId(s.headerRevision),'version_snapshot_invalid');
 list(s.items,'versions.items',1,MAX_SLOTS);list(s.stimuli,'versions.stimuli',0,512);
 const stimuli=new Map();
 for(const raw of s.stimuli){
   const x=validateStimulus(raw);need(!stimuli.has(pin(x)),'version_snapshot_invalid');stimuli.set(pin(x),x);
 }
 const slots=new Set(), qids=new Set();let seenDisc=false,total=0,manual=false;
 const rows=s.items.map((entry,i)=>{
   shape(entry,['slotId','position','pointsMilli','discursive','requiresManual','question'],[],'versions.item');
   need(validId(entry.slotId)&&!slots.has(entry.slotId)&&entry.position===i+1&&positive(entry.pointsMilli),'version_snapshot_invalid');
   const q=validateQuestion(entry.question);
   const official=q.scope==='official'&&q.state==='published';
   const authored=allowAuthored&&q.scope==='assessment'&&q.state==='draft'&&q.assessmentId===s.assessmentId;
   const sourceKind=official?'official':'authored', refKey=sourceKind+'|'+q.id;
   need((official||authored)&&!qids.has(refKey),'version_snapshot_invalid');
   qids.add(refKey);slots.add(entry.slotId);
   const rs=responses(q);
   const ds=rs.map(([,r])=>discursive.has(r.kind)), only=ds.every(Boolean);
   const needsManual=rs.some(([,r])=>!objectiveCandidate.has(r.kind));
   need(only||!ds.some(Boolean),'version_mixed_group');
   need(entry.discursive===only&&entry.requiresManual===needsManual,'version_snapshot_invalid');
   need(!seenDisc||only,'version_discursive_order');
   seenDisc||=only;manual||=needsManual;
   const refs=[...new Set(stimulusRefs(q).map(pin))];
   need(refs.every(r=>stimuli.has(r)),'version_stimulus_missing');
   total+=entry.pointsMilli;need(Number.isSafeInteger(total),'version_snapshot_invalid');
   return {...entry,question:q,refs,rs,sourceKind};
 });
 need(total===s.totalPointsMilli&&manual===s.requiresManual&&['shared','individual'].includes(s.scoring),'version_snapshot_invalid');
 if(s.scoring==='shared')need(rows.every(r=>r.pointsMilli===rows[0].pointsMilli),'version_snapshot_invalid');
 return rows;
}
function blocksFor(rows, lockSet){
 const roots=rows.map((_,i)=>i);
 function root(i){while(roots[i]!==i)i=roots[i];return i;}
 const links=new Map();
 rows.forEach((r,i)=>{
   for(const ref of r.refs){
     if(links.has(ref))roots[root(i)]=root(links.get(ref));else links.set(ref,i);
   }
 });
 const groups=new Map();
 rows.forEach((r,i)=>{const key=root(i);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);});
 return [...groups.values()].sort((a,b)=>a[0].position-b[0].position).map(rows=>{
   need(rows.every(x=>x.discursive===rows[0].discursive),'version_mixed_group');
   need(rows.every((x,i)=>x.position===rows[0].position+i),'version_stimulus_not_contiguous');
   return {rows,fixed:rows.some(r=>lockSet.has(r.slotId)),bucket:(rows[0].discursive?'disc':'other')+':'+rows.length};
 });
}
function arrange(blocks, key, enabled){
 if(!enabled)return blocks.flatMap(x=>x.rows);
 const buckets=new Map();
 for(const b of blocks)if(!b.fixed){if(!buckets.has(b.bucket))buckets.set(b.bucket,[]);buckets.get(b.bucket).push(b);}
 for(const [k,value] of buckets)buckets.set(k,shuffled(value,key+'|blocks|'+k));
 return blocks.flatMap(b=>(b.fixed?b:buckets.get(b.bucket).shift()).rows);
}
function locksFor(rows, fixedSlots, optionLocks){
 const rowBy=new Map(rows.map(r=>[r.slotId,r])), locked=new Set(), byResponse=new Map();
 list(fixedSlots,'versions.fixedSlots',0,MAX_SLOTS);
 for(const f of fixedSlots){
   shape(f,['slotId','position'],[],'versions.fixed');
   const r=rowBy.get(f.slotId);
   need(r&&r.position===f.position&&!locked.has(f.slotId),'version_slot_lock_conflict');
   locked.add(f.slotId);
 }
 list(optionLocks,'versions.optionLocks',0,256);
 for(const f of optionLocks){
   shape(f,['slotId','childId','optionId','position'],[],'versions.optionLock');
   const rs=rowBy.get(f.slotId)?.rs.find(([child])=>child===f.childId)?.[1];
   const index=rs&&choice.has(rs.kind)?rs.options.findIndex(o=>o.id===f.optionId):-1;
   need(index>=0&&index+1===f.position,'version_option_lock_conflict');
   const k=path(f.slotId,f.childId);
   if(!byResponse.has(k))byResponse.set(k,new Set());
   const set=byResponse.get(k);need(!set.has(f.optionId),'version_option_lock_conflict');set.add(f.optionId);
 }
 return {locked,byResponse};
}
function arrangeOptions(r,slot,child,key,enabled,locks){
 if(!r.options)return [];
 if(!choice.has(r.kind)||!enabled)return r.options.map(o=>o.id);
 const local=locks.get(path(slot,child));
 const fixed=o=>o.fixed===true||local?.has(o.id);
 const movable=shuffled(r.options.filter(o=>!fixed(o)),key+'|options|'+path(slot,child));
 return r.options.map(o=>fixed(o)?o.id:movable.shift().id);
}
function logicalProfile(r){
 if(r.kind==='multiple_choice')return {format:r.kind,bubbles:r.options.length};
 if(r.kind==='right_wrong'||r.kind==='true_false')return {format:r.kind,bubbles:2};
 return {format:r.kind,bubbles:null};
}
function view(ordered,key,permuteOptions,locks,includeSource=false){
 return ordered.map((r,i)=>({
  slotId:r.slotId,id:r.question.id,revision:r.question.revision,position:i+1,
  pointsMilli:r.pointsMilli,discursive:r.discursive,requiresManual:r.requiresManual,
  ...(includeSource?{sourceKind:r.sourceKind}:{}),
  stimulusRefs:r.refs,
  responses:r.rs.map(([childId,x])=>({childId,kind:x.kind,
    options:arrangeOptions(x,r.slotId,childId,key,permuteOptions,locks).map((id,j)=>({id,marker:marker(j)}))}))
 }));
}
const signature=x=>JSON.stringify(x.map(r=>[r.slotId,r.responses.map(s=>s.options.map(o=>o.id))]));
function correctionKind(r,shown){
 const named=x=>shown.options.find(o=>o.id===x)?.marker;
 switch(r.kind){
  case 'multiple_choice':
  case 'multiple_answers':
   return {selected:r.correct.map(id=>({id,marker:named(id)})).sort((a,b)=>
     shown.options.findIndex(o=>o.id===a.id)-shown.options.findIndex(o=>o.id===b.id))};
  case 'ordering':
   return {sequence:r.correct.map(id=>({id,marker:named(id)}))};
  case 'right_wrong':
  case 'true_false':
   return {answer:r.answer};
  case 'discursive':
  case 'text_production':
   return {expected:r.expected,criteria:r.criteria,space:r.space};
  case 'short_text':return {accepted:r.accepted};
  case 'numeric':return {value:r.value,tolerance:r.tolerance,unit:r.unit};
  case 'blanks':return {fields:r.fields.map(({id,accepted})=>({id,accepted}))};
  case 'matching':return {pairs:r.pairs};
  default:throw new VersionPlanError('version_response_invalid');
 }
}
function correction(views,rows){
 const bySlot=new Map(rows.map(x=>[x.slotId,x]));
 return views.map(variant=>({letter:variant.letter,items:variant.items.map(r=>({
   position:r.position,slotId:r.slotId,
   responses:r.responses.map((shown,i)=>{
     const [childId,original]=bySlot.get(r.slotId).rs[i];
     return {childId,kind:original.kind,requiresManual:!objectiveCandidate.has(original.kind),...correctionKind(original,shown)};
   })
 }))}));
}
export function simulateVersions(input){
 try{
  shape(input,['snapshot','seed','modes'],['fixedSlots','optionLocks','includeKeys','allowAuthored'],'versions');
  const {snapshot,seed,modes,fixedSlots=[],optionLocks=[],includeKeys=false,allowAuthored=false}=input;
  shape(snapshot,['schema','assessmentId','revision','headerRevision','scoring','totalPointsMilli','requiresManual','items','stimuli'],[],'versions.snapshot');
  need(typeof seed==='string'&&seed.trim().length>0&&seed.length<=128&&!/[\x00-\x1f\x7f]/u.test(seed)&&typeof includeKeys==='boolean'&&typeof allowAuthored==='boolean');
  shape(modes,LETTERS,[],'versions.modes');need(LETTERS.every(l=>MODES.includes(modes[l])));
  const rows=validateRows(snapshot,allowAuthored),{locked,byResponse}=locksFor(rows,fixedSlots,optionLocks);
  const blocks=blocksFor(rows,locked),baseline=signature(view(rows,'base',false,byResponse));
  const used=new Set(),warnings=[],versionRows=[],profiles=[];
  for(const letter of LETTERS){
    const mode=modes[letter], q=mode==='questions'||mode==='both', a=mode==='alternatives'||mode==='both';
    let first=null, selected=null;
    for(let attempt=0;attempt<(q||a?MAX_ATTEMPTS:1);attempt++){
      const key=JSON.stringify(['salta-q3-v1',seed,letter,attempt]);
      const ordered=arrange(blocks,key,q), shown=view(ordered,key,a,byResponse,allowAuthored), sig=signature(shown);
      const result={ordered,shown,sig};
      first??=result;
      if((!q&&!a||sig!==baseline)&&!used.has(sig)){selected=result;break;}
    }
    selected??=first;
    const duplicate=used.has(selected.sig);
    if(mode==='original'&&duplicate)warnings.push({letter,code:'same_layout'});
    else if((q||a)&&(duplicate||selected.sig===baseline))warnings.push({letter,code:'variation_not_found',attemptLimit:MAX_ATTEMPTS});
    used.add(selected.sig);
    versionRows.push({letter,mode,items:selected.shown});
    profiles.push({letter,rows:selected.ordered.map(r=>r.rs.map(([,response])=>logicalProfile(response)))});
  }
  const shapes=new Set(profiles.map(p=>JSON.stringify(p.rows)));
  const q4={
    status:shapes.size>1?'incompatible_logical_layout':'exact_manifest_unverified',
    sharedPhysicalManifestProved:false, profiles
  };
  const plan={schema:'salta.questoes.version-preview.v1',assessedDraft:snapshot.assessmentId,draftRevision:snapshot.revision,
    totalPointsMilli:snapshot.totalPointsMilli,variantCount:3,versions:versionRows,warnings,q4,
    limits:{shuffledChoiceKinds:['multiple_choice','multiple_answers'],attemptLimit:MAX_ATTEMPTS}};
  return freeze(includeKeys?{...plan,correction:correction(versionRows,rows)}:plan);
 }catch(e){if(e instanceof ContractError)throw new VersionPlanError('version_input_invalid');throw e;}
}
