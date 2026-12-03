import {createHash} from 'node:crypto';
import {freeze,validId,plain} from './contract.mjs';
import {simulateVersions} from './version-plan.mjs';
import {PRINT_POLICY,auditPrintPlan} from './print-contract.mjs';
import {isSyntheticCardHeaderArtifact} from './card-header-artifact.mjs';

export const A4_LAYOUT_PROFILE=freeze({schema:'salta.questoes.a4.synthetic.um.v1',widthUm:210000,heightUm:297000,
 columnWidthUm:92000,columnXUm:[10000,108000],topUm:10000,bodyBottomUm:283000,footerYUm:291000,gapUm:3000});
const p=A4_LAYOUT_PROFILE, made=new WeakMap(), authorizedLocks=new WeakSet(), disc=new Set(['discursive','text_production']);
const objective=new Set(['multiple_choice','right_wrong','true_false']);
const allowed=new Set([...disc,...objective,'multiple_answers','ordering','short_text','numeric','blanks','matching']);
const marker=i=>String.fromCharCode(97+i)+')';
const displayOption=({id,marker})=>({id,marker,boldMarker:true,boldContent:false,onePerLine:true});
const need=(x,id)=>{if(!x)throw new TypeError(id);};
const int=(n,max)=>Number.isSafeInteger(n)&&n>0&&n<=max;
const list=(x,n)=>Array.isArray(x)&&x.length<=n&&Array.from(x).every(v=>v!==undefined);
const stimulusPin=s=>{if(typeof s!=='string')return false;const [id,rev,...rest]=s.split('@');return !rest.length&&validId(id)&&/^[1-9]\d*$/u.test(rev??'')&&int(Number(rev),Number.MAX_SAFE_INTEGER);};
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function normalized(v){
 need(v&&['A','B','C'].includes(v.letter)&&['original','questions','alternatives','both'].includes(v.mode)&&list(v.items,24)&&v.items.length,'variant_invalid');
 const seen=new Set();let past=false;
 return {letter:v.letter,mode:v.mode,items:v.items.map((x,i)=>{
   need(x&&validId(x.slotId)&&!seen.has(x.slotId)&&validId(x.id)&&int(x.revision,Number.MAX_SAFE_INTEGER)&&
   x.position===i+1&&int(x.pointsMilli,Number.MAX_SAFE_INTEGER)&&
   list(x.stimulusRefs,24)&&x.stimulusRefs.every(stimulusPin)&&
   new Set(x.stimulusRefs).size===x.stimulusRefs.length&&list(x.responses,24)&&x.responses.length,'variant_item_invalid');
   seen.add(x.slotId);
   const childIds=new Set();
   const responses=x.responses.map(r=>{
     need(r&&allowed.has(r.kind)&&(r.childId===null||validId(r.childId))&&!childIds.has(r.childId)&&
     list(r.options,26)&&r.options.every((o,j)=>o&&validId(o.id)&&o.marker===marker(j))&&new Set(r.options.map(o=>o.id)).size===r.options.length,'variant_response_invalid');
     childIds.add(r.childId);return {childId:r.childId,kind:r.kind,options:r.options.map(({id,marker})=>({id,marker}))};
   });
   const d=responses.every(r=>disc.has(r.kind)), manual=responses.some(r=>!objective.has(r.kind));
   need((d||responses.every(r=>!disc.has(r.kind)))&&d===x.discursive&&manual===x.requiresManual&&(!past||d),'variant_question_order_invalid');past ||= d;
   const {slotId,id,revision,position,pointsMilli,stimulusRefs,sourceKind=null}=x;
   need(sourceKind===null||['official','authored'].includes(sourceKind),'variant_source_invalid');
   return {slotId,id,revision,position,pointsMilli,discursive:d,requiresManual:manual,stimulusRefs:[...stimulusRefs],responses,sourceKind};
 })};
}
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const fingerprintVariantForSyntheticMeasurements=v=>sha(normalized(v));
const canonical=value=>Array.isArray(value)?value.map(canonical):plain(value)?
 Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
