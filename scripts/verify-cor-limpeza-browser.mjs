// COR-LIMPEZA-01 — exact current candidate; inherited REC scenarios plus grade/chooser coverage.
import {chromium,webkit} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync,statSync,realpathSync} from 'node:fs';
import {resolve,extname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {E303_BASE,isE303} from './verify-e3-03-scope.mjs';
import {LIMPEZA_BASE,REFINO_BASE,isRefinoSuccessor,verifyLimpezaScope} from './verify-correction-local-scope.mjs';
import {createTemplate} from '../corretor/v2/omr/template.mjs';
import {createCardManifest,DEFAULT_CARD_HEADER} from '../corretor/v2/omr/render.mjs';
import {createLibraryPlan} from '../plataforma/avaliacoes-biblioteca.mjs';
import {definitionFromLocalPlan} from '../corretor/v2/assessments/private-contract-adapter.mjs';
import {validateDefinition,exact,uuid} from '../assessments-service/definition.mjs';
const reconciled=true,refino=isRefinoSuccessor(),e303=isE303();
verifyLimpezaScope();
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const out='tmp/cor-limpeza-evidence';mkdirSync(out,{recursive:true});
const roots={after:process.cwd()},mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
const sha=x=>createHash('sha256').update(x).digest('hex');
const tracked=ref=>new Set(execFileSync('git',['ls-tree','-r','--name-only','-z',ref],{encoding:'utf8'}).split('\0').filter(Boolean));
const allowed={after:tracked('HEAD')};
const canonicalRoots=Object.fromEntries(Object.entries(roots).map(([v,root])=>[v,realpathSync(root)]));
const staticResponse=(u,method)=>{
 if(method!=='GET'&&method!=='HEAD')throw Error('unexpected static method '+method);
 const [,v,...parts]=decodeURIComponent(u.pathname).split('/');
 if(!Object.hasOwn(canonicalRoots,v))return {status:404,body:'not found'};
 if(parts.some(p=>p==='..'||p==='.'||p.includes('\\')||p.includes('\0')))throw Error('invalid static path');
 const root=canonicalRoots[v];let p=resolve(root,parts.join('/'));
 if(p!==root&&!p.startsWith(root+sep))throw Error('static path outside variant root');
 try{if(statSync(p).isDirectory())p=resolve(p,'index.html');}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return {status:404,body:'not found'};throw e;}
 const name=relative(root,p).split(sep).join('/');
 if(!allowed[v].has(name))return {status:404,body:'not found'};
 const real=realpathSync(p);
 if(!real.startsWith(root+sep)||real!==p||!statSync(real).isFile())throw Error('invalid static file '+name);
 const body=readFileSync(real);
 return {status:200,contentType:mime[extname(real)]||'application/octet-stream',...(method==='HEAD'?{headers:{'content-length':String(body.length)},body:''}:{body})};
};

// Reuse the legacy record constructor exercised in the unified BIB tests.
const header=()=>({...DEFAULT_CARD_HEADER,title:'Avaliação de Matemática',institution:'Escola sintética',
 subject:'Matemática',className:'Turma sintética 7A',teacher:'Docente sintético',
 grade:'7º ano',date:'2026-11-20',schoolYear:'2026',
 visible:{...DEFAULT_CARD_HEADER.visible,className:true,teacher:true,date:true},
 customFields:[{label:'PROJETO',value:'SINTÉTICO',visible:true}],logoWidthMm:22,secondaryLogoWidthMm:22,logoAspect:1,secondaryLogoAspect:1});
const make=({counts=[10,20],types=['A-D','A-E'],mode='full-page',identityMode='seven-digit-code',h=header()}={})=>{
 let num=0;
 const sections=counts.map((count,i)=>({sectionId:'block-'+(i+1),label:'Bloco '+(i+1),order:i,count,type:types[i%types.length],
  items:Array.from({length:count},()=>({questionId:'question-'+(++num),originalOrder:num,number:num,type:types[i%types.length]}))}));
 const template=createTemplate(sections,{layoutVersion:'v2',revision:8,title:h.title,
   schoolName:h.institution,identityMode,mode,embeddedSize:mode==='embedded'?{widthMm:120,heightMm:180}:null,metadata:{...h,className:h.className,subject:h.subject,
    date:h.date,teacher:h.teacher,visibleFields:h.visible}});
 const manifest=createCardManifest(template,h,{sectionFrameStyle:'content'});
 const answers=Object.fromEntries(template.questions.map(q=>[q.questionId,q.choices[0]]));
 const values=Object.fromEntries(sections.map((s,i)=>[s.sectionId,String(i===0?6:4)]));
 const editor={version:1,sections,header:h,layoutRevision:8,nextQuestionNumber:num+1,nextSectionOrder:sections.length,
  fields:{assessmentTitle:h.title,assessmentKind:'Prova objetiva',assessmentSubject:h.subject,
   assessmentClass:h.className,assessmentDate:h.date,identityMode,columnCount:'auto',cardMode:mode,
   embeddedWidth:mode==='embedded'?'120':'100',embeddedHeight:'180',type:types[0],count:String(counts[0]),sectionLabel:''},showInstructions:false};
 return {sections,template,manifest,answers,values,editor};
};
const planArgs=m=>({metadata:{title:m.editor.fields.assessmentTitle,subject:m.editor.fields.assessmentSubject,
 kind:m.editor.fields.assessmentKind,className:m.editor.fields.assessmentClass,date:m.editor.fields.assessmentDate},
 sections:m.sections,values:m.values,answers:m.answers,manifest:m.manifest,editor:m.editor});

const catalogRecord=(row,m)=>{
 const {plan}=createLibraryPlan(planArgs(m));
 const definition=definitionFromLocalPlan(plan,m.manifest); // Explicit historical V2 fixture with no original editor fields.
 return {id:row.id,revision:row.revision??1,definition:{...definition,title:row.title},
  manifestHash:definition.manifest.contentHash,scoreScale:10000,totalUnits:plan.totalUnits,
  status:'issued',archived:false,institutionId:row.institutionId,classId:row.classId,periodId:row.periodId};
};

