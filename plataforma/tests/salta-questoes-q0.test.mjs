import test from 'node:test';
import assert from 'node:assert/strict';
import {SCHEMA,STIMULUS,TYPES,RESPONSE_TYPES,ContractError,typesOf,validateQuestion,validateStimulus,publicationBlocks} from '../salta-questoes/core/contract.mjs';
import {can,mayTransition,officialView,createSnapshot,selectOfficial} from '../salta-questoes/core/assembly.mjs';
import {auditPrintPlan,PRINT_POLICY} from '../salta-questoes/core/print-contract.mjs';

const line=value=>[{kind:'text',value}];
const teacher={id:'docente-teste',role:'teacher'};
const owner={id:'proprietario-teste',role:'owner'};
const student={id:'aluno-teste',role:'student'};
const roleScope={assessmentId:'avaliacao-teste',ownerId:teacher.id};
const license={status:'verified',license:'Licença sintética de teste',evidence:'https://example.invalid/license',attribution:'Fixture artificial',reproduction:true,adaptation:false};
const source={id:'origem-teste',institution:null,exam:'Prova de teste',year:null,booklet:null,originalItem:null,page:null,url:null,author:'Fixture artificial',adapted:false,rights:license};
const classify=(topic='fracoes',curriculum=[])=>({stage:'ef',schoolYear:'ano-07',mode:null,unit:null,topic,subtopic:null,curriculum,tags:[]});
const options=[{id:'a',body:line('Um'),fixed:true},{id:'b',body:line('Dois')},{id:'c',body:line('Três')}];
const responses={
  multiple_choice:{kind:'multiple_choice',options,correct:['a']},
  multiple_answers:{kind:'multiple_answers',options,correct:['a','b']},
  right_wrong:{kind:'right_wrong',answer:true},
  true_false:{kind:'true_false',answer:false},
  discursive:{kind:'discursive',expected:null,criteria:['Justifica o resultado.'],space:{kind:'lines',amount:4}},
  short_text:{kind:'short_text',accepted:['Sinal positivo']},
  numeric:{kind:'numeric',value:'-3.50',tolerance:'0.01',unit:'m'},
  blanks:{kind:'blanks',fields:[{id:'campo',label:'Complete',accepted:['três']}]},
  matching:{kind:'matching',left:options,right:options,pairs:[['a','b'],['b','a'],['c','c']]},
  ordering:{kind:'ordering',options,correct:['c','b','a']},
  text_production:{kind:'text_production',expected:line('Argumente.'),criteria:[],space:{kind:'open',amount:null}},
};
const stimulus={schema:STIMULUS,id:'texto-teste',revision:1,body:line('Texto de apoio.'),assets:[],sources:[source]};
function make(id='q-teste',kind='multiple_choice',override={}){
  return structuredClone({schema:SCHEMA,id,revision:1,scope:'official',assessmentId:null,state:'published',discipline:'matematica',
    difficulty:'media',title:null,content:{stem:line('Enunciado sintético.'),response:responses[kind]},
    resolution:line('Resolução sintética.'),assets:[],sources:[source],classifications:[classify()],issues:[],...override});
}
const live=q=>({id:q.id,revision:q.revision,state:'active'});
const opts=(items,extra={})=>({actor:teacher,resource:roleScope,assessmentId:roleScope.assessmentId,revision:1,headerRevision:'cabecalho-aprovado-v1',
  items,publications:[...new Map(items.filter(x=>x.question.scope==='official').map(({question:q})=>[q.id,live(q)])).values()],scoring:{mode:'shared',pointsMilli:500},...extra});
const one=(question,slotId='slot-1')=>({slotId,question});

