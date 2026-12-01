// BIB-172 + COR-VIS-02: distinct integrated candidate proof, same historical menu criteria, synthetic catalog. Never masquerade as #174.
import {chromium,webkit} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync,statSync,realpathSync} from 'node:fs';
import {resolve,extname,relative,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {verifyBibAccessScope,BIB_RECONCILED_BASE} from './verify-correction-local-scope.mjs';
const base=BIB_RECONCILED_BASE;
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024});
const head=git('rev-parse','HEAD').trim(),event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
verifyBibAccessScope();assert.equal(head,event.pull_request.head.sha);assert.equal(event.pull_request.base.sha,BIB_RECONCILED_BASE);
const tree=ref=>new Map(git('ls-tree','-r','-z',ref).split('\0').filter(Boolean).map(v=>{const i=v.indexOf('\t');return [v.slice(i+1),v.slice(0,i)];}));
const b=tree(base),a=tree(head),delta=[...new Set([...b.keys(),...a.keys()])].filter(p=>b.get(p)!==a.get(p));
for(const p of delta){assert.match(a.get(p),/^100644 blob /);if(b.has(p))assert.match(b.get(p),/^100644 blob /);}
assert.equal(git('diff','--name-only','HEAD','--').trim(),'');
const out='bib-cor-vis-02-evidence';mkdirSync(out,{recursive:true});
const report={head,base,integrationBase:BIB_RECONCILED_BASE,proof:'BIB-172-integrated-candidate',delta,baselineFiles:b.size,candidateFiles:a.size,preserved:[...b].filter(([p,v])=>a.get(p)===v).length,synthetic:true,productionRequests:0,blockedExternalRequests:0,cases:[],comparisons:[],failures:[]};
const roots={before:resolve(process.env.COR_VIS_02_BASE_DIR),after:process.cwd()},allowed={before:new Set(b.keys()),after:new Set(a.keys())};
const mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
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

