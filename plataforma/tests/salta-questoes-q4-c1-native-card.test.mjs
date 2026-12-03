import test from 'node:test';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createTemplate} from '../../corretor/v2/omr/template.mjs';
import {DEFAULT_CARD_HEADER} from '../../corretor/v2/omr/render.mjs';
import {importCardManifest} from '../../corretor/v2/omr/manifest.mjs';
import {validateDefinition,printArtifact,MULTI_KEY_SCHEMA} from '../../assessments-service/definition.mjs';
import {createSnapshot} from '../salta-questoes/core/assembly.mjs';
import {simulateVersions} from '../salta-questoes/core/version-plan.mjs';
import {A4_LAYOUT_PROFILE,createSyntheticA4LockReader,fingerprintSyntheticA4Source,fingerprintVariantForSyntheticMeasurements,planSyntheticA4} from '../salta-questoes/core/a4-layout.mjs';
import {createSyntheticCardHeaderReader,fingerprintSyntheticCardHeader} from '../salta-questoes/core/card-header-artifact.mjs';
import {createSyntheticNativeCardHandoff} from '../salta-questoes/core/native-card-handoff.mjs';

const row=text=>[{kind:'text',value:text}];
const classification=[{stage:'ef',schoolYear:'ano-08',mode:null,unit:null,topic:'algebra',subtopic:null,curriculum:[],tags:[]}];
const sources=[{id:'source-fixture',institution:null,exam:'Ensaio',year:null,booklet:null,originalItem:null,page:null,url:null,author:'Fixture',adapted:false,
 rights:{status:'verified',license:'Fixture',evidence:'https://example.invalid/fixture',attribution:'Fixture',reproduction:true,adaptation:false}}];
const fixtureCard=Object.freeze({scope:'q4-c1-synthetic-draft-proof-v1',id:'native-fixture',title:'Prova óptica sintética',
 school:'Escola fictícia',subject:'Matemática',className:'Turma fictícia',columnCount:null,showName:false,scoreDecimals:2});
const keyIds={A:'11111111-1111-4111-8111-111111111111',B:'22222222-2222-4222-8222-222222222222',C:'33333333-3333-4333-8333-333333333333'};
const buildQuestion=(i,n)=>({schema:'salta.questao.v1',id:'question-'+i,revision:1,scope:'official',assessmentId:null,state:'published',
 discipline:'matematica',difficulty:'media',title:'Questão sintética',content:{stem:row('Enunciado sintético reservado ao caderno de teste.'),
 response:n===0?{kind:'discursive',expected:null,criteria:['Rubrica privada.'],space:{kind:'lines',amount:4}}:{
 kind:'multiple_choice',options:Array.from({length:n},(_,j)=>({id:'alt-'+j,body:row('Alternativa sintética '+j)})),correct:['alt-'+(i%4)]}},
 resolution:row('Resolução não integra a definição V4.'),sources,assets:[],classifications:classification,issues:[]});
