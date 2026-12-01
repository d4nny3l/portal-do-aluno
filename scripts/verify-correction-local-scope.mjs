// Issue #141, post-squash baseline. No production deployment.
import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const base='d5eac2f4d6c0389058ba5061bf2851ec5680f55c';
const branch='feat/correction-local-01';
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
const allowed=new Set(["corretor/v2/assessments/correction-context.mjs","corretor/v2/assessments/private-library.mjs","corretor/v2/scan-safe/tests/protected-sources.test.mjs","plataforma/avaliacoes-biblioteca.mjs","plataforma/corretor-v2.html","plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs","plataforma/tests/corretor-omr-camera-cross-integration.test.mjs","plataforma/tests/corretor-stale-grade-audit-p1.test.mjs","plataforma/tests/piloto-avaliacoes-isolado.test.mjs","plataforma/tests/int-scan-01-frame-choice.test.mjs","plataforma/tests/correction-context.test.mjs","scripts/verify-correction-local-scope.mjs",".github/workflows/test-assessments-embedded.yml",".github/workflows/test-avaliacoes-biblioteca.yml",".github/workflows/test-direct-pdf.yml",".github/workflows/test-corretor-integrated.yml","docs/avaliacoes/CORRECTION_LOCAL_01.md","assessments-service/tests/correction-local-browser.mjs"]);
// Shared exact historical transformation. Do not replace with a permissive pattern.
export function expectedCorrectionLocalHtml(before){
 let expected=before.replace('./avaliacoes-biblioteca.mjs?v=20261125auto','./avaliacoes-biblioteca.mjs?v=20261126local01');
 expected=expected.replace(" if(!privateSelection)return scoreWithoutPrivateSelection();"," if(!privateSelection){if(privateModelLoaded){showCameraGrade(null);$('scanScore').hidden=true;return;}return scoreWithoutPrivateSelection();}");
 expected=expected.replace(" const box=$('scanScore'),selectedBound=privateSelection,token=scanContext.current,generation=++scoreGeneration;"," const box=$('scanScore'),selectedBound=privateSelection,token=scanContext.current,generation=++scoreGeneration;\n const binding=privateLibrary?.localCorrectionBinding(selectedBound);\n if(!binding){clearPrivateCorrection();return;}");
 expected=expected.replace('  activeHistoryEntry.count=result.count;renderHistory();','  activeHistoryEntry.count=result.count;activeHistoryEntry.binding=binding;renderHistory();');
 expected=expected.replace(" if(privateLibrary?.requiresSelectionValidation()){\n  const selected=privateSelection,observed=JSON.stringify(activeObservations);\n  blocked('Conferindo avaliação','Validando a seleção no servidor.');\n  return privateLibrary.verifySelection().then(ok=>{\n   if(ok&&privateSelection===selected&&JSON.stringify(activeObservations)===observed)present();\n  }).catch(()=>{if(privateSelection===selected&&scanContext.accepts(token)&&generation===scoreGeneration)clearPrivateCorrection();});\n }else present();"," present(); // Local snapshot only; authorization checks never run from scoring.");
 expected=expected.replace("  const file=event.target.files[0];event.target.value='';if(!file)return;if(file.size>2000000)","  const file=event.target.files[0];event.target.value='';if(!file)return;\n  if(privateSelection||privateModelLoaded)throw Error('Descarte a avaliação privada antes de importar outro modelo.');\n  if(file.size>2000000)");
 return expected;
}
export function assertHistoricalCorrectionContext(e){
 assert(e.repository?.full_name==='d4nny3l/portal-do-aluno'&&e.pull_request?.number===142&&e.pull_request?.head?.ref===branch&&e.pull_request?.base?.ref==='main'&&e.pull_request?.base?.sha===base,'Unauthorized #141 context');
}
export function verifyCorrectionLocalScope(){
 if(process.env.GITHUB_EVENT_NAME==='pull_request'){
  const e=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
  assertHistoricalCorrectionContext(e);
 }
 git('merge-base','--is-ancestor',base,'HEAD');
 const changed=git('diff','--name-only',base,'HEAD','--').split('\n').filter(Boolean);
 assert(changed.length>0&&changed.every(p=>allowed.has(p)),'Unexpected #141 delta: '+changed.filter(p=>!allowed.has(p)).join(','));
 // Protect all runtime components outside the two integration slots and controller.
 assert(!git('diff','--name-only',base,'HEAD','--','corretor/v2/omr','corretor/v2/scan-safe',':(exclude)corretor/v2/scan-safe/tests/protected-sources.test.mjs','laboratorio','auth-worker','stats-worker','assessments-service',':(exclude)assessments-service/tests/correction-local-browser.mjs'),'Protected optical/camera/backend sources changed');
 const p='plataforma/corretor-v2.html',before=execFileSync('git',['show',base+':'+p],{cwd:root,encoding:'utf8'});
 const expected=expectedCorrectionLocalHtml(before);
 assert(read(p)===expected,'Official HTML changed outside approved correction binding slots');
 assert(!git('diff','--name-only','HEAD','--')&&!git('ls-files','--others','--exclude-standard'),'Uncommitted candidate');
 console.log('CORRECTION-LOCAL-01 scope PASS — optical, camera, grade presentation and formulas byte-exact');
 return true;
}