test('14 approved formats through 11 response modes and composable structures',()=>{
  const found=new Set();
  for(const kind of RESPONSE_TYPES){
    const q=validateQuestion(make('sintetica',kind));
    assert.equal(q.content.response.kind,kind);
    typesOf(q).forEach(x=>found.add(x));
  }
  const q=make('composta');q.content={stem:line('Itens'),stimulus:{id:stimulus.id,revision:1},children:[
    {id:'i',stem:line('Interprete'),interpretation:line('Considere o fragmento.'),response:responses.numeric},
    {id:'ii',stem:line('Escreva'),response:responses.discursive},
  ]};
  typesOf(q).forEach(x=>found.add(x));
  assert.deepEqual([...found].sort(),[...TYPES].sort());
  assert.equal(validateStimulus(stimulus).revision,1);
  assert.deepEqual(publicationBlocks(q,{stimuli:[stimulus]}),[]);
  assert.deepEqual(publicationBlocks(q),['stimulus_unavailable_or_unlicensed']);
});
test('structural content supports mathematics, grayscale asset ref, tables and graph without HTML node',()=>{
  const q=make(),stamp='b'.repeat(64);
  q.assets=[{id:'figura',sha256:stamp,rights:license,print:'grayscale',adapted:false}];
  q.content.stem=[{kind:'math',syntax:'latex',value:'\\frac{1}{2}'},
    {kind:'image',assetId:'figura',sha256:stamp,alt:'Triângulo de teste'},
    {kind:'table',headers:[line('Coluna')],rows:[[line('Um')]]},
    {kind:'graph',plot:'bar',caption:'Barras',points:[['1','2']]}];
  assert.deepEqual(publicationBlocks(q),[]);
  q.content.stem[1].sha256='c'.repeat(64);assert.throws(()=>validateQuestion(q),/assets.references/);
  q.content.stem=[{kind:'html',value:'<span>estranho</span>'}];assert.throws(()=>validateQuestion(q),ContractError);
  q.content.stem=line('x < y');assert.equal(validateQuestion(q).content.stem[0].value,'x < y');
});
test('rejects extra keys, sparse/dressed lists, duplicate option and non-existent key',()=>{
  const q=make();q.debug=true;assert.throws(()=>validateQuestion(q),/campos/);delete q.debug;
  q.content.response.correct=['fora'];assert.throws(()=>validateQuestion(q),/correct.refs/);
  q.content.response.correct=['a'];q.content.response.options[1].id='a';assert.throws(()=>validateQuestion(q),/duplicados/);
  const bad=make();bad.content.stem=new Array(1);bad.content.stem.foo={kind:'text',value:'X'};
  assert.throws(()=>validateQuestion(bad),ContractError);
  const n=make('num','numeric');n.content.response.tolerance='-0.01';assert.throws(()=>validateQuestion(n),/tolerance/);
});
test('official publication gates Math-only, license/adaptation, critical errors and curricular evidence',()=>{
  const q=make('qa');
  assert.deepEqual(publicationBlocks(q),[]);
  q.discipline='historia';q.sources[0].adapted=true;q.resolution=null;
  q.issues=[{code:'anulada',severity:'critical',detail:'Exemplo de inconsistência.'}];
  assert.deepEqual(publicationBlocks(q),['initial_catalog_math_only','critical_review','missing_resolution','source_rights']);
  const p=make();p.classifications[0].curriculum=[{system:'bncc',code:'SINTETICO-01',matrix:'fixture',revision:'v1',evidence:null,status:'verified'}];
  assert.throws(()=>validateQuestion(p),/curriculum.evidence/);
  p.classifications[0].curriculum[0].status='pending';assert.equal(validateQuestion(p).classifications[0].curriculum[0].status,'pending');
});
test('role denial, domain transitions and recursive answer redaction',()=>{
  assert.equal(can('official.create',teacher),false);assert.equal(can('official.create',owner),true);
  assert.equal(can('official.read',student,{scope:'official',state:'published'}),false);
  assert.equal(can('assessment.read',teacher,{...roleScope,ownerId:'outro-docente'}),false);
  assert.equal(can('references.read',teacher,{ownerId:teacher.id}),true);
  assert.equal(can('unknown',owner),false);
  const review=make('pronta','multiple_choice',{state:'review'});
  assert.equal(mayTransition({actor:owner,question:{...review,sources:[]},to:'published',blockers:[]}),false);
  assert.equal(mayTransition({actor:owner,question:review,to:'published'}),true);
  assert.equal(mayTransition({actor:teacher,question:review,to:'published'}),false);
  const q=make();q.content={stem:line('Itens'),children:[
    {id:'i',stem:line('Lacuna'),response:responses.blanks},{id:'ii',stem:line('Justifique'),response:responses.discursive},
  ]};
  const publication=live(q),out=officialView(q,teacher,{publication});
  assert.equal(officialView(q,teacher),null);
  assert.equal(officialView(q,student),null);
  assert.equal(officialView({...q,state:'draft'},teacher),null);
  assert.equal(officialView({...q,issues:[{code:'hold',severity:'critical',detail:'Pendência artificial.'}]},teacher,{publication,showAnswers:true}),null);
  assert.equal('resolution' in out,false);
  assert.equal('accepted' in out.content.children[0].response.fields[0],false);
  assert.equal('criteria' in out.content.children[1].response,false);
  assert.equal(officialView(q,teacher,{publication,showAnswers:true}).content.children[0].response.fields[0].accepted[0],'três');
});
test('seeded quota matching avoids greed, repeats, critical revisions and unverified codes',()=>{
  const q=make('a'),r=make('b','numeric',{classifications:[classify('geometria')]});
  const args={actor:teacher,candidates:[q,r],publications:[live(q),live(r)],seed:'repetível',quotas:[
    {id:'qualquer',count:1,filter:{}},{id:'precisa-fracao',count:1,filter:{topic:'fracoes'}}]};
  const result=selectOfficial(args);
  assert.equal(result.complete,true);assert.deepEqual(result.items.map(x=>x.id),['b','a']);
  assert.deepEqual(selectOfficial({...args,candidates:[r,q]}),result);
  const blocked={...q,revision:2,issues:[{code:'erro',severity:'critical',detail:'Exemplo.'}]};
  const short=selectOfficial({...args,candidates:[r,q,blocked],publications:[live(r),live(blocked)]});
  assert.deepEqual(short.shortages,[{quotaId:'precisa-fracao',count:1}]);
  assert.equal(selectOfficial({...args,actor:student}),null);
  const c={system:'bncc',code:'SINTETICO-01',matrix:'fixture',revision:'v1',status:'pending',evidence:null};
  const item=make('verificar','multiple_choice',{classifications:[classify('fracoes',[c])]});
  assert.equal(selectOfficial({...args,candidates:[item],publications:[live(item)],quotas:[{id:'curricular',count:1,filter:{curriculum:{
    system:c.system,code:c.code,matrix:c.matrix,revision:c.revision
  }}}]}).complete,false);
});
test('snapshots freeze the exact version/keys/points and bind scoped authorials',()=>{
  const official=make('q-1');
  const authorial=make('q-2','discursive',{scope:'assessment',assessmentId:roleScope.assessmentId,state:'draft',sources:[]});
  const prior=createSnapshot(opts([one(official),one(authorial,'slot-2')]));
  assert.equal(prior.totalPointsMilli,1000);assert.equal(prior.requiresManual,true);
  assert.ok(Object.isFrozen(prior.items[0].question.content.response.correct));
  official.content.response.correct=['b'];official.revision++;
  assert.equal(prior.items[0].question.revision,1);assert.deepEqual(prior.items[0].question.content.response.correct,['a']);
  assert.throws(()=>createSnapshot(opts([one(authorial),one(official,'slot-2')])),/objetivas-antes/);
  assert.throws(()=>createSnapshot(opts([one({...authorial,assessmentId:'outro'})])),/autoral.escopo/);
  assert.throws(()=>createSnapshot(opts([one(official)],{resource:{...roleScope,ownerId:'outro'}})),/acesso/);
  assert.equal(createSnapshot(opts([one(official),one(official,'repetição'.normalize('NFD').replace(/[\u0300-\u036f]/g,''))])).items.length,2);
});
test('fixed A4 Model B and strict first-page header and declared logical slot order',()=>{
  const plan={policy:{...PRINT_POLICY},approvedHeaderRevision:'cabecalho-aprovado-v1',
    pages:[{numberText:'1',headerRevision:'cabecalho-aprovado-v1'},{numberText:'2',headerRevision:null}],pageCount:2,duplexSheets:1,
    logicalSlotOrder:['objetiva','discursiva'],items:[
      {slotId:'objetiva',number:1,questionMarker:'01.',boldQuestionMarker:true,inlineStem:true,discursive:false,requiresManual:true,split:false,
        alternatives:[{marker:'a)',boldMarker:true,boldContent:false,onePerLine:true}]},
      {slotId:'discursiva',number:2,questionMarker:'02.',boldQuestionMarker:true,inlineStem:true,discursive:true,requiresManual:true,split:false,alternatives:[]},
    ]};
  assert.deepEqual(auditPrintPlan(plan),{ok:true,errors:[]});
  plan.policy.columns=1;plan.pages[1].numberText='Página 2 de 2';
  plan.pages[1].headerRevision=plan.approvedHeaderRevision;plan.logicalSlotOrder.reverse();plan.items[0].split=true;
  plan.items[0].questionMarker='1';plan.items[0].inlineStem=false;plan.items[0].alternatives[0].marker='a';
  assert.deepEqual(auditPrintPlan(plan).errors,['fixed_format','exact_first_header','page_number_labels','renumber_and_slot_order','question_marker_format','unjustified_split','alternative_format']);
});

