import test from 'node:test';
import assert from 'node:assert/strict';
import {createTemplate} from '../../corretor/v2/omr/template.mjs';
import {createSyntheticCardHeaderReader,fingerprintSyntheticCardHeader,isSyntheticCardHeaderArtifact} from '../salta-questoes/core/card-header-artifact.mjs';
import {A4_LAYOUT_PROFILE as P,createSyntheticA4LockReader,fingerprintSyntheticA4Source,fingerprintVariantForSyntheticMeasurements,planSyntheticA4,mapSyntheticFinalCorrection} from '../salta-questoes/core/a4-layout.mjs';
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
   variantSha256:fingerprintVariantForSyntheticMeasurements(variant),headerFragmentSha256:h.fragmentSha256,lockEnvelopeDigest:extra.lockEnvelope?.digest??null,rows},...extra});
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
 const four=['one','two','three','four'].map(x=>question(x));
 const fixed4=fromTestSource(four,[{slotId:'slot-four',position:4}]);
 const {variant,lockEnvelope,correction}=fixed4;
 const heights=[190000,100000,20000,20000];
 const arrange={packing:'approved-safe',lockEnvelope};
 const approved=plan(variant,heights,arrange);
 assert.deepEqual(approved.logicalSlotOrder,['slot-one','slot-three','slot-two','slot-four']);
 assert.deepEqual(approved,plan(variant,heights,arrange));
 assert.deepEqual(plan(variant,heights).logicalSlotOrder,['slot-one','slot-two','slot-three','slot-four']);
 assert.throws(()=>plan(variant,heights,{packing:'approved-safe'}),/trusted_lock_envelope_required/);
 assert.throws(()=>plan(variant,heights,{packing:'approved-safe',lockEnvelope:{...lockEnvelope}}),/trusted_lock_envelope_required/);
 const fixed2=fromTestSource(four,[{slotId:'slot-two',position:2}]);
 assert.deepEqual(plan(fixed2.variant,heights,{packing:'approved-safe',lockEnvelope:fixed2.lockEnvelope}).logicalSlotOrder,['slot-one','slot-two','slot-three','slot-four']);
 assert.throws(()=>plan(fixed2.variant,heights,{packing:'approved-safe',lockEnvelope:fixed2.lockEnvelope,
   measurement:{schema:P.schema,columnWidthUm:P.columnWidthUm,variantSha256:fingerprintVariantForSyntheticMeasurements(fixed2.variant),
     headerFragmentSha256:h.fragmentSha256,lockEnvelopeDigest:lockEnvelope.digest,rows:[]}}),/synthetic_measurement_binding/);
 assert.throws(()=>plan({...variant,letter:'B'},heights,arrange),/trusted_lock_envelope_required/);
 assert.deepEqual(mapSyntheticFinalCorrection(approved,correction).items.map(x=>[x.slotId,x.position,x.responses[0].selected[0].marker]),
   [['slot-one',1,'b)'],['slot-three',2,'b)'],['slot-two',3,'b)'],['slot-four',4,'b)']]);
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
 const a=plan(variant,[190000,100000,20000]);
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
function fromTestSource(questions,fixedSlots){
 const source={snapshot:snapshot(questions),seed:'vinculo-exato',modes:{A:'original',B:'both',C:'alternatives'},fixedSlots};
 const hashes=fingerprintSyntheticA4Source(source,'A'), id='fixture-locks';
 const reader=createSyntheticA4LockReader({loadApproved:()=>({id,source,letter:'A',scope:'a4-locks-synthetic-v1',...hashes})});
 const q3=simulateVersions({...source,includeKeys:true});
 const lockEnvelope=reader.read(id,'A');
 assert.deepEqual(lockEnvelope.variant,q3.versions[0]);
 return {variant:lockEnvelope.variant,plainVariant:q3.versions[0],correction:structuredClone(q3.correction[0]),lockEnvelope,source};
}
test('ordinary Q3 handoff preserves pins by default and distinguishes verified empty and source digest',()=>{
 const two=['one','two','three'].map(x=>question(x));
 const none=fromTestSource(two,[]),locked=fromTestSource(two,[{slotId:'slot-two',position:2}]),heights=[190000,100000,20000];
 assert.deepEqual(none.variant,locked.variant);
 assert.notEqual(none.lockEnvelope.digest,locked.lockEnvelope.digest);
 assert.throws(()=>plan(locked.variant,heights,{packing:'approved-safe',lockEnvelope:none.lockEnvelope}),/trusted_lock_envelope_required/);
 assert.throws(()=>plan(locked.plainVariant,heights,{packing:'approved-safe',lockEnvelope:none.lockEnvelope}),/trusted_lock_envelope_required/);
 assert.deepEqual(plan(locked.plainVariant,heights).logicalSlotOrder,['slot-one','slot-two','slot-three']);
 assert.deepEqual(plan(none.variant,heights,{packing:'approved-safe',lockEnvelope:none.lockEnvelope}).logicalSlotOrder,['slot-one','slot-three','slot-two']);
 assert.deepEqual(plan(locked.variant,heights,{packing:'approved-safe',lockEnvelope:locked.lockEnvelope}).logicalSlotOrder,['slot-one','slot-two','slot-three']);
 const {fixedSlots,...omitted}=locked.source;
 assert.throws(()=>fingerprintSyntheticA4Source(omitted,'A'),/trusted_lock_configuration_required/);
 const id='fixture-locks',hashes=fingerprintSyntheticA4Source(locked.source,'A');
 const legacyReader=createSyntheticA4LockReader({loadApproved:()=>({id,source:{...locked.source,fixedSlots:[]},letter:'A',scope:'a4-locks-synthetic-v1',...hashes})});
 assert.throws(()=>legacyReader.read(id,'A'),/trusted_lock_source_changed/);
});
test('real Q3 committed snapshot output keeps alternative locks and typed rubric across A4 mapping',()=>{
 const original=[question('objective',resp(4,0)),
   question('manual',{kind:'short_text',accepted:['sete']}),
   question('written',{kind:'discursive',expected:null,criteria:['Explica a relação'],space:{kind:'lines',amount:5}})];
 const fixedSlots=[{slotId:'slot-objective',position:1}];
 const q3=simulateVersions({snapshot:snapshot(original),seed:'medida-sintetica',fixedSlots,
   modes:{A:'original',B:'both',C:'alternatives'},includeKeys:true});
 for(const [i,variant] of q3.versions.entries()){
  assert.equal(variant.items[0].responses[0].options[0].id,'opt-1');
  const a=plan(variant,[50000,45000,55000]);
  const mapped=mapSyntheticFinalCorrection(a,q3.correction[i]);
  assert.deepEqual(mapped.items[0].responses[0].selected,q3.correction[i].items[0].responses[0].selected);
  assert.deepEqual(mapped.items.at(-1).responses[0].criteria,['Explica a relação']);
  assert.deepEqual(mapped.items.at(-1).responses[0].space,{kind:'lines',amount:5});
  assert.deepEqual(a.items.map(x=>x.pointsMilli),[1000,1250,1500]);
 }
});