const origin='https://salta-corvis02.test';
const scope={institutionId:'synthetic-school',classId:'synthetic-class',periodId:'synthetic-period'};
const rows=Array.from({length:13},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),title:'Prova sintética '+String(i+1),revision:1,state:'active',subject:'Matemática',className:'Turma sintética',...scope}));
const sizes=[[320,568],[390,844],[568,320],[844,390],[1440,900]];
const snapshot=p=>p.evaluate(()=>{
 const pick=id=>{const e=document.getElementById(id),s=getComputedStyle(e),r=e.getBoundingClientRect();return {rect:[r.x,r.y,r.width,r.height],display:s.display,position:s.position,zIndex:s.zIndex,transform:s.transform,visibility:s.visibility,pointerEvents:s.pointerEvents,backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,opacity:s.opacity};};
 const toggle=document.getElementById('teacherShellToggle'),sidebar=document.getElementById('teacherShellSidebar'),overlay=document.getElementById('teacherShellOverlay');
 return {overlay:pick('teacherShellOverlay'),sidebar:pick('teacherShellSidebar'),toggle:pick('teacherShellToggle'),open:document.body.classList.contains('teacher-nav-open'),expanded:toggle.getAttribute('aria-expanded'),inert:sidebar.inert,ariaHidden:sidebar.getAttribute('aria-hidden'),hover:overlay.matches(':hover'),focus:document.activeElement?.id||'',links:[...sidebar.querySelectorAll('a')].map(e=>[e.getAttribute('href'),e.textContent,e.getAttribute('aria-current')])};
});
const equalGeometry=s=>{const copy=structuredClone(s);delete copy.overlay.backgroundColor;delete copy.hover;delete copy.focus;return copy;};
const settle=async p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
const cssColor=(rec,s,hover=false)=>{
 assert.equal(s.overlay.backgroundImage,'none','overlay background image');assert.equal(s.overlay.opacity,'1','overlay opacity');
 const expected='rgba(23, 50, 77, 0.24)';
 assert.equal(s.overlay.backgroundColor,expected,'computed overlay color');
};
try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();try{for(const [width,height] of sizes)for(const variant of ['before','after']){
  const rec={engine:engine.name(),width,height,variant,states:{},requests:[],assets:[],errors:[]};report.cases.push(rec);const prefix=engine.name()+'-'+width+'x'+height+'-'+variant,mobile=width<=760;
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block',hasTouch:mobile});
  const inFlight=new Set();const handleRoute=async route=>{try{const req=route.request(),u=new URL(req.url());// Blob URLs resolve inside the browser, never through HTTP or a local file.
 if(u.protocol==='blob:'&&u.origin===origin)return await route.continue();if(u.protocol==='https:'&&u.origin===origin){if(u.pathname.endsWith('/avaliacoes-biblioteca.mjs')||u.pathname.endsWith('/catalogo-avaliacoes.mjs')||u.pathname.endsWith('/private-client.mjs')||u.pathname.endsWith('/private-library.mjs')||u.pathname.endsWith('/salta-visual/corretor.css'))rec.assets.push(u.pathname+u.search);return await route.fulfill(staticResponse(u,req.method()));}if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){rec.requests.push({method:req.method(),path:u.pathname,after:u.searchParams.get('after')});const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'content-type'};if(req.method()==='OPTIONS')return await route.fulfill({status:204,headers});if(req.method()!=='GET'){rec.errors.push('unexpected write '+u.pathname);return await route.abort();}let data=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-cor-vis-02-only'}:u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-cor-vis-02-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{grants:[]};if(variant==='after'){if(u.pathname==='/assessments/v1/session')data.catalogProjectionVersion='salta-catalog-projection-v1';else if(u.pathname==='/assessments/v1/grants')data={grants:[scope]};else if(u.pathname==='/assessments/v1/assessments'){assert.ok(Object.keys(scope).every(k=>u.searchParams.get(k)===scope[k]),'synthetic grant scope');const after=u.searchParams.get('after');assert.ok(after===null||after===rows[9].id,'unexpected cursor');data=after?{assessments:rows.slice(10),nextCursor:null}:{assessments:rows.slice(0,10),nextCursor:rows[9].id};}else if(u.pathname!=='/auth/session'){rec.errors.push('unexpected private route '+u.pathname);return await route.abort();}}return await route.fulfill({json:data,headers});}report.blockedExternalRequests++;rec.errors.push('external request '+u.origin);return await route.abort();}catch(e){rec.errors.push('interception failure: '+String(e.stack||e));try{await route.abort();}catch(abortError){rec.errors.push('interception abort failure: '+String(abortError));}}};await c.route('**/*',route=>{const task=handleRoute(route);inFlight.add(task);void task.finally(()=>inFlight.delete(task));return task;});

  const p=await c.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>rec.errors.push(e.message));
  const toggle=p.locator('#teacherShellToggle'),overlay=p.locator('#teacherShellOverlay'),sidebar=p.locator('#teacherShellSidebar');
  const state=async name=>{await settle(p);const v=await snapshot(p);rec.states[name]=v;return v;};
  const closed=async(name,focus=false)=>{await overlay.waitFor({state:'hidden'});const v=await state(name);assert.equal(v.open,false);assert.equal(v.expanded,'false');assert.equal(v.inert,mobile);assert.equal(v.ariaHidden,String(mobile));if(focus)assert.equal(v.focus,'teacherShellToggle');return v;};
  const opened=async name=>{await toggle.click();await overlay.waitFor({state:'visible'});const v=await state(name);assert.equal(v.open,true);assert.equal(v.expanded,'true');assert.equal(v.inert,false);assert.equal(v.ariaHidden,'false');assert.deepEqual(v.overlay.rect,[0,62,width,height-62]);assert.equal(v.overlay.position,'fixed');assert.equal(v.overlay.zIndex,'1040');assert.equal(v.sidebar.zIndex,'1050');assert.equal(v.sidebar.rect[0],0);assert.equal(v.sidebar.rect[2],252);cssColor(rec,v);return v;};
  const ready=async()=>{await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));await p.locator('#assessmentTitle').waitFor({state:'visible'});await p.locator('#savedAssessments').waitFor({state:'visible'});await sidebar.waitFor({state:'attached'});await settle(p);assert.equal(await p.locator('link[href*="salta-visual/corretor.css"]').getAttribute('href'),'./salta-visual/corretor.css?v='+'20261130e201');};
  try{
   await p.goto(origin+'/'+variant+'/plataforma/corretor-v2.html');await ready();
   const initial=await closed('initial');assert.equal(initial.links.length,8);assert.equal(initial.links.filter(x=>x[2]==='page').length,1);assert.match(initial.links.find(x=>x[2]==='page')[0],/corretor-v2\.html/);
   if(mobile){
    await toggle.waitFor({state:'visible'});
    await opened('open');await p.screenshot({path:out+'/'+prefix+'-open.png',animations:'disabled'});
    await p.mouse.move(width-8,80);const hover=await state('hover');cssColor(rec,hover,true);
    await overlay.focus();const focused=await state('focus');assert.equal(focused.focus,'teacherShellOverlay');cssColor(rec,focused,true);
    // A real touch outside the sidebar, not a forced DOM click.
    await p.touchscreen.tap(width-8,80);await closed('touch-close',true);
    await p.mouse.move(10,10);await opened('escape-open');await p.keyboard.press('Escape');await closed('escape-close',true);
    await opened('toggle-open');await toggle.click();await closed('toggle-close');
    await opened('print-open');await p.emulateMedia({media:'print'});try{const v=await state('print');for(const k of ['overlay','sidebar'])assert.equal(v[k].display,'none','print '+k);assert.equal(v.toggle.rect[2],0,'print toggle');await p.screenshot({path:out+'/'+prefix+'-print.png',animations:'disabled'});}finally{await p.emulateMedia({media:'screen'});}
    await p.keyboard.press('Escape');await closed('print-close',true);
    await opened('link-open');
   }else{
    await toggle.waitFor({state:'hidden'});assert.equal(initial.overlay.display,'none');assert.equal(initial.sidebar.display,'block');assert.equal(initial.sidebar.rect[0],0);assert.equal(initial.sidebar.rect[2],252);
    await p.screenshot({path:out+'/'+prefix+'-desktop.png',animations:'disabled'});
    await p.emulateMedia({media:'print'});try{const v=await state('print');assert.equal(v.overlay.display,'none');assert.equal(v.sidebar.display,'none');assert.equal(v.toggle.rect[2],0);}finally{await p.emulateMedia({media:'screen'});}
   }
   const active=sidebar.locator('a[aria-current="page"]'),href=await active.getAttribute('href');
   // Observe the real link handler after it runs, before the real same-module navigation.
   await p.evaluate(()=>{document.addEventListener('click',e=>{if(e.target.closest('#teacherShellSidebar a'))sessionStorage.setItem('cv2-link-closed',JSON.stringify({open:document.body.classList.contains('teacher-nav-open'),expanded:document.getElementById('teacherShellToggle').getAttribute('aria-expanded')}));},{once:true});});
   const destination=new URL(href,p.url()).href;await Promise.all([p.waitForURL(destination),active.click()]);await ready();assert.deepEqual(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('cv2-link-closed'))),{open:false,expanded:'false'});await closed('link-destination');rec.destination=destination.replace(origin+'/'+variant,'');
   if(variant==='after'){
    // After the original menu/link/print assertions, prove the actual mounted library.
    const catalog=p.locator('#savedAssessments select[aria-label="Minhas avaliações"]');
    await p.waitForFunction(()=>{const e=document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]');return e&&!e.disabled&&e.options.length===11;});
    const options=()=>catalog.locator('option').allTextContents();
    const first=await options();assert.equal(first.length,11);assert.equal(first[1],'Prova sintética 1 - Matemática - Turma sintética');
    const gets=()=>rec.requests.filter(x=>x.method==='GET'&&x.path.startsWith('/assessments/v1/'));
    const firstGets=gets();assert.deepEqual(firstGets.map(x=>x.path),Array(2).fill(['/assessments/v1/session','/assessments/v1/grants','/assessments/v1/assessments']).flat(),'three GETs on each real navigation');
    const more=p.locator('#savedAssessments button[data-action-icon="next"]');await more.click();
    await p.waitForFunction(()=>document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]').options.length===14);
    const all=await options();assert.deepEqual(all.slice(1),rows.map(x=>x.title+' - '+x.subject+' - '+x.className));
    assert.equal(gets().length,7);assert.equal(gets().at(-1).after,rows[9].id);assert.ok(gets().every(x=>!x.path.includes('/revisions/')));
    assert.ok(rec.assets.some(x=>x.endsWith('/avaliacoes-biblioteca.mjs?v=20261130bib01')),'BIB cache loaded');assert.ok(rec.assets.some(x=>x.endsWith('/salta-visual/corretor.css?v=20261130e201')),'COR-VIS-02 cache loaded');
    // Exercise the preserved E2 editor/preview and keyboard navigation with the loaded BIB catalog.
    const beforeNavigationGets=gets().length;
    await p.locator('[data-view="cartoes"]').click();
    assert.equal(await p.locator('#previewTitle').evaluate(e=>document.activeElement===e),true);
    await p.locator('#e2LibraryAccess').evaluate(e=>e.click());
    assert.equal(await p.locator('#savedAssessments').evaluate(e=>document.activeElement===e),true);
    assert.equal(await p.locator('#e2Academic').getAttribute('open'),'');
    await p.keyboard.press('Tab');assert.equal(await catalog.evaluate(e=>document.activeElement===e),true);
    assert.equal(gets().length,beforeNavigationGets,'E2 navigation does not refetch the catalog');
    assert.equal(await catalog.locator('option').count(),14);
    rec.editor={previewFocus:true,libraryFocus:true,keyboard:true,navigationGets:0};
    rec.library={first:10,total:13,initialGets:3,additionalPageGets:1,enrichmentGets:0,cacheVerified:true};
    await p.screenshot({path:out+'/'+prefix+'-library.png',fullPage:true,animations:'disabled'});
   }
  }catch(e){report.failures.push(prefix+' '+String(e.stack||e));try{await p.screenshot({path:out+'/'+prefix+'-failure.png',fullPage:true})}catch{}}
  finally{try{await c.close();}catch(e){rec.errors.push(String(e));}await Promise.allSettled([...inFlight]);if(rec.errors.length)report.failures.push(prefix+' '+rec.errors.join('; '));}
  console.log('COR-VIS-02',prefix,report.failures.some(x=>x.startsWith(prefix+' '))?'FAIL':'PASS');
 }}finally{await browser.close();}
}}catch(e){report.failures.push(String(e.stack||e));}
for(const after of report.cases.filter(x=>x.variant==='after')){
 const before=report.cases.find(x=>x.variant==='before'&&x.engine===after.engine&&x.width===after.width&&x.height===after.height),cmp={engine:after.engine,width:after.width,height:after.height,pass:false};report.comparisons.push(cmp);
 try{assert.ok(before);assert.equal(before.destination,after.destination);assert.ok(after.destination);assert.deepEqual(Object.keys(before.states),Object.keys(after.states));for(const k of Object.keys(before.states))assert.deepEqual(equalGeometry(before.states[k]),equalGeometry(after.states[k]),k+' geometry/interaction');cmp.pass=true;}catch(e){cmp.error=String(e.message);report.failures.push(after.engine+' '+after.width+'x'+after.height+' comparison '+cmp.error);}
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));
console.log('COR-VIS-02 cases',report.cases.length,'pairs',report.comparisons.length,'failures',report.failures.length);
assert.equal(report.cases.length,20);assert.equal(report.comparisons.length,10);assert.equal(report.cases.filter(x=>x.variant==='after'&&x.library?.cacheVerified===true).length,10);assert.equal(report.productionRequests,0);assert.equal(report.blockedExternalRequests,0);assert.deepEqual(report.failures,[]);