test('teacher projection keeps visible and shared image metadata but never solution-only or unused assets',()=>{
  const q=make('ativos');
  const img=(assetId,c)=>({kind:'image',assetId,sha256:c.repeat(64),alt:'Ilustração sintética '+assetId});
  const asset=(id,c)=>({id,sha256:c.repeat(64),rights:license,print:'grayscale',adapted:false});
  q.assets=[asset('enunciado','a'),asset('alternativa','b'),asset('compartilhada','c'),asset('solucao','d'),asset('sem-uso','e')];
  q.content={stem:[img('enunciado','a')],children:[{id:'i',stem:[img('compartilhada','c')],
    response:{kind:'multiple_choice',options:[{id:'a',body:[img('alternativa','b')]},{id:'b',body:line('Teste')}],correct:['a']}}]};
  q.resolution=[img('compartilhada','c'),img('solucao','d')];
  const publication=live(q);
  assert.deepEqual(officialView(q,teacher,{publication}).assets.map(x=>x.id),['enunciado','alternativa','compartilhada']);
  assert.deepEqual(officialView(q,teacher,{publication,showAnswers:true}).assets.map(x=>x.id),['enunciado','alternativa','compartilhada','solucao']);
});
test('same question ID and revision reject conflicting bytes but allow canonically equal repeats',()=>{
  const q=make('fixada'), repeat=Object.fromEntries(Object.entries(structuredClone(q)).reverse());
  assert.equal(createSnapshot(opts([one(q),one(repeat,'slot-2')])).items.length,2);
  repeat.content.response.correct=['c'];
  assert.throws(()=>createSnapshot(opts([one(q),one(repeat,'slot-2')])),/mesma-revisão-conflitante/);
});
test('active publication pointer is distinct from draft and prevents archived or held revision resurrection',()=>{
  const q=make('ativa'),draft={...q,revision:2,state:'draft'},archived={...q,revision:2,state:'archived'};
  const args={actor:teacher,candidates:[q,draft],publications:[live(q)],seed:'ativa',quotas:[{id:'uma',count:1,filter:{}}]};
  assert.deepEqual(selectOfficial(args).items,[{quotaId:'uma',id:q.id,revision:1}]);
  for(const state of ['withdrawn','held']){
    const publication={id:q.id,revision:2,state};
    assert.deepEqual(selectOfficial({...args,candidates:[q,archived],publications:[publication]}).items,[]);
    assert.equal(officialView(q,teacher,{publication,showAnswers:true}),null);
    assert.throws(()=>createSnapshot(opts([one(q)],{publications:[publication]})),/oficial-bloqueada/);
  }
  assert.equal(selectOfficial({...args,publications:[]}).complete,false);
  assert.equal(selectOfficial({...args,candidates:[q,archived],publications:[live(archived)]}).complete,false);
});
test('manual objective can precede objective OMR candidate; mixed groups fail without moving or splitting',()=>{
  const q=make('num','numeric'),o=make('multipla'),d=make('disc','discursive');
  const result=createSnapshot(opts([one(q),one(o,'slot-2'),one(d,'slot-3')]));
  assert.deepEqual(result.items.map(x=>[x.position,x.discursive,x.requiresManual]),[[1,false,true],[2,false,false],[3,true,true]]);
  const mixed=make('mista');
  mixed.content={stem:line('Composto'),children:[{id:'a',stem:line('Objetiva'),response:responses.numeric},{id:'b',stem:line('Discursiva'),response:responses.discursive}]};
  assert.throws(()=>createSnapshot(opts([one(mixed)])),/grupo-misto/);
  q.content.stimulus={id:stimulus.id,revision:stimulus.revision};d.content.stimulus={...q.content.stimulus};
  assert.throws(()=>createSnapshot(opts([one(q),one(d,'slot-2')],{stimuli:[stimulus]})),/grupo-misto/);
});
