// COR-EDITOR-E2-01 — the existing Corretor, exact versioned assets and synthetic authorization.
import {chromium,webkit} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync,statSync,realpathSync} from 'node:fs';
import {resolve,extname,relative,sep} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {CASES,modelFor} from '../corretor/v2/scan-safe/validation/optical-corpus.mjs';
import {E2_BASE,verifyE2Scope} from './verify-correction-local-scope.mjs';
verifyE2Scope();
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const out='tmp/cor-editor-e2-evidence';mkdirSync(out,{recursive:true});
const roots={before:resolve(process.env.E2_BASE_DIR),after:process.cwd()},mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8'),sha=x=>createHash('sha256').update(x).digest('hex');
const tracked=ref=>new Set(execFileSync('git',['ls-tree','-r','--name-only','-z',ref],{encoding:'utf8'}).split('\0').filter(Boolean));
const allowed={before:tracked(E2_BASE),after:tracked('HEAD')};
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

const origin='https://salta-e2.test';
const report={head,base:E2_BASE,synthetic:true,productionRequests:0,blockedExternalRequests:0,cases:[],comparisons:[],failures:[],limitations:['Browser layout only, no physical-camera certification. Actual photo import uses the existing optical corpus; native/canvas presentation states are test-only and not readings.','Empty authorized grants fixture, no BIB-172 capability. Full private lifecycle, PDF and official camera harness run in existing CI. Historical R01–R22 are not modified or reclassified.','Accessibility reports axe violations and incomplete checks; physical device/keyboard and print homologation remain separate.']};
const sizes=[[320,568],[390,844],[768,1024],[1280,800],[1440,900],[1920,1080]].flatMap(([w,h])=>[[w,h],[h,w]]);
const model=modelFor(CASES.find(c=>c.id==='moderate-A'));
const props=['display','position','boxSizing','width','height','minWidth','minHeight','maxWidth','maxHeight','aspectRatio','objectFit','objectPosition','transform','left','right','top','bottom','padding','borderWidth','borderRadius','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','color','backgroundColor','backgroundImage','boxShadow','zIndex','pointerEvents','visibility','overflow','opacity','stroke','fill'];
// Keep every original raw bounding rectangle and computed style. ClientRects
// distinguish nonexistent CSS boxes from real boxes whose area happens to be zero.
const geometry=async p=>p.evaluate(properties=>{const stage=document.querySelector('#cameraStage'),sr=stage.getBoundingClientRect();const els=[stage,...stage.querySelectorAll('*')];const relativeRect=r=>[r.x-sr.x,r.y-sr.y,r.width,r.height].map(x=>Math.round(x*1000)/1000);return els.map(e=>{const cs=getComputedStyle(e),r=e.getBoundingClientRect(),clientRects=Array.from(e.getClientRects(),relativeRect);return {id:e.id||e.tagName,hidden:e.hidden??null,rect:relativeRect(r),rawRect:[r.x,r.y,r.width,r.height],clientRects,styles:Object.fromEntries(properties.map(k=>[k,cs[k]]))}})},props);
const comparableGeometry=rows=>rows.map(({rawRect,rect,clientRects,...state})=>({...state,clientRects,rect:clientRects.length?rect:[null,null,rect[2],rect[3]]}));

const fixturePresentation=async(p,state)=>{await p.evaluate(s=>{const stage=document.querySelector('#cameraStage'),v=document.querySelector('#video'),c=document.querySelector('#cameraPreview'),grade=document.querySelector('#cameraGrade');stage.hidden=false;stage.classList.toggle('canvas-preview',s==='canvas');c.hidden=s!=='canvas';c.width=1000;c.height=1500;const ctx=c.getContext('2d');ctx.fillStyle='#253343';ctx.fillRect(0,0,1000,1500);ctx.fillStyle='white';ctx.fillRect(120,100,760,1075);grade.hidden=false;document.querySelector('#cameraGradeValue').textContent='1,00';document.querySelector('#cameraStableStatus').hidden=false;},state);return geometry(p)};
const fileHash=f=>sha(readFileSync(f));

const canvasBacking=(p,selector)=>p.locator(selector).evaluate(async c=>{
 const ctx=c.getContext('2d');if(!ctx||!c.width||!c.height)throw Error('missing canvas backing store '+c.id);
 const data=ctx.getImageData(0,0,c.width,c.height).data;
 if(data.length!==c.width*c.height*4)throw Error('invalid canvas RGBA length');
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
 return {id:c.id,width:c.width,height:c.height,bytes:data.length,rgbaHash:Array.from(digest,x=>x.toString(16).padStart(2,'0')).join(''),hidden:c.hidden,display:getComputedStyle(c).display};
});

