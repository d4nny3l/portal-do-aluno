// COR-EDITOR-E2-01 — the existing Corretor, exact versioned assets and synthetic authorization.
import {chromium,webkit} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync,statSync,realpathSync} from 'node:fs';
import {resolve,extname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {E3_BASE,verifyE3Scope} from './verify-correction-local-scope.mjs';
verifyE3Scope();
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const out='tmp/cor-e3-evidence';mkdirSync(out,{recursive:true});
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

const origin='https://salta-e3.test';
const report={head,base:E3_BASE,synthetic:true,productionRequests:0,blockedExternalRequests:0,cases:[],failures:[]};
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{for(const [width,height] of [[320,568],[390,844],[1440,900]]){
  const rec={engine:engine.name(),width,height,requests:[],proofs:{},errors:[]};report.cases.push(rec);
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',hasTouch:width<600,serviceWorkers:'block',acceptDownloads:true});
  const prefix=out+'/'+engine.name()+'-'+width;
  try{
   await c.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.protocol==='blob:'&&u.origin===origin)return route.continue();
    if(u.origin===origin)return route.fulfill(staticResponse(u,req.method()));
    if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){
     rec.requests.push({method:req.method(),path:u.pathname});
     const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'content-type'};
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
     if(req.method()!=='GET'){rec.errors.push('unexpected write '+u.pathname);return route.abort();}
     const data=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-e3-only'}:u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-e3-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:u.pathname==='/assessments/v1/grants'?{grants:[{institutionId:'synthetic-e3-school',classId:'synthetic-e3-class',periodId:'synthetic-e3-period'}]}:{assessments:[],nextCursor:null};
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
   let acceptNextDialog=false;
   p.on('dialog',d=>acceptNextDialog?(acceptNextDialog=false,d.accept()):d.dismiss());
   await p.goto(origin+'/after/plataforma/corretor-v2.html');
   await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));
   await p.locator('#savedAssessments').waitFor();
   await p.waitForFunction(()=>Array.from(document.querySelectorAll('#savedAssessments button')).some(b=>b.textContent==='Salvar avaliação'&&!b.disabled));
   const click=sel=>p.locator(sel).click(),btn=name=>p.getByRole('button',{name,exact:true}),label=name=>p.getByLabel(name,{exact:true});
   await p.locator('#assessmentTitle').fill('Avaliação sintética E3');
   await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');
   await click('#identitySettings summary');await p.locator('#identityMode').selectOption('none');
   await p.locator('#count').fill('3');await p.locator('#sectionLabel').fill('Bloco sintético');await click('#add');
   await p.locator('#preview svg').waitFor({state:'attached'});
   const before=await p.locator('#preview').innerHTML();
   rec.proofs.legacySaveEnabledBeforeLocal=await btn('Salvar avaliação').isEnabled();assert.equal(rec.proofs.legacySaveEnabledBeforeLocal,true);
   await click('#savedAssessments details.library-answers summary');
   for(const [n,a] of [[1,'A'],[2,'B'],[3,'C']])await p.locator('select[aria-label="Gabarito da questão '+n+'"]').selectOption(a);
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
   acceptNextDialog=true;await btn('Excluir gabarito').click();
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
   const initialGrid=await grid();
   const selected=initialGrid.filter(b=>b.pressed==='true');
   assert.deepEqual(selected.map(b=>b.choice),['A','B','C']);
   assert.ok(selected.every(b=>b.background==='rgb(23, 50, 77)'&&b.color==='rgb(255, 255, 255)'&&b.border==='rgb(23, 50, 77)'));
   assert.ok(initialGrid.filter(b=>b.pressed==='false').every(b=>b.background==='rgb(255, 255, 255)'));
   const contrast=await p.evaluate(()=>{
    const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
    return (1+.05)/(luminance([23,50,77])+.05);
   });assert.ok(contrast>=4.5);
   const answer=(n,a)=>p.getByRole('button',{name:'Questão '+n+' alternativa '+a,exact:true});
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
   await click('[data-view="cartoes"]');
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
   await p.locator('#file').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:marked});
   await p.waitForFunction(()=>typeof window.__e3Held==='function');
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
   await p.locator('#file').setInputFiles({name:'synthetic-blocked.png',mimeType:'image/png',buffer:marked});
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
   await p.locator('#file').setInputFiles({name:'synthetic-next.png',mimeType:'image/png',buffer:marked});
   await p.waitForFunction(()=>document.querySelector('#e3LastGrade').textContent.endsWith(' · B'));
   const second=await p.locator('#e3LastGrade').innerText();assert.match(second,/2[,.]00/);
   assert.equal(rec.requests.length,requests,'card correction caused API request');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'scan overflow');
   await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-scan.png',fullPage:true});
   rec.proofs={...rec.proofs,printedSvgUnchanged:true,manifest:sha(readFileSync(manifestPath)),first,second,streamStarts:1,requestsPerCard:0,partialSaveBlocked:true,focusAndChoice:true};
   assert.deepEqual(rec.errors,[]);
  }catch(e){writeFileSync(prefix+'-failure.json',JSON.stringify({error:String(e.stack||e)},null,2));report.failures.push({engine:rec.engine,width,height,error:String(e.stack||e)});const p=c.pages()[0];if(p){try{await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:prefix+'-failure.png',fullPage:true,timeout:4000});rec.failureDom=await p.evaluate(()=>({library:document.querySelector('#savedAssessments')?.innerText,selects:[...document.querySelectorAll('#savedAssessments select')].map(x=>({label:x.getAttribute('aria-label'),value:x.value,options:[...x.options].map(o=>o.textContent)})),status:document.querySelector('#status')?.textContent,build:document.querySelector('#buildStatus')?.textContent}));}catch(diag){rec.errors.push('diagnostics: '+diag.message)}}}
  finally{await c.close();}
 }}finally{await browser.close();}
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));
assert.equal(report.cases.length,6);assert.equal(report.blockedExternalRequests,0);assert.deepEqual(report.failures,[]);
console.log('COR-E3-02 real editor / capture integration PASS',head);
