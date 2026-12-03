import test from 'node:test';
import assert from 'node:assert/strict';
import {createTemplate} from '../../corretor/v2/omr/template.mjs';
import {createSyntheticCardHeaderReader,fingerprintSyntheticCardHeader,isSyntheticCardHeaderArtifact} from '../salta-questoes/core/card-header-artifact.mjs';
import {A4_LAYOUT_PROFILE as P,fingerprintVariantForSyntheticMeasurements,planSyntheticA4,mapSyntheticFinalCorrection} from '../salta-questoes/core/a4-layout.mjs';
const template=createTemplate([{type:'A-D',count:1,label:'Prévia'}],{identityMode:'manual',showName:true,title:'Prova sintética',schoolName:'Escola sintética'});
const source={template,header:{visible:{studentName:true}},includeName:true};
function artifact(s=source){
 const record={id:'header-fixture',scope:'card-header-synthetic-v1',...s,...fingerprintSyntheticCardHeader(s)};
 return createSyntheticCardHeaderReader({loadApproved:()=>record}).read('header-fixture');
}

const h=artifact();
function v(s=['one','two','three']){
 return {letter:'B',mode:'both',items:s.map((slotId,i)=>({slotId,id:'question-'+slotId,revision:1,position:i+1,pointsMilli:1000,
 discursive:false,requiresManual:false,stimulusRefs:[],responses:[{childId:null,kind:'multiple_choice',options:[{id:'x',marker:'a)'},{id:'y',marker:'b)'}]}]}))};
}
function plan(variant,heights,extra={}){
 const use=new Set(),rows=variant.items.map((r,i)=>{
   const stimuli=r.stimulusRefs.filter(s=>!use.has(s));stimuli.forEach(s=>use.add(s));
   return {slotId:r.slotId,heightUm:heights[i],stimuli};
 });
 return planSyntheticA4({variant,header:h,measurement:{schema:P.schema,columnWidthUm:P.columnWidthUm,
   variantSha256:fingerprintVariantForSyntheticMeasurements(variant),headerFragmentSha256:h.fragmentSha256,rows},...extra});
}
test('exact logical column fit, left-to-right flow, first-only trusted header and independent duplex',()=>{
 const variant=v(), fit=P.bodyBottomUm-h.boundsUm.bottomUm-P.gapUm;
 const a=plan(variant,[fit,fit,fit+1]);
 assert.equal(a.ok,true);assert.equal(a.pageCount,2);assert.equal(a.duplexSheets,1);
 assert.deepEqual(a.pages.map(x=>[x.numberText,x.headerRevision]),[['1',h.approvalId],['2',null]]);
 assert.deepEqual(a.items.map(x=>[x.page,x.column,x.questionMarker]),[[1,1,'01.'],[1,2,'02.'],[2,1,'03.']]);
 assert.deepEqual(a.pages[0].columns.map(x=>x.xUm),[10000,108000]);
 assert.equal(a.physicalOutputProved,false);assert.equal(a.policy.bodyFont,'Verdana');
 assert.equal(a.items[0].alternatives[1].marker,'b)');
});
test('deterministic safe opt-in displaces no pin; typed correction follows actual final ordinals',()=>{
 const variant=v(['one','two','three','four']);
 const approved=plan(variant,[190000,100000,20000,20000],{packing:'approved-safe',fixedSlots:[{slotId:'four',position:4}]});
 assert.deepEqual(approved.logicalSlotOrder,['one','three','two','four']);
 assert.deepEqual(approved,plan(variant,[190000,100000,20000,20000],{packing:'approved-safe',fixedSlots:[{slotId:'four',position:4}]}));
 assert.deepEqual(plan(variant,[190000,100000,20000,20000]).logicalSlotOrder,['one','two','three','four']);
 assert.deepEqual(plan(variant,[190000,100000,20000,20000],{packing:'approved-safe',fixedSlots:[{slotId:'two',position:2}]}).logicalSlotOrder,['one','two','three','four']);
 const correction={letter:'B',items:variant.items.map(({position,slotId})=>({position,slotId,responses:[{childId:null,kind:'multiple_choice',requiresManual:false,selected:[{id:'y',marker:'b)'}]}]}))};
 const out=mapSyntheticFinalCorrection(approved,correction);
 assert.deepEqual(out.items.map(x=>[x.slotId,x.position,x.responses[0].selected[0].marker]),[['one',1,'b)'],['three',2,'b)'],['two',3,'b)'],['four',4,'b)']]);
 correction.items[1].responses[0].selected[0].marker='a)';assert.throws(()=>mapSyntheticFinalCorrection(approved,correction),/correction_option_binding/);
 assert.throws(()=>mapSyntheticFinalCorrection({...approved},correction),/correction_binding/);
});
test('shared stimulus blocks stay intact; unsafe or impossible structures never crop/split',()=>{
 const variant=v();variant.items[0].stimulusRefs=['shared@1'];variant.items[1].stimulusRefs=['shared@1'];
 const a=plan(variant,[150000,120000,20000]);assert.deepEqual(a.items.slice(0,2).map(x=>[x.page,x.column]),[[2,1],[2,1]]);assert.deepEqual(a.items.slice(0,2).map(x=>x.stimulusPins),[['shared@1'],[]]);
 const bad=plan(variant,[150000,120001,20000]);assert.equal(bad.status,'warned_split_support_required');assert(!('items'in bad));
 variant.items[1].stimulusRefs=[];variant.items[2].stimulusRefs=['shared@1'];assert.throws(()=>plan(variant,[1000,1000,1000]),/unsafe_shared_stimulus/);
 assert.throws(()=>plan(v(),[1000,1000,1000],{header:{...h}}),/approved_synthetic_header_required/);
 assert.throws(()=>plan(v(),[1000,1000,1000],{measurement:{}}),/synthetic_measurement_binding/);
});
test('manual non-discursive remains before discursive and version binding tracks choice order',()=>{
 const variant=v();variant.items[1].responses=[{childId:null,kind:'numeric',options:[]}];variant.items[1].requiresManual=true;
 variant.items[2].responses=[{childId:null,kind:'discursive',options:[]}];variant.items[2].requiresManual=true;variant.items[2].discursive=true;
 const a=plan(variant,[190000,100000,20000],{packing:'approved-safe'});
 assert.deepEqual(a.logicalSlotOrder,['one','two','three']);assert(a.items[1].requiresManual&&!a.items[1].discursive);
 const reversed=structuredClone(variant);reversed.items[0].responses[0].options=[{id:'y',marker:'a)'},{id:'x',marker:'b)'}];
 assert.notEqual(fingerprintVariantForSyntheticMeasurements(reversed),fingerprintVariantForSyntheticMeasurements(variant));
});

