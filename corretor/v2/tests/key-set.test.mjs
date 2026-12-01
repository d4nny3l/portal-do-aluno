import test from 'node:test';
import assert from 'node:assert/strict';
import {createKeySet,projectLegacyKeySet,KEY_SET_SCHEMA,CAPTURE_SCHEMA} from '../assessments/key-set.mjs';
import {createTemplate,createLegacyTemplate} from '../omr/template.mjs';
import {createCardManifest,DEFAULT_CARD_HEADER} from '../omr/render.mjs';
import {planFromPrivateRecord,definitionFromLocalPlan} from '../assessments/private-contract-adapter.mjs';
import {createEditorSnapshot} from '../assessments/editor-snapshot.mjs';
import {createIntegratedPlan,scoreIntegratedPlan,POINT_SCALE} from '../assessments/block-scoring.mjs';

const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003';
const metadata={title:'Avaliação sintética',subject:'Matemática',kind:'Prova objetiva',className:'Turma sintética',date:'2026-12-01'};
const scope={institutionId:'school',classId:'class-A',periodId:'2026'};
const scoring=(values,scoreDecimals=2,display='both')=>({values,scoreDecimals,display});
const makeSections=(sizes=[2,1],types=['A-E','C-E'])=>{
 let number=0;return sizes.map((count,i)=>({sectionId:'s'+(i+1),label:'Bloco '+(i+1),order:i,type:types[i]??types[0],count,
  items:Array.from({length:count},()=>{number++;return{questionId:'q'+number,number,originalOrder:number,type:types[i]??types[0]};})}));
};
function fixture({sizes,types,identityMode='none',legacy=false,mode='full-page',width=120,height=180}={}){
 const sections=makeSections(sizes,types),opts={templateId:'synthetic-e3',revision:legacy?7:8,title:metadata.title,identityMode,mode,embeddedSize:mode==='embedded'?{widthMm:width,heightMm:height}:null};
 const template=(legacy?createLegacyTemplate:createTemplate)(sections,opts);
 const manifest=createCardManifest(template);
 const values=Object.fromEntries(sections.map((s,i)=>[s.sectionId,i===0?'6':'4']));
 return {sections,template,manifest,values,core:createKeySet({draftId:'synthetic-draft',metadata,manifest,sharedScoring:scoring(values)})};
}
const selected=(f,id=A)=>{f.core.create({keyId:id,name:'Gabarito A'});f.core.replaceAnswers(id,Object.fromEntries(f.core.view().template.questions.map(q=>[q.questionId,q.choices[0]])));f.core.select(id);};
const begin=(core,captureId=1,extra={})=>{const {manifest,template}=core.view();return core.beginCapture({sessionId:'session',captureId,manifest,template,...extra});};
const reading=(core,captureId=1,answers={},extra={})=>{const {manifest,template}=core.view();return{sessionId:'session',captureId,manifest,template,page:1,pageCount:1,identityState:'disabled',
 observations:template.questions.map(q=>({questionId:q.questionId,number:q.number,state:'read',answer:answers[q.questionId]??q.choices[0]})),...extra};};
const run=(core,id=1,answers={},extra={})=>core.scoreCapture(begin(core,id),reading(core,id,answers,extra)).score;

