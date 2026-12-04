import {freeze,validId,plain} from './contract.mjs';

// Audit structural claims from a future exporter. Does not inspect/rasterize a PDF or guarantee a match.
export const PRINT_POLICY=freeze({
  schema:'salta.questoes.impressao.v1',paper:'A4',columns:2,bodyFont:'Verdana',bodySizePt:9,
  borders:'rounded-required',pageNumber:'number-only',header:'reuse-approved-card-header-exact',headerPages:'first-only',
  questionNumber:'two-digit-period-bold-inline',alternativeNumber:'lowercase-close-paren-bold',alternativeText:'regular-own-line',
  figures:'proportional-grayscale',discursive:'after-objective',formatOverrides:false,
});
function label(i){
  let n=i+1,s='';while(n){n--;s=String.fromCharCode(97+n%26)+s;n=Math.floor(n/26);}return s;
}
export function auditPrintPlan(plan){
  if(!plain(plan))return freeze({ok:false,errors:['missing_plan']});
  const fail=[];
  if(!plain(plan.policy)||Object.keys(plan.policy).length!==Object.keys(PRINT_POLICY).length||!Object.entries(PRINT_POLICY).every(([k,v])=>plan.policy[k]===v))fail.push('fixed_format');
  const pages=Array.isArray(plan.pages)?Array.from(plan.pages):[],items=Array.isArray(plan.items)?Array.from(plan.items):[];
  if(!pages.length||!items.length)fail.push('missing_layout');
  if(!validId(plan.approvedHeaderRevision)||plan.approvedHeaderRevision!==pages[0]?.headerRevision||pages.slice(1).some(x=>x?.headerRevision!==null))fail.push('exact_first_header');
  if(plan.pageCount!==pages.length||plan.duplexSheets!==Math.ceil(pages.length/2))fail.push('page_or_sheet_count');
  if(!pages.every((x,i)=>x?.numberText===String(i+1)))fail.push('page_number_labels');
  const logicalSlots=plan.logicalSlotOrder;
  if(!Array.isArray(logicalSlots)||logicalSlots.length!==items.length||!items.every((x,i)=>x&&x.slotId===logicalSlots[i]))fail.push('renumber_and_slot_order');
  const used=new Set();let discursive=false;
  for(const [i,x] of items.entries()){
    if(!x){fail.push('missing_item');continue;}
    if(!validId(x.slotId)||used.has(x.slotId)||x.number!==i+1)fail.push('item_identity');used.add(x.slotId);
    if(x.questionMarker!==String(i+1).padStart(2,'0')+'.'||x.boldQuestionMarker!==true||x.inlineStem!==true)fail.push('question_marker_format');
    if(typeof x.discursive!=='boolean'||discursive&&!x.discursive)fail.push('objective_before_discursive');
    discursive ||= x.discursive===true;
    if(typeof x.requiresManual!=='boolean')fail.push('correction_route');
    if(x.split!==false&&(x.split!==true||x.physicallyImpossible!==true||typeof x.warning!=='string'||!x.warning.trim()))fail.push('unjustified_split');
    if(!Array.isArray(x.alternatives)||!Array.from(x.alternatives).every((a,j)=>a&&a.marker===label(j)+')'&&a.boldMarker===true&&a.boldContent===false&&a.onePerLine===true))fail.push('alternative_format');
  }
  return freeze({ok:fail.length===0,errors:[...new Set(fail)]});
}