function fromSource(source,letter){
 need(plain(source)&&Object.hasOwn(source,'fixedSlots')&&list(source.fixedSlots,24)&&['A','B','C'].includes(letter),'trusted_lock_configuration_required');
 const saved=structuredClone(source), v=simulateVersions({...saved,includeKeys:false}).versions.find(x=>x.letter===letter);
 need(v,'trusted_lock_configuration_required');
 return {variant:v,sourceSha256:sha(canonical(saved)),variantSha256:sha(normalized(v)),
   pins:saved.fixedSlots.map(({slotId,position})=>({slotId,position}))};
}
// Candidate fixture evidence only. Does not brand or approve optimization.
export function fingerprintSyntheticA4Source(source,letter){
 const {sourceSha256,variantSha256}=fromSource(source,letter);
 return freeze({sourceSha256,variantSha256});
}
// The approved source loader is supplied by the trusted local caller, never a browser form.
export function createSyntheticA4LockReader({loadApproved}={}){
 need(typeof loadApproved==='function','trusted_lock_configuration_required');
 return Object.freeze({read(id,letter){
   need(validId(id),'trusted_lock_configuration_required');
   const r=loadApproved(id);
   need(plain(r)&&r.id===id&&r.scope==='a4-locks-synthetic-v1','trusted_lock_configuration_required');
   const {variant,sourceSha256,variantSha256,pins}=fromSource(r.source,letter);
   need(r.sourceSha256===sourceSha256&&r.variantSha256===variantSha256&&r.letter===letter,'trusted_lock_source_changed');
   const envelope=freeze({id,letter,variant,sourceSha256,variantSha256,pins,
     digest:sha({schema:'a4-locks-synthetic-v1',sourceSha256,variantSha256,pins})});
   authorizedLocks.add(envelope);return envelope;
 }});
}

function blocks(items,fixed){
 const ids=new Map(items.map(x=>[x.slotId,x.position])), pins=new Set();
 need(list(fixed,24),'invalid_fixed_positions');
 for(const f of fixed){need(f&&ids.has(f.slotId)&&ids.get(f.slotId)===f.position&&!pins.has(f.slotId),'invalid_fixed_positions');pins.add(f.slotId);}
 const parent=items.map((_,i)=>i), groups=new Map(), seen=new Map();
 const root=i=>i===parent[i]?i:root(parent[i]);
 for(const [i,x] of items.entries())for(const s of x.stimulusRefs){
   if(seen.has(s))parent[root(i)]=root(seen.get(s));else seen.set(s,i);
 }
 for(const [i,x] of items.entries()){
   const g=root(i);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(x);
 }
 return Array.from(groups.values(),rows=>{
   need(rows.every((r,i)=>r.position===rows[0].position+i&&r.discursive===rows[0].discursive),'unsafe_shared_stimulus');
   return {rows,d:rows[0].discursive,pinned:rows.some(r=>pins.has(r.slotId))};
 });
}
export function planSyntheticA4({variant,header,measurement,lockEnvelope=null,packing='preserve'}={}){
 need(isSyntheticCardHeaderArtifact(header),'approved_synthetic_header_required');
 const v=normalized(variant);
 need(['preserve','approved-safe'].includes(packing),'packing_invalid');
 if(lockEnvelope!==null||packing==='approved-safe')need(authorizedLocks.has(lockEnvelope)&&lockEnvelope.variant===variant&&lockEnvelope.variantSha256===sha(v)&&lockEnvelope.letter===v.letter,'trusted_lock_envelope_required');
 const fixedSlots=lockEnvelope?.pins??[];
 need(measurement?.schema===p.schema&&measurement.columnWidthUm===p.columnWidthUm&&
 measurement.variantSha256===sha(v)&&(measurement.lockEnvelopeDigest??null)===(lockEnvelope?.digest??null)&&measurement.headerFragmentSha256===header.fragmentSha256&&
 list(measurement.rows,24)&&measurement.rows.length===v.items.length,'synthetic_measurement_binding');
 const used=new Set(), heights=new Map(), measuredStimuli=new Map();
 for(const [i,r] of v.items.entries()){
   const m=measurement.rows[i], visible=r.stimulusRefs.filter(s=>!used.has(s));
   need(m?.slotId===r.slotId&&int(m.heightUm,2970000)&&list(m.stimuli,24)&&same(m.stimuli,visible),'synthetic_measurement_row');
   visible.forEach(s=>used.add(s));heights.set(r.slotId,m.heightUm);measuredStimuli.set(r.slotId,visible);
 }
 const queue=blocks(v.items,fixedSlots);
 for(const g of queue)g.h=g.rows.reduce((s,x)=>s+heights.get(x.slotId),0)+(g.rows.length-1)*p.gapUm;
 const impossible=queue.find(g=>g.h>p.bodyBottomUm-p.topUm);
 if(impossible)return freeze({ok:false,status:'warned_split_support_required',physicalOutputProved:false,
  slots:impossible.rows.map(r=>r.slotId),requiredUm:impossible.h,availableUm:p.bodyBottomUm-p.topUm});
 const firstTop=Math.max(p.topUm,header.boundsUm.bottomUm+p.gapUm), pages=[],items=[],warnings=[];
 function page(number){
   const topUm=number===1?firstTop:p.topUm;
   need(topUm<=p.bodyBottomUm,'header_consumes_a4_body');
   const out={numberText:String(number),headerRevision:number===1?header.approvalId:null,
     headerFragmentSha256:number===1?header.fragmentSha256:null,footerYUm:p.footerYUm,
     columns:p.columnXUm.map(xUm=>({xUm,topUm,widthUm:p.columnWidthUm,bottomUm:p.bodyBottomUm}))};
   pages.push(out);return out;
 }
 let sheet=page(1),col=0,y=sheet.columns[0].topUm;
 while(queue.length){
   let j=0;const room=p.bodyBottomUm-y;
   if(queue[0].h>room&&packing==='approved-safe'&&!queue[0].pinned){
     for(let i=1;i<queue.length&&!queue[i].pinned&&queue[i].d===queue[0].d;i++)if(queue[i].h<=room){j=i;break;}
   }
   if(queue[j].h>room){
     if(col===1){if(pages.length===1&&!items.length)warnings.push('first_page_header_only');sheet=page(pages.length+1);col=0;}
     else col++;
     y=sheet.columns[col].topUm;continue;
   }
   const [g]=queue.splice(j,1);
   for(const row of g.rows){
     const {slotId,discursive,requiresManual}=row,h=heights.get(slotId),number=items.length+1;
     items.push({slotId,questionId:row.id,questionRevision:row.revision,sourceKind:row.sourceKind,pointsMilli:row.pointsMilli,stimulusPins:measuredStimuli.get(slotId),number,discursive,requiresManual,page:pages.length,column:col+1,
       boxUm:{xUm:sheet.columns[col].xUm,yUm:y,widthUm:p.columnWidthUm,heightUm:h},
       questionMarker:String(number).padStart(2,'0')+'.',boldQuestionMarker:true,inlineStem:true,split:false,
       alternatives:row.responses[0].options.map(displayOption),
       responseAlternatives:row.responses.map(({childId,options})=>({childId,options:options.map(displayOption)}))});
     y+=h+p.gapUm;
   }
 }
 const logicalSlotOrder=items.map(x=>x.slotId);
 for(const f of fixedSlots)need(logicalSlotOrder[f.position-1]===f.slotId,'fixed_position_changed');
 const result=freeze({ok:true,status:'synthetic_geometry_only',physicalOutputProved:false,policy:PRINT_POLICY,profile:p,
   letter:v.letter,approvedHeaderRevision:header.approvalId,pages,items,logicalSlotOrder,pageCount:pages.length,
   duplexSheets:Math.ceil(pages.length/2),warnings});
 need(auditPrintPlan(result).ok,'synthetic_layout_policy');made.set(result,v);return result;
}
const answerFields={multiple_choice:['selected'],multiple_answers:['selected'],ordering:['sequence'],
 right_wrong:['answer'],true_false:['answer'],short_text:['accepted'],numeric:['value','tolerance','unit'],
 blanks:['fields'],matching:['pairs'],discursive:['expected','criteria','space'],text_production:['expected','criteria','space']};