test('E3 creates empty keys and requires explicit selection; no fallback after delete',()=>{
 const f=fixture(),c=f.core;assert.equal(c.view().schema,KEY_SET_SCHEMA);assert.equal(c.view().keys.length,0);
 c.create({keyId:A,name:'Turma A'});c.create({keyId:B,name:'Turma B'});assert.equal(c.view().selectedKeyId,null);
 assert.throws(()=>begin(c),/Selecione explicitamente/);assert.equal(c.status(A).filled,0);assert.equal(c.status(A).totalUnits,'100000');
 c.select(A);assert.throws(()=>begin(c),/Gabarito ausente/);c.replaceAnswers(A,{q1:'A',q2:'B',q3:'C'});
 assert.equal(c.status(A).valid,true);assert.equal(begin(c).schema,CAPTURE_SCHEMA);
 assert.throws(()=>c.remove(A),/Confirme/);assert.equal(c.view().selectedKeyId,A);
 c.remove(A,{confirm:true});assert.equal(c.view().selectedKeyId,null);assert.throws(()=>begin(c),/Selecione explicitamente/);
 assert.throws(()=>c.create({keyId:A,name:'Reuso'}),/já utilizado/);assert.throws(()=>c.select(A),/inexistente/);
});
test('E3 A/B/C: independent answers, paste/toggle, rename, deep duplication and custom weights',()=>{
 const f=fixture(),c=f.core;c.create({keyId:A,name:'Versão A'});c.paste(A,'A B C');c.select(A);
 assert.equal(run(c,1,{q2:'B'}).total,'10,00');
 c.duplicate(A,{keyId:B,name:'Versão B'});assert.equal(c.view().selectedKeyId,A);
 c.setKeyScoring(B,'custom',scoring({s1:'2',s2:'8'}));c.setAnswer(B,'q1','E');
 c.duplicate(B,{keyId:C,name:'Versão C'});assert.notEqual(c.view().keys[1].customScoring,c.view().keys[2].customScoring);
 c.rename(C,'Versão C alterada');c.toggleAnswer(C,'q1','E');assert.equal(c.status(C).complete,false);
 c.toggleAnswer(C,'q1','D');c.setKeyScoring(C,'custom',scoring({s1:'4',s2:'1'}));
 assert.equal(c.view().keys[0].answers.q1,'A');assert.equal(c.view().keys[1].answers.q1,'E');
 assert.equal(c.view().keys[1].name,'Versão B');assert.equal(c.view().keys[2].keyRevision,5);
 c.select(B);assert.equal(run(c,2,{q1:'E',q2:'B'}).total,'10,00');
 c.select(C);assert.equal(run(c,3,{q1:'D',q2:'B'}).maximum,'5,00');
 assert.throws(()=>c.setAnswer(C,'q3','A'),/incompatível/);assert.throws(()=>c.replaceAnswers(C,{q4:'A'}),/desconhecida/);
 assert.throws(()=>c.paste(C,'1 A\n1 B'),/repetida/);assert.equal(c.view().keys[2].answers.q1,'D');
});
test('E3 in-flight snapshots keep original key, revision, exact scoring and precision after edit/switch/delete',()=>{
 const f=fixture(),c=f.core;selected(f);c.duplicate(A,{keyId:B,name:'B'});const old=begin(c,10),observed=reading(c,10,{q2:'B'});
 const expected=scoreIntegratedPlan(old.plan,observed.observations,{manifest:f.manifest,template:c.view().template,identityMode:'none'});
 c.rename(A,'Novo nome');c.setAnswer(A,'q2','B');c.setSharedScoring(scoring({s1:'3',s2:'1'},1));c.select(B);c.remove(A,{confirm:true});
 const got=c.scoreCapture(old,observed);assert.deepEqual(got.score,expected);assert.equal(got.keyId,A);assert.equal(got.keyName,'Gabarito A');
 assert.equal(got.score.total,'7,00');assert.equal(got.score.maximum,'10,00');
 const later=begin(c,11);assert.equal(later.keyId,B);assert.notEqual(later.effectiveScoringRevision,old.effectiveScoringRevision);
 assert.equal(c.scoreCapture(later,reading(c,11)).score.maximum,'4,0');
 assert.throws(()=>{old.plan.blocks[0].questions[0].correct='E';},TypeError);
 assert.throws(()=>c.scoreCapture({...old},observed),/não pertence/);
 assert.throws(()=>c.scoreCapture(old,{...observed,captureId:99}),/outra captura/);
 assert.throws(()=>c.scoreCapture(old,{...observed,sessionId:'other'}),/outra captura/);
 const foreign=fixture();selected(foreign);assert.throws(()=>foreign.core.scoreCapture(old,observed),/não pertence/);
 c.dispose();assert.throws(()=>c.scoreCapture(old,observed),/encerrado/);
});
test('E3 invalid scoring blocks capture, never reuses prior plan; precision change preserves accepted units',()=>{
 const f=fixture(),c=f.core;selected(f);
 c.setSharedScoring(scoring({s1:'1,23',s2:'2'}));const before=begin(c);
 assert.equal(before.plan.totalUnits,'32300');c.setSharedScoring(scoring({s1:'1,23',s2:'2'},0));
 assert.equal(begin(c).plan.totalUnits,'32300');assert.equal(run(c).maximum,'3');
 c.setSharedScoring(scoring({s1:'1,24',s2:'2'},0));assert.equal(c.status(A).valid,false);assert.throws(()=>begin(c),/incompatível/);
 c.setSharedScoring(scoring({s1:'',s2:'2'}));assert.equal(c.status(A).totalUnits,null);assert.throws(()=>begin(c));
 c.setSharedScoring(scoring({s1:'9999',s2:'9999'}));assert.throws(()=>begin(c),/acima/);
 c.setSharedScoring(scoring({s1:'1',s2:'2'},3));assert.throws(()=>begin(c),/Formato/);
 c.setSharedScoring(scoring({s1:'1',s2:'2'}));assert.equal(run(c).maximum,'3,00');
 c.setKeyScoring(A,'custom');c.setSharedScoring(scoring({s1:'3',s2:'4'}));assert.equal(run(c).maximum,'3,00');
 c.setKeyScoring(A,'shared');assert.equal(run(c).maximum,'7,00');
 assert.equal(POINT_SCALE,10000n);
});
test('E3 exact physical identity, not question count or copied hash; no mismatched template or page',()=>{
 const f=fixture(),c=f.core;selected(f);const v=c.view();
 for(const mutate of [m=>m.questions[0].bubbles[0].x+=0.01,m=>m.questions.reverse(),m=>m.identity.mode='manual',m=>m.paper.widthMm++,m=>m.questions[0].number=9,m=>m.header.title='Outro',m=>m.revision++]){
  const altered=structuredClone(v.manifest);mutate(altered);assert.throws(()=>begin(c,1,{manifest:altered}),/Manifesto físico incompatível/);
 }
 const wrong=structuredClone(v.template);wrong.questions[0].type='A-D';assert.throws(()=>begin(c,1,{template:wrong}),/template incompatível/);
 const other=fixture({sizes:[1,2],types:['A-D','A-E']});assert.throws(()=>begin(c,1,{manifest:other.manifest}),/Manifesto físico incompatível/);
 const original=JSON.stringify(f.manifest);assert.throws(()=>{v.manifest.questions[0].bubbles[0].x=0;},TypeError);assert.equal(JSON.stringify(f.manifest),original);
 const cap=begin(c);assert.throws(()=>c.scoreCapture(cap,reading(c,1,{}, {page:2})),/Página/);
 assert.throws(()=>c.scoreCapture(cap,reading(c,1,{}, {manifest:other.manifest})),/Manifesto físico/);
});
test('E3 existing scorer governs identity veto, read/review and blank/double without new arithmetic',()=>{
 const f=fixture({identityMode:'seven-digit-code'}),c=f.core;selected(f);const cap=begin(c);
 assert.equal(c.scoreCapture(cap,reading(c)).score.complete,false);
 const read=reading(c,1,{}, {identityState:'read'});read.observations[0]={...read.observations[0],state:'blank',answer:null};read.observations[1]={...read.observations[1],state:'double',answer:null};
 const got=c.scoreCapture(cap,read).score;assert.equal(got.total,'4,00');assert.equal(got.blank,1);assert.equal(got.double,1);
 read.observations[2]={...read.observations[2],state:'review'};assert.equal(c.scoreCapture(cap,read).score.complete,false);
});
test('E3 1, 101 and 150 questions; supported A-D/A-E/C-E; no A-R or CDU expansion',()=>{
 for(const [n,type] of [[1,'A-D'],[101,'A-E'],[150,'C-E']]){
  const f=fixture({sizes:[n],types:[type]});selected(f);assert.equal(f.core.status(A).count,n);assert.equal(run(f.core).correct,n);
 }
 assert.throws(()=>fixture({sizes:[151],types:['A-D']}),/150/);
 assert.throws(()=>fixture({sizes:[1],types:['CDU']}));
 assert.throws(()=>fixture({sizes:[1],types:['A-R']}));
});
test('E3 physical legacy V1 and embedded V2 accepted only via existing valid manifests',()=>{
 for(const opts of [{legacy:true,sizes:[2],types:['A-D']},{mode:'embedded',sizes:[2],types:['A-E']}]){
  const f=fixture(opts);selected(f);assert.equal(run(f.core).complete,true);
 }
});
function legacyRecord({v3=false,legacy=false}={}){
 const sections=makeSections([3],['A-E']);
 const fields={assessmentTitle:metadata.title,assessmentSubject:metadata.subject,assessmentClass:metadata.className,assessmentDate:metadata.date,assessmentKind:metadata.kind,identityMode:'none',columnCount:'auto',cardMode:'full-page',embeddedWidth:'120',embeddedHeight:'180',type:'A-E',count:'3',sectionLabel:''};
 const header={...DEFAULT_CARD_HEADER,title:metadata.title,institution:'ESCOLA SINTÉTICA',subject:metadata.subject,className:metadata.className,date:metadata.date,teacher:'Docente sintético',grade:'Ano sintético',schoolYear:'2026',logo:'',secondaryLogo:'',logoWidthMm:14,secondaryLogoWidthMm:30,logoAspect:2,secondaryLogoAspect:0.5,showStudentCode:false,showInstructions:false,visible:Object.fromEntries(Object.keys(DEFAULT_CARD_HEADER.visible).map(k=>[k,false])),customFields:[]};
 const template=(legacy?createLegacyTemplate:createTemplate)(sections,{templateId:'legacy-e3',revision:legacy?7:9,title:header.title,schoolName:header.institution,identityMode:'none',metadata:{...header,kind:metadata.kind,visibleFields:header.visible}});
 const manifest=createCardManifest(template,header,{sectionFrameStyle:'content'});
 const plan=createIntegratedPlan({metadata,sections,values:{s1:'1,2345'},answers:{q1:'A',q2:'B',q3:'E'},model:manifest,revision:2});
 const editor={version:1,sections,header,layoutRevision:template.revision,nextQuestionNumber:4,nextSectionOrder:1,fields,showInstructions:false};
 const snapshot=v3?createEditorSnapshot(editor,manifest):undefined;
 const definition=definitionFromLocalPlan(plan,manifest,snapshot);
 return {id:A,revision:2,status:'issued',manifestHash:manifest.contentHash,scoreScale:10000,totalUnits:plan.totalUnits,definition,...scope};
}
test('E3 v2/V1, v2/V2, v3 projection is detached, stable and exact; private binding is mandatory',()=>{
 for(const opts of [{legacy:true},{},{v3:true}]){
  const record=legacyRecord(opts),before=JSON.stringify(record),original=planFromPrivateRecord(record),c=projectLegacyKeySet(record),v=c.view(),id='legacy:'+A;
  assert.equal(v.keys[0].keyId,id);assert.equal(projectLegacyKeySet(record).view().keys[0].keyId,id);assert.equal(v.selectedKeyId,null);
  c.select(id);assert.throws(()=>begin(c),/Vínculo privado/);
  const binding=Object.freeze({assessmentId:A,revision:2,manifestHash:record.manifestHash,selectionId:B,principalId:'teacher',epoch:1,generation:1,scope:Object.freeze({...scope})});
  assert.throws(()=>begin(c,1,{binding:{...binding,scope:{...scope,classId:'other'}}}),/Vínculo privado/);
  const cap=begin(c,1,{binding});assert.deepEqual(cap.plan,original.plan);assert.equal(cap.plan.totalUnits,'12345');
  assert.equal(Object.hasOwn(cap.plan,'scoreDecimals'),false);const read=reading(c,1,{q2:'B',q3:'E'});
  assert.deepEqual(c.scoreCapture(cap,read,{binding}).score,scoreIntegratedPlan(original.plan,read.observations,{...original,identityMode:'none'}));
  assert.throws(()=>c.scoreCapture(cap,read),/Vínculo privado/);assert.throws(()=>c.scoreCapture(cap,read,{binding:{...binding}}),/mudou ou foi revogado/);
  assert.throws(()=>c.rename(id,'Novo'),/somente leitura/);assert.throws(()=>c.create({keyId:C,name:'Nova'}),/somente leitura/);
  assert.equal(JSON.stringify(record),before);record.definition.answers[0].correct='D';assert.equal(cap.plan.blocks[0].questions[0].correct,'A');
  c.dispose();assert.throws(()=>c.scoreCapture(cap,read,{binding}),/encerrado/);
 }
});
test('E3 private invalid record never becomes a draft fallback',()=>{
 const r=legacyRecord();r.manifestHash='foreign';assert.throws(()=>projectLegacyKeySet(r),/Hash/);
 const archived=legacyRecord();archived.archived=true;const c=projectLegacyKeySet(archived);c.select('legacy:'+A);
 assert.throws(()=>begin(c,1,{binding:{assessmentId:A,revision:2,manifestHash:archived.manifestHash,selectionId:B,principalId:'teacher',epoch:1,generation:1,scope}}),/Vínculo privado/);
});

