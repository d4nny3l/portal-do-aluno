import {isE303} from '../../scripts/verify-e3-03-scope.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {isBibAccessSuccessor,verifyCorrectionLocalIntegrated,BIB_ACCESS_BASE} from '../../scripts/verify-correction-local-scope.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createPilotModel,preparePilotDraft,syntheticSections,verifyPortalSession,AUTH_SESSION_URL,PRIVATE_GATEWAY_URL} from '../piloto-avaliacoes.mjs';
import {definitionFromLocalPlan,planFromPrivateRecord} from '../../corretor/v2/assessments/private-contract-adapter.mjs';
import {scoreIntegratedPlan} from '../../corretor/v2/assessments/block-scoring.mjs';
import {createPrivateAssessmentClient} from '../../corretor/v2/assessments/private-client.mjs';
import {installPrivateAssessmentUI} from '../../corretor/v2/assessments/private-ui.mjs';
import {importCardManifest} from '../../corretor/v2/omr/manifest.mjs';
import {renderTemplateSvg} from '../../corretor/v2/omr/render.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const text=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const blobOf=body=>createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex');
// Optical/controller/client pins remain unchanged. Scan candidate adds guarded local-score entry points only.
const original={
 'corretor/v2/assessments/block-scoring.mjs':'ff2346b8f50e48dcd59e5ee25798977552284ea7',
 'corretor/v2/assessments/private-contract-adapter.mjs':'ac042fbf6d448ebdd296d8ef4f9ebffbd8da94de',
 'corretor/v2/assessments/private-client.mjs':'5402c5eafe808a3cf86ee201b2c1a29721265f24',
 'corretor/v2/assessments/private-library.mjs':'94cb6a98698e8e8938f8fbe12288cc7c907da1e8',
 'corretor/v2/assessments/private-ui.mjs':'705906047142b125f7242c885263f1d058bffd23',
 'corretor/v2/omr/template.mjs':'f3c4bf988101a4e4bb1df37643d76a53f5a12413',
 'corretor/v2/omr/render.mjs':'1b3abd4bc61c90fb68a94504cc57b9056365023a',
 'corretor/v2/omr/manifest.mjs':'0a83331c35f467fe3e123daf1775010e5f3e9e0b'
};
const fakeKey=letter=>Array(60).fill(letter).join(' ');