// Permanent post-squash integrity is distinct from permission to use the
// historical #142 CI fast path. The CLI below remains historical-only.
const squash='b8968b70b7eebbe4d34b29acdb0336ba5e568f20';
const pins=Object.freeze({
 'corretor/v2/assessments/correction-context.mjs':'b09c5c2642708d2f3e0f5400195743ec3d08cb49',
 'corretor/v2/assessments/private-library.mjs':'0184d9b9dda51e4c8371430d574cabe7a17c3c31',
 'plataforma/avaliacoes-biblioteca.mjs':'7a1316bd37b062dde7a32a2d37cf68fe13cc3da3',
 'plataforma/corretor-v2.html':'cbd32c090562bd59409f97733e75221f725d8ee3'
});
const watchdogBase='99fbcc2baf93a1e797085a4a998295bf02985abe';
const harnessPath='corretor/v2/scan-safe/tests/official-browser.mjs';
const harnessOld='be6be39e5d75a0ce222bdcb6b401c8b2308f6d53';
const watchdogHarness='27eee5bfbfaaac17841198a199b553fc9e93b1aa';
const baselineDiagnosticAnchor='cc2658bcf94f3669ff658038435ab940544ee83e';
const baselineSolutionAnchor='a4e4064e08861559173cb19cf4c7ec45e36264bf';
const diagnosticHarness='a169a4214f6686b892f4280fb8b1abe0138b8b73';
const stabilityAnchor='2e3796a5751a0760368c65ad15b6c1d447d77f3e';
const solutionHarness='60d95d5e096574296827a03eee280f6f6c1c0176';
const isolationAnchor='edc32fdc8986768edb57ade35e4a8ad7fe7f2cf6';
const stabilityHarness='5c8dd5622c450ace738f593d47f95228675eaa1c';
const webkit08Anchor='a152633e4b481006cde84cadb95f6b629a0eb52f';
const isolationHarness='c0865e4897fe0f4d495dff1621354113176bc730';
const webkit09Anchor='201fc16257bee7f05af4ee8c1ca054730f9618d4';
const manualHarness='3ec19ad957894bb842d6e66285fa1165a9283289';
const webkit10Anchor='c0bfbcbe1de81a6e70b37800aca3da67e2c11c23';
const handshakeHarness='89bceba3d0192f78d374475d0e3a77e02707ebea';
const harnessApproved='b9824c0d7f8bdf17f861d011c73b0c76c4493194';
const historicProtected=['corretor/v2/omr','corretor/v2/scan-safe',':(exclude)corretor/v2/scan-safe/tests/protected-sources.test.mjs','laboratorio','auth-worker','stats-worker','assessments-service',':(exclude)assessments-service/tests/correction-local-browser.mjs'];
// Freeze full integrated optical/assessment trees, backend, presentation and
// private-library transport. Only the two explicitly authorized test files
// may evolve in this protected subtree; the guard itself is outside it.
const integratedProtected=['plataforma/salta-visual/corretor.css','corretor/v2','laboratorio','auth-worker','stats-worker','assessments-service','plataforma/corretor-v2.html','plataforma/corretor-v2.css','plataforma/avaliacoes-biblioteca.mjs','plataforma/avaliacoes-biblioteca.css',':(exclude)corretor/v2/scan-safe/tests/protected-sources.test.mjs',':(exclude)corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs'];
const list=(...args)=>git(...args).split('\0').filter(Boolean);
const diffNames=(a,b,paths=[])=>list('diff','--no-ext-diff','--no-renames','--name-only','-z',a,b,'--',...paths);
const ancestor=(a,b)=>{try{git('merge-base','--is-ancestor',a,b);return true}catch(e){if(e.status===1)return false;throw e}};
const blobAt=(rev,p)=>git('rev-parse',rev+':'+p);
const fileBlob=p=>git('hash-object','--no-filters','--',p);
const show=(rev,p)=>execFileSync('git',['show',rev+':'+p],{cwd:root,encoding:'utf8'});
export function expectedCorVis01Html(html){
 const slots=[['<link rel="icon" href="../favicon.svg">','<link rel="icon" href="../favicon.svg?v=bbcfd862">'],['</head><body class="professor-layout">','<link rel="stylesheet" href="./salta-visual/corretor.css?v=20261130e1" media="screen">\n</head><body class="professor-layout salta9-corretor">']];
 for(const [from,to] of slots){assert(html.split(from).length===2,'Invalid E1 slot '+from);html=html.replace(from,to);}
 return html;
}
const e1Base='92c812cf0ee5b1836674da80e12e05ab1253c818',e1Html='plataforma/corretor-v2.html',e1Css='plataforma/salta-visual/corretor.css',e1HtmlPin='6c2d97a6da9826a86049974a10b53b675ab95f0d',e1CssPin='69fa34f576e5598b72078a6d4fbe06e8f4418b23';
// COR-VIS-02: exact successor of the published/audited E1 tree.
const cv2Base='6733f90d471e3db55695bf319946fec454a40295',e1Audit='63f31d7e5691fe29cdebdef55b88be8c84210b3a',e1Tree='fa0b9011ad3b19831b13a6f42bc71954ba2c65e8';
const cv2HtmlPin='ee81d5500b738e857be4be6e8caf354900bc6a79',cv2CssPin='cb8dea38ad161cb1009d2e62577ddae2e8c3abaf';
const cv2CssRule='body.salta9-corretor.professor-layout .teacher-shell-overlay{background-color:rgba(23,50,77,.24)!important}\n';
const cv2CssSlot='body.professor-layout.salta9-corretor .teacher-shell-sidebar{background:white;border-color:#BBC7D2}\n';
const cv2OldCache='./salta-visual/corretor.css?v=20261130e1',cv2NewCache='./salta-visual/corretor.css?v=20261130corvis02';
export function expectedCorVis02Html(html){
 assert(html.split(cv2OldCache).length===2&&!html.includes(cv2NewCache),'Invalid COR-VIS-02 HTML slot');
 return html.replace(cv2OldCache,cv2NewCache);
}
export function expectedCorVis02Css(css){
 assert(css.split(cv2CssSlot).length===2&&!css.includes(cv2CssRule),'Invalid COR-VIS-02 CSS slot');
 return css.replace(cv2CssSlot,cv2CssRule+cv2CssSlot);
}
// BIB-172 consolidated after published COR-VIS-02: exact successor, never a
// historical fast path. Previous accepted BIB tree and published visual tree
// remain independently anchored. Guard self-blob is pinned externally.
export const BIB_ACCESS_BASE='d57fda7cb48719ad39a27ff6a9d8a635cb2282b5';
const previousBib='f46ff80b6781609b4e8756ef90bcf142c342460f',previousBibTree='9180549a1096bf506bb0c7bf969a832ec39231a6';
const cv2Audit='d3dc1cbc8d9b117d316c9d4f2d84f6b67f2cff03',cv2Tree='57ac6ae1221d5b6fbd11bea522ccfa7c910da7aa';
const bibPins=Object.freeze({
 "assessments-service/worker.mjs": "b577143d3cfccc631bd13a00b500d027f92db7db",
 "assessments-service/dependencies.json": "724f1a69ff7c3950f92e76cfec5eabbc00934099",
 "corretor/v2/assessments/private-client.mjs": "bf24f6d7f7a1a1a5897d3a079e26fb49dc539eaa",
 "corretor/v2/assessments/private-library.mjs": "2dfa9a23ef292fae4a070c6a6e41a5bc2da961ec",
 "plataforma/catalogo-avaliacoes.mjs": "63a84eee52201055f5102d13f0e803495726cd0b",
 "plataforma/avaliacoes-biblioteca.mjs": "2e6e5110939be9ea937638dc7808843b2ca89d93",
 "plataforma/corretor-v2.html": "48b8ccb0b0a4767e1985a7b151b16ce605c64afe",
 "plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs": "f51c377d29f22ea088fbaecc7c2394c895717e24",
 "assessments-service/tests/catalog-pages.test.mjs": "169f7dc6ca786a7a3fee37e574a2a246a1b60ae9",
 "plataforma/tests/bib-acesso-172.test.mjs": "77e47c3f6a4a5f22c32a6ac5a8d2ddb963a89931",
 "assessments-service/integrity.mjs": "84d4a7fd121e558748366540902ae2a31d0d8c30",
 "corretor/v2/scan-safe/tests/protected-sources.test.mjs": "5eb72c20c8276c1edce5c4d9cdb057aedaa0c041",
 "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "ee48624e0d70d85cc4e9b709e22bee6d1d02e036",
 "plataforma/tests/design-salta-09.test.mjs": "fe3b7c0ef00a61e3c1575e0e24faf7e84bae1010",
 ".github/workflows/test-design-salta-09.yml": "8dbf81af450ca4c0d718e4d75d7360c6626a2b55",
 ".github/workflows/test-assessments-embedded.yml": "588cafee84d3a04273e268fe983388111e6b319a",
 "docs/avaliacoes/BIB_ACESSO_172.md": "d27dffb9fbaaffa1e33c377a095a6bea7e1fa6ea",
 "plataforma/tests/piloto-avaliacoes-isolado.test.mjs": "a215020dfb8af2420d9b647d6723ba83fb616efe",
 ".github/workflows/test-pilot-pages-isolated.yml": "1f8549344d0692554814efaab3acc3a976085a68",
 "scripts/verify-bib-cor-vis-02-browser.mjs": "58ec1a4266bb1cc6b42c9143ca8d321299e5e1b2"
});
const bibGuard='scripts/verify-correction-local-scope.mjs';
export const bibAccessPaths=Object.freeze([...Object.keys(bibPins),bibGuard]);
const visualOnlyPins=Object.freeze({
 'plataforma/salta-visual/corretor.css':cv2CssPin,
 'scripts/verify-cor-vis-02-browser.mjs':'9f7e1ec378113f43b02cd6051116f6938ccb2222'
});
const commonPaths=Object.freeze(['.github/workflows/test-design-salta-09.yml','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs',e1Html,'plataforma/tests/design-salta-09.test.mjs',bibGuard]);
const integratedOnly='scripts/verify-bib-cor-vis-02-browser.mjs';
const exactSet=(actual,expected)=>actual.length===expected.length&&new Set(actual).size===expected.length&&expected.every(p=>actual.includes(p));
const bibProtected=Object.freeze(bibAccessPaths.filter(p=>
 p!==e1Html&&p!=='corretor/v2/scan-safe/tests/protected-sources.test.mjs'&&p!=='corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs'&&
 (p.startsWith('assessments-service/')||p.startsWith('corretor/v2/')||p==='plataforma/avaliacoes-biblioteca.mjs')));