test('E3 FIX01 special question IDs: full and partial paste, atomic errors, independent keys and pinned capture',()=>{
 const ids=['__proto__','constructor','toString'];
 const sections=makeSections([3],['A-E']);
 sections[0].items.forEach((q,i)=>{q.questionId=ids[i];});
 const template=createTemplate(sections,{templateId:'synthetic-e3-special-ids',revision:8,title:metadata.title,identityMode:'none'});
 const manifest=createCardManifest(template);
 const c=createKeySet({draftId:'special-ids',metadata,manifest,sharedScoring:scoring({s1:'9'})});
 const answers=(...choices)=>Object.fromEntries(ids.slice(0,choices.length).map((id,i)=>[id,choices[i]]));
 const key=id=>c.view().keys.find(k=>k.keyId===id);
 assert.deepEqual(c.view().template.questions.map(q=>q.questionId),ids);
 c.create({keyId:A,name:'A'});c.create({keyId:B,name:'B'});c.select(A);
 assert.equal(c.status(A).filled,0);
 c.paste(A,'A B C');
 assert.equal(c.status(A).filled,3);
 assert.deepEqual(key(A).answers,answers('A','B','C'));
 for(const id of ids)assert.equal(Object.hasOwn(key(A).answers,id),true);
 assert.equal(Object.getPrototypeOf(key(A).answers),Object.prototype);
 assert.equal(c.status(A).valid,true);
 const cap=begin(c,71);
 const observed=reading(c,71,answers('A','B','C'));
 const previous=c.scoreCapture(cap,observed);
 assert.equal(previous.score.total,'9,00');
 c.paste(A,'2 D');
 assert.deepEqual(key(A).answers,answers('A','D','C'));
 c.paste(B,'1 E');
 assert.deepEqual(key(B).answers,answers('E'));
 assert.equal(c.status(B).filled,1);
 assert.equal(Object.hasOwn(key(B).answers,'constructor'),false);
 assert.equal(Object.hasOwn(key(B).answers,'toString'),false);
 c.paste(B,'3 D');
 assert.deepEqual(key(B).answers,Object.fromEntries([['__proto__','E'],['toString','D']]));
 assert.equal(c.status(B).filled,2);
 assert.equal(Object.hasOwn(key(B).answers,'constructor'),false);
 assert.deepEqual(key(A).answers,answers('A','D','C'));
 c.paste(A,'1 E');
 assert.deepEqual(key(A).answers,answers('E','D','C'));
 for(const invalid of ['1 A\n99 B','1 A\n1 B','1 A\n2 Z','A B','']){
  const before=c.view();
  assert.throws(()=>c.paste(A,invalid));
  assert.deepEqual(c.view(),before);
 }
 c.select(B);assert.throws(()=>begin(c,72),/Gabarito ausente/);
 c.paste(B,'2 C');
 assert.deepEqual(key(B).answers,answers('E','C','D'));
 assert.deepEqual(key(A).answers,answers('E','D','C'));
 assert.deepEqual(c.scoreCapture(cap,observed),previous);
 assert.equal(cap.keyId,A);
 assert.deepEqual(cap.plan.blocks[0].questions.map(q=>q.correct),['A','B','C']);
 const next=begin(c,73);
 assert.equal(next.keyId,B);
 assert.equal(c.scoreCapture(next,reading(c,73,answers('E','C','D'))).score.total,'9,00');
});