import {createSnapshot} from '../salta-questoes/core/assembly.mjs';
import {simulateVersions,VersionPlanError} from '../salta-questoes/core/version-plan.mjs';

const line=value=>[{kind:'text',value}];
const rights={status:'verified',license:'Licença sintética',evidence:'https://example.invalid/prova',attribution:'Fixture',reproduction:true,adaptation:false};
const sources=[{id:'fonte',institution:null,exam:'Amostra sintética',year:null,booklet:null,originalItem:null,page:null,url:null,author:'Fixture',adapted:false,rights}];
const classifications=[{stage:'ef',schoolYear:'ano-08',mode:null,unit:null,topic:'algebra',subtopic:null,curriculum:[],tags:[]}];
function opts(n=4,locked=-1){return Array.from({length:n},(_,i)=>({id:'opt-'+(i+1),body:line('Alternativa sintética '+i),...(i===locked?{fixed:true}:{})}));}
const resp=(n=4,locked=-1)=>({kind:'multiple_choice',options:opts(n,locked),correct:['opt-2']});
function question(id,response=resp(),content={}){
 const q={schema:'salta.questao.v1',id,revision:1,scope:'official',assessmentId:null,state:'published',discipline:'matematica',
  difficulty:'media',title:'Questão '+id,content:{stem:line('Questão de teste.'),response,...content},resolution:line('Solução reservada.'),
  sources,assets:[],classifications,issues:[]};
 if(content.children)delete q.content.response;
 return structuredClone(q);
}
const stimulus=id=>({schema:'salta.estimulo.v1',id,revision:1,body:line('Estímulo '+id),sources,assets:[]});
const ref=id=>({id,revision:1});
function snapshot(questions,stimuli=[]){
 return createSnapshot({actor:{id:'prof',role:'teacher'},resource:{assessmentId:'draft-fixture',ownerId:'prof'},
  assessmentId:'draft-fixture',revision:7,headerRevision:'synthetic-no-print-v1',scoring:{mode:'individual'},stimuli,
  items:questions.map((q,i)=>({slotId:'slot-'+q.id,question:q,pointsMilli:1000+i*250})),
  publications:questions.map(q=>({id:q.id,revision:q.revision,state:'active'}))
 });
}
test('real Q3 committed snapshot output keeps alternative locks and typed rubric across A4 mapping',()=>{
 const original=[question('objective',resp(4,0)),
   question('manual',{kind:'short_text',accepted:['sete']}),
   question('written',{kind:'discursive',expected:null,criteria:['Explica a relação'],space:{kind:'lines',amount:5}})];
 const fixedSlots=[{slotId:'slot-objective',position:1}];
 const q3=simulateVersions({snapshot:snapshot(original),seed:'medida-sintetica',fixedSlots,
   modes:{A:'original',B:'both',C:'alternatives'},includeKeys:true});
 for(const [i,variant] of q3.versions.entries()){
  assert.equal(variant.items[0].responses[0].options[0].id,'opt-1');
  const a=plan(variant,[50000,45000,55000],{fixedSlots});
  const mapped=mapSyntheticFinalCorrection(a,q3.correction[i]);
  assert.deepEqual(mapped.items[0].responses[0].selected,q3.correction[i].items[0].responses[0].selected);
  assert.deepEqual(mapped.items.at(-1).responses[0].criteria,['Explica a relação']);
  assert.deepEqual(mapped.items.at(-1).responses[0].space,{kind:'lines',amount:5});
  assert.deepEqual(a.items.map(x=>x.pointsMilli),[1000,1250,1500]);
 }
});