export function expectedBibAccessHtml(html){
 const old='./avaliacoes-biblioteca.mjs?v=20261126local01',next='./avaliacoes-biblioteca.mjs?v=20261130bib01';
 assert(html.split(old).length===2&&!html.includes(next),'BIB-172 HTML cache-bust slot');
 return html.replace(old,next);
}
export const isBibAccessSuccessor=()=>ancestor(previousBib,'HEAD');
function collectBibAccessEvidence(rev='HEAD'){
 const paths=[...bibAccessPaths,...Object.keys(visualOnlyPins)];
 const entries=fn=>Object.fromEntries(paths.map(p=>[p,fn(p)]));
 return {baseAncestor:ancestor(BIB_ACCESS_BASE,rev),previousBibAncestor:ancestor(previousBib,rev),
  e1Ancestor:ancestor(e1Audit,cv2Base)&&ancestor(cv2Base,previousBib)&&ancestor(cv2Audit,BIB_ACCESS_BASE),
  e1TreeEquivalent:git('rev-parse',cv2Base+'^{tree}')===git('rev-parse',e1Audit+'^{tree}'),
  publishedParents:git('rev-list','--parents','-n','1',BIB_ACCESS_BASE),
  publishedTree:git('rev-parse',BIB_ACCESS_BASE+'^{tree}'),auditTree:git('rev-parse',cv2Audit+'^{tree}'),
  previousBibTree:git('rev-parse',previousBib+'^{tree}'),
  publishedHtml:show(BIB_ACCESS_BASE,e1Html),previousBibHtml:show(previousBib,e1Html),
  delta:diffNames(BIB_ACCESS_BASE,rev),fromPreviousBib:diffNames(previousBib,rev),fromE1:diffNames(cv2Base,rev),
  head:entries(p=>git('ls-tree',rev,'--',p).split('\t')[0]),
  index:entries(p=>rev==='HEAD'?git('ls-files','--stage','--',p).split('\t')[0]:'100644 '+blobAt(rev,p)+' 0'),
  worktree:entries(p=>{if(rev!=='HEAD')return git('ls-tree',rev,'--',p).split('\t')[0];const st=lstatSync(new URL('../'+p,import.meta.url));return (st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p);}),
  worktreeDelta:rev!=='HEAD'?[]:list('diff','--no-ext-diff','--no-renames','--name-only','-z',rev,'--'),
  indexDelta:rev!=='HEAD'?[]:list('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z',rev,'--'),
  untracked:rev!=='HEAD'?[]:list('ls-files','--others','--exclude-standard','-z')};
}
export function assertBibAccessEvidence(e){
 assert(e?.baseAncestor&&e.previousBibAncestor&&e.e1Ancestor&&e.e1TreeEquivalent,'BIB-172 historical E1 and dual ancestry');
 assert(e.publishedParents===BIB_ACCESS_BASE+' '+cv2Base+' '+cv2Audit&&e.publishedTree===cv2Tree&&e.auditTree===cv2Tree&&e.previousBibTree===previousBibTree,'BIB-172 exact audited predecessor trees/parents');
 assert(exactSet(e.delta,bibAccessPaths),'BIB-172 exact nominal delta from published base');
 assert(exactSet(e.fromPreviousBib,[...commonPaths,...Object.keys(visualOnlyPins),integratedOnly]),'BIB-172 exact delta from approved BIB');
 assert(exactSet(e.fromE1,[...bibAccessPaths,...Object.keys(visualOnlyPins)]),'BIB-172 exact combined E1 delta');
 assert(Object.keys(e.head).length===bibAccessPaths.length+Object.keys(visualOnlyPins).length,'BIB-172 exact head paths');
 const all={...bibPins,...visualOnlyPins};for(const [p,pin] of Object.entries(all))assert(e.head[p]==='100644 blob '+pin,'BIB-172 blob/mode changed or rolled back: '+p);
 assert(/^100644 blob [a-f0-9]{40}$/.test(e.head[bibGuard]),'BIB-172 guard mode');
 for(const p of [...bibAccessPaths,...Object.keys(visualOnlyPins)]){
  assert(e.worktree[p]===e.head[p]&&e.index[p]==='100644 '+e.head[p].split(' ')[2]+' 0','BIB-172 exact index/worktree blob/mode: '+p);
 }
 assert(expectedBibAccessHtml(e.publishedHtml)===expectedCorVis02Html(e.previousBibHtml),'BIB-172 exact commuting HTML transformations');
 assert(e.worktreeDelta.length===0&&e.indexDelta.length===0&&e.untracked.length===0,'BIB-172 uncommitted/index/untracked change');
 return true;
}
export function verifyBibAccessScope(){
 if(process.env.GITHUB_EVENT_NAME==='pull_request'){
  const e=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),pr=e.pull_request;
  if(isBibReconciledSuccessor())assertBibReconciledContext(e,git('rev-parse','HEAD'));
  assert(e.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.number===175&&pr?.head?.ref==='feat/bib-acesso-172'&&pr?.base?.ref==='main'&&pr?.base?.sha===(isBibReconciledSuccessor()?BIB_RECONCILED_BASE:BIB_ACCESS_BASE)&&pr.head.sha===git('rev-parse','HEAD'),'BIB-172 unauthorized consolidated context');
 }
 assert(isBibAccessSuccessor(),'BIB-172 missing successor ancestry');
 assert(verifyCorrectionLocalIntegrated()===true,'BIB-172 integrated integrity');
 console.log('BIB-172 + COR-VIS-02 nominal exact candidate scope PASS');
 return true;
}