const photoPresentation=p=>p.evaluate(()=>{
 const e=document.querySelector('#photoGrade');if(!e)throw Error('missing photo grade');
 const s=getComputedStyle(e),r=e.getBoundingClientRect();
 const range=document.createRange();range.selectNodeContents(e);
 const textRects=[...range.getClientRects()];const visible=!e.hidden&&s.display!=='none'&&s.visibility==='visible'&&Number(s.opacity)>0&&r.width>0&&r.height>0;
 const clipped=textRects.some(t=>t.left<r.left||t.right>r.right||t.top<r.top||t.bottom>r.bottom);
 return {text:e.textContent,visible,clipped,textBoxes:textRects.length,scoreData:{...document.querySelector('#scanScore').dataset},status:document.querySelector('#status').textContent};
});

const getDownload=async(p,id,file)=>{const [dl]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.locator(id).click()]);assert.equal(await dl.failure(),null);await dl.saveAs(file);return fileHash(file)};

const settle=p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
const modelState=p=>p.evaluate(()=>({preview:document.getElementById('preview').innerHTML,fields:[...document.querySelectorAll('#criar input,#criar select,#criar textarea')].map(e=>[e.id||e.getAttribute('data-header')||e.getAttribute('data-visible')||e.getAttribute('aria-label'),e.type==='checkbox'?e.checked:e.value,e.disabled,e.readOnly]),status:document.getElementById('buildStatus').textContent,model:document.getElementById('scanModelStatus').textContent,buttons:['generate','printCard','download','downloadJson','downloadPng','downloadJpg','printBatch'].map(id=>[id,document.getElementById(id).disabled])}));
const axes=p=>p.evaluate(()=>{const r=id=>{const e=document.getElementById(id),b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};return {editor:r('criar'),preview:r('cartoes'),scrollWidth:document.documentElement.scrollWidth,width:innerWidth};});
const targets=state=>(state?.axe?.violations||[]).flatMap(v=>v.nodes.map(n=>v.id+' '+JSON.stringify(n.target)));
const phaseFor=([w,h])=>((w===390&&h===844)||(w===1440&&h===900))?'preflight':'matrix';
const names=['editor','preview','correction'];
try{for(const phase of ['preflight','matrix']){
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{for(const [width,height] of sizes.filter(x=>phaseFor(x)===phase))for(const variant of ['before','after']){
   const rec={engine:engine.name(),width,height,variant,phase,states:{},proofs:{},errors:[],requests:[]};report.cases.push(rec);const prefix=engine.name()+'-'+width+'x'+height+'-'+variant;
   const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true,hasTouch:width<=760});
   const inFlight=new Set();const handleRoute=async route=>{try{const req=route.request(),u=new URL(req.url());// Blob URLs resolve inside the browser, never through HTTP or a local file.
 if(u.protocol==='blob:'&&u.origin===origin)return await route.continue();if(u.protocol==='https:'&&u.origin===origin)return await route.fulfill(staticResponse(u,req.method()));if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){rec.requests.push({method:req.method(),path:u.pathname});const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'content-type'};if(req.method()==='OPTIONS')return await route.fulfill({status:204,headers});if(req.method()!=='GET'){rec.errors.push('unexpected write '+u.pathname);return await route.abort();}const data=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-e2-only'}:u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-e2-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{grants:[]};return await route.fulfill({json:data,headers});}report.blockedExternalRequests++;rec.errors.push('external request '+u.origin);return await route.abort();}catch(e){rec.errors.push('interception failure: '+String(e.stack||e));try{await route.abort();}catch(abortError){rec.errors.push('interception abort failure: '+String(abortError));}}};await c.route('**/*',route=>{const task=handleRoute(route);inFlight.add(task);void task.finally(()=>inFlight.delete(task));return task;});

   const p=await c.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>rec.errors.push(e.message));
   const click=sel=>p.locator(sel).first().click();const vis=sel=>p.locator(sel).first().waitFor({state:'visible'});const tab=async id=>{await click('[data-view="'+id+'"]');await vis('#'+id+'.active');};
   const shot=async name=>{await settle(p);const metrics=await axes(p);await p.addScriptTag({content:axe});const audit=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target}))})),incomplete:r.incomplete.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}});rec.states[name]={metrics,axe:audit};if(variant==='after')assert.ok(metrics.scrollWidth<=metrics.width+1,name+' global overflow '+metrics.scrollWidth+'/'+metrics.width);await p.screenshot({path:out+'/'+prefix+'-'+name+'.png',fullPage:true,animations:'disabled'});};
   try{
    await p.goto(origin+'/'+variant+'/plataforma/corretor-v2.html');await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));await vis('#savedAssessments');await vis('#assessmentTitle');await settle(p);
    assert.equal(await p.locator('#savedAssessments').count(),1);assert.equal(await p.locator('#preview').count(),1);assert.equal(await p.locator('#answerKey').count(),1);
    assert.equal(await p.locator('link[href*="salta-visual/corretor.css"]').getAttribute('href'),'./salta-visual/corretor.css?v='+(variant==='before'?'20261130corvis02':'20261130e201'));
    if(variant==='after'){
     assert.deepEqual(await p.locator('.module-nav .tab').evaluateAll(xs=>xs.map(e=>[e.dataset.view,e.textContent])),[['criar','Criar avaliação'],['corrigir','Corrigir cartões']]);
     assert.equal(await p.locator('#criar').evaluate(e=>e.parentElement===document.getElementById('cartoes').parentElement),true);
     assert.equal(await p.locator('#e2Academic').evaluate(e=>e.open),true);assert.equal(await p.locator('#e2CardSettings').evaluate(e=>e.open),true);
    }
    await p.locator('#assessmentTitle').fill('Avaliação sintética E2');await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');await p.locator('#assessmentDate').fill('2026-11-30');await p.locator('#count').fill('5');await p.locator('#sectionLabel').fill('Bloco sintético');await click('#add');await vis('#sectionManager .section-item');await click('#identitySettings summary');await vis('#identityMode');await click('#headerSettings summary');await vis('#headerPreview svg');
    await shot('editor');
    if(variant==='after'){
     await vis('#preview svg');const a=await axes(p);if(width>=1100){assert.ok(a.editor[2]>0&&a.preview[2]>0&&a.editor[0]+a.editor[2]<=a.preview[0],'desktop side by side');}else assert.ok(a.preview[1]>=a.editor[1]+a.editor[3],'stacked mobile/tablet');
     const before=await modelState(p),requests=rec.requests.length;
     await click('#e2Academic>summary');assert.equal(await p.locator('#e2Academic').evaluate(e=>e.open),false);await click('#e2Academic>summary');
     await click('#e2CardSettings>summary');assert.equal(await p.locator('#e2CardSettings').evaluate(e=>e.open),false);await click('#e2CardSettings>summary');assert.deepEqual(await modelState(p),before,'expansion changed editor/model');
     await tab('cartoes');assert.equal(await p.locator('[data-view="criar"]').getAttribute('aria-current'),'page');assert.equal(await p.locator('[data-view="cartoes"]').getAttribute('aria-pressed'),'true');if(width<1100)await p.locator('#criar').waitFor({state:'hidden'});else await vis('#criar');
     await tab('criar');assert.equal(await p.locator('[data-view="cartoes"]').getAttribute('aria-pressed'),'false');await vis('#assessmentTitle');assert.deepEqual(await modelState(p),before,'preview navigation changed editor/model');
     await tab('corrigir');assert.equal(await p.locator('#e2LibraryAccess').isVisible(),true);await click('#e2LibraryAccess');await vis('#savedAssessments');assert.equal(await p.evaluate(()=>document.activeElement.id),'savedAssessments');assert.deepEqual(await modelState(p),before,'library access changed editor/model');assert.equal(rec.requests.length,requests,'presentation triggered network');rec.proofs.navigation=true;
    }
    await click('#generate');await vis('#cartoes.active');await vis('#preview svg');rec.proofs.svgDom=sha(await p.locator('#preview').innerHTML());await shot('preview');
    if(variant==='after'){
     // Inventory every rendered scroll container in the new editor and preview, including legacy lists.
     const scrollInventory=()=>p.evaluate(()=>[...document.querySelectorAll('#criar,#cartoes,#criar *,#cartoes *')].filter(e=>{const s=getComputedStyle(e);return e.getClientRects().length&&((/auto|scroll/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+1)||(/auto|scroll/.test(s.overflowX)&&e.scrollWidth>e.clientWidth+1));}).map(e=>({id:e.id||e.className?.baseVal||String(e.className||e.tagName),tabIndex:e.tabIndex,focusableDescendants:[...e.querySelectorAll('button,input,select,textarea,a[href],summary,[tabindex]')].filter(n=>n.tabIndex>=0&&!n.disabled&&n.getClientRects().length).length})));
     const preview=p.locator('#preview');assert.equal(await preview.getAttribute('tabindex'),'0');assert.equal(await preview.getAttribute('role'),'region');assert.equal(await preview.getAttribute('aria-labelledby'),'previewTitle');
     const initial=await modelState(p);const requests=rec.requests.length;const keyboard={expanded:await scrollInventory(),completed:false};rec.proofs.keyboard=keyboard;
     // The existing generate/preview action focuses the heading. Tab must enter the same host.
     assert.equal(await p.evaluate(()=>document.activeElement.id),'previewTitle');await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'preview');
     const focus=await preview.evaluate(e=>({visible:e.matches(':focus-visible'),style:getComputedStyle(e).outlineStyle,color:getComputedStyle(e).outlineColor,width:getComputedStyle(e).outlineWidth}));assert.deepEqual(focus,{visible:true,style:'solid',color:'rgb(22, 106, 166)',width:'3px'});keyboard.focus=focus;
     await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id==='preview'||document.activeElement.closest('#preview')!==null),false,'Tab left preview');await p.keyboard.press('Shift+Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'preview','Shift+Tab returned to preview');
     await p.keyboard.press('Shift+Tab');assert.equal(await p.evaluate(()=>document.activeElement.id==='preview'||document.activeElement.closest('#preview')!==null),false,'Shift+Tab left preview');
     // Return by the existing primary navigation, then test genuine keyboard scrolling in the integrated layout.
     const create=p.locator('[data-view="criar"]');await create.focus();await p.keyboard.press('Enter');await vis('#criar.active');assert.equal(await create.getAttribute('aria-current'),'page');assert.equal(await p.locator('[data-view="cartoes"]').getAttribute('aria-pressed'),'false');await vis('#preview');keyboard.integrated=await scrollInventory();
     await preview.focus();const metrics=await preview.evaluate(e=>{e.scrollTop=0;return {height:e.clientHeight,content:e.scrollHeight,top:e.scrollTop}});keyboard.scrollBefore=metrics;
     if(width===1440&&height===900)assert.ok(metrics.content>metrics.height+1,'desktop preview must be scrollable');
     if(metrics.content>metrics.height+1){
      // Native scrolling can animate even under reducedMotion. Sample the host and its
      // ancestors to a stable position before sending another key. No timeout extension.
      // Home is an observed diagnostic, not the portable contract for an overflow region.
      const nativeKey=async key=>{
       const start=await p.evaluate(()=>{
        const host=document.getElementById('preview'),chain=[];
        for(let e=host;e;e=e.parentElement)chain.push(e);
        if(!chain.includes(document.scrollingElement))chain.push(document.scrollingElement);
        const read=()=>({focus:document.activeElement?.id||document.activeElement?.tagName,positions:chain.map(e=>({id:e.id||e.tagName,top:e.scrollTop,left:e.scrollLeft,height:e.clientHeight,content:e.scrollHeight,overflow:getComputedStyle(e).overflowY})),windowY:window.scrollY});
        const before=read();window.__saltaE2ScrollTrace={read,before,last:JSON.stringify(before),stable:0,samples:0,changes:[]};return before;
       });
       const trace={key,before:start};keyboard.nativeKeys.push(trace);
       try{
        await p.keyboard.press(key);
        const handle=await p.waitForFunction(()=>{
         const t=window.__saltaE2ScrollTrace,now=t.read(),serial=JSON.stringify(now);t.samples++;
         if(serial===t.last)t.stable++;else{t.stable=0;t.last=serial;t.changes.push({frame:t.samples,state:now});}
         return t.stable>=12?{after:now,changes:t.changes,samples:t.samples,stableFrames:t.stable}:false;
        });
        try{Object.assign(trace,await handle.jsonValue());}finally{await handle.dispose();}
        assert.equal(trace.before.focus,'preview',key+' initial focus');assert.equal(trace.after.focus,'preview',key+' final focus');
        assert.ok(trace.changes.every(x=>x.state.focus==='preview'),key+' lost focus');
        return trace;
       }finally{await p.evaluate(()=>{delete window.__saltaE2ScrollTrace;});}
      };
      keyboard.nativeKeys=[];
      const down=await nativeKey('PageDown');keyboard.scrollAfter=down.after.positions[0].top;
      assert.ok(keyboard.scrollAfter>0,'PageDown must advance the actual preview');
      const home=await nativeKey('Home');keyboard.home={hostBefore:home.before.positions[0].top,hostAfter:home.after.positions[0].top,windowBefore:home.before.windowY,windowAfter:home.after.windowY,hostReturnedToTop:home.after.positions[0].top===0,ancestorMoved:home.before.positions.slice(1).some((x,i)=>x.top!==home.after.positions[i+1].top)};
      console.log('E2 native Home',engine.name(),width,height,JSON.stringify(keyboard.home));
      // Regardless of Home semantics, demonstrate the inverse with a fresh, positive
      // native position and PageUp. A programmatic reset is never used for the return.
      let positive=home.after.positions[0].top;
      if(positive===0){const again=await nativeKey('PageDown');positive=again.after.positions[0].top;}
      assert.ok(positive>0,'positive starting position for PageUp');
      keyboard.pageUpStart=positive;
      const maxSteps=Math.ceil((metrics.content-metrics.height)/Math.max(1,metrics.height))+2;
      for(let step=0;positive>0&&step<maxSteps;step++){
       const up=await nativeKey('PageUp'),returned=up.after.positions[0].top;
       assert.ok(returned<positive,'PageUp must reverse actual host scroll');positive=returned;
      }
      keyboard.scrollReturn=positive;assert.equal(positive,0,'native PageUp must return the preview to top');
      console.log('E2 bidirectional keyboard',engine.name(),width,height,JSON.stringify({down:keyboard.scrollAfter,upStart:keyboard.pageUpStart,return:keyboard.scrollReturn}));
     }
     assert.deepEqual(await modelState(p),initial,'keyboard navigation altered model');assert.equal(rec.requests.length,requests,'keyboard navigation triggered network');
     const expand=p.locator('[data-view="cartoes"]');await expand.focus();await p.keyboard.press('Enter');await vis('#cartoes.active');assert.equal(await p.evaluate(()=>document.activeElement.id),'previewTitle');assert.equal(await expand.getAttribute('aria-pressed'),'true');assert.deepEqual(await modelState(p),initial,'preview return changed model');keyboard.completed=true;
    }
    await p.locator('#cartoes details.export-options summary').nth(0).click();await p.locator('#cartoes details.export-options summary').nth(1).click();
    if(width===1440&&height===900){
     for(const [ext,id] of Object.entries({svg:'#download',json:'#downloadJson',png:'#downloadPng',jpg:'#downloadJpg',pdf:'#printCard'})){
      const file=out+'/'+prefix+'-export.'+ext;rec.proofs[ext]=await getDownload(p,id,file);if(ext==='pdf'){execFileSync('pdftoppm',['-r','100','-png','-singlefile',file,out+'/'+prefix+'-export-pdf']);rec.proofs.pdfRaster=fileHash(out+'/'+prefix+'-export-pdf.png');delete rec.proofs.pdf;}
     }
     // Print while editor and preview share the current screen, not only expanded preview.
     await tab('criar');await p.emulateMedia({media:'print'});try{
      rec.proofs.print=await p.locator('#preview svg').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {w:r.width,h:r.height,viewBox:e.getAttribute('viewBox'),font:s.fontFamily,color:s.color,display:s.display}});
      assert.ok(rec.proofs.print.w>0&&rec.proofs.print.h>0);assert.equal(await p.locator('#criar').isVisible(),false);assert.equal(await p.locator('#cartoes').isVisible(),true);
      if(engine===chromium){await p.pdf({path:out+'/'+prefix+'-print.pdf',printBackground:true,preferCSSPageSize:true});execFileSync('pdftoppm',['-r','100','-png','-singlefile',out+'/'+prefix+'-print.pdf',out+'/'+prefix+'-print']);rec.proofs.printRaster=fileHash(out+'/'+prefix+'-print.png');}else await p.screenshot({path:out+'/'+prefix+'-print.png',fullPage:true});
     }finally{await p.emulateMedia({media:'screen'});}
    }
    await tab('corrigir');await shot('correction');rec.proofs.cameraHidden=comparableGeometry(await geometry(p));
    if(phase==='preflight'){
     await p.locator('#loadManifest').setInputFiles({name:'modelo-sintetico.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model.manifest))});await p.waitForFunction(()=>document.querySelector('#scanModelStatus').textContent.includes('Modelo importado'));
     await p.locator('#file').setInputFiles(resolve(roots[variant],'corretor/v2/scan-safe/validation/moderate-A.png'));await p.waitForFunction(()=>document.getElementById('status').textContent.includes('Gabarito necessário'));
     await tab('criar');const key=p.locator('#answerKey').locator('xpath=ancestor::details[1]');assert.equal(await key.count(),1);assert.equal(await key.locator('summary').innerText(),'Gabarito para correção manual');await key.locator('summary').click();await vis('#answerKey');await p.locator('#answerKey').fill(model.template.questions.map(q=>q.number+' A').join('\n'));
     await tab('corrigir');await p.waitForFunction(()=>document.querySelector('#captureHistory').textContent.includes('nota final'));assert.equal(await p.locator('#photoGrade').innerText(),'Nota 1,00');rec.proofs.photoGrade=await p.locator('#photoGrade').innerText();rec.proofs.scoreData=await p.locator('#scanScore').evaluate(e=>({...e.dataset}));await vis('#canvas');rec.proofs.photoCanvas=await canvasBacking(p,'#canvas');rec.proofs.photoPresentation=await photoPresentation(p);assert.equal(rec.proofs.photoPresentation.visible,true);assert.equal(rec.proofs.photoPresentation.clipped,false);await shot('photo-result');
    }
    // Presentation only; exact optical styles, relative geometry and canvas bytes.
    for(const [name,state] of [['native','video'],['canvas','canvas']]){rec.proofs[name]=comparableGeometry(await fixturePresentation(p,state));await p.locator('#cameraStage').screenshot({path:out+'/'+prefix+'-'+name+'.png',animations:'disabled'});if(state==='canvas')rec.proofs.canvasBacking=await canvasBacking(p,'#cameraPreview');}
    await p.evaluate(()=>{document.querySelector('#cameraStage').hidden=true;});
   }catch(e){report.failures.push(prefix+' '+String(e.stack||e));try{await p.screenshot({path:out+'/'+prefix+'-failure.png',fullPage:true})}catch{}}
   finally{try{await c.close();}catch(e){rec.errors.push(String(e))}await Promise.allSettled([...inFlight]);if(rec.errors.length)report.failures.push(prefix+' '+rec.errors.join('; '));}
   console.log('E2',prefix,report.failures.some(x=>x.startsWith(prefix+' '))?'FAIL':'PASS');
  }}finally{await browser.close()}
 }
 // Record and enforce representatively before expanding the matrix.
 for(const after of report.cases.filter(x=>x.variant==='after'&&x.phase===phase)){
  const before=report.cases.find(x=>x.variant==='before'&&x.engine===after.engine&&x.width===after.width&&x.height===after.height),cmp={engine:after.engine,width:after.width,height:after.height,pass:false};report.comparisons.push(cmp);
  try{assert.ok(before);assert.ok(after.proofs.navigation);assert.equal(after.proofs.keyboard?.completed,true,'missing or incomplete keyboard evidence');const required=['svgDom','cameraHidden','native','canvas','canvasBacking',...(phase==='preflight'?['photoGrade','scoreData','photoCanvas','photoPresentation']:[]),...(after.width===1440&&after.height===900?['svg','json','png','jpg','pdfRaster','print',...(after.engine==='chromium'?['printRaster']:[])]:[])];for(const name of required){assert.ok(Object.hasOwn(before.proofs,name)&&Object.hasOwn(after.proofs,name),'missing '+name);assert.deepEqual(after.proofs[name],before.proofs[name],name);}
   for(const name of [...names,...(phase==='preflight'?['photo-result']:[])]){assert.ok(before.states[name]&&after.states[name],'missing '+name);const prior=new Set(targets(before.states[name]));for(const target of targets(after.states[name]))assert.ok(prior.has(target),name+' new axe '+target);}
   cmp.pass=true;cmp.proofs=required;
  }catch(e){cmp.error=String(e.message);report.failures.push(after.engine+' '+after.width+'x'+after.height+' comparison '+cmp.error);}
 }
 writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));
 if(phase==='preflight'&&report.failures.length)throw Error('E2 preflight failed; no matrix expansion');
}}catch(e){report.failures.push(String(e.stack||e));}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));console.log('E2 cases',report.cases.length,'pairs',report.comparisons.length,'failures',report.failures.length);for(const f of report.failures)console.error(f);
assert.equal(report.cases.length,48);assert.equal(report.comparisons.length,24);assert.equal(report.cases.filter(x=>x.proofs.photoGrade==='Nota 1,00').length,8);assert.equal(report.productionRequests,0);assert.equal(report.blockedExternalRequests,0);assert.deepEqual(report.failures,[]);