export function syntheticNativeExample({counts=[4,4,4,4],points=[1250,1250,1250,1250],modes={A:'original',B:'alternatives',C:'both'}}={}){
 const c=fixtureCard;
 const h={...DEFAULT_CARD_HEADER,title:c.title,institution:c.school,subject:c.subject,className:c.className,date:'',
    teacher:'',grade:'',schoolYear:'',logo:'',secondaryLogo:'',logoWidthMm:20,secondaryLogoWidthMm:20,logoAspect:1,secondaryLogoAspect:1,showStudentCode:false,showInstructions:false,
    visible:{...DEFAULT_CARD_HEADER.visible,studentName:false},customFields:[]};
 const template=createTemplate([{type:'A-D',count:1,label:'Amostra'}],{title:c.title,schoolName:c.school,identityMode:'none',showName:false,
    metadata:{...h,kind:'Prova objetiva sintética',visibleFields:h.visible}});
 const hs={template,header:h,includeName:false}, read=createSyntheticCardHeaderReader({loadApproved:()=>({
    scope:'card-header-synthetic-v1',id:'synthetic-header',...hs,...fingerprintSyntheticCardHeader(hs)
 })});
 const header=read.read('synthetic-header'), qs=counts.map((n,i)=>buildQuestion(i,n));
 const snapshot=createSnapshot({actor:{id:'teacher-fixture',role:'teacher'},resource:{assessmentId:'private-synthetic',ownerId:'teacher-fixture'},
    assessmentId:'private-synthetic',revision:1,headerRevision:header.approvalId,scoring:{mode:'individual'},stimuli:[],
    items:qs.map((question,i)=>({slotId:'slot-'+i,pointsMilli:points[i],question})),
    publications:qs.map(q=>({id:q.id,revision:q.revision,state:'active'}))});
 const settings={snapshot,seed:'ensaio-final-c1',modes,fixedSlots:[]}, q3=simulateVersions({...settings,includeKeys:true});
 const locks=createSyntheticA4LockReader({loadApproved:id=>({id,scope:'a4-locks-synthetic-v1',letter:'A',source:settings,...fingerprintSyntheticA4Source(settings,'A')})});
 const lock=locks.read('source-A','A');
 const variants=q3.versions.map((x,i)=>{
    const active=i===0&&counts.every(n=>n>=4)&&points.every(n=>n===points[0]), v=active?lock.variant:x;
    const p=A4_LAYOUT_PROFILE;
    const heights=active?[190000,100000,20000,20000]:x.items.map(()=>45000);
    const layout=planSyntheticA4({variant:v,header,packing:active?'approved-safe':'preserve',lockEnvelope:active?lock:null,
     measurement:{schema:p.schema,columnWidthUm:p.columnWidthUm,variantSha256:fingerprintVariantForSyntheticMeasurements(v),
      headerFragmentSha256:header.fragmentSha256,lockEnvelopeDigest:active?lock.digest:null,
      rows:v.items.map((item,j)=>({slotId:item.slotId,heightUm:heights[j],stimuli:[]}))}});
    return {layout,correction:q3.correction[i]};
 });
 const handoff=createSyntheticNativeCardHandoff({loadApproved:()=>fixtureCard});
 const input={approvalId:c.id,header,variants,keyIds,draftId:'native-draft-fixture'};
 return {input,q3,handoff};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
test('real measured-order remap, native manifest and V4 share one exact Card without issuing',()=>{
 const {input,q3,handoff}=syntheticNativeExample(), a=handoff.prepare(input),d=a.privateDefinition;
 assert.equal(a.status,'draft');assert.equal(a.issuable,false);assert.equal(d.schemaVersion,MULTI_KEY_SCHEMA);assert.equal(d.date,'');
 assert.notDeepEqual(input.variants[0].layout.logicalSlotOrder,q3.versions[0].items.map(x=>x.slotId));
 assert.deepEqual(validateDefinition(d).definition,d);assert.equal(validateDefinition(d).totalUnits,'50000');
 const m=importCardManifest(d.manifest).manifest;
 assert.equal(m.contentHash,d.manifest.contentHash);assert.equal(m.identity.mode,'none');
 assert.equal(m.pages.length,1);assert.deepEqual(m.questions.map(q=>q.bubbles.map(b=>b.choice).join('')),['ABCD','ABCD','ABCD','ABCD']);
 for(const [i,key] of d.keys.entries()){
  const correction=new Map(input.variants[i].correction.items.map(r=>[r.slotId,r.responses[0].selected[0]]));
  assert.deepEqual(key.answers,input.variants[i].layout.items.map((r,j)=>({questionId:m.questions[j].questionId,
    correct:correction.get(r.slotId).marker[0].toUpperCase()})));
 }
 assert.doesNotMatch(JSON.stringify(a.publicProof),/answers|bubble|correct|Rubrica|editorSnapshot/);
 assert.doesNotMatch(JSON.stringify(d.editorSnapshot),/answers|correct|Resolução|Enunciado sintético/);
 assert.doesNotMatch(JSON.stringify(printArtifact({id:'fixture-print-only',revision:1,manifestHash:m.contentHash,definition:d})),/answers|correct|editorSnapshot|Rubrica/);
});
test('formats, whole mixed assessments, precision and detached plans fail instead of silent conversion',()=>{
 const fit=syntheticNativeExample();
 assert.throws(()=>fit.handoff.prepare({...fit.input,variants:fit.input.variants.map(x=>({...x,layout:structuredClone(x.layout)}))}),/correction_binding/);
 const unsupported=syntheticNativeExample({counts:[3,4,4,4]});
 assert.throws(()=>unsupported.handoff.prepare(unsupported.input),/unsupported_optical_choices/);
 const mixed=syntheticNativeExample({counts:[4,4,4,0]});
 assert.throws(()=>mixed.handoff.prepare(mixed.input),/manual_or_unsupported_response/);
 const hole=syntheticNativeExample({counts:[4,5,4,4]});
 assert.throws(()=>hole.handoff.prepare(hole.input),/common_card_profile_incompatible/);
 const badPoints=syntheticNativeExample({points:[333,333,333,333]});
 assert.throws(()=>badPoints.handoff.prepare(badPoints.input),/native_scoring_precision/);
});
}