// E2.01 is an exact successor of the published COR-VIS-02 tree, never BIB-172.
export const E2_BASE='d57fda7cb48719ad39a27ff6a9d8a635cb2282b5';
const e2Audit='d3dc1cbc8d9b117d316c9d4f2d84f6b67f2cff03',e2Tree='57ac6ae1221d5b6fbd11bea522ccfa7c910da7aa',e2HtmlPin='065e76f4e4082c54900a986980e759fac6c61c0c',e2CssPin='ff5f6380dd2049ee61700fbfb63ce0f7e895190d';
const e2Branch='feat/cor-editor-e2-01';
const e2AdminTest='plataforma/tests/admin-shell.test.mjs',e2AdminTestPin='39bc3a0dc56709d382db9607d500e375cf7bab0a';
export const e2Paths=Object.freeze(['plataforma/corretor-v2.html','plataforma/salta-visual/corretor.css','scripts/verify-correction-local-scope.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','plataforma/tests/design-salta-09.test.mjs','plataforma/tests/corretor-interface.test.mjs','.github/workflows/test-design-salta-09.yml','scripts/verify-cor-editor-e2-browser.mjs','plataforma/tests/admin-shell.test.mjs']);
const e2Slots=[["./salta-visual/corretor.css?v=20261130corvis02","./salta-visual/corretor.css?v=20261130e201"],["<div class=\"corretor-content\">","<div class=\"corretor-content e2-editor\">"],["<nav class=\"module-nav\" aria-label=\"Etapas do Corretor\"><button class=\"tab\" data-view=\"criar\" aria-current=\"page\">Criar avaliação</button><button class=\"tab\" data-view=\"corrigir\">Corrigir cartões</button><button class=\"tab\" data-view=\"cartoes\">Cartão-resposta</button></nav>","<nav class=\"module-nav\" aria-label=\"Ambientes do Corretor\"><button class=\"tab\" data-view=\"criar\" aria-current=\"page\" aria-controls=\"criar\">Criar avaliação</button><button class=\"tab\" data-view=\"corrigir\" aria-controls=\"corrigir\">Corrigir cartões</button><button class=\"e2-secondary\" data-view=\"cartoes\" aria-controls=\"cartoes\" aria-pressed=\"false\">Ampliar prévia</button><button class=\"e2-secondary\" id=\"e2LibraryAccess\" type=\"button\" aria-controls=\"savedAssessments\" hidden>Minhas avaliações</button></nav>"],["<h2>Criar avaliação</h2><section id=\"savedAssessments\"","<h2>Criar avaliação</h2><details id=\"e2Academic\" class=\"e2-group\" open><summary>Acadêmico</summary><section id=\"savedAssessments\" tabindex=\"-1\""],["</section><details id=\"identitySettings\"","</section></details><details id=\"e2CardSettings\" class=\"e2-group\" open><summary>Cartão-resposta</summary><details id=\"identitySettings\""],["</div></div></details><div class=\"omr-actions omr-create-actions\">","</div></div></details></details><div class=\"omr-actions omr-create-actions\">"],["<section class=\"corretor-card module-view\" id=\"cartoes\"><h2 id=\"previewTitle\">","<section class=\"corretor-card module-view active\" id=\"cartoes\"><h2 id=\"previewTitle\" tabindex=\"-1\">"],["function showView(id){if(id!=='corrigir'&&safeCamera.active)stopCamera();document.querySelectorAll('.module-view').forEach(panel=>panel.classList.toggle('active',panel.id===id));document.querySelectorAll('[data-view]').forEach(button=>{if(button.dataset.view===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});if(id==='cartoes')$('cartoes').scrollIntoView({block:'start',behavior:'smooth'});else window.scrollTo({top:0,behavior:'smooth'});}","function showView(id){const library=id==='biblioteca',preview=id==='cartoes',correction=id==='corrigir',primary=correction?'corrigir':'criar';if(!correction&&safeCamera.active)stopCamera();const content=$('criar').parentElement;content.classList.toggle('e2-editor',!correction);content.classList.toggle('e2-preview-expanded',preview);document.querySelectorAll('.module-view').forEach(panel=>panel.classList.toggle('active',correction?panel.id==='corrigir':panel.id==='criar'||panel.id==='cartoes'));document.querySelectorAll('[data-view]').forEach(button=>{if(button.dataset.view===primary)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');if(button.dataset.view==='cartoes')button.setAttribute('aria-pressed',String(preview));});$('e2LibraryAccess').hidden=!correction;const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';if(library){$('e2Academic').open=true;$('savedAssessments').focus({preventScroll:true});$('savedAssessments').scrollIntoView({block:'start',behavior});}else if(preview){$('previewTitle').focus({preventScroll:true});$('cartoes').scrollIntoView({block:'start',behavior});}else window.scrollTo({top:0,behavior});}"],["$('criar').append(manualKeyPanel);","$('criar').append(manualKeyPanel);$('e2Academic').append(manualKeyPanel);"],["document.querySelectorAll('[data-go]').forEach(button=>button.onclick=()=>showView(button.dataset.go));","document.querySelectorAll('[data-go]').forEach(button=>button.onclick=()=>showView(button.dataset.go));$('e2LibraryAccess').onclick=()=>showView('biblioteca');"],["<summary aria-label=\"Exportações técnicas avançadas\">Arquivos técnicos</summary>","<summary aria-label=\"Arquivos técnicos\">Arquivos técnicos</summary>"],["<div class=\"omr-preview\" id=\"preview\"></div>","<div class=\"omr-preview\" id=\"preview\" tabindex=\"0\" role=\"region\" aria-labelledby=\"previewTitle\"></div>"]];
const e2CssExtension="\n/* COR-EDITOR-E2-01: presentation only; the original print and optical rules are untouched. */\n@media screen {\n.salta9-corretor .module-nav{grid-template-columns:repeat(2,minmax(0,1fr))}\nbody.salta9-corretor .module-nav .e2-secondary{grid-column:1/-1;min-height:44px;font-size:13px;background:#F5F8FB!important;color:#17324D!important;border-color:#BBC7D2!important}\nbody.salta9-corretor .module-nav button[hidden]{display:none!important}\nbody.salta9-corretor .module-nav .e2-secondary[aria-pressed=true]{border-color:#166AA6!important;background:#E5EFF8!important}\n.salta9-corretor .module-nav .e2-secondary#e2LibraryAccess::before{display:none}\n.salta9-corretor #criar .e2-group{min-width:0;margin:0 0 14px;border:1px solid #BBC7D2;border-radius:14px;background:white;padding:0 12px 12px}\n.salta9-corretor #criar .e2-group>summary{min-height:48px;box-sizing:border-box;padding:14px 2px;cursor:pointer;font-size:16px}\n.salta9-corretor #criar .e2-group:not([open]){padding-bottom:0}\n.salta9-corretor #criar .e2-group>summary:focus-visible{outline:3px solid #166AA6;outline-offset:2px}\n.salta9-corretor #criar .e2-group .omr-group{margin:0 0 12px}\n.salta9-corretor .e2-editor #criar,.salta9-corretor .e2-editor #cartoes{min-width:0;scroll-margin-top:76px}\n.salta9-corretor .e2-editor #criar #savedAssessments{scroll-margin-top:76px}\n.salta9-corretor .e2-editor #cartoes .omr-preview{max-height:70vh}\n.salta9-corretor #cartoes #preview:focus-visible{outline:3px solid #166AA6;outline-offset:2px}\n.salta9-corretor .e2-editor #cartoes .omr-toolbar{min-width:0;flex-wrap:wrap}\n.salta9-corretor .e2-editor #criar .omr-form-grid,.salta9-corretor .e2-editor #criar .omr-header-grid,.salta9-corretor .e2-editor #criar .library-selectors{grid-template-columns:minmax(0,1fr)}\n.salta9-corretor .e2-editor #criar .section-questions{grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr))}\n.salta9-corretor .e2-editor #criar .section-questions li{flex-wrap:wrap}\n.salta9-corretor .e2-editor #criar .omr-row>*{min-width:0;max-width:100%}\n.salta9-corretor .e2-editor #criar .omr-actions{flex-wrap:wrap;min-width:0}\n.salta9-corretor .e2-editor #criar .section-item{grid-template-columns:minmax(0,1fr) auto auto auto}\n.salta9-corretor .e2-editor #criar .section-item>input{min-width:0;width:100%}\n@media(min-width:1100px){\n.salta9-corretor .corretor-content.e2-editor{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}\n.salta9-corretor .e2-editor>.corretor-hero,.salta9-corretor .e2-editor>.module-nav,.salta9-corretor .e2-editor>#buildStatus{grid-column:1/-1;margin-bottom:0}\n.salta9-corretor .e2-editor>#criar{grid-column:1;grid-row:4}\n.salta9-corretor .e2-editor>#cartoes{grid-column:2;grid-row:4;position:sticky;top:76px}\n.salta9-corretor .e2-editor>#cartoes .omr-preview{max-height:min(64vh,600px)}\n}\n@media(max-width:1099px){\n.salta9-corretor .e2-editor.e2-preview-expanded>#criar{display:none}\n.salta9-corretor .e2-editor.e2-preview-expanded>#cartoes .omr-preview{max-height:none}\n}\n}\n";
export function expectedE2Html(html){for(const [from,to] of e2Slots){assert(html.split(from).length===2,'Invalid E2 HTML slot '+from);html=html.replace(from,to)}return html}
export function expectedE2Css(css){assert(!css.includes(e2CssExtension),'Invalid E2 CSS slot');return css+e2CssExtension}
export function assertE2Context(event){const pr=event?.pull_request;assert(event?.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.head?.ref===e2Branch&&pr?.base?.ref==='main'&&pr?.base?.sha===E2_BASE,'Unauthorized E2 context')}
export function assertE2Delta(delta){assert(delta.length===e2Paths.length&&new Set(delta).size===e2Paths.length&&e2Paths.every(p=>delta.includes(p)),'Unauthorized E2 delta')}
function collectE2Evidence(rev='HEAD'){return {ancestor:ancestor(e2Audit,E2_BASE)&&ancestor(E2_BASE,rev),parents:git('rev-list','--parents','-n','1',E2_BASE),tree:git('rev-parse',E2_BASE+'^{tree}'),auditTree:git('rev-parse',e2Audit+'^{tree}'),html:show(E2_BASE,e1Html),css:show(E2_BASE,e1Css),htmlBlob:blobAt(E2_BASE,e1Html),cssBlob:blobAt(E2_BASE,e1Css),adminTestHead:blobAt(rev,e2AdminTest),adminTestIndex:rev==='HEAD'?git('rev-parse',':'+e2AdminTest):blobAt(rev,e2AdminTest),adminTestWorktree:rev==='HEAD'?fileBlob(e2AdminTest):blobAt(rev,e2AdminTest),delta:diffNames(E2_BASE,rev),modes:e2Paths.map(p=>git('ls-tree',rev,'--',p).split(' ')[0]),dirty:rev!=='HEAD'?[]:list('diff','--no-ext-diff','--name-only','-z',rev,'--'),staged:rev!=='HEAD'?[]:list('diff','--cached','--no-ext-diff','--name-only','-z',rev,'--'),untracked:rev!=='HEAD'?[]:list('ls-files','--others','--exclude-standard','-z')}}
export function assertE2Evidence(e,html,css){assert(e?.ancestor&&e.parents===E2_BASE+' '+cv2Base+' '+e2Audit&&e.tree===e2Tree&&e.auditTree===e2Tree,'E2 published COR-VIS-02 ancestry/tree');assert(e.html===html&&e.css===css&&e.htmlBlob===cv2HtmlPin&&e.cssBlob===cv2CssPin,'E2 historical COR-VIS-02 pins');assertE2Delta(e.delta);assert(e.adminTestHead===e2AdminTestPin&&e.adminTestIndex===e2AdminTestPin&&e.adminTestWorktree===e2AdminTestPin,'E2 admin-shell assertion pin changed or rolled back');assert(e.modes.length===e2Paths.length&&e.modes.every(m=>m==='100644'),'E2 modes');assert(e.dirty.length===0&&e.staged.length===0&&e.untracked.length===0,'E2 uncommitted/index/untracked change');return true}
export function verifyE2Scope(event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))){assertE2Context(event);assert(git('rev-parse','HEAD')===event.pull_request.head.sha,'Foreign E2 HEAD');assert(verifyCorrectionLocalIntegrated()===true,'E2 integrated integrity');console.log('COR-EDITOR-E2-01 exact nine-path scope PASS');return true}
// BIB-172-REC: current proof is separate from immutable historical evidence.
export const BIB_RECONCILED_BASE='df4d3334b44ab2429654a482247107bc0ab519e5';
const auditedBib='fa664d4bb96051443cc65151bc7bc678b991b3c2',auditedE2='76d46e70972f235245d7d5f79e2d564b16c12b6c';
const reconciledPins=Object.freeze({
 ".github/workflows/test-assessments-embedded.yml": "588cafee84d3a04273e268fe983388111e6b319a",
 ".github/workflows/test-design-salta-09.yml": "060022b6140bde48aef8287c4a48eefd9d6461e8",
 ".github/workflows/test-pilot-pages-isolated.yml": "1f8549344d0692554814efaab3acc3a976085a68",
 "assessments-service/dependencies.json": "724f1a69ff7c3950f92e76cfec5eabbc00934099",
 "assessments-service/integrity.mjs": "84d4a7fd121e558748366540902ae2a31d0d8c30",
 "assessments-service/tests/catalog-pages.test.mjs": "169f7dc6ca786a7a3fee37e574a2a246a1b60ae9",
 "assessments-service/worker.mjs": "b577143d3cfccc631bd13a00b500d027f92db7db",
 "corretor/v2/assessments/private-client.mjs": "bf24f6d7f7a1a1a5897d3a079e26fb49dc539eaa",
 "corretor/v2/assessments/private-library.mjs": "2dfa9a23ef292fae4a070c6a6e41a5bc2da961ec",
 "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "46f6403e1db9f225909d5d8fb81029e7cafa81b7",
 "corretor/v2/scan-safe/tests/protected-sources.test.mjs": "5eb72c20c8276c1edce5c4d9cdb057aedaa0c041",
 "docs/avaliacoes/BIB_ACESSO_172.md": "d27dffb9fbaaffa1e33c377a095a6bea7e1fa6ea",
 "plataforma/avaliacoes-biblioteca.mjs": "2e6e5110939be9ea937638dc7808843b2ca89d93",
 "plataforma/catalogo-avaliacoes.mjs": "63a84eee52201055f5102d13f0e803495726cd0b",
 "plataforma/corretor-v2.html": "c6d2c97d181c1176922b5d77766e785f6abf0b67",
 "plataforma/salta-visual/corretor.css": "ff5f6380dd2049ee61700fbfb63ce0f7e895190d",
 "plataforma/tests/admin-shell.test.mjs": "39bc3a0dc56709d382db9607d500e375cf7bab0a",
 "plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs": "f51c377d29f22ea088fbaecc7c2394c895717e24",
 "plataforma/tests/bib-acesso-172.test.mjs": "77e47c3f6a4a5f22c32a6ac5a8d2ddb963a89931",
 "plataforma/tests/corretor-interface.test.mjs": "c45d62d4cf2c99855b97b80abc593a76053ccb88",
 "plataforma/tests/design-salta-09.test.mjs": "da2a093fd8ff8b2f3fb3313433c935c518d7e132",
 "plataforma/tests/piloto-avaliacoes-isolado.test.mjs": "a215020dfb8af2420d9b647d6723ba83fb616efe",
 "scripts/verify-bib-cor-vis-02-browser.mjs": "25adf87101b10a22cc127f0f416b4c2df82cbb3f",
 "scripts/verify-cor-editor-e2-browser.mjs": "19bd1ad6d4b6cf58b1984e1473dbac0ed006cb90"
});
const reconciliationAdjustments=Object.freeze(["scripts/verify-bib-cor-vis-02-browser.mjs"]);
const e2Exclusive=e2Paths.filter(p=>!commonPaths.includes(p));
const reconciledHtmlPin=()=>reconciledPins[e1Html];
export const isBibReconciledSuccessor=()=>ancestor(auditedBib,'HEAD')&&ancestor(BIB_RECONCILED_BASE,'HEAD');
export function assertBibReconciledContext(event,head){const pr=event?.pull_request;assert(event?.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.number===175&&pr?.head?.ref==='feat/bib-acesso-172'&&pr?.head?.sha===head&&pr?.base?.ref==='main'&&pr?.base?.sha===BIB_RECONCILED_BASE,'BIB-172-REC unauthorized context');return true;}
function collectBibReconciledEvidence(){
 const paths=[...new Set([...bibAccessPaths,...e2Exclusive])],entries=fn=>Object.fromEntries(paths.map(p=>[p,fn(p)]));
 return {ancestry:ancestor(auditedBib,'HEAD')&&ancestor(BIB_RECONCILED_BASE,'HEAD')&&ancestor(auditedE2,BIB_RECONCILED_BASE),
  bibTree:git('rev-parse',auditedBib+'^{tree}'),mainTree:git('rev-parse',BIB_RECONCILED_BASE+'^{tree}'),e2Tree:git('rev-parse',auditedE2+'^{tree}'),mainParents:git('rev-list','--parents','-n','1',BIB_RECONCILED_BASE),
  delta:diffNames(BIB_RECONCILED_BASE,'HEAD'),fromBib:diffNames(auditedBib,'HEAD'),
  mainHtml:show(BIB_RECONCILED_BASE,e1Html),bibHtml:show(auditedBib,e1Html),
  head:entries(p=>git('ls-tree','HEAD','--',p).split('\t')[0]),index:entries(p=>git('ls-files','--stage','--',p).split('\t')[0]),
  worktree:entries(p=>{const st=lstatSync(new URL('../'+p,import.meta.url));return(st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p)}),
  dirty:list('diff','--name-only','-z','HEAD','--'),staged:list('diff','--cached','--name-only','-z','HEAD','--'),untracked:list('ls-files','--others','--exclude-standard','-z')};
}
export function assertBibReconciledEvidence(e){
 assert(e?.ancestry&&e.bibTree==='36bb0c24345acbc77db75e2d44bf374422e96a99'&&e.mainTree==='98fece05f160f1d488e13552d155f9daf18591e6'&&e.e2Tree===e.mainTree&&e.mainParents===BIB_RECONCILED_BASE+' '+BIB_ACCESS_BASE+' '+auditedE2,'BIB-172-REC audited ancestry/trees/parents');
 assert(exactSet(e.delta,bibAccessPaths)&&exactSet(e.fromBib,[...new Set([...e2Paths,...reconciliationAdjustments])]),'BIB-172-REC exact nominal deltas');
 const paths=[...new Set([...bibAccessPaths,...e2Exclusive])];
 assert(exactSet(Object.keys(e.head),paths)&&exactSet(Object.keys(e.index),paths)&&exactSet(Object.keys(e.worktree),paths),'BIB-172-REC exact evidence paths');
 for(const p of paths){const v=e.head[p];assert(/^100644 blob [a-f0-9]{40}$/.test(v)&&(p===bibGuard||v==='100644 blob '+reconciledPins[p]),'BIB-172-REC blob/mode: '+p);assert(e.index[p]==='100644 '+v.split(' ')[2]+' 0'&&e.worktree[p]===v,'BIB-172-REC index/worktree: '+p);}
 assert(expectedBibAccessHtml(e.mainHtml)===expectedE2Html(e.bibHtml),'BIB-172-REC commuting HTML slots');
 assert(!e.dirty.length&&!e.staged.length&&!e.untracked.length,'BIB-172-REC dirty/index/untracked');return true;
}
// Pure evidence validation for isolated counterexamples. The production
// entry point always collects its own evidence from the actual checkout.
export function assertCorrectionLocalIntegratedEvidence(e){
 assert(e.squashParents===squash+' '+base&&e.baseAncestor&&e.squashAncestor,'Invalid #141 integrated ancestry');
 assert(e.historicalDelta.length===allowed.size&&new Set(e.historicalDelta).size===allowed.size&&e.historicalDelta.every(p=>allowed.has(p)),'Invalid #141 historical delta (expected exact 18 paths)');
 assert(e.historicalProtectedDelta.length===0,'Protected optical/camera/backend sources changed in historical #141 delta');
 const expected=expectedCorrectionLocalHtml(e.baseHtml);
 assert(e.squashHtml===expected,'Integrated squash HTML differs from approved correction slots');
 const visual=expectedCorVis01Html(expected);
 assert(e.e1Ancestor&&e.e1BaseHtml===expected&&e.e1BaseHtmlBlob===pins[e1Html],'Invalid COR-VIS-01 baseline ancestry or historical HTML pin');
 assert(e.cv2Ancestor&&e.cv2Parents===cv2Base+' '+e1Base+' '+e1Audit&&e.cv2BaseTree===e1Tree&&e.cv2AuditTree===e1Tree,'COR-VIS-02 published E1 ancestry/tree');
 assert(e.cv2HistoricalHtml===visual&&e.cv2HistoricalHtmlBlob===e1HtmlPin&&e.cv2HistoricalCssBlob===e1CssPin&&e.cv2HistoricalModes.length===2&&e.cv2HistoricalModes.every(x=>x==='100644'),'COR-VIS-02 historical E1 pins');
 const visualSuccessor=expectedCorVis02Html(visual),successorCss=expectedCorVis02Css(e.cv2HistoricalCss);
 const bib=e.bib!=null;if(bib){assertBibAccessEvidence(e.bib);assert(e.bib.publishedHtml===visualSuccessor&&e.bib.previousBibHtml===expectedBibAccessHtml(visual),'BIB-172 historical HTML slots');}
 const rec=e.rec!=null;if(rec){assertBibReconciledEvidence(e.rec);assertE2Evidence(e.e2,visualSuccessor,successorCss);}
 const successorHtml=rec?expectedE2Html(expectedBibAccessHtml(visualSuccessor)):bib?expectedBibAccessHtml(visualSuccessor):visualSuccessor;
 const currentCss=rec?expectedE2Css(successorCss):successorCss;
 assert(e.headHtml===successorHtml&&e.worktreeHtml===successorHtml,'Integrated correction HTML rollback or unauthorized slot change');
 assert(e.cv2HeadCss===currentCss&&e.cv2WorktreeCss===currentCss,'COR-VIS-02 CSS transformation changed or rolled back');
 assert(e.e1CssHead===(rec?e2CssPin:cv2CssPin)&&e.e1CssIndex===(rec?e2CssPin:cv2CssPin)&&e.e1CssWorktree===(rec?e2CssPin:cv2CssPin),'COR-VIS-01 CSS changed or rolled back: COR-VIS-02 exact successor required');
 assert(e.e1HtmlIndex===(rec?reconciledHtmlPin():bib?bibPins[e1Html]:cv2HtmlPin)&&e.e1Modes.length===5&&e.e1Modes.every(x=>x==='100644'),'COR-VIS-01 index or mode changed');
 for(const [p,pin] of Object.entries(pins)){
  assert(e.squashBlobs[p]===pin,'Invalid #141 squash pin: '+p);
  const current=rec&&Object.hasOwn(reconciledPins,p)?reconciledPins[p]:bib&&Object.hasOwn(bibPins,p)?bibPins[p]:p===e1Html?cv2HtmlPin:pin;
  assert(e.headBlobs[p]===current&&e.worktreeBlobs[p]===current,'Integrated correction module changed or rolled back: '+p);
 }
 assert(e.harnessAnchorAncestor&&e.harnessSquashBlob===harnessOld&&e.harnessAnchorBlob===harnessOld,'Invalid watchdog historical harness pin or ancestry');
 assert(e.baselineDiagnosticAnchorAncestor&&e.baselineDiagnosticAnchorBlob===watchdogHarness&&e.baselineDiagnosticAnchorMode==='100644','Invalid CI-WEBKIT-BASELINE-01 historical watchdog pin or ancestry');
 assert(e.baselineSolutionAnchorAncestor&&e.baselineSolutionAnchorBlob===diagnosticHarness&&e.baselineSolutionAnchorMode==='100644','Invalid CI-WEBKIT-BASELINE-02 historical diagnostic pin or ancestry');
 assert(e.stabilityAnchorAncestor&&e.stabilityAnchorBlob===solutionHarness&&e.stabilityAnchorMode==='100644','Invalid CI-WEBKIT-STABILITY-01 historical solution pin or ancestry');
 assert(e.isolationAnchorAncestor&&e.isolationAnchorBlob===stabilityHarness&&e.isolationAnchorMode==='100644','Invalid CI-WEBKIT-BASELINE-ISOLATION-01 historical stability pin or ancestry');
 assert(e.webkit08AnchorAncestor&&e.webkit08AnchorBlob===isolationHarness&&e.webkit08AnchorMode==='100644','Invalid OMR-CI-WEBKIT-08 published isolation pin or ancestry');
 assert(e.webkit09AnchorAncestor&&e.webkit09AnchorBlob===manualHarness&&e.webkit09AnchorMode==='100644','Invalid OMR-CI-WEBKIT-09 approved manual pin or ancestry');
 assert(e.webkit10AnchorAncestor&&e.webkit10AnchorBlob===handshakeHarness&&e.webkit10AnchorMode==='100644','Invalid OMR-CI-WEBKIT-10 handshake predecessor pin or ancestry');
 assert(e.harnessHeadBlob===harnessApproved&&e.harnessIndexBlob===harnessApproved&&e.harnessWorktreeBlob===harnessApproved,'Watchdog harness changed or rolled back');
 assert(e.harnessModes.every(mode=>mode==='100644')&&e.harnessModes.length===4,'Watchdog harness mode changed');
 const exact=[harnessPath,e1Html,e1Css,...(bib?bibProtected:[])];
 assert(e.protectedDelta.length===exact.length&&new Set(e.protectedDelta).size===exact.length&&exact.every(p=>e.protectedDelta.includes(p)),'Integrated protected sources changed: '+e.protectedDelta.join(','));

 assert(e.protectedWorktreeDelta.length===0&&e.protectedIndexDelta.length===0&&e.protectedUntracked.length===0,'Uncommitted protected sources changed: '+[...e.protectedWorktreeDelta,...e.protectedIndexDelta,...e.protectedUntracked].join(','));
 return true;
}
export function collectCorrectionLocalIntegratedEvidence(){
 const p='plataforma/corretor-v2.html';
 const blobs=fn=>Object.fromEntries(Object.keys(pins).map(p=>[p,fn(p)]));
 return {
  bib:isBibAccessSuccessor()?collectBibAccessEvidence(isBibReconciledSuccessor()?auditedBib:'HEAD'):null,
  e2:isBibReconciledSuccessor()?collectE2Evidence(auditedE2):null,rec:isBibReconciledSuccessor()?collectBibReconciledEvidence():null,
  squashParents:git('rev-list','--parents','-n','1',squash),
  baseAncestor:ancestor(base,squash),squashAncestor:ancestor(squash,'HEAD'),
  historicalDelta:diffNames(base,squash),historicalProtectedDelta:diffNames(base,squash,historicProtected),
  e1Ancestor:ancestor(squash,e1Base)&&ancestor(e1Base,'HEAD'),e1BaseHtml:show(e1Base,p),e1BaseHtmlBlob:blobAt(e1Base,p),e1CssHead:blobAt('HEAD',e1Css),e1CssIndex:git('rev-parse',':'+e1Css),e1CssWorktree:fileBlob(e1Css),e1HtmlIndex:git('rev-parse',':'+e1Html),e1Modes:[git('ls-tree',e1Base,'--',e1Html),git('ls-tree','HEAD','--',e1Html),git('ls-tree','HEAD','--',e1Css),git('ls-files','--stage','--',e1Html),git('ls-files','--stage','--',e1Css)].map(x=>x.split(' ')[0]),
  cv2Ancestor:ancestor(e1Audit,cv2Base)&&ancestor(cv2Base,'HEAD'),cv2Parents:git('rev-list','--parents','-n','1',cv2Base),cv2BaseTree:git('rev-parse',cv2Base+'^{tree}'),cv2AuditTree:git('rev-parse',e1Audit+'^{tree}'),
  cv2HistoricalHtml:show(e1Audit,e1Html),cv2HistoricalHtmlBlob:blobAt(e1Audit,e1Html),cv2HistoricalCss:show(e1Audit,e1Css),cv2HistoricalCssBlob:blobAt(e1Audit,e1Css),
  cv2HistoricalModes:[e1Html,e1Css].map(x=>git('ls-tree',e1Audit,'--',x).split(' ')[0]),cv2HeadCss:show('HEAD',e1Css),cv2WorktreeCss:read(e1Css),
  baseHtml:show(base,p),squashHtml:show(squash,p),headHtml:show('HEAD',p),worktreeHtml:read(p),
  squashBlobs:blobs(p=>blobAt(squash,p)),headBlobs:blobs(p=>blobAt('HEAD',p)),worktreeBlobs:blobs(fileBlob),
  // The historical anchor proves provenance; the current HEAD must descend from #141's squash, not a pre-merge PR commit that a later squash discards.
  harnessAnchorAncestor:ancestor(squash,watchdogBase),harnessSquashBlob:blobAt(squash,harnessPath),harnessAnchorBlob:blobAt(watchdogBase,harnessPath),
  baselineDiagnosticAnchorAncestor:ancestor(watchdogBase,baselineDiagnosticAnchor),baselineDiagnosticAnchorBlob:blobAt(baselineDiagnosticAnchor,harnessPath),baselineDiagnosticAnchorMode:git('ls-tree',baselineDiagnosticAnchor,'--',harnessPath).split(' ')[0],
  baselineSolutionAnchorAncestor:ancestor(baselineDiagnosticAnchor,baselineSolutionAnchor),baselineSolutionAnchorBlob:blobAt(baselineSolutionAnchor,harnessPath),baselineSolutionAnchorMode:git('ls-tree',baselineSolutionAnchor,'--',harnessPath).split(' ')[0],
  stabilityAnchorAncestor:ancestor(baselineSolutionAnchor,stabilityAnchor),stabilityAnchorBlob:blobAt(stabilityAnchor,harnessPath),stabilityAnchorMode:git('ls-tree',stabilityAnchor,'--',harnessPath).split(' ')[0],
  isolationAnchorAncestor:ancestor(stabilityAnchor,isolationAnchor),isolationAnchorBlob:blobAt(isolationAnchor,harnessPath),isolationAnchorMode:git('ls-tree',isolationAnchor,'--',harnessPath).split(' ')[0],
  webkit08AnchorAncestor:ancestor(webkit08Anchor,'HEAD'),webkit08AnchorBlob:blobAt(webkit08Anchor,harnessPath),webkit08AnchorMode:git('ls-tree',webkit08Anchor,'--',harnessPath).split(' ')[0],
  webkit09AnchorAncestor:ancestor(webkit08Anchor,webkit09Anchor)&&ancestor(webkit09Anchor,'HEAD'),webkit09AnchorBlob:blobAt(webkit09Anchor,harnessPath),webkit09AnchorMode:git('ls-tree',webkit09Anchor,'--',harnessPath).split(' ')[0],
  webkit10AnchorAncestor:ancestor(webkit09Anchor,webkit10Anchor)&&ancestor(webkit10Anchor,'HEAD'),webkit10AnchorBlob:blobAt(webkit10Anchor,harnessPath),webkit10AnchorMode:git('ls-tree',webkit10Anchor,'--',harnessPath).split(' ')[0],
  harnessHeadBlob:blobAt('HEAD',harnessPath),harnessIndexBlob:git('rev-parse',':'+harnessPath),harnessWorktreeBlob:fileBlob(harnessPath),
  harnessModes:[...([squash,watchdogBase,'HEAD'].map(rev=>git('ls-tree',rev,'--',harnessPath).split(' ')[0])),git('ls-files','--stage','--',harnessPath).split(' ')[0]],
  protectedDelta:diffNames(squash,'HEAD',integratedProtected),
  protectedWorktreeDelta:list('diff','--no-ext-diff','--no-renames','--name-only','-z','HEAD','--',...integratedProtected),
  protectedIndexDelta:list('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z','HEAD','--',...integratedProtected),
  protectedUntracked:list('ls-files','--others','--exclude-standard','-z','--',...integratedProtected)
 };
}
export function verifyCorrectionLocalIntegrated(){
 assertCorrectionLocalIntegratedEvidence(collectCorrectionLocalIntegratedEvidence());
 console.log('CORRECTION-LOCAL-01 integrated PASS — exact squash ancestry, historical 18/18 delta, slots, pins and protected trees');
 return true;
}