const grant={institutionId:'synthetic-e3-school',classId:'synthetic-e3-class',periodId:'synthetic-e3-period'};
const rows=Array.from({length:13},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),title:'Prova sintética BIB '+(i+1),revision:1,state:'active',subject:'Matemática',className:'Turma sintética 7A',...grant}));
const selectedRow=rows.at(-1);
const privateRecord=catalogRecord(selectedRow,make({counts:[2],types:['A-E'],h:{...header(),title:selectedRow.title}}));
const origin='https://salta-e3.test';
const report={head,base:e303?E303_BASE:refino?REFINO_BASE:LIMPEZA_BASE,proof:e303?'COR-E3-03-legacy-capability-compatibility':refino?'COR-UI-REFINO-01':'COR-LIMPEZA-01-integrated-candidate',synthetic:true,productionRequests:0,blockedExternalRequests:0,cases:[],failures:[]};
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{for(const [width,height] of [[320,568],[390,844],[1440,900]]){
  const rec={engine:engine.name(),width,height,requests:[],proofs:{},errors:[]};report.cases.push(rec);
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',hasTouch:width<600,serviceWorkers:'block',acceptDownloads:true});
  const prefix=out+'/'+engine.name()+'-'+width;
  let syntheticSelectionId=null;
  let capability=true,failNextPage=false;
  const records=new Map([[privateRecord.id,privateRecord]]),selectionRecords=new Map(),issuedWrites=new Map(),receipts=new Map();
  const v3Model=make({counts:[20],types:['A-E'],h:{...header(),title:rows[0].title}}),v3=createLibraryPlan(planArgs(v3Model));
  const v3Record={...catalogRecord(rows[0],v3Model),definition:v3.definition};records.set(v3Record.id,v3Record);
  const archivedModel=make({counts:[20],types:['C-E'],h:{...header(),title:rows[1].title}});
  const archived={...catalogRecord(rows[1],archivedModel),archived:true,status:'archived'};records.set(archived.id,archived);
  // Real service orders metadata by id, includes saved revisions and limits pages to ten.
  // Keep all thirteen original projections; derive metadata for actual records from their definition.
  const catalogRows=()=>{
   const projected=new Map(rows.map(row=>[row.id,row]));
   for(const r of records.values())projected.set(r.id,{id:r.id,revision:r.revision,state:r.archived?'archived':'active',...grant,title:r.definition.title,subject:r.definition.subject,className:r.definition.manifest.header?.className??'',totalUnits:r.totalUnits,scoreScale:r.scoreScale});
   return [...projected.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  };
  try{
   await c.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.protocol==='blob:'&&u.origin===origin)return route.continue();
    if(u.origin===origin)return route.fulfill(staticResponse(u,req.method()));
    if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){
     rec.requests.push({method:req.method(),path:u.pathname,after:u.searchParams.get('after')});
     const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,PUT,OPTIONS','access-control-allow-headers':'content-type'};
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
     if(u.pathname==='/assessments/v1/selections'&&req.method()==='POST'){
      const body=req.postDataJSON(),record=records.get(body.assessmentId);
      assert.ok(record&&!record.archived&&capability);assert.equal(body.revision,record.revision);
      assert.match(body.selectionId,/^[0-9a-f-]{36}$/);
      syntheticSelectionId=body.selectionId;selectionRecords.set(syntheticSelectionId,record);
      return route.fulfill({json:{ok:true,id:record.id,revision:record.revision,selectionId:syntheticSelectionId,manifestHash:record.manifestHash},headers});
     }
     if(req.method()==='PUT'&&/^\/assessments\/v1\/assessments\/[^/]+$/.test(u.pathname)){
      const body=req.postDataJSON(),id=u.pathname.split('/').at(-1),prior=records.get(id);
      assert.ok(capability&&!prior?.archived);
      exact(body,['requestId','expectedRevision','institutionId','classId','periodId','status','definition','lifecycleVersion']);
      assert.ok(uuid(id)&&uuid(body.requestId));assert.equal(body.lifecycleVersion,'salta-assessment-lifecycle-v1');
      assert.ok(Object.keys(grant).every(k=>body[k]===grant[k]),'authorized synthetic write scope');
      if(issuedWrites.has(body.requestId)){
       const previous=issuedWrites.get(body.requestId);assert.equal(previous.id,id);assert.deepEqual(previous.body,body);
       return route.fulfill({status:201,json:receipts.get(body.requestId),headers});
      }
      assert.equal(body.expectedRevision,prior?.revision||0);assert.equal(body.status,'issued');
      assert.ok(body.definition.date,'issued revision requires date');
      const checked=validateDefinition(body.definition);
      const record={id,revision:(prior?.revision||0)+1,definition:checked.definition,manifestHash:checked.definition.manifest.contentHash,scoreScale:checked.scoreScale,totalUnits:checked.totalUnits,status:body.status,archived:false,...grant};
      assert.equal(record.definition.schemaVersion,'salta-assessment-definition-v3');records.set(id,record);
      const receipt={ok:true,id,revision:record.revision,manifestHash:record.manifestHash};
      issuedWrites.set(body.requestId,{id,body:structuredClone(body)});receipts.set(body.requestId,receipt);
      return route.fulfill({status:201,json:receipt,headers});
     }
     if(req.method()!=='GET'){rec.errors.push('unexpected write '+u.pathname);return route.abort();}
     let data;
     if(u.pathname==='/auth/session')data={ok:true,authenticated:true,user:'synthetic-e3-only'};
     else if(u.pathname==='/assessments/v1/session')data={authenticated:true,principalId:'synthetic-e3-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',...(capability?{assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{}),...(reconciled?{catalogProjectionVersion:'salta-catalog-projection-v1'}:{})};
     else if(u.pathname==='/assessments/v1/grants')data={grants:[grant]};
     else if(u.pathname==='/assessments/v1/assessments'){
      assert.ok(Object.keys(grant).every(k=>u.searchParams.get(k)===grant[k]),'synthetic BIB scope');
      const after=u.searchParams.get('after'),ordered=catalogRows();
      assert.ok(after===null||ordered.some(r=>r.id===after),'unexpected cursor');
      if(after&&failNextPage)return route.fulfill({status:503,json:{code:'private_backend_unavailable'},headers});
      const remaining=ordered.filter(r=>after===null||r.id>after),page=remaining.slice(0,10);
      data={assessments:page,nextCursor:remaining.length>10?page[9].id:null};
     }else if(/^\/assessments\/v1\/assessments\/[^/]+\/revisions\/\d+$/.test(u.pathname)){
      const [, , , ,id,,revision]=u.pathname.split('/'),record=records.get(id);
      assert.ok(record&&record.revision===Number(revision),'immutable revision readback must match requested revision');
      data={record};
     }else if(/^\/assessments\/v1\/assessments\/[^/]+$/.test(u.pathname)&&records.has(u.pathname.split('/').at(-1)))data={record:records.get(u.pathname.split('/').at(-1))};
     else if(/^\/assessments\/v1\/selections\/[^/]+$/.test(u.pathname)&&selectionRecords.has(u.pathname.split('/').at(-1))){const id=u.pathname.split('/').at(-1);data={selectionId:id,record:selectionRecords.get(id)};}
     else {rec.errors.push('unexpected private route '+u.pathname);return route.abort();}
     return route.fulfill({json:data,headers});
    }
    report.blockedExternalRequests++;rec.errors.push('external '+u.origin);return route.abort();
   });
   await c.addInitScript(()=>{
    const media={starts:0,stream:null,timer:null};
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
     media.starts++;
     const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
     const ctx=canvas.getContext('2d');const draw=()=>{ctx.fillStyle='#253343';ctx.fillRect(0,0,640,480);};draw();
     media.stream=canvas.captureStream(30);media.timer=setInterval(draw,33);return media.stream;
    }});
    window.__e3Media=media;
    // Delay dispatch, not results. The real worker still processes the marked image.
    const post=Worker.prototype.postMessage;
    window.__e3Hold=false;window.__e3Held=null;window.__e3Dispatches=0;
    Worker.prototype.postMessage=function(...args){
     if(args[0]?.op==='process')window.__e3Dispatches++;
     if(window.__e3Hold&&args[0]?.op==='process'){
      window.__e3Hold=false;window.__e3Held=()=>{window.__e3Held=null;post.apply(this,args);};return;
     }
     return post.apply(this,args);
    };
   });
   const p=await c.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>rec.errors.push(e.message));
   // Only an explicitly armed, exact confirmation may be accepted.
   // The application's beforeunload protection remains untouched.
   let expectedDialog=null;
   p.on('dialog',async d=>{
    const expected=expectedDialog;expectedDialog=null;
    if(!expected||d.type()!=='confirm'||d.message()!==expected.message){
     rec.errors.push('Unexpected dialog '+d.type()+': '+d.message());
     await d.dismiss();return;
    }
    await (expected.accept?d.accept():d.dismiss());
   });
   const confirmAction=async(message,accept,action)=>{
    assert.equal(expectedDialog,null,'no pending dialogue expectation');
    expectedDialog={message,accept};
    const observed=p.waitForEvent('dialog',{predicate:d=>d.type()==='confirm'&&d.message()===message});
    try{await Promise.all([observed,action()]);assert.equal(expectedDialog,null,'expected dialogue consumed');}
    finally{expectedDialog=null;}
   };
   await p.goto(origin+'/after/plataforma/corretor-v2.html');
   await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));
   await p.locator('#savedAssessments').waitFor();
   await p.waitForFunction(()=>Array.from(document.querySelectorAll('#savedAssessments button')).some(b=>b.textContent==='Salvar avaliação'&&!b.disabled));
   const click=sel=>p.locator(sel).click(),btn=name=>p.getByRole('button',{name,exact:true}),label=name=>p.getByLabel(name,{exact:true});
   const answer=(n,a)=>p.getByRole('button',{name:'Questão '+n+' alternativa '+a,exact:true});
   const answersGrid=p.locator('#savedAssessments .library-choices.e3-key-grid');
   const showAnswers=async()=>{const detail=p.locator('#savedAssessments details.library-answers');if(!await detail.evaluate(e=>e.open))await detail.locator('summary').click();};
   const layout=async(expected)=>{
    await showAnswers();await p.waitForFunction(n=>document.querySelectorAll('#savedAssessments .e3-key-question').length===n,expected);
    const measured=await answersGrid.evaluate(g=>{const gr=g.getBoundingClientRect(),rows=[...g.querySelectorAll('.e3-key-question')];const clips=rows.flatMap(r=>[...r.querySelectorAll('button')].filter(b=>{const x=b.getBoundingClientRect(),rr=r.getBoundingClientRect();return x.left<rr.left-1||x.right>rr.right+1||x.left<gr.left-1||x.right>gr.right+1||x.width<=0||x.height<=0||b.scrollWidth>b.clientWidth+1;}).map(b=>b.getAttribute('aria-label')));return {rows:rows.length,clips,overflowX:document.documentElement.scrollWidth-innerWidth,innerScroll:g.scrollHeight-g.clientHeight,overflowY:getComputedStyle(g).overflowY};});
    assert.equal(measured.rows,expected);assert.deepEqual(measured.clips,[]);assert.ok(measured.overflowX<=1,'document overflow');assert.ok(measured.innerScroll<=1,'grid internal scroll');assert.equal(measured.overflowY,'visible');
    if(refino){
     const geometry=await answersGrid.evaluate(g=>{
      const rows=[...g.querySelectorAll('.e3-key-question')],first=rows[0].getBoundingClientRect(),firstButton=rows[0].querySelector('button').getBoundingClientRect();
      return rows.map(r=>{const rr=r.getBoundingClientRect(),n=r.querySelector('span').getBoundingClientRect(),bs=[...r.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return {number:r.querySelector('span').textContent,left:rr.left,top:rr.top,bottom:rr.bottom,width:rr.width,sameWidth:Math.abs(rr.width-first.width)<=1,aligned:Math.abs(rr.left-first.left)<=1,numberFits:n.width>=24&&r.querySelector('span').scrollWidth<=r.querySelector('span').clientWidth+1,horizontal:bs.every(b=>Math.abs(b.top-bs[0].top)<=1&&b.height>=44&&b.width>0&&Math.abs(b.width-firstButton.width)<=1)&&bs[0].left>=n.right,baseline:bs.every((b,i)=>i===0||b.left>=bs[i-1].right-1)};});
     });
     assert.ok(geometry.every((r,i)=>r.sameWidth&&r.aligned&&r.numberFits&&r.horizontal&&r.baseline&&(i===0||r.top>=geometry[i-1].bottom-1)),'one horizontal row per question: '+JSON.stringify(geometry.filter((r,i)=>!r.sameWidth||!r.aligned||!r.numberFits||!r.horizontal||!r.baseline||(i>0&&r.top<geometry[i-1].bottom-1))));
     measured.linearRows=geometry.length;measured.first=geometry[0];measured.last=geometry.at(-1);
    }
    return measured;
   };
   const nav=async()=>{assert.deepEqual(await p.locator('nav.module-nav button').evaluateAll(bs=>bs.map(b=>b.dataset.view)),['criar','corrigir']);assert.equal(await p.locator('#e2LibraryAccess,[data-view="cartoes"]').count(),0);};
   const importPhoto=async(file,key=null)=>{
    const b=btn('Importar fotografia');assert.equal(await b.count(),1);assert.equal(await p.locator('#file').isHidden(),true);
    const event=p.waitForEvent('filechooser');
    if(key){await b.focus();assert.equal(await b.evaluate(el=>el===document.activeElement),true);await b.press(key);}else await b.click();
    const chooser=await event;assert.equal(await chooser.element().getAttribute('id'),'file');
    await chooser.setFiles(file===null?[]:{name:'synthetic.png',mimeType:'image/png',buffer:file});
   };
   await nav();
   if(reconciled){
    const catalog=p.locator('#savedAssessments select[aria-label="Minhas avaliações"]');
    const gets=()=>rec.requests.filter(x=>x.method==='GET'&&x.path.startsWith('/assessments/v1/'));
    await p.waitForFunction(()=>{const s=document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]');return s&&!s.disabled&&s.options.length===11;});
    assert.equal(await catalog.locator('option').count(),11);
    assert.match(await catalog.locator('option').nth(1).innerText(),/Prova sintética BIB 1.*Matemática.*Turma sintética 7A/);
    assert.deepEqual(gets().map(x=>x.path),['/assessments/v1/session','/assessments/v1/grants','/assessments/v1/assessments'],'no eager private detail or selection');
    assert.equal(gets()[2].after,null);
    assert.ok(rows.every(row=>!('definition' in row)&&!('manifest' in row)&&!('answers' in row)));
    assert.equal(await p.locator('#savedAssessments input[aria-label="Filtrar avaliações carregadas"]').count(),0);
    assert.equal(await p.locator('#savedAssessments button[data-action-icon="refresh"]').isHidden(),true);
    await btn('Carregar mais avaliações').click();
    await p.waitForFunction(()=>document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]').options.length===14);
    assert.equal(await catalog.locator('option').count(),14);
    assert.equal(await btn('Carregar mais avaliações').isHidden(),true);
    assert.equal(gets().length,4);assert.equal(gets()[3].path,'/assessments/v1/assessments');assert.equal(gets()[3].after,rows[9].id);
    assert.equal(new Set(await catalog.locator('option').evaluateAll(es=>es.slice(1).map(e=>e.value))).size,13);
    const afterListing=rec.requests.length;
    await catalog.selectOption(selectedRow.id);
    await p.waitForFunction(title=>document.querySelector('#scanModelStatus').textContent===title&&document.querySelector('#answerKey').readOnly,selectedRow.title);
    const selectedRequests=rec.requests.slice(afterListing).filter(x=>x.method!=='OPTIONS');
    assert.deepEqual(selectedRequests.map(x=>[x.method,x.path]),[['GET','/assessments/v1/assessments/'+selectedRow.id],['POST','/assessments/v1/selections'],['GET','/assessments/v1/selections/'+syntheticSelectionId]]);
    assert.match(await p.locator('#assessmentTitle').inputValue(),/Prova sintética BIB 13/);
    assert.equal(await p.locator('#answerKey').inputValue(),'1 A\n2 A');
    await showAnswers();assert.equal(await answersGrid.locator('[data-answer-choice][aria-pressed=true]').count(),2);assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);assert.equal(await answer(1,'A').getAttribute('aria-pressed'),'true');assert.equal(await btn('Novo gabarito').isDisabled(),true);
    rec.proofs.legacyV2Grid=await layout(2);
    rec.proofs.bibProgressive={first:10,total:13,capability:'salta-catalog-projection-v1',listGets:2,detailGets:1,selectionVerified:true,selectionRequests:selectedRequests};
    await btn('Nova avaliação').click();
    await p.waitForFunction(()=>!document.querySelector('#answerKey').readOnly);
   }
   await p.locator('#assessmentTitle').fill('Avaliação sintética E3');
   await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');
   await click('#identitySettings summary');await p.locator('#identityMode').selectOption('none');
   await p.locator('#count').fill('3');await p.locator('#sectionLabel').fill('Bloco sintético');await click('#add');
   await p.locator('#preview svg').waitFor({state:'attached'});
   const before=await p.locator('#preview').innerHTML();
   rec.proofs.legacySaveEnabledBeforeLocal=await btn('Salvar avaliação').isEnabled();assert.equal(rec.proofs.legacySaveEnabledBeforeLocal,true);
   await showAnswers();
   for(const [n,a] of [[1,'A'],[2,'B'],[3,'C']])await answer(n,a).click();
   assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);
   const name=label('Nome do gabarito'),editor=label('Gabarito em edição');
   await name.fill('B');await btn('Duplicar gabarito').click();
   await label('Pontuação do gabarito').selectOption('custom');await label('Valor Bloco sintético').fill('6');
   const paste=p.locator('#savedAssessments .library-answers textarea');await paste.fill('C C C');await btn('Aplicar gabarito').click();
   assert.equal(await paste.isEnabled(),true,'paste must unlock after applying');
   await paste.fill('C C C');await btn('Aplicar gabarito').click();
   assert.equal(await paste.isEnabled(),true);assert.equal(await paste.inputValue(),'');
   rec.proofs.repeatedPasteUnlocked=true;
   await name.fill('C');await btn('Novo gabarito').click();
   assert.equal(await btn('Usar na correção').isDisabled(),true,'incomplete key cannot be selected');
   await name.fill('C renomeado');await btn('Renomear gabarito').click();
   assert.match(await editor.locator('option:checked').innerText(),/^C renomeado · 0\/3/);
   await confirmAction('Excluir definitivamente o gabarito local C renomeado?',true,()=>btn('Excluir gabarito').click());
   assert.equal(await editor.locator('option').filter({hasText:'C renomeado'}).count(),0);
   await name.fill('C');await btn('Novo gabarito').click();
   rec.proofs.keyCrudAndIncomplete=true;
   const options=await editor.locator('option').evaluateAll(es=>es.map(e=>({value:e.value,text:e.textContent})));
   const value=prefix=>options.find(o=>o.text.startsWith(prefix+' ·'))?.value;
   assert.ok(value('Gabarito A')&&value('B')&&value('C'));
   assert.equal(await btn('Salvar avaliação').isDisabled(),true);
   assert.equal(await btn('Duplicar avaliação').isDisabled(),true);
   await editor.selectOption(value('B'));
   await label('Valor Bloco sintético').fill('');
   assert.equal(await btn('Usar na correção').isDisabled(),true,'invalid points cannot be selected');
   await label('Valor Bloco sintético').fill('6');
   await editor.selectOption(value('Gabarito A'));await btn('Usar na correção').click();
   assert.equal(await p.locator('#savedAssessments .e3-key-question').count(),3);
   assert.equal(await p.locator('#preview').innerHTML(),before,'key changes altered printed card');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'editor overflow');
   const grid=()=>p.locator('.e3-key-question button').evaluateAll(bs=>bs.map(b=>({question:b.dataset.e3Answer,choice:b.dataset.e3Choice,pressed:b.getAttribute('aria-pressed'),background:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color,border:getComputedStyle(b).borderColor})));
   if(refino){
    rec.proofs.refinoMultiLayout=await layout(3);
    const controls=p.locator('#savedAssessments .e3-key-actions');
    const buttons=await controls.evaluate(el=>[...el.querySelectorAll('button[data-key-action]')].map(b=>{const r=b.getBoundingClientRect(),cs=getComputedStyle(b),before=getComputedStyle(b,'::before'),after=getComputedStyle(b,'::after');return {action:b.dataset.keyAction,label:b.textContent,accessible:b.getAttribute('aria-label'),x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,clipped:b.scrollWidth>b.clientWidth+1,flow:cs.flexDirection,bg:cs.backgroundColor,fg:cs.color,icon:before.maskImage!=='none'||before.webkitMaskImage!=='none',arrow:after.maskImage!=='none'||after.webkitMaskImage!=='none',disabled:b.disabled};}));
    assert.deepEqual(buttons.map(b=>b.action),['new','duplicate','rename','delete','use']);
    assert.deepEqual(buttons.map(b=>b.label),['Novo gabarito','Duplicar','Renomear','Excluir','Usar na correção']);
    assert.deepEqual(buttons.map(b=>b.accessible),['Novo gabarito','Duplicar gabarito','Renomear gabarito','Excluir gabarito','Usar na correção']);
    const [add,copy,rename,remove,use]=buttons;
    assert.ok(buttons.every(b=>b.h>=44&&!b.clipped&&b.icon));
    assert.ok([copy,rename,remove].every(b=>b.flow==='column'&&Math.abs(b.y-copy.y)<=1&&Math.abs(b.w-copy.w)<=1));
    assert.ok(copy.x<rename.x&&rename.x<remove.x&&add.bottom<=copy.y&&remove.bottom<=use.y&&Math.abs(add.w-use.w)<=1);
    assert.equal(add.bg,'rgb(22, 106, 166)');assert.equal(remove.fg,'rgb(165, 43, 50)');assert.equal(use.bg,'rgb(229, 239, 248)');assert.equal(use.arrow,true);
    rec.proofs.refinoActions=buttons;
    await controls.screenshot({path:prefix+'-refino-actions.png'});
    await answersGrid.screenshot({path:prefix+'-refino-multi.png'});
   }
   const initialGrid=await grid();
   const selected=initialGrid.filter(b=>b.pressed==='true');
   assert.deepEqual(selected.map(b=>b.choice),['A','B','C']);
   assert.ok(selected.every(b=>b.background==='rgb(23, 50, 77)'&&b.color==='rgb(255, 255, 255)'&&b.border==='rgb(23, 50, 77)'));
   assert.ok(initialGrid.filter(b=>b.pressed==='false').every(b=>b.background==='rgb(255, 255, 255)'));
   const contrast=await p.evaluate(()=>{
    const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
    return (1+.05)/(luminance([23,50,77])+.05);
   });assert.ok(contrast>=4.5);

   await answer(1,'A').focus();await p.keyboard.press('Tab');
   let focusKey='Tab';
   if(await answer(1,'B').evaluate(e=>e!==document.activeElement)){
    // WebKit on macOS uses Option+Tab for full keyboard button traversal.
    // Exercise native traversal, not forced focus on the expected destination.
    await answer(1,'A').focus();await p.keyboard.press('Alt+Tab');focusKey='Alt+Tab';
   }
   const focus=await p.evaluate(()=>({label:document.activeElement.getAttribute('aria-label'),style:getComputedStyle(document.activeElement).outlineStyle,width:getComputedStyle(document.activeElement).outlineWidth}));focus.key=focusKey;
   assert.equal(focus.label,'Questão 1 alternativa B');assert.equal(focus.style,'solid');assert.ok(parseFloat(focus.width)>=2);
   await answer(1,'B').click();assert.equal(await answer(1,'A').getAttribute('aria-pressed'),'false');assert.equal(await answer(1,'B').getAttribute('aria-pressed'),'true');
   await answer(1,'B').click();assert.equal(await p.getByRole('group',{name:'Questão 1',exact:true}).locator('[aria-pressed=true]').count(),0);
   await answer(1,'A').click();assert.deepEqual(await grid(),initialGrid);
   await editor.selectOption(value('B'));assert.deepEqual((await grid()).filter(b=>b.pressed==='true').map(b=>b.choice),['C','C','C']);
   await editor.selectOption(value('Gabarito A'));assert.deepEqual(await grid(),initialGrid);
   const pendingNotice=p.locator('#savedAssessments .e3-key-notice'),discard=btn('Descartar edições pendentes');
   await paste.fill('C C Z');await btn('Aplicar gabarito').click();
   assert.match(await pendingNotice.innerText(),/pendente/);assert.deepEqual(await grid(),initialGrid);
   await editor.selectOption(value('B'));await name.fill('Campo não relacionado');
   assert.match(await pendingNotice.innerText(),/pendente/);assert.equal(await btn('Usar na correção').isDisabled(),true);
   await editor.selectOption(value('Gabarito A'));assert.equal(await paste.inputValue(),'C C Z');
   await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-editor-pending.png',fullPage:true});
   await paste.fill('A B C');assert.equal(await discard.isVisible(),true,'typing a correction is not applying it');await btn('Aplicar gabarito').click();assert.equal(await discard.isHidden(),true);assert.deepEqual(await grid(),initialGrid);
   await paste.fill('C C Z');await btn('Aplicar gabarito').click();await discard.click();
   assert.equal(await discard.isHidden(),true);assert.equal(await paste.inputValue(),'');assert.deepEqual(await grid(),initialGrid);
   rec.fix02={initialGrid,contrast,focus,pendingSurvivesKeySwitch:true,validApplyRecovery:true,explicitDiscardRecovery:true};
   await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-editor.png',fullPage:true});
   // Export the real manifest; add marks to the real preview SVG, then rasterize in browser.
   await p.getByRole('region',{name:'Pré-visualização do cartão'}).scrollIntoViewIfNeeded();
   assert.equal(await p.locator('#preview').isVisible(),true);
   await p.locator('#preview').focus();assert.equal(await p.locator('#preview').evaluate(e=>e===document.activeElement),true);
   await p.screenshot({path:prefix+'-preview.png'});
   const json=p.locator('#downloadJson');await json.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});
   const [download]=await Promise.all([p.waitForEvent('download'),json.click()]);
   const manifestPath=prefix+'-manifest.json';await download.saveAs(manifestPath);
   const exported=JSON.parse(readFileSync(manifestPath,'utf8')),manifest=exported.manifest||exported;
   assert.equal(manifest.questions.length,3);assert.ok(!JSON.stringify(exported).includes('Gabarito A'),'keys leaked into physical export');
   const image=await p.evaluate(({questions})=>new Promise((resolve,reject)=>{
    const svg=document.querySelector('#preview svg').cloneNode(true);
    questions.forEach((q,i)=>{const b=q.bubbles.find(x=>x.choice===['A','B','C'][i]);if(!b)throw Error('missing bubble');
     const mark=document.createElementNS('http://www.w3.org/2000/svg','circle');
     for(const [k,v] of Object.entries({cx:b.x,cy:b.y,r:b.radiusMm*.84,fill:'#101010'}))mark.setAttribute(k,v);
     svg.append(mark);
    });
    const img=new Image();img.onload=()=>{const canvas=document.createElement('canvas');canvas.width=1488;canvas.height=2105;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/png').split(',')[1]);};img.onerror=reject;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
   }),{questions:manifest.questions});
   const marked=Buffer.from(image,'base64');writeFileSync(prefix+'-marked.png',marked);
   // Relevant rejected scoring contract in each browser engine, using the real
   // bridge/core and the exported synthetic model, not a permissive scoring stub.
   rec.fix02.scoring=await p.evaluate(async exported=>{
    const {createLocalKeyBridge}=await import('/after/plataforma/corretor-gabaritos.mjs');
    const {importCardManifest}=await import('/after/corretor/v2/omr/manifest.mjs');
    const {manifest,template}=importCardManifest(exported),keys=createLocalKeyBridge();
    keys.start({manifest,template,metadata:{title:'Sintética',subject:'Teste',kind:'Prova'},values:Object.fromEntries(template.sections.map(s=>[s.sectionId,'10'])),answers:Object.fromEntries(template.questions.map((q,i)=>[q.questionId,['A','B','C'][i]]))});
    keys.select(keys.editorId(),manifest);const before=JSON.stringify(keys.current());let rejected=false;
    try{keys.changeScoring({scoreDecimals:{invalid:true}})}catch{rejected=true}
    const unchanged=JSON.stringify(keys.current())===before,blocked=!keys.canCapture(manifest);
    keys.amount(template.sections[0].sectionId,'10');const unrelatedStillBlocked=!keys.canCapture(manifest);
    keys.changeScoring({scoreDecimals:2});const recovered=keys.canCapture(manifest);keys.dispose();
    return {rejected,unchanged,blocked,unrelatedStillBlocked,recovered};
   },exported);assert.ok(Object.values(rec.fix02.scoring).every(Boolean));

   await click('[data-view="corrigir"]');await click('#camera');
   await p.waitForFunction(()=>window.__e3Media.starts===1&&document.querySelector('video').srcObject===window.__e3Media.stream&&window.__e3Media.stream.getVideoTracks()[0].readyState==='live');
   const requests=rec.requests.length;
   await click('#e3ScanSummary');assert.equal(await p.locator('#e3ScanList button').filter({hasText:/^C ·/}).isDisabled(),true);
   await p.locator('#e3ScanSummary').press('Escape');assert.equal(await p.locator('#e3ScanChoices').evaluate(e=>e.open),false);
   assert.equal(await p.locator('#e3ScanSummary').evaluate(e=>e===document.activeElement),true);
   await p.evaluate(()=>{window.__e3Hold=true;});
   const beforeCancel=await p.evaluate(()=>window.__e3Dispatches);await importPhoto(null,'Enter');assert.equal(await p.evaluate(()=>window.__e3Dispatches),beforeCancel);
   await p.screenshot({path:prefix+'-import.png'});await importPhoto(marked);
   await p.waitForFunction(()=>typeof window.__e3Held==='function');
   const occupied=await p.evaluate(()=>window.__e3Dispatches);await importPhoto(null,'Space');
   assert.equal(await p.evaluate(()=>window.__e3Dispatches),occupied,'cancelled chooser during import must not replace in-flight snapshot');
   assert.equal(await p.evaluate(()=>typeof window.__e3Held==='function'),true);
   // Race injection through the mounted editor's real DOM handlers while its
   // pane is hidden. Do not navigate/restart the stream or fabricate key state.
   await paste.evaluate(e=>{e.value='C C Z';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await p.locator('#savedAssessments button[data-action-icon=key]').evaluate(e=>e.click());
   assert.match(await p.locator('#e3ScanSummary').innerText(),/pendente/);
   assert.equal(await p.evaluate(()=>window.__e3Dispatches),1);
   await click('#e3ScanSummary');
   const choice=p.locator('#e3ScanList button').filter({hasText:/^B ·/});
   if(width<600)await choice.tap();else await choice.click();
   assert.equal(await p.locator('#e3ScanChoices').evaluate(e=>e.open),false);
   await p.evaluate(()=>window.__e3Held());
   await p.waitForFunction(()=>document.querySelector('#e3LastGrade').textContent.includes('Gabarito A'));
   const first=await p.locator('#e3LastGrade').innerText();assert.match(first,/10[,.]00/);
   assert.match(await p.locator('#e3ScanSummary').innerText(),/^B ·/);
   assert.equal(await p.evaluate(()=>window.__e3Media.starts===1&&document.querySelector('video').srcObject===window.__e3Media.stream&&window.__e3Media.stream.getVideoTracks()[0].readyState==='live'),true);
   assert.match(await p.locator('#e3ScanSummary').innerText(),/pendente/);
   await importPhoto(marked,'Space');
   await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('pendente'));
   assert.equal(await p.evaluate(()=>window.__e3Dispatches),1,'pending edit dispatched another optical reading');
   assert.equal(await p.locator('#captureHistory li').count(),1);assert.equal(await p.locator('#e3LastGrade').innerText(),first);
   rec.fix02.pendingImport={dispatches:await p.evaluate(()=>window.__e3Dispatches),history:await p.locator('#captureHistory li').count(),last:first,message:await p.locator('#status').innerText()};
   await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-scan-pending.png',fullPage:true});
   await paste.evaluate(e=>{e.value='A B C';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await p.locator('#savedAssessments button[data-action-icon=key]').evaluate(e=>e.click());
   assert.doesNotMatch(await p.locator('#e3ScanSummary').innerText(),/pendente/);
   assert.doesNotMatch(await p.locator('#status').innerText(),/Edição acadêmica pendente/);
   await click('#e3ScanSummary');
   rec.fix02.expanded=await p.locator('#e3ScanList button').evaluateAll(bs=>bs.map(b=>{
    const s=getComputedStyle(b),rect=b.getBoundingClientRect();
    const luminance=rgb=>{const c=rgb.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);if(!c)throw Error('Expected opaque computed RGB: '+rgb);return c.slice(1).map(Number).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[0.2126,0.7152,0.0722][i],0);};
    const light=luminance(s.backgroundColor),ink=luminance(s.color);
    return {label:b.textContent,pressed:b.getAttribute('aria-pressed'),disabled:b.disabled,background:s.backgroundColor,color:s.color,borders:[s.borderTopColor,s.borderRightColor,s.borderBottomColor,s.borderLeftColor],opacity:s.opacity,backgroundImage:s.backgroundImage,contrast:(Math.max(light,ink)+0.05)/(Math.min(light,ink)+0.05),width:rect.width,height:rect.height};
   }));
   await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-scan-expanded.png',fullPage:true});
   // VIS02: actual expanded A/B/C states, exact computed palette and legibility.
   const expectedStates=[
    {label:/^Gabarito A ·.* · compatível$/,pressed:'false',disabled:false,background:'rgb(255, 255, 255)',color:'rgb(23, 50, 77)',border:'rgb(40, 122, 83)'},
    {label:/^B ·.* · compatível$/,pressed:'true',disabled:false,background:'rgb(229, 239, 248)',color:'rgb(23, 50, 77)',border:'rgb(22, 106, 166)'},
    {label:/^C ·.* · indisponível$/,pressed:'false',disabled:true,background:'rgb(245, 248, 251)',color:'rgb(81, 101, 121)',border:'rgb(187, 199, 210)'}
   ];
   assert.equal(rec.fix02.expanded.length,expectedStates.length,'VIS02 A/B/C count');
   for(const [i,expected] of expectedStates.entries()){
    const actual=rec.fix02.expanded[i],name='VIS02 '+actual.label;
    assert.match(actual.label,expected.label,name);assert.equal(actual.pressed,expected.pressed,name);assert.equal(actual.disabled,expected.disabled,name);
    assert.equal(actual.background,expected.background,name);assert.equal(actual.color,expected.color,name);
    assert.deepEqual(actual.borders,Array(4).fill(expected.border),name);assert.equal(actual.opacity,'1',name);assert.equal(actual.backgroundImage,'none',name);
    assert.ok(actual.contrast>=4.5,name+' text contrast '+actual.contrast);
    assert.ok(actual.height>=44&&actual.width>0,name+' dimensions');
   }
   rec.fix02.vis02Palette=true;
   assert.equal(await p.locator('#e3LastGrade').innerText(),first);assert.match(await p.locator('#e3ScanSummary').innerText(),/^B ·/);
   await p.locator('#e3ScanSummary').press('Escape');
   assert.equal(await p.evaluate(()=>window.__e3Media.starts===1&&window.__e3Media.stream.getVideoTracks()[0].readyState==='live'),true);
   rec.fix02.inFlightSnapshotPreserved=true;rec.fix02.pendingImportBlockedWithoutDispatch=true;rec.fix02.streamPreserved=true;
   await importPhoto(marked,'Enter');
   await p.waitForFunction(()=>document.querySelector('#e3LastGrade').textContent.endsWith(' · B'));
   const second=await p.locator('#e3LastGrade').innerText();assert.match(second,/2[,.]00/);
   assert.equal(rec.requests.length,requests,'card correction caused API request');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'scan overflow');
   await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-scan.png',fullPage:true});
   rec.proofs={...rec.proofs,printedSvgUnchanged:true,manifest:sha(readFileSync(manifestPath)),first,second,streamStarts:1,requestsPerCard:0,partialSaveBlocked:true,focusAndChoice:true};
   rec.proofs.fileChooser={click:true,enter:true,space:true,cancelNoDispatch:true,realWorker:true,cameraPreserved:true};
   await nav();await click('[data-view="criar"]');assert.equal(await p.locator('#preview').isVisible(),true);
   const reloadCatalog=async()=>{
    await p.reload();await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));
    await p.waitForFunction(()=>{const s=document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]');return s&&!s.disabled&&s.options.length===11;});
    await nav();return p.locator('#savedAssessments select[aria-label="Minhas avaliações"]');
   };
   // FIX03: use the real explicit discard interaction before attempting navigation.
   // First decline it and prove that the existing local key set is protected.
   await showAnswers();
   const discardLocal=btn('Descartar gabaritos locais');
   const keyOptions=()=>editor.locator('option').evaluateAll(es=>es.map(e=>({value:e.value,text:e.textContent})));
   const protectedOptions=await keyOptions(),protectedGrid=await grid(),protectedKey=await editor.inputValue();
   assert.equal(protectedOptions.filter(o=>o.value).length,3,'three local keys before explicit discard');
   assert.equal(await discardLocal.isVisible(),true);assert.equal(await discardLocal.isEnabled(),true);
   assert.equal(await btn('Salvar avaliação').isDisabled(),true);
   const beforeDiscard=rec.requests.length,recordCount=records.size;
   const discardPrompt='Descartar todos os gabaritos desta sessão?';
   await confirmAction(discardPrompt,false,()=>discardLocal.click());
   assert.deepEqual(await keyOptions(),protectedOptions,'cancel must preserve all local keys');
   assert.deepEqual(await grid(),protectedGrid,'cancel must preserve marked answers');
   assert.equal(await editor.inputValue(),protectedKey);
   assert.equal(await discardLocal.isVisible(),true);assert.equal(await btn('Salvar avaliação').isDisabled(),true);
   await confirmAction(discardPrompt,true,()=>discardLocal.click());
   assert.equal(await discardLocal.isHidden(),true);
   assert.deepEqual(await keyOptions(),[{value:'',text:'Gabarito único'}]);
   assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);
   assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),0,'discard clears local answers rather than converting to a saved key');
   assert.equal(rec.requests.length,beforeDiscard,'discard must not contact backend');
   assert.equal(records.size,recordCount);
   await p.screenshot({path:prefix+'-explicit-discard.png',fullPage:true});
   const beforeReload=rec.requests.length;
   let cat=await reloadCatalog();const retry=p.locator('#savedAssessments button[data-action-icon="refresh"]');
   assert.equal(await cat.locator('option').count(),11);
   assert.deepEqual(await keyOptions(),[{value:'',text:'Gabarito único'}]);
   assert.equal(await discardLocal.isHidden(),true);
   assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);
   assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),0);
   const reloadRequests=rec.requests.slice(beforeReload).filter(r=>r.method!=='OPTIONS');
   assert.deepEqual(reloadRequests.filter(r=>r.path.startsWith('/assessments/v1/')).map(r=>[r.method,r.path]),[['GET','/assessments/v1/session'],['GET','/assessments/v1/grants'],['GET','/assessments/v1/assessments']]);
   assert.ok(reloadRequests.every(r=>r.method==='GET'),'reload must not write');
   assert.equal(records.size,recordCount);assert.equal(expectedDialog,null);
   rec.proofs.explicitDiscard={cancelPreserved:true,confirmedDiscard:true,localKeysAfterReload:0,catalogItems:10,requests:reloadRequests,writeRequests:0};
   failNextPage=true;await btn('Carregar mais avaliações').click();await retry.waitFor({state:'visible'});
   assert.equal(await cat.locator('option').count(),11);assert.equal(await retry.innerText(),'Tentar novamente');
   failNextPage=false;await retry.click();await p.waitForFunction(()=>document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]').options.length===14);assert.equal(await retry.isHidden(),true);
   await cat.selectOption(v3Record.id);await p.waitForFunction(t=>document.querySelector('#assessmentTitle').value===t&&document.querySelector('#answerKey').readOnly,v3Record.definition.title);
   rec.proofs.restoredV3Grid=await layout(20);assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),20);assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);assert.equal(await btn('Novo gabarito').isDisabled(),true);
   await answer(1,'B').click();assert.equal(await answer(1,'B').getAttribute('aria-pressed'),'true');assert.equal(await answer(1,'A').getAttribute('aria-pressed'),'false');
   await p.screenshot({path:prefix+'-legacy-grid.png',fullPage:true});
   await confirmAction('Há alterações não salvas. Deseja descartá-las e carregar outra avaliação?',true,()=>cat.selectOption(archived.id));
   await p.waitForFunction(t=>document.querySelector('#assessmentTitle').value===t,archived.definition.title);
   await layout(20);assert.equal(await answersGrid.locator('button:not([disabled])').count(),0);assert.equal(await btn('Aplicar gabarito').isDisabled(),true);assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),20);
   rec.proofs.archivedReadOnly=true;
   capability=false;cat=await reloadCatalog();await cat.selectOption(v3Record.id);await p.waitForFunction(t=>document.querySelector('#assessmentTitle').value===t,v3Record.definition.title);
   await layout(20);assert.equal(await answersGrid.locator('button:not([disabled])').count(),0);assert.equal(await btn('Aplicar gabarito').isDisabled(),true);assert.equal(await btn('Salvar avaliação').isDisabled(),true);
   await click('[data-view="corrigir"]');const blocked=await p.evaluate(()=>window.__e3Dispatches);await importPhoto(marked,'Enter');
   await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('autorizada'));assert.equal(await p.evaluate(()=>window.__e3Dispatches),blocked);
   rec.proofs.noLifecycleReadOnlyAndImportBlocked=true;
   capability=true;cat=await reloadCatalog();await btn('Nova avaliação').click();
   await p.locator('#assessmentTitle').fill('Nova sintética 20');await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');
   if(!await p.locator('#identitySettings').evaluate(e=>e.open))await click('#identitySettings summary');await p.locator('#identityMode').selectOption('none');
   for(const [type,count,label] of [['A-D',8,'AD'],['A-E',6,'AE'],['C-E',6,'CE']]){
    await p.locator('#type').selectOption(type);await p.locator('#count').fill(String(count));await p.locator('#sectionLabel').fill(label);await click('#add');
   }
   rec.proofs.new20Layout=await layout(20);
   if(refino)await answersGrid.screenshot({path:prefix+'-refino-single20.png'});
   const choiceNames=async n=>answersGrid.locator('.e3-key-question').nth(n-1).locator('button').allTextContents();
   assert.deepEqual(await choiceNames(1),['A','B','C','D']);assert.deepEqual(await choiceNames(9),['A','B','C','D','E']);assert.deepEqual(await choiceNames(15),['C','E']);
   assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);
   // Exercise an actual change, not selecting the already-default precision.
   await p.locator('#scoreFormatSelect').selectOption('1');await p.locator('#scoreFormatSelect').selectOption('2');
   for(const [i,value] of ['4','3','3'].entries())await p.locator('#savedAssessments .library-scoring input').nth(i).fill(value);
   const key=Array.from({length:20},(_,i)=>String(i+1)+' '+(i<14?'A':'C')).join('\n');
   await p.locator('#savedAssessments .library-answers textarea').fill(key);await btn('Aplicar gabarito').click();
   assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),20);
   await answer(1,'B').click();assert.equal(await answer(1,'B').getAttribute('aria-pressed'),'true');await answer(1,'B').click();assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),19);await answer(1,'A').click();
   await p.screenshot({path:prefix+'-new20.png',fullPage:true});
   // IMP08: original authenticated FIX03 artifact showed a blank date and no PUT.
   // Preserve the client-side rejection as a negative control, then supply the required input.
   const dateInput=p.locator('#assessmentDate'),syntheticDate='2026-11-20';
   assert.equal(await dateInput.inputValue(),'');
   const beforeInvalid=rec.requests.length;
   await btn('Salvar avaliação').click();
   await p.getByText('A data é obrigatória antes de emitir.',{exact:true}).waitFor({state:'visible'});
   assert.equal(rec.requests.length,beforeInvalid,'missing date must reject before any backend request');
   assert.equal(await p.locator('#answerKey').evaluate(e=>e.readOnly),false);
   await p.screenshot({path:prefix+'-missing-date-rejected.png',fullPage:true});
   await dateInput.fill(syntheticDate);assert.equal(await dateInput.inputValue(),syntheticDate);
   assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),20);
   assert.equal(await btn('Salvar avaliação').isEnabled(),true);
   const beforeSave=rec.requests.length;await btn('Salvar avaliação').click();
   await p.waitForFunction(()=>document.querySelector('#answerKey').readOnly&&document.querySelector('#assessmentTitle').value==='Nova sintética 20');
   const saved=[...records.values()].find(r=>r.definition.title==='Nova sintética 20');assert.ok(saved);assert.equal(saved.definition.answers.length,20);assert.equal(saved.definition.display.scoreDecimals,2);assert.equal(saved.totalUnits,'100000');assert.equal(saved.definition.answers[0].correct,'A');
   assert.equal(saved.definition.date,syntheticDate);assert.equal(saved.revision,1);assert.equal(saved.status,'issued');
   assert.deepEqual(saved.definition.blocks.map(b=>b.valueUnits),['40000','30000','30000']);
   assert.deepEqual(saved.definition.answers.map(a=>a.correct),Array.from({length:20},(_,i)=>i<14?'A':'C'));
   const saveTrace=rec.requests.slice(beforeSave).filter(r=>r.method!=='OPTIONS');
   assert.equal(saveTrace.filter(r=>r.method==='PUT').length,1);
   assert.deepEqual(saveTrace.map(r=>[r.method,r.path]),[['PUT','/assessments/v1/assessments/'+saved.id],['GET','/assessments/v1/assessments/'+saved.id+'/revisions/1'],['POST','/assessments/v1/selections'],['GET','/assessments/v1/selections/'+syntheticSelectionId]]);
   assert.equal(selectionRecords.get(syntheticSelectionId),saved);
   assert.equal(issuedWrites.size,1);
   const write=[...issuedWrites.values()][0];assert.equal(write.id,saved.id);assert.equal(write.body.expectedRevision,0);
   assert.deepEqual(receipts.get(write.body.requestId),{ok:true,id:saved.id,revision:1,manifestHash:saved.manifestHash});
   await p.screenshot({path:prefix+'-saved20.png',fullPage:true});
   await btn('Nova avaliação').click();
   // Fresh authenticated catalog, not just local insertion by rememberRecordMetadata.
   const beforeReopen=rec.requests.length;cat=await reloadCatalog();
   await btn('Carregar mais avaliações').click();
   await p.waitForFunction(()=>document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]').options.length===15);
   assert.equal(await cat.locator('option').count(),15);
   assert.equal(await cat.locator('option').filter({hasText:'Nova sintética 20'}).count(),1);
   assert.equal(await btn('Carregar mais avaliações').isHidden(),true);
   await cat.selectOption(saved.id);
   await p.waitForFunction(()=>document.querySelector('#answerKey').readOnly&&document.querySelector('#assessmentTitle').value==='Nova sintética 20');
   await layout(20);assert.equal(await answersGrid.locator('[aria-pressed=true]').count(),20);assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);
   assert.equal(await dateInput.inputValue(),syntheticDate);
   assert.equal(await p.locator('#scoreFormatSelect').inputValue(),'2');
   assert.deepEqual(await answersGrid.locator('[aria-pressed=true]').allTextContents(),Array.from({length:20},(_,i)=>i<14?'A':'C'));
   const reopenTrace=rec.requests.slice(beforeReopen).filter(r=>r.method!=='OPTIONS');
   assert.equal(reopenTrace.filter(r=>r.method==='GET'&&r.path==='/assessments/v1/assessments').length,2);
   assert.equal(reopenTrace.filter(r=>r.method==='GET'&&r.path==='/assessments/v1/assessments/'+saved.id).length,1);
   assert.equal(reopenTrace.filter(r=>r.method==='PUT').length,0);
   assert.equal(selectionRecords.get(syntheticSelectionId),saved);
   rec.proofs.newV3SaveReopen={revision:saved.revision,schema:saved.definition.schemaVersion,answers:20,totalUnits:saved.totalUnits,scoreDecimals:2,date:syntheticDate,missingDateBlocked:true,receiptVerified:true,immutableRevisionReadback:true,catalogItems:14,saveTrace,reopenTrace};
   await p.screenshot({path:prefix+'-reopened20.png',fullPage:true});
   await btn('Nova avaliação').click();await p.locator('#assessmentTitle').fill('Máximo sintético');await p.locator('#assessmentSubject').fill('Matemática');
   if(!await p.locator('#identitySettings').evaluate(e=>e.open))await click('#identitySettings summary');await p.locator('#identityMode').selectOption('none');
   for(const [type,count,label] of [['A-D',40,'AD'],['A-E',40,'AE'],['C-E',40,'CE'],['CDU',30,'CDU']]){
    await p.locator('#type').selectOption(type);await p.locator('#count').fill(String(count));await p.locator('#sectionLabel').fill(label);await click('#add');
   }
   rec.proofs.max150Layout=await layout(150);
   if(refino)assert.equal(rec.proofs.max150Layout.linearRows,150);
   assert.deepEqual(await choiceNames(1),['A','B','C','D']);assert.deepEqual(await choiceNames(41),['A','B','C','D','E']);assert.deepEqual(await choiceNames(81),['C','E']);assert.deepEqual(await choiceNames(121),['C','D','U']);
   assert.equal(await answersGrid.locator('[data-e3-answer]').count(),0);await answer(150,'U').click();assert.equal(await answer(150,'U').getAttribute('aria-pressed'),'true');
   await p.screenshot({path:prefix+'-grid150.png',fullPage:true});
   rec.proofs.catalogRecovery=true;
   assert.deepEqual(rec.errors,[]);
  }catch(e){writeFileSync(prefix+'-failure.json',JSON.stringify({error:String(e.stack||e)},null,2));report.failures.push({engine:rec.engine,width,height,error:String(e.stack||e)});const p=c.pages()[0];if(p){try{await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-failure.png',fullPage:true,timeout:4000});rec.failureDom=await p.evaluate(()=>({library:document.querySelector('#savedAssessments')?.innerText,selects:[...document.querySelectorAll('#savedAssessments select')].map(x=>({label:x.getAttribute('aria-label'),value:x.value,options:[...x.options].map(o=>o.textContent)})),status:document.querySelector('#status')?.textContent,build:document.querySelector('#buildStatus')?.textContent}));}catch(diag){rec.errors.push('diagnostics: '+diag.message)}}}
  finally{await c.close();}
 }}finally{await browser.close();}
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));
assert.equal(report.cases.length,6);assert.equal(report.blockedExternalRequests,0);assert.deepEqual(report.failures,[]);
assert.ok(report.cases.every(c=>c.proofs.bibProgressive?.selectionVerified&&c.proofs.bibProgressive.total===13&&c.proofs.requestsPerCard===0&&c.proofs.fileChooser?.realWorker&&c.proofs.new20Layout?.rows===20&&c.proofs.max150Layout?.rows===150&&c.proofs.newV3SaveReopen?.answers===20&&c.proofs.newV3SaveReopen?.missingDateBlocked&&c.proofs.newV3SaveReopen?.receiptVerified&&c.proofs.newV3SaveReopen?.immutableRevisionReadback&&c.proofs.newV3SaveReopen?.catalogItems===14&&c.proofs.archivedReadOnly&&c.proofs.noLifecycleReadOnlyAndImportBlocked&&c.proofs.catalogRecovery&&c.proofs.explicitDiscard?.cancelPreserved&&c.proofs.explicitDiscard?.confirmedDiscard&&c.proofs.explicitDiscard?.localKeysAfterReload===0&&c.proofs.explicitDiscard?.catalogItems===10&&c.proofs.explicitDiscard?.writeRequests===0));
if(refino)assert.ok(report.cases.every(c=>c.proofs.refinoMultiLayout?.linearRows===3&&c.proofs.refinoActions?.length===5&&c.proofs.new20Layout?.linearRows===20&&c.proofs.max150Layout?.linearRows===150));
console.log(refino?'COR-UI-REFINO-01 linear grid and model C PASS':'COR-LIMPEZA-01 real editor / chooser / capture integration PASS',head);