test('P0-08B-03: V2/OMR pins include approved printed-title renderer; private controller stays protected',()=>{
 const successor=isBibAccessSuccessor();
 if(successor||isE303())assert.equal(verifyCorrectionLocalIntegrated(),true);
 for(const [file,expected]of Object.entries(original)){
  const historical=(successor&&['corretor/v2/assessments/private-client.mjs','corretor/v2/assessments/private-library.mjs'].includes(file))||(isE303()&&file==='corretor/v2/assessments/private-contract-adapter.mjs');
  const bytes=historical?execFileSync('git',['show',BIB_ACCESS_BASE+':'+file],{cwd:root}):fs.readFileSync(path.join(root,file));
  if(file!=='corretor/v2/assessments/private-library.mjs'){assert.equal(blobOf(bytes),expected,file);continue;}
  let source=bytes.toString('utf8');
  const localAddition=" // Confirmed authorization loss, including a changed principal/epoch in the background.\n function revokeAuthorization(){resetContext();s.session=null;s.grants=[];s.scope=null;s.pending=null;signal('session','Sessão ou concessão alterada. Entre novamente pela SALTA.');}\n";
  if(source.includes(localAddition)){
   assert.equal(source.split(localAddition).length,2);assert.equal(source.split('  selectIssued,resumeSelection,discardSelection,revokeAuthorization,').length,2);
   source=source.replace(localAddition,'').replace('  selectIssued,resumeSelection,discardSelection,revokeAuthorization,','  selectIssued,resumeSelection,discardSelection,');
  }
  const addition=" // Invalidate a correction key without discarding the opened editor or pending CAS.\n function discardSelection(){s.selection=null;onSelection(null)}\n";
  // Accept the historical source or precisely the added local invalidation API.
  if(!source.includes(addition)){assert.equal(blobOf(bytes),expected,file);continue;}
  assert.equal(source.split(addition).length,2);
  assert.equal(source.split('  selectIssued,resumeSelection,discardSelection,').length,2);
  const body=Buffer.from(source.replace(addition,'').replace('  selectIssued,resumeSelection,discardSelection,','  selectIssued,resumeSelection,'));
  assert.equal(createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex'),expected,file);
 }
 const controller=text('corretor/v2/assessments/private-library.mjs');
 assert.match(controller,/resetContext\(\);\s*s\.session=null;s\.grants=\[\];s\.scope=null;s\.pending=null;/,
  'reinitialization must invalidate previous professor, grant and request before I/O');
});
test('synthetic A/B uses original generator, 60 A-E, 30+30, 6+4 and native 210x297 A4 V2',()=>{
 const {sections,template,manifest}=createPilotModel();
 assert.equal(syntheticSections().length,2);
 assert.deepEqual(sections.map(s=>s.items.length),[30,30]);
 assert.equal(manifest.contentHash.length,16);
 assert.equal(manifest.contentHash,'2f8133d7f2e2d765','new geometric hash must be versioned separately from the archived A/B ZIP');
 assert.equal(manifest.questionCount,60);
 const reconstructed=importCardManifest(manifest);
 assert.equal(reconstructed.manifest.contentHash,manifest.contentHash);
 assert.equal(template.layoutVersion,'v2');
 assert.deepEqual([manifest.paper.widthMm,manifest.paper.heightMm],[210,297]);
 const a=preparePilotDraft({title:'Sintética A',rawKey:fakeKey('A'),date:'2026-11-20'});
 const b=preparePilotDraft({title:'Sintética B',rawKey:fakeKey('B'),date:'2026-11-20'});
 assert.equal(a.manifest.contentHash,b.manifest.contentHash);
 assert.deepEqual(a.plan.blocks.map(x=>x.valueUnits),['60000','40000']);
 assert.deepEqual(a.plan.blocks.map(x=>x.questions.length),[30,30]);
 assert.equal(a.plan.totalUnits,'100000');
 assert.equal(b.plan.totalUnits,'100000');
 const dA=definitionFromLocalPlan(a.plan,a.manifest);
 const dB=definitionFromLocalPlan(b.plan,b.manifest);
 assert.equal(dA.answers.length,60);
 assert.equal(dB.answers.length,60);
 assert.ok(dA.answers.every(x=>x.correct==='A'));
 assert.ok(dB.answers.every(x=>x.correct==='B'));
 assert.notDeepEqual(dA.answers,dB.answers);
 assert.equal(dA.manifest.contentHash,dB.manifest.contentHash);
 for(const d of [dA,dB]){
  const recovered=planFromPrivateRecord({revision:1,definition:d,manifestHash:manifest.contentHash,
   totalUnits:'100000',scoreScale:10000});
  assert.equal(recovered.plan.blocks.length,2);
  assert.equal(recovered.plan.totalUnits,'100000');
 }
 const svg=renderTemplateSvg(template,{manifest});
 assert.match(svg,/width="210mm"/);assert.match(svg,/height="297mm"/);
 assert.match(svg,new RegExp('data-layout-hash="'+manifest.contentHash+'"'));
 assert.doesNotMatch(svg,/"correct"|correctAnswer|__Host-salta_session/);
 console.info('PILOT_PAGES_MANIFEST',JSON.stringify({hash:manifest.contentHash,layoutVersion:template.layoutVersion,
  pages:manifest.pageCount,questionCount:manifest.questionCount,scoreUnits:a.plan.totalUnits,blocks:[60000,40000]}));
});
test('same sheet different selected answer key yields different deterministic scores',()=>{
 const {template,manifest}=createPilotModel();
 const a=preparePilotDraft({title:'A',rawKey:fakeKey('A')});
 const b=preparePilotDraft({title:'B',rawKey:fakeKey('B')});
 const marks=template.questions.map(q=>({questionId:q.questionId,number:q.number,state:'read',answer:'A'}));
 const opts={manifest,template,identityState:'read',identityMode:'seven-digit-code'};
 assert.equal(scoreIntegratedPlan(a.plan,marks,opts).total,'10,00');
 assert.equal(scoreIntegratedPlan(b.plan,marks,opts).total,'0,00');
 const marksC=template.questions.map(q=>({questionId:q.questionId,number:q.number,state:'read',answer:'C'}));
 assert.equal(scoreIntegratedPlan(a.plan,marksC,opts).total,'0,00');
 for(const letter of ['C','D','E']){
  const p=preparePilotDraft({title:'Sintética '+letter,rawKey:fakeKey(letter)});
  assert.equal(p.plan.blocks.reduce((n,b)=>n+b.questions.length,0),60);
 }
 const uncertain=marks.map(x=>({...x}));
 uncertain[10]={...uncertain[10],state:'blank',answer:null};
 uncertain[14]={...uncertain[14],state:'double',answer:null};
 const scored=scoreIntegratedPlan(a.plan,uncertain,opts);
 assert.equal(scored.blank,1);assert.equal(scored.double,1);
 assert.throws(()=>preparePilotDraft({title:'A',rawKey:'A B C'}));
 assert.throws(()=>preparePilotDraft({title:'A',rawKey:'A '.repeat(59)+'F'}));
});
test('auth gate requires exact validated session and sends no tokens or body',async()=>{
 let invoked=0;
 const fetchFn=async(url,init)=>{
  invoked++;
  assert.equal(url,AUTH_SESSION_URL);
  assert.equal(init.method,'GET');assert.equal(init.credentials,'include');assert.equal(init.cache,'no-store');
  assert.equal(init.body,undefined);assert.equal(init.headers.Authorization,undefined);
  return Response.json({ok:true,authenticated:true,user:'synthetic-login-only'});
 };
 assert.equal(await verifyPortalSession(fetchFn),true);
 assert.equal(invoked,1);
 for(const [status,payload]of [
  [401,{ok:false,authenticated:false}],
  [200,{ok:true,authenticated:false,user:'synthetic'}],
  [200,{ok:false,authenticated:true,user:'synthetic'}],
  [200,{ok:true,authenticated:true}],
  [200,{ok:true,authenticated:true,user:''}]
 ])assert.equal(await verifyPortalSession(async()=>Response.json(payload,{status})),false);
 assert.equal(await verifyPortalSession(async()=>{throw Error('network')}),false);
 assert.equal(PRIVATE_GATEWAY_URL,AUTH_SESSION_URL.replace('/auth/session','/assessments/v1'));
});
test('private client sends only scoped gateway requests with credentialed no-store, without bearer',async()=>{
 const req=[];
 const client=createPrivateAssessmentClient({enabled:true,baseUrl:PRIVATE_GATEWAY_URL,fetchFn:async(url,opts)=>{
  req.push({url,opts});return Response.json({authenticated:true,principalId:'teacher-synthetic',epoch:1,assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'});
 }});
 assert.equal((await client.session()).principalId,'teacher-synthetic');
 assert.equal(req.length,1);
 assert.equal(req[0].url,PRIVATE_GATEWAY_URL+'/session');
 assert.equal(req[0].opts.credentials,'include');assert.equal(req[0].opts.cache,'no-store');
 assert.equal(req[0].opts.headers.Authorization,undefined);
 assert.equal(req[0].opts.body,undefined);
});
test('dedicated HTML has no inline keys, persistent credentials, additional endpoint or public Corretor mutation',()=>{
 const page=text('plataforma/piloto-avaliacoes.html'),script=text('plataforma/piloto-avaliacoes.mjs');
 assert.match(page,/id="privateAssessmentsHost"/);
 assert.match(page,/Content-Security-Policy/);
 assert.match(page,/connect-src https:\/\/salta-stats\.dannyel-moises\.workers\.dev/);
 assert.match(page,/noindex,nofollow,noarchive/);
 assert.match(page,/src="\.\/piloto-avaliacoes\.mjs"/);
 assert.doesNotMatch(page,/<script(?![^>]*src=)[^>]*>/i);
 assert.doesNotMatch(page,/\b(password|secret|token|Bearer)\s*[:=]/i);
 assert.doesNotMatch(script,/\b(localStorage|sessionStorage|indexedDB|document\.cookie|Authorization\s*:)/);
 assert.doesNotMatch(script,/fetch\s*\([^)]*\/assessments/i);
 assert.match(script,/installPrivateAssessmentUI\(/);
 assert.match(script,/verifyPortalSession\(/);
 assert.match(script,/renderTemplateSvg\(selection\.template/);
 const imports=[...script.matchAll(/^import .*from '([^']+)'/gm)].map(x=>x[1]);
 assert.equal(imports.length,6);
 for(const local of imports)assert.ok(fs.existsSync(path.resolve(root,'plataforma',local)),local);
 const publicCorretor=text('plataforma/corretor-v2.html');
 assert.doesNotMatch(publicCorretor,/piloto-avaliacoes\.(mjs|html)/);
});
class Node{
 constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.value='';this.hidden=false;this.disabled=false;this.dataset={};this.textContent='';this.onload=null;this.onerror=null;}
 setAttribute(k,v){this.attrs[k]=v}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes;this.value=''}
 get options(){return this.children.filter(x=>x.tag==='option')}
}
test('original private UI can initialize and enumerate synthetic scope without writing',async()=>{
 const scope={institutionId:'salta-hml-20261119',classId:'turma-sintetica-ab',periodId:'2026-11-piloto'};
 const called=[];
 const fetchFn=async(url,init)=>{
  called.push({url,method:init.method});
  const pathname=new URL(url).pathname;
  if(pathname.endsWith('/session'))return Response.json({authenticated:true,principalId:'synthetic-teacher',epoch:1});
  if(pathname.endsWith('/grants'))return Response.json({grants:[scope]});
  if(pathname.endsWith('/assessments'))return Response.json({assessments:[],nextCursor:null});
  throw Error('Unexpected route');
 };
 const host=new Node('section');
 const doc={getElementById:id=>id==='privateAssessmentsHost'?host:null,createElement:tag=>new Node(tag)};
 const client=createPrivateAssessmentClient({enabled:true,baseUrl:PRIVATE_GATEWAY_URL,fetchFn});
 const ui=installPrivateAssessmentUI({document:doc,client,getDraft:()=>preparePilotDraft({title:'A',rawKey:fakeKey('A')})});
 assert.equal(ui.enabled,true);
 await ui.controls.connect.onclick();
 ui.controls.scope.value='0';
 await ui.controls.chooseScope.onclick();
 assert.equal(ui.controller.view().scope.classId,'turma-sintetica-ab');
 assert.deepEqual(ui.controller.view().rows,[]);
 assert.equal(ui.controls.more.disabled,true);
 assert.ok(called.every(x=>x.method==='GET'&&x.url.startsWith(PRIVATE_GATEWAY_URL+'/')));
});

test('private UI/controller/client: synthetic draft save, issued revision, history, pinned selection, duplicate (mock only)',async()=>{
 const scope={institutionId:'salta-hml-20261119',classId:'turma-sintetica-ab',periodId:'2026-11-piloto'};
 const store=new Map(),selectedById=new Map(),operations=[];let lastSelection=null,openCopy=null;
 const latest=id=>store.get(id)?.at(-1);
 const fetchFn=async(url,opts)=>{
  const route=new URL(url).pathname.slice('/assessments/v1'.length);
  operations.push({method:opts.method,route,credentials:opts.credentials,cache:opts.cache});
  if(opts.method==='GET'&&route==='/session')return Response.json({authenticated:true,principalId:'teacher-synthetic',epoch:1,assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'});
  if(opts.method==='GET'&&route==='/grants')return Response.json({grants:[scope]});
  if(opts.method==='GET'&&route.startsWith('/assessments?'))return Response.json({assessments:[],nextCursor:null});
  if(opts.method==='PUT'&&/^\/assessments\/[\w-]+$/.test(route)){
   const id=route.split('/')[2],payload=JSON.parse(opts.body),list=store.get(id)||[];
   assert.equal(payload.expectedRevision,list.at(-1)?.revision||0);
   assert.equal(payload.institutionId,scope.institutionId);
   assert.equal(payload.classId,scope.classId);
   assert.equal(payload.periodId,scope.periodId);
   const record={id,revision:payload.expectedRevision+1,definition:payload.definition,
    manifestHash:payload.definition.manifest.contentHash,totalUnits:'100000',scoreScale:10000,
    status:payload.status,archived:false,...scope};
   store.set(id,[record]);for(const [key,selected]of selectedById)if(selected.id===id)selectedById.delete(key);
   return Response.json({ok:true,id,revision:record.revision,manifestHash:record.manifestHash},{status:201});
  }
  const getRevision=route.match(/^\/assessments\/([\w-]+)\/revisions\/(\d+)$/);
  if(opts.method==='GET'&&getRevision){
   const record=store.get(getRevision[1])?.find(x=>x.revision===Number(getRevision[2]));
   return Response.json({record},{status:record?200:404});
  }
  const history=route.match(/^\/assessments\/([\w-]+)\/revisions$/);
  if(opts.method==='GET'&&history)return Response.json({code:'history_removed'},{status:410});
  const dupe=route.match(/^\/assessments\/([\w-]+)\/duplicate$/);
  if(opts.method==='POST'&&dupe){
   const p=JSON.parse(opts.body),original=store.get(dupe[1])?.find(x=>x.revision===p.sourceRevision);
   assert.ok(original);const copy={...original,id:p.newId,revision:1,status:'draft'};
   store.set(p.newId,[copy]);
   return Response.json({ok:true,id:p.newId,revision:1,manifestHash:copy.manifestHash});
  }
  if(opts.method==='POST'&&route==='/selections'){
   const p=JSON.parse(opts.body),record=store.get(p.assessmentId)?.find(x=>x.revision===p.revision);
   assert.equal(record.status,'issued');selectedById.set(p.selectionId,record);
   return Response.json({ok:true,id:record.id,revision:record.revision,
    selectionId:p.selectionId,manifestHash:record.manifestHash});
  }
  const selected=route.match(/^\/selections\/([\w-]+)$/);
  if(opts.method==='GET'&&selected)return Response.json({selectionId:selected[1],record:selectedById.get(selected[1])});
  throw Error('unexpected mock request '+opts.method+' '+route);
 };
 const host=new Node('section');
 const doc={getElementById:id=>id==='privateAssessmentsHost'?host:null,createElement:tag=>new Node(tag)};
 const client=createPrivateAssessmentClient({enabled:true,baseUrl:PRIVATE_GATEWAY_URL,fetchFn});
 const ui=installPrivateAssessmentUI({document:doc,client,
  getDraft:()=>preparePilotDraft({title:'Prova A sintética',date:'2026-11-20',rawKey:fakeKey('A')}),
  applyRecord:record=>{openCopy=record;},
  onSelection:s=>{lastSelection=s;},
  confirmBatch:()=>true
 });
 await ui.controls.connect.onclick();ui.controls.scope.value='0';
 await ui.controls.chooseScope.onclick();
 await ui.controls.saveDraft.onclick();
 const initial=ui.controller.view().record;
 assert.ok(initial&&initial.revision===1&&initial.status==='draft');
 assert.equal(store.get(initial.id).length,1);
 await ui.controls.issue.onclick();
 const issued=ui.controller.view().record;
 assert.equal(issued.id,initial.id);assert.equal(issued.revision,2);
 assert.equal(issued.status,'issued');
 assert.equal(store.get(initial.id)[0].status,'issued','only the current definition remains');
 await assert.rejects(ui.controller.history(issued.id),e=>e.status===410);
 await ui.controls.select.onclick();
 assert.equal(lastSelection.assessmentId,initial.id);
 assert.equal(lastSelection.revision,2);
 assert.equal(lastSelection.manifestHash,issued.manifestHash);
 assert.equal(lastSelection.plan.totalUnits,'100000');
 await ui.controls.duplicate.onclick();
 const copy=ui.controller.view().record;
 assert.notEqual(copy.id,initial.id);assert.equal(copy.revision,1);
 assert.equal(copy.status,'draft');assert.equal(openCopy.id,copy.id);
 assert.equal(store.get(initial.id).length,1);
 assert.equal(store.get(copy.id).length,1);
 assert.ok(operations.some(o=>o.method==='PUT'));
 assert.ok(operations.some(o=>o.method==='POST'&&o.route==='/selections'));
 assert.ok(operations.every(o=>o.credentials==='include'&&o.cache==='no-store'));
});