// E1 is a separate nominal classifier for existing library/PDF CI routing.
// The historical #142 classifier and authorization above remain unchanged.
export function assertCorVis01Context(event){
 const pr=event?.pull_request;
 assert(event?.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.head?.ref==='feat/cor-vis-01-official-corretor'&&pr?.base?.ref==='main'&&pr?.base?.sha===e1Base,'Unauthorized COR-VIS-01 context');
}
export function verifyCorVis01Scope(event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))){
 assertCorVis01Context(event);assert(git('rev-parse','HEAD')===event.pull_request.head.sha,'Foreign E1 HEAD');
 assert(ancestor(e1Base,'HEAD'),'E1 base ancestry');
 const exact=["plataforma/corretor-v2.html","plataforma/salta-visual/corretor.css","scripts/verify-correction-local-scope.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs",".github/workflows/test-design-salta-08.yml",".github/workflows/test-design-salta-09.yml","scripts/verify-design-salta-09.mjs","scripts/verify-design-salta-09-browser.mjs","plataforma/tests/design-salta-09.test.mjs","docs/DESIGN_SALTA_09.md"];
 const actual=diffNames(e1Base,'HEAD');
 assert(actual.length===exact.length&&new Set(actual).size===exact.length&&exact.every(p=>actual.includes(p)),'Unauthorized COR-VIS-01 delta');
 for(const p of exact)assert(git('ls-tree','HEAD','--',p).startsWith('100644 blob '),'Unauthorized E1 mode '+p);
 assert(!git('diff','--name-only','HEAD','--')&&!git('ls-files','--others','--exclude-standard'),'Uncommitted E1 candidate');
 assert(verifyCorrectionLocalIntegrated()===true,'E1 protected integrity missing');
 console.log('COR-VIS-01 exact E1 scope PASS — no historical classifier relaxation');
 return true;
}
// Separate exact COR-VIS-02 classifier for existing protected consumers.
const cv2Branch='fix/cor-vis-02-mobile-overlay';
const cv2Paths=Object.freeze([e1Html,e1Css,'scripts/verify-correction-local-scope.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','scripts/verify-cor-vis-02-browser.mjs','.github/workflows/test-design-salta-09.yml','plataforma/tests/design-salta-09.test.mjs']);
export function assertCorVis02Context(event){
 const pr=event?.pull_request;
 assert(event?.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.head?.ref===cv2Branch&&pr?.base?.ref==='main'&&pr?.base?.sha===cv2Base,'Unauthorized COR-VIS-02 context');
}
export function assertCorVis02Delta(delta){
 assert(delta.length===cv2Paths.length&&new Set(delta).size===cv2Paths.length&&cv2Paths.every(p=>delta.includes(p)),'Unauthorized COR-VIS-02 delta');
}
export function verifyCorVis02Scope(event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))){
 assertCorVis02Context(event);assert(git('rev-parse','HEAD')===event.pull_request.head.sha,'Foreign COR-VIS-02 HEAD');
 assert(ancestor(cv2Base,'HEAD'),'COR-VIS-02 base ancestry');
 assertCorVis02Delta(diffNames(cv2Base,'HEAD'));
 for(const p of cv2Paths)assert(git('ls-tree','HEAD','--',p).startsWith('100644 blob '),'Unauthorized COR-VIS-02 mode '+p);
 assert(!git('diff','--name-only','HEAD','--')&&!git('ls-files','--others','--exclude-standard'),'Uncommitted COR-VIS-02 candidate');
 assert(verifyCorrectionLocalIntegrated()===true,'COR-VIS-02 protected integrity missing');
 console.log('COR-VIS-02 exact seven-path scope PASS');
 return true;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){try{
 const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 if(event?.pull_request?.head?.ref==='feat/bib-acesso-172')verifyBibAccessScope();else if(event?.pull_request?.head?.ref===e2Branch)verifyE2Scope(event);else if(event?.pull_request?.head?.ref===cv2Branch)verifyCorVis02Scope(event);else if(event?.pull_request?.head?.ref==='feat/cor-vis-01-official-corretor')verifyCorVis01Scope(event);else verifyCorrectionLocalScope();
}catch(e){console.error('Not correction-local scope:',e.message);process.exitCode=1}}