function validateAnswer(key,r){
 const fields=answerFields[r.kind];
 need(Object.keys(key).length===fields.length+3&&fields.every(k=>Object.hasOwn(key,k)),'correction_payload_shape');
 const options=new Map(r.options.map(o=>[o.id,o.marker]));
 const picked=r.kind==='ordering'?key.sequence:key.selected;
 if(['multiple_choice','multiple_answers','ordering'].includes(r.kind)){
   need(list(picked,26)&&picked.length>0&&new Set(picked.map(a=>a?.id)).size===picked.length&&
    picked.every(a=>options.has(a?.id)&&a.marker===options.get(a.id))&&
    (r.kind!=='multiple_choice'||picked.length===1)&&(r.kind!=='ordering'||picked.length===options.size),'correction_option_binding');
 }
}
export function mapSyntheticFinalCorrection(layout,correction){
 const v=made.get(layout);
 need(v&&correction?.letter===v.letter&&list(correction.items,24)&&correction.items.length===v.items.length,'correction_binding');
 const bySlot=new Map();
 for(const [i,r] of v.items.entries()){
    const x=correction.items[i];need(x?.slotId===r.slotId&&x.position===r.position&&
      list(x.responses,24)&&x.responses.length===r.responses.length,'correction_slot_binding');
    for(const [j,expected] of r.responses.entries()){
      const key=x.responses[j];need(key?.childId===expected.childId&&key.kind===expected.kind&&key.requiresManual===!objective.has(key.kind),'correction_response_binding');
      validateAnswer(key,expected);
    }
    bySlot.set(r.slotId,structuredClone(x.responses));
 }
 return freeze({scope:'internal-synthetic-typed-correction-only',physicalOutputProved:false,letter:v.letter,
   items:layout.items.map(({slotId,number})=>({slotId,position:number,responses:bySlot.get(slotId)}))});
}
