import {isE303,verifyE303Scope,e303HistoricalEvidence} from './verify-e3-03-scope.mjs';
// Issue #141, post-squash baseline. No production deployment.
import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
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
 // A new nominal successor, never an expanded #175 event classifier.
 if(isE303())return verifyE303Scope();
 if(isLimpezaSuccessor())return verifyLimpezaScope();
 if(isE3ReconciledSuccessor())return verifyE3ReconciledScope();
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
function collectBibReconciledEvidence(rev='HEAD'){
 const paths=[...new Set([...bibAccessPaths,...e2Exclusive])],entries=fn=>Object.fromEntries(paths.map(p=>[p,fn(p)]));
 return {ancestry:ancestor(auditedBib,rev)&&ancestor(BIB_RECONCILED_BASE,rev)&&ancestor(auditedE2,BIB_RECONCILED_BASE),
  bibTree:git('rev-parse',auditedBib+'^{tree}'),mainTree:git('rev-parse',BIB_RECONCILED_BASE+'^{tree}'),e2Tree:git('rev-parse',auditedE2+'^{tree}'),mainParents:git('rev-list','--parents','-n','1',BIB_RECONCILED_BASE),
  delta:diffNames(BIB_RECONCILED_BASE,rev),fromBib:diffNames(auditedBib,rev),
  mainHtml:show(BIB_RECONCILED_BASE,e1Html),bibHtml:show(auditedBib,e1Html),
  head:entries(p=>git('ls-tree',rev,'--',p).split('\t')[0]),index:entries(p=>rev==='HEAD'?git('ls-files','--stage','--',p).split('\t')[0]:'100644 '+blobAt(rev,p)+' 0'),
  worktree:entries(p=>{if(rev!=='HEAD')return git('ls-tree',rev,'--',p).split('\t')[0];const st=lstatSync(new URL('../'+p,import.meta.url));return(st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p)}),
  dirty:rev==='HEAD'?list('diff','--name-only','-z','HEAD','--'):[],staged:rev==='HEAD'?list('diff','--cached','--name-only','-z','HEAD','--'):[],untracked:rev==='HEAD'?list('ls-files','--others','--exclude-standard','-z'):[]};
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
// E3-02: independent exact successor; E2 and historical predicates remain strict.
export const E3_BASE='df4d3334b44ab2429654a482247107bc0ab519e5';
const e3Audit='76d46e70972f235245d7d5f79e2d564b16c12b6c',e3Tree='98fece05f160f1d488e13552d155f9daf18591e6';
const e3Foundation='e3bf5f6d9a9387affc3e1883266a7c597880af32',e3FoundationTree='e390bcd01f9069dc3ebf04f9ce37a8c90f647fee';
const e3Branch='feat/cor-e3-01-foundation',e3Guard='scripts/verify-correction-local-scope.mjs';
const e3Pins=Object.freeze({
 "plataforma/corretor-v2.html": "971177a4b4299c8ec2036a040dee549ac251807a",
 "plataforma/avaliacoes-biblioteca.mjs": "e4c2e5a8e54bfbbae71fe8646d52afb56c968f7c",
 "plataforma/salta-visual/corretor.css": "d86b3270ec65a2c3956d2a48d779346c3494d661",
 "plataforma/corretor-gabaritos.mjs": "372d0879432bd335c08185a83b767b6f387e66dc",
 "plataforma/tests/corretor-gabaritos.test.mjs": "8f4d9a9501cf376a3c0ded1a1b093c3364d5bf08",
 "scripts/verify-cor-e3-browser.mjs": "8657f43afabbe37739da6917dd2ebf27fe651641",
 "docs/avaliacoes/COR_E3_KEY_SET.md": "4492656971881b4675d2de3580c09b8dee9fbd5b",
 "plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs": "278cf12ea7b448f9008c5ac4fdba859a3fd91870",
 "plataforma/tests/design-salta-09.test.mjs": "44e3ee1ee0b4354b9a715bda39a57874a5b4cc0a",
 "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "7cbb58faa1a0c7c830e00ced13b6cba04c786f0e",
 ".github/workflows/test-design-salta-09.yml": "daed108ce24b44c0eb240b84c4c3c734f04163e9",
 "corretor/v2/assessments/key-set.mjs": "b3c6512f56db97b5477e2fb74ef9f2fc2a6264b2",
 "corretor/v2/tests/key-set.test.mjs": "d7bd4a9ec1aac348dc9bcaa1218b0a887ed0ecdd",
 "plataforma/tests/corretor-camera-progress-p1.test.mjs": "863823675fa5b9d90dd3fcf7d1ce6aa313d38b0d",
 "plataforma/tests/corretor-camera-torch-ui.test.mjs": "e0f487e569a684b432b0068f722cc1c166eb3254",
 "plataforma/tests/corretor-omr-camera-cross-integration.test.mjs": "4cdb6d1590fe495001cd10452d7206f5a5fef363",
 "plataforma/tests/corretor-stale-grade-audit-p1.test.mjs": "99e94cd587c10680ef1942042c9efcb0ccb75b4b",
 "plataforma/tests/corretor-visual-flow.test.mjs": "e0ac4501bff7dc2edb98278b9ad6e3f662d75ec8",
 "assessments-lab/tests/pr38-revisions.test.mjs": "8a3ecb74ee766741c43cba4fc107b59fef16010e"
});
const e3Frozen=['corretor/v2/assessments/key-set.mjs','corretor/v2/tests/key-set.test.mjs'];
const e3Paths=Object.freeze([...Object.keys(e3Pins),e3Guard]);
const e3DeltaFromFoundation=e3Paths.filter(p=>!e3Frozen.includes(p));
const samePaths=(actual,expected)=>actual.length===expected.length&&new Set(actual).size===expected.length&&expected.every(p=>actual.includes(p));
const textBlob=s=>{const bytes=Buffer.from(s,'utf8');return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
export function isE3Successor(){return ancestor(e3Foundation,'HEAD')}
export function assertE3Context(event){const pr=event?.pull_request;assert(event?.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.number===177&&pr?.head?.ref===e3Branch&&pr?.base?.ref==='main'&&pr?.base?.sha===E3_BASE,'Unauthorized E3 context')}
function collectE3Evidence(rev='HEAD'){
 const entries=fn=>Object.fromEntries(e3Paths.map(p=>[p,fn(p)]));
 return {ancestor:ancestor(e3Audit,E3_BASE)&&ancestor(E3_BASE,e3Foundation)&&ancestor(e3Foundation,rev),baseParents:git('rev-list','--parents','-n','1',E3_BASE),baseTree:git('rev-parse',E3_BASE+'^{tree}'),auditTree:git('rev-parse',e3Audit+'^{tree}'),foundationTree:git('rev-parse',e3Foundation+'^{tree}'),publishedHtml:show(E3_BASE,e1Html),publishedCss:show(E3_BASE,e1Css),delta:diffNames(E3_BASE,rev),foundationDelta:diffNames(e3Foundation,rev),head:entries(p=>git('ls-tree',rev,'--',p).split('\t')[0]),index:entries(p=>rev==='HEAD'?git('ls-files','--stage','--',p).split('\t')[0]:'100644 '+blobAt(rev,p)+' 0'),worktree:entries(p=>{if(rev!=='HEAD')return git('ls-tree',rev,'--',p).split('\t')[0];const st=lstatSync(new URL('../'+p,import.meta.url));return (st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p)}),dirty:rev==='HEAD'?list('diff','--name-only','-z','HEAD','--'):[],staged:rev==='HEAD'?list('diff','--cached','--name-only','-z','HEAD','--'):[],untracked:rev==='HEAD'?list('ls-files','--others','--exclude-standard','-z'):[]};
}
export function assertE3Evidence(e){
 assert(e?.ancestor&&e.baseParents===E3_BASE+' '+E2_BASE+' '+e3Audit&&e.baseTree===e3Tree&&e.auditTree===e3Tree&&e.foundationTree===e3FoundationTree,'E3 audited E2 and approved foundation ancestry/tree');
 assert(samePaths(e.delta,e3Paths)&&samePaths(e.foundationDelta,e3DeltaFromFoundation),'Unauthorized E3 exact delta');
 assert(textBlob(e.publishedHtml)===e2HtmlPin&&textBlob(e.publishedCss)===e2CssPin,'E3 published E2 pins');
 for(const p of e3Paths){
  // The guard itself cannot contain its own hash; its exact blob is reported
  // in PR evidence. All other authorized files are literal content pins.
  const pin=p===e3Guard?e.head[p]?.split(' ')[2]:e3Pins[p];
  assert(/^[0-9a-f]{40}$/.test(pin||'')&&e.head[p]==='100644 blob '+pin&&e.index[p]==='100644 '+pin+' 0'&&e.worktree[p]==='100644 blob '+pin,'E3 blob/index/worktree/mode '+p);
 }
 assert(e.dirty.length===0&&e.staged.length===0&&e.untracked.length===0,'E3 uncommitted/index/untracked change');
 return true;
}
export function verifyE3Scope(event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))){
 assertE3Context(event);assert(git('rev-parse','HEAD')===event.pull_request.head.sha,'Foreign E3 HEAD');
 assert(isE3Successor(),'E3 foundation ancestry');assert(verifyCorrectionLocalIntegrated()===true,'E3 integrated integrity');
 console.log('COR-E3-02 exact nominal scope PASS');return true;
}


// COR-E3-02-REC: exact new candidate, both independently approved predecessors.
// Historical classifiers and pins above are not broadened. The self-guard
// cannot contain its own SHA; the integration report pins its external object.
export const E3_REC_BASE='4b31657779638d226e7993fad97adc5c502b13fc';
const e3RecApproved='6b3194e0085419e25391a4754b3b9c35842e282f';
const e3RecPrevious='5c81eecbf4ff8085bc23ff0b22a75901e35ca20e';
const e3RecApprovedTree='2734ab735196854e0bd1b8afa1a4d69978927aa3';
const e3RecBibAudit='c63bd21c84983b625531f7d400fd6cbe4554b347';
const e3RecBibTree='c4503440320f8545d7726b1f3047fd3f3802f83c';
const recPins=Object.freeze({...reconciledPins,...e3Pins,
 '.github/workflows/test-design-salta-09.yml':'1ace2046e8ef50eba38fff1f7c68725556ed51ba',
 'corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs':'00737145148eca730b191421a37356061392b1e5',
 'plataforma/avaliacoes-biblioteca.mjs':'db982a60d5d93f2ce0a89ac528d6f7aa0418c93d',
 'plataforma/corretor-v2.html':'90d0312c32067c512e7d07cf59811d69f94d4165',
 'plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs':'b61c48612fc1ba70847409aa024f87744bfce318',
 'plataforma/tests/design-salta-09.test.mjs':'4f7bb796960dd65e4fb76ab3853170d99c802784',
 'scripts/verify-cor-e3-browser.mjs':'de9698b7c221f0e07c3d8ec2300992d9a3e6c368',
 'docs/avaliacoes/COR_E3_KEY_SET.md':'8fb954a10062be767b000ca1613a7b05c8427ffd'
});
const recPaths=Object.freeze([...Object.keys(recPins),e3Guard]);
const recFromE3=Object.freeze([...bibAccessPaths,'scripts/verify-cor-e3-browser.mjs','docs/avaliacoes/COR_E3_KEY_SET.md']);
export const isE3ReconciledSuccessor=()=>ancestor(e3RecApproved,'HEAD')&&ancestor(E3_REC_BASE,'HEAD');
export function assertE3ReconciledContext(event,head){
 const pr=event?.pull_request;
 assert(/^[a-f0-9]{40}$/.test(head||'')&&event?.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.number===177&&pr?.head?.ref===e3Branch&&pr?.head?.sha===head&&pr?.base?.ref==='main'&&pr?.base?.sha===E3_REC_BASE,'E3-02-REC unauthorized context');
 return true;
}
function collectE3ReconciledEvidence(rev='HEAD'){
 const entries=fn=>Object.fromEntries(recPaths.map(p=>[p,fn(p)]));
 return {
  headSha:git('rev-parse',rev),parents:git('rev-list','--parents','-n','1',rev),
  ancestry:ancestor(E3_BASE,e3RecApproved)&&ancestor(E3_BASE,e3RecBibAudit)&&ancestor(e3RecBibAudit,E3_REC_BASE)&&ancestor(E3_REC_BASE,rev)&&ancestor(e3RecApproved,rev),
  bibParents:git('rev-list','--parents','-n','1',E3_REC_BASE),bibTree:git('rev-parse',E3_REC_BASE+'^{tree}'),bibAuditTree:git('rev-parse',e3RecBibAudit+'^{tree}'),
  e3Parents:git('rev-list','--parents','-n','1',e3RecApproved),e3Tree:git('rev-parse',e3RecApproved+'^{tree}'),
  bibGuardPin:blobAt(E3_REC_BASE,e3Guard),e3GuardPin:blobAt(e3RecApproved,e3Guard),
  delta:diffNames(E3_REC_BASE,rev),fromE3:diffNames(e3RecApproved,rev),
  bibHtml:show(E3_REC_BASE,e1Html),bibCss:show(E3_REC_BASE,e1Css),e3Html:show(e3RecApproved,e1Html),e3Css:show(e3RecApproved,e1Css),
  head:entries(p=>git('ls-tree',rev,'--',p).split('\t')[0]),
  index:entries(p=>rev==='HEAD'?git('ls-files','--stage','--',p).split('\t')[0]:'100644 '+blobAt(rev,p)+' 0'),
  worktree:entries(p=>{if(rev!=='HEAD')return git('ls-tree',rev,'--',p).split('\t')[0];const st=lstatSync(new URL('../'+p,import.meta.url));return(st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p)}),
  dirty:rev==='HEAD'?list('diff','--no-ext-diff','--no-renames','--name-only','-z',rev,'--'):[],
  staged:rev==='HEAD'?list('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z',rev,'--'):[],
  untracked:rev==='HEAD'?list('ls-files','--others','--exclude-standard','-z'):[]
 };
}
export function assertE3ReconciledEvidence(e){
 assert(e?.ancestry&&/^[a-f0-9]{40}$/.test(e.headSha||'')&&e.parents===e.headSha+' '+e3RecApproved+' '+E3_REC_BASE,'E3-02-REC exact candidate parents/ancestry');
 assert(e.bibParents===E3_REC_BASE+' '+E3_BASE+' '+e3RecBibAudit&&e.bibTree===e3RecBibTree&&e.bibAuditTree===e3RecBibTree&&e.e3Parents===e3RecApproved+' '+e3RecPrevious&&e.e3Tree===e3RecApprovedTree,'E3-02-REC exact predecessor parents/trees');
 assert(e.bibGuardPin==='38221d1021e4cda15218986e8edc6cf294456123'&&e.e3GuardPin==='596aa6e651d58fc508393d5666dc2b1fac2ebc80','E3-02-REC historical guard pins');
 assert(e3Paths.length===20&&recFromE3.length===23&&exactSet(e.delta,e3Paths)&&exactSet(e.fromE3,recFromE3),'E3-02-REC exact dual deltas');
 assert(exactSet(Object.keys(e.head),recPaths)&&exactSet(Object.keys(e.index),recPaths)&&exactSet(Object.keys(e.worktree),recPaths),'E3-02-REC exact evidence paths');
 assert(textBlob(e.bibHtml)===reconciledPins[e1Html]&&textBlob(e.bibCss)===reconciledPins[e1Css]&&textBlob(e.e3Html)===e3Pins[e1Html]&&textBlob(e.e3Css)===e3Pins[e1Css],'E3-02-REC exact historical HTML/CSS pins');
 for(const p of recPaths){
  const v=e.head[p],pin=p===e3Guard?v?.split(' ')[2]:recPins[p];
  assert(/^[a-f0-9]{40}$/.test(pin||'')&&v==='100644 blob '+pin&&e.index[p]==='100644 '+pin+' 0'&&e.worktree[p]===v,'E3-02-REC blob/index/worktree/mode: '+p);
 }
 assert(!e.dirty.length&&!e.staged.length&&!e.untracked.length,'E3-02-REC dirty/index/untracked');
 return true;
}
export function verifyE3ReconciledScope(event=process.env.GITHUB_EVENT_NAME==='pull_request'?JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')):null){
 if(event)assertE3ReconciledContext(event,git('rev-parse','HEAD'));
 else assert(!process.env.GITHUB_ACTIONS,'E3-02-REC unauthorized context: expected real pull_request event in CI');
 assert(isE3ReconciledSuccessor(),'E3-02-REC missing exact successor ancestry');
 assert(verifyCorrectionLocalIntegrated()===true,'E3-02-REC integrated integrity');
 console.log('COR-E3-02-REC exact combined candidate scope PASS');return true;
}

// COR-LIMPEZA-01: separate exact nominal successor, never an expanded #177 classifier.
// An empty identity commit was necessary because GitHub rejects a PR with no commits.
// It has the published tree exactly; FIX01, FIX02, FIX03 and FIX04 extend the exact authenticated candidate chain.
export const LIMPEZA_BASE='91980b585bcdf374924617154276abd578de99f2';
export const LIMPEZA_PR=178;
const limpezaBranch='fix/cor-limpeza-01',limpezaAnchor='409a95272991b0d304a38fe605633934639a0f41';
const limpezaRec='1443b67a05b8f02c2cb8ab4eafd8c8af4627bb85',limpezaPublishedTree='f18b53e582f29c255f2b7bcf2b923f02af056314';
const limpezaInitial='001f9b0c5a09b7d57c95ccec0ba8ecbd1f7595da',limpezaInitialTree='130b13237b6d81544b5fe382407ed478dae616e8',limpezaInitialGuard='f114e35986e1aaffa8efea55f0f6f361d8f15a86';
const limpezaFix01='f42c276258a8436e03366619a6386d7e82a4059e',limpezaFix01Tree='7cebc91da511d43bd174c91626a77e72ef143ad4',limpezaFix01Guard='e2f981d3efa78c7331f373c8f553c7c9c5863b49';
const limpezaFix02='9acfa0b57d961c27f6fd26c667973b20fbd820c1',limpezaFix02Tree='0bd114ad46b245b19fbedbd70d5585264bb13f3a',limpezaFix02Guard='b4f0985d5b429901340c045171d0b74658a807d4';
const limpezaPrevious='b02c6d02422611e1ef5b59f22be2c225453cddae',limpezaPreviousTree='38cf994cf7301d55e48903967ac1eda2ce75b406',limpezaPreviousGuard='61e8d8383445868b70cfcd1f54f8e5b8a6b04287';
const limpezaFix01Paths=Object.freeze(["corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs","scripts/verify-economy-browser.mjs","scripts/verify-direct-pdf-browser.mjs","scripts/verify-correction-local-scope.mjs"]);
const limpezaFix02Paths=Object.freeze(["plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs","scripts/verify-economy-browser.mjs","scripts/verify-direct-pdf-browser.mjs","scripts/verify-direct-pdf-mobile.mjs",".github/workflows/test-economy-print.yml","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","scripts/verify-correction-local-scope.mjs"]);
const limpezaFix03Paths=Object.freeze(["scripts/verify-cor-limpeza-browser.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","scripts/verify-correction-local-scope.mjs"]);
const limpezaFix04Paths=Object.freeze(["scripts/verify-cor-limpeza-browser.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","scripts/verify-correction-local-scope.mjs"]);
const limpezaPins=Object.freeze({
  "plataforma/corretor-v2.html": "2e4025bc6272e482dbb2b677014e88b845660517",
  "plataforma/avaliacoes-biblioteca.mjs": "d4f8cf4eddf387ad0710b3e3c22e32bd16a9b3b8",
  "plataforma/avaliacoes-biblioteca.css": "8dfdb5c07635306376297a4c08f6a8f21f5e58e3",
  "plataforma/salta-visual/corretor.css": "decf9253f29188d19895ca5cd9eaa570fbbe34aa",
  "plataforma/tests/corretor-interface.test.mjs": "db5528bf23414593617dbff5c0155ff97a481f9b",
  "plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs": "04bbc723466f38d11495437c9842ff1f4df33767",
  "plataforma/tests/design-salta-09.test.mjs": "d83882cc053db631d7d65b8d514588e252e9faac",
  "corretor/v2/scan-safe/tests/protected-sources.test.mjs": "b7f742e73e4626748cd6d01f80e048e3d4e24e8d",
  "assessments-service/tests/lifecycle-browser.mjs": "96fbcf5cba2e33f4769397ec4f3b946c96cbdc86",
  "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "d46ef9924c26f3554883f3eefc01d225f1d767ed",
  "scripts/verify-cor-limpeza-browser.mjs": "6acf713c2bffb161c20f542dbf6aab92c2407feb",
  "scripts/verify-economy-browser.mjs": "b127e79a504e8cca8e7ea6f60f479ce4a122a591",
  "scripts/verify-direct-pdf-browser.mjs": "abeabe3b2186e9ff36c693f70a53156d232c039a",
  ".github/workflows/test-design-salta-09.yml": "208329e64c0ef259c2e3f0aa789b6c603a92ba1d",
  "scripts/verify-direct-pdf-mobile.mjs": "dd8fdd9245a60333b0f163b328ad412aaf6c207b",
  ".github/workflows/test-economy-print.yml": "ed88ccbebf120b32f0074331e362ba5f3bc8765a"
});
const limpezaPaths=Object.freeze([...Object.keys(limpezaPins),e3Guard]);
const limpezaFix01Total=Object.freeze(limpezaPaths.filter(p=>p!=='scripts/verify-direct-pdf-mobile.mjs'&&p!=='.github/workflows/test-economy-print.yml'));
export const isLimpezaSuccessor=()=>ancestor(LIMPEZA_BASE,'HEAD')&&ancestor(limpezaAnchor,'HEAD');
export function assertLimpezaContext(event,head){
 const pr=event?.pull_request,repo='d4nny3l/portal-do-aluno';
 assert(/^[a-f0-9]{40}$/.test(head||'')&&event?.repository?.full_name===repo&&pr?.number===LIMPEZA_PR&&pr?.head?.ref===limpezaBranch&&pr?.head?.sha===head&&pr?.head?.repo?.full_name===repo&&pr?.base?.ref==='main'&&pr?.base?.sha===LIMPEZA_BASE&&pr?.base?.repo?.full_name===repo,'COR-LIMPEZA-01 unauthorized context');
 return true;
}
function collectLimpezaEvidence(rev='HEAD'){
 const entries=fn=>Object.fromEntries(limpezaPaths.map(p=>[p,fn(p)]));
 return {
  headSha:git('rev-parse',rev),parents:git('rev-list','--parents','-n','1',rev),
  ancestry:ancestor(E3_REC_BASE,limpezaRec)&&ancestor(limpezaRec,LIMPEZA_BASE)&&ancestor(LIMPEZA_BASE,limpezaAnchor)&&ancestor(limpezaAnchor,limpezaInitial)&&ancestor(limpezaInitial,limpezaFix01)&&ancestor(limpezaFix01,limpezaFix02)&&ancestor(limpezaFix02,limpezaPrevious)&&ancestor(limpezaPrevious,rev),
  baseParents:git('rev-list','--parents','-n','1',LIMPEZA_BASE),baseTree:git('rev-parse',LIMPEZA_BASE+'^{tree}'),
  recTree:git('rev-parse',limpezaRec+'^{tree}'),recGuard:blobAt(limpezaRec,e3Guard),
  anchorParents:git('rev-list','--parents','-n','1',limpezaAnchor),anchorTree:git('rev-parse',limpezaAnchor+'^{tree}'),
  initialParents:git('rev-list','--parents','-n','1',limpezaInitial),initialTree:git('rev-parse',limpezaInitial+'^{tree}'),initialGuard:blobAt(limpezaInitial,e3Guard),
  fix01Parents:git('rev-list','--parents','-n','1',limpezaFix01),fix01Tree:git('rev-parse',limpezaFix01+'^{tree}'),fix01Guard:blobAt(limpezaFix01,e3Guard),
  fix02Parents:git('rev-list','--parents','-n','1',limpezaFix02),fix02Tree:git('rev-parse',limpezaFix02+'^{tree}'),fix02Guard:blobAt(limpezaFix02,e3Guard),
  fix03Runner:blobAt(limpezaPrevious,'scripts/verify-cor-limpeza-browser.mjs'),
  previousParents:git('rev-list','--parents','-n','1',limpezaPrevious),previousTree:git('rev-parse',limpezaPrevious+'^{tree}'),previousGuard:blobAt(limpezaPrevious,e3Guard),
  historicalEconomy:blobAt(LIMPEZA_BASE,'scripts/verify-economy-browser.mjs'),historicalPdf:blobAt(LIMPEZA_BASE,'scripts/verify-direct-pdf-browser.mjs'),
  historicalMobile:blobAt(LIMPEZA_BASE,'scripts/verify-direct-pdf-mobile.mjs'),historicalEconomyWorkflow:blobAt(LIMPEZA_BASE,'.github/workflows/test-economy-print.yml'),
  fix01Delta:diffNames(LIMPEZA_BASE,limpezaFix01),fix01FromInitial:diffNames(limpezaInitial,limpezaFix01),
  fix02Delta:diffNames(LIMPEZA_BASE,limpezaFix02),fix02FromFix01:diffNames(limpezaFix01,limpezaFix02),
  fix03Delta:diffNames(LIMPEZA_BASE,limpezaPrevious),fix03FromFix02:diffNames(limpezaFix02,limpezaPrevious),
  delta:diffNames(LIMPEZA_BASE,rev),fromPrevious:diffNames(limpezaPrevious,rev),
  head:entries(p=>git('ls-tree',rev,'--',p).split('\t')[0]),
  index:entries(p=>rev==='HEAD'?git('ls-files','--stage','--',p).split('\t')[0]:'100644 '+blobAt(rev,p)+' 0'),
  worktree:entries(p=>{if(rev!=='HEAD')return git('ls-tree',rev,'--',p).split('\t')[0];const st=lstatSync(new URL('../'+p,import.meta.url));return(st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p)}),
  dirty:rev==='HEAD'?list('diff','--no-ext-diff','--no-renames','--name-only','-z',rev,'--'):[],
  staged:rev==='HEAD'?list('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z',rev,'--'):[],
  untracked:rev==='HEAD'?list('ls-files','--others','--exclude-standard','-z'):[]
 };
}
export function assertLimpezaEvidence(e){
 assert(e?.ancestry&&/^[a-f0-9]{40}$/.test(e.headSha||'')&&e.parents===e.headSha+' '+limpezaPrevious,'COR-LIMPEZA-01 exact candidate parent/ancestry');
 assert(e.baseParents===LIMPEZA_BASE+' '+E3_REC_BASE+' '+limpezaRec&&e.baseTree===limpezaPublishedTree&&e.recTree===limpezaPublishedTree&&e.recGuard==='40a9abfb23663adf2bb0d62d7819b3a1087882f1','COR-LIMPEZA-01 exact published REC predecessor');
 assert(e.anchorParents===limpezaAnchor+' '+LIMPEZA_BASE&&e.anchorTree===limpezaPublishedTree,'COR-LIMPEZA-01 empty identity anchor');
 assert(e.initialParents===limpezaInitial+' '+limpezaAnchor&&e.initialTree===limpezaInitialTree&&e.initialGuard===limpezaInitialGuard,'COR-LIMPEZA-01 exact initial predecessor');
 assert(e.fix01Parents===limpezaFix01+' '+limpezaInitial&&e.fix01Tree===limpezaFix01Tree&&e.fix01Guard===limpezaFix01Guard,'COR-LIMPEZA-01 exact historical FIX01 predecessor');
 assert(e.fix02Parents===limpezaFix02+' '+limpezaFix01&&e.fix02Tree===limpezaFix02Tree&&e.fix02Guard===limpezaFix02Guard,'COR-LIMPEZA-01 exact historical FIX02 predecessor');
 assert(e.previousParents===limpezaPrevious+' '+limpezaFix02&&e.previousTree===limpezaPreviousTree&&e.previousGuard===limpezaPreviousGuard&&e.fix03Runner==='44d8ab2a61412a74bc486988087aac75f16df12c','COR-LIMPEZA-01 exact FIX04 predecessor FIX03');
 assert(limpezaFix01Total.length===15&&limpezaFix01Paths.length===5&&exactSet(e.fix01Delta,limpezaFix01Total)&&exactSet(e.fix01FromInitial,limpezaFix01Paths),'COR-LIMPEZA-01 historical FIX01 exact 15 total / 5 incremental');
 assert(e.historicalEconomy==='ab84bdcad337e29bc77f8db8bf83b7f217ded522'&&e.historicalPdf==='7ed1e947e9ef192bae720ae9e2e747745c194db7','COR-LIMPEZA-01 historical PDF/economy runner pins');
 assert(e.historicalMobile==='2d500a6d7f3f67c7936b49180dcbb8a2cee20bbc'&&e.historicalEconomyWorkflow==='30211e2682dfcb05926eb31a7a28e43d2b25b43e','COR-LIMPEZA-01 historical mobile/economy workflow pins');
 assert(limpezaPaths.length===17&&limpezaFix02Paths.length===7&&exactSet(e.fix02Delta,limpezaPaths)&&exactSet(e.fix02FromFix01,limpezaFix02Paths),'COR-LIMPEZA-01 historical FIX02 exact 17 total / 7 incremental');
 assert(limpezaPaths.length===17&&limpezaFix03Paths.length===3&&exactSet(e.fix03Delta,limpezaPaths)&&exactSet(e.fix03FromFix02,limpezaFix03Paths),'COR-LIMPEZA-01 historical FIX03 exact 17 total / 3 incremental');
 assert(limpezaPaths.length===17&&limpezaFix04Paths.length===3&&exactSet(e.delta,limpezaPaths)&&exactSet(e.fromPrevious,limpezaFix04Paths),'COR-LIMPEZA-01 exact FIX04 three paths and 17 total paths');
 assert(exactSet(Object.keys(e.head),limpezaPaths)&&exactSet(Object.keys(e.index),limpezaPaths)&&exactSet(Object.keys(e.worktree),limpezaPaths),'COR-LIMPEZA-01 exact evidence paths');
 for(const p of limpezaPaths){
  const v=e.head[p],pin=p===e3Guard?v?.split(' ')[2]:limpezaPins[p];
  assert(/^[a-f0-9]{40}$/.test(pin||'')&&v==='100644 blob '+pin&&e.index[p]==='100644 '+pin+' 0'&&e.worktree[p]===v,'COR-LIMPEZA-01 exact blob/index/worktree/mode: '+p);
 }
 assert(!e.dirty.length&&!e.staged.length&&!e.untracked.length,'COR-LIMPEZA-01 dirty/index/untracked');
 return true;
}
export function verifyLimpezaScope(event=process.env.GITHUB_EVENT_NAME==='pull_request'?JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')):null){
 if(isE303())return verifyE303Scope();
 if(isRefinoSuccessor())return verifyRefinoScope(event);
 if(event)assertLimpezaContext(event,git('rev-parse','HEAD'));
 else assert(!process.env.GITHUB_ACTIONS,'COR-LIMPEZA-01 unauthorized context: expected real pull_request event');
 assert(isLimpezaSuccessor(),'COR-LIMPEZA-01 missing nominal successor ancestry');
 assert(verifyCorrectionLocalIntegrated()===true,'COR-LIMPEZA-01 integrated integrity');
 console.log('COR-LIMPEZA-01 exact nominal successor PASS');return true;
}

// Pure evidence validation for isolated counterexamples. The production
// entry point always collects its own evidence from the actual checkout.

 // COR-UI-REFINO-01: single nominal successor of the published LIMPEZA tree.
export const REFINO_BASE='81018d32ac15d39215d396d8327db4cf6522b9a0';
const refinoAudit='b2f0208ba625e94a6b99a2b6d5829fd2d7341b6f',refinoTree='33b5cf6f9f9a35ef52dd26739139643f3a4eeff3',refinoBranch='fix/cor-ui-refino-01';
const refinoPins=Object.freeze({
  "plataforma/salta-visual/corretor.css": "67dc98b5a498d5a0d1ff22bc12f594976bc03705",
  "plataforma/avaliacoes-biblioteca.mjs": "c8c2c39180f26f3168b22bef40cf0a69d5624620",
  "plataforma/corretor-v2.html": "f2428f12c705b1496960b024d4730dec15644924",
  "plataforma/tests/design-salta-09.test.mjs": "6a8cd29353970d104123d1b5654720eb5d28b54f",
  ".github/workflows/test-design-salta-09.yml": "5c645d7828c0a197750895c7f1fb8a9cf1055102",
  "scripts/verify-cor-limpeza-browser.mjs": "b1bf790ac7157e0f10f06d448caaf8b9f873ab85",
  "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "1da2b0124ea388c9d3c8c0d046f5be8840c1de3d"
});
const refinoPaths=Object.freeze([...Object.keys(refinoPins),e3Guard]);
export const isRefinoSuccessor=()=>ancestor(REFINO_BASE,'HEAD')&&git('rev-parse','HEAD')!==REFINO_BASE;
export function assertRefinoContext(event,head){
 const pr=event?.pull_request,repo='d4nny3l/portal-do-aluno';
 assert(/^[a-f0-9]{40}$/.test(head||'')&&event?.repository?.full_name===repo&&Number.isSafeInteger(pr?.number)&&pr.number>178&&pr.head?.ref===refinoBranch&&pr.head.sha===head&&pr.head.repo?.full_name===repo&&pr.base?.ref==='main'&&pr.base.sha===REFINO_BASE&&pr.base.repo?.full_name===repo,'COR-UI-REFINO-01 unauthorized context');
 return true;
}
function collectRefinoEvidence(){
 const entries=fn=>Object.fromEntries(refinoPaths.map(p=>[p,fn(p)]));
 return {headSha:git('rev-parse','HEAD'),parents:git('rev-list','--parents','-n','1','HEAD'),
  ancestry:ancestor(refinoAudit,REFINO_BASE)&&ancestor(REFINO_BASE,'HEAD'),
  baseParents:git('rev-list','--parents','-n','1',REFINO_BASE),baseTree:git('rev-parse',REFINO_BASE+'^{tree}'),
  auditTree:git('rev-parse',refinoAudit+'^{tree}'),auditGuard:blobAt(refinoAudit,e3Guard),
  delta:diffNames(REFINO_BASE,'HEAD'),
  head:entries(p=>git('ls-tree','HEAD','--',p).split('\t')[0]),
  index:entries(p=>git('ls-files','--stage','--',p).split('\t')[0]),
  worktree:entries(p=>{const st=lstatSync(new URL('../'+p,import.meta.url));return(st.isFile()&&!(st.mode&0o111)?'100644 blob ':'invalid ')+fileBlob(p)}),
  dirty:list('diff','--no-ext-diff','--no-renames','--name-only','-z','HEAD','--'),
  staged:list('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z','HEAD','--'),
  untracked:list('ls-files','--others','--exclude-standard','-z')};
}
export function assertRefinoEvidence(e){
 assert(e?.ancestry&&/^[a-f0-9]{40}$/.test(e.headSha||'')&&e.parents===e.headSha+' '+REFINO_BASE,'COR-UI-REFINO-01 exact candidate parent/ancestry');
 assert(e.baseParents===REFINO_BASE+' '+LIMPEZA_BASE+' '+refinoAudit&&e.baseTree===refinoTree&&e.auditTree===refinoTree&&e.auditGuard==='4f81861ed323d0ad02f4f5c1e70e5476fe41d762','COR-UI-REFINO-01 exact published LIMPEZA predecessor');
 assert(refinoPaths.length===8&&exactSet(e.delta,refinoPaths),'COR-UI-REFINO-01 exact eight-path delta');
 assert(exactSet(Object.keys(e.head),refinoPaths)&&exactSet(Object.keys(e.index),refinoPaths)&&exactSet(Object.keys(e.worktree),refinoPaths),'COR-UI-REFINO-01 exact evidence paths');
 for(const p of refinoPaths){const v=e.head[p],pin=p===e3Guard?v?.split(' ')[2]:refinoPins[p];assert(/^[a-f0-9]{40}$/.test(pin||'')&&v==='100644 blob '+pin&&e.index[p]==='100644 '+pin+' 0'&&e.worktree[p]===v,'COR-UI-REFINO-01 exact blob/index/worktree/mode: '+p);}
 assert(!e.dirty.length&&!e.staged.length&&!e.untracked.length,'COR-UI-REFINO-01 dirty/index/untracked');return true;
}
export function verifyRefinoScope(event=process.env.GITHUB_EVENT_NAME==='pull_request'?JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')):null){
 if(isE303())return verifyE303Scope();
 if(event)assertRefinoContext(event,git('rev-parse','HEAD'));else assert(!process.env.GITHUB_ACTIONS,'COR-UI-REFINO-01 unauthorized CI context');
 assert(isRefinoSuccessor(),'COR-UI-REFINO-01 missing published ancestry');
 assert(verifyCorrectionLocalIntegrated()===true,'COR-UI-REFINO-01 integrated integrity');
 console.log('COR-UI-REFINO-01 exact nominal successor PASS');return true;
}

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
 const bib=e.bib!=null,rec=e.rec!=null,e3=e.e3!=null,combined=e.e3Rec!=null,limpeza=e.limpeza!=null,refino=e.refino!=null;
 if(refino){assert(limpeza&&e.limpeza.headSha===refinoAudit,'COR-UI-REFINO-01 protected sources missing historical LIMPEZA');assertRefinoEvidence(e.refino);}
 if(limpeza){assert(combined,'COR-LIMPEZA-01 missing REC historical evidence');assertLimpezaEvidence(e.limpeza);}
 if(combined){assert(bib&&rec&&e3&&e.e2,'E3-02-REC missing predecessor evidence');assertE3ReconciledEvidence(e.e3Rec);}
 assert(!(bib&&e3)||combined,'E3-02-REC missing combined evidence');
 if(bib){assertBibAccessEvidence(e.bib);assert(e.bib.publishedHtml===visualSuccessor&&e.bib.previousBibHtml===expectedBibAccessHtml(visual),'BIB-172 historical HTML slots');}
 if(rec){assert(bib&&e.e2,"BIB-172-REC missing predecessor evidence");assertBibReconciledEvidence(e.rec);assertE2Evidence(e.e2,visualSuccessor,successorCss);}
 if(e3){assertE3Evidence(e.e3);assertE2Evidence(e.e2,visualSuccessor,successorCss);assert(e.e3.publishedHtml===expectedE2Html(visualSuccessor)&&e.e3.publishedCss===expectedE2Css(successorCss),'E3 historical E2 transformations');}
 const successorHtml=rec?expectedE2Html(expectedBibAccessHtml(visualSuccessor)):e3?expectedE2Html(visualSuccessor):bib?expectedBibAccessHtml(visualSuccessor):visualSuccessor;
 const currentCss=rec||e3?expectedE2Css(successorCss):successorCss;
 if(combined)assert(e.e3Rec.bibHtml===successorHtml&&e.e3Rec.bibCss===currentCss,'E3-02-REC historical BIB/E2 transformations');
 const activeHtmlPin=refino?refinoPins[e1Html]:limpeza?limpezaPins[e1Html]:combined?recPins[e1Html]:e3?e3Pins[e1Html]:rec?reconciledHtmlPin():bib?bibPins[e1Html]:cv2HtmlPin;
 const activeCssPin=refino?refinoPins[e1Css]:limpeza?limpezaPins[e1Css]:combined?recPins[e1Css]:e3?e3Pins[e1Css]:rec?e2CssPin:cv2CssPin;
 assert(e3?textBlob(e.headHtml)===activeHtmlPin&&textBlob(e.worktreeHtml)===activeHtmlPin:e.headHtml===successorHtml&&e.worktreeHtml===successorHtml,'Integrated correction HTML rollback or unauthorized slot change');
 assert(e3?textBlob(e.cv2HeadCss)===activeCssPin&&textBlob(e.cv2WorktreeCss)===activeCssPin:e.cv2HeadCss===currentCss&&e.cv2WorktreeCss===currentCss,'COR-VIS-02 CSS transformation changed or rolled back');
 assert(e.e1CssHead===activeCssPin&&e.e1CssIndex===activeCssPin&&e.e1CssWorktree===activeCssPin,'COR-VIS-01 CSS changed or rolled back: COR-VIS-02 exact successor required');
 assert(e.e1HtmlIndex===activeHtmlPin&&e.e1Modes.length===5&&e.e1Modes.every(x=>x==='100644'),'COR-VIS-01 index or mode changed');
 for(const [p,pin] of Object.entries(pins)){
  assert(e.squashBlobs[p]===pin,'Invalid #141 squash pin: '+p);
  const current=refino&&Object.hasOwn(refinoPins,p)?refinoPins[p]:limpeza&&Object.hasOwn(limpezaPins,p)?limpezaPins[p]:combined&&Object.hasOwn(recPins,p)?recPins[p]:e3&&Object.hasOwn(e3Pins,p)?e3Pins[p]:rec&&Object.hasOwn(reconciledPins,p)?reconciledPins[p]:bib&&Object.hasOwn(bibPins,p)?bibPins[p]:p===e1Html?activeHtmlPin:pin;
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
 const exact=[...new Set([harnessPath,e1Html,e1Css,...(bib?bibProtected:[]),...(e3?['plataforma/avaliacoes-biblioteca.mjs',...e3Frozen]:[]),...(limpeza?['plataforma/avaliacoes-biblioteca.css','assessments-service/tests/lifecycle-browser.mjs']:[])])];
 assert(e.protectedDelta.length===exact.length&&new Set(e.protectedDelta).size===exact.length&&exact.every(p=>e.protectedDelta.includes(p)),'Integrated protected sources changed: '+e.protectedDelta.join(','));

 assert(e.protectedWorktreeDelta.length===0&&e.protectedIndexDelta.length===0&&e.protectedUntracked.length===0,'Uncommitted protected sources changed: '+[...e.protectedWorktreeDelta,...e.protectedIndexDelta,...e.protectedUntracked].join(','));
 return true;
}
export function collectCorrectionLocalIntegratedEvidence(){
 if(isE303())return e303HistoricalEvidence();
 const combined=isE3ReconciledSuccessor(),e3=isE3Successor(),bib=isBibAccessSuccessor(),bibRec=isBibReconciledSuccessor(),limpeza=isLimpezaSuccessor(),refino=isRefinoSuccessor();
 const p='plataforma/corretor-v2.html';
 const blobs=fn=>Object.fromEntries(Object.keys(pins).map(p=>[p,fn(p)]));
 return {
  bib:bib?collectBibAccessEvidence(bibRec?auditedBib:'HEAD'):null,
  e2:bibRec?collectE2Evidence(auditedE2):e3?collectE2Evidence(E3_BASE):null,
  rec:bibRec?collectBibReconciledEvidence(combined?e3RecBibAudit:'HEAD'):null,
  e3:e3?collectE3Evidence(combined?e3RecApproved:'HEAD'):null,
  e3Rec:combined?collectE3ReconciledEvidence(limpeza?limpezaRec:'HEAD'):null,
  limpeza:limpeza?collectLimpezaEvidence(refino?refinoAudit:'HEAD'):null,
  refino:refino?collectRefinoEvidence():null,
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
 if(isE303())return verifyE303Scope();
 if(isRefinoSuccessor()&&process.env.GITHUB_EVENT_NAME==='pull_request')assertRefinoContext(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),git('rev-parse','HEAD'));
 else if(isRefinoSuccessor())assert(!process.env.GITHUB_ACTIONS,'COR-UI-REFINO-01 unauthorized CI context');
 else if(isLimpezaSuccessor()&&process.env.GITHUB_EVENT_NAME==='pull_request')assertLimpezaContext(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),git('rev-parse','HEAD'));
 else if(isLimpezaSuccessor())assert(!process.env.GITHUB_ACTIONS,'COR-LIMPEZA-01 unauthorized CI context');
 else if(isE3ReconciledSuccessor()&&process.env.GITHUB_EVENT_NAME==='pull_request')assertE3ReconciledContext(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),git('rev-parse','HEAD'));
 else if(isE3Successor()&&process.env.GITHUB_EVENT_NAME==='pull_request'){const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));assertE3Context(event);assert(git('rev-parse','HEAD')===event.pull_request.head.sha,'Foreign E3 HEAD');}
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
 const event=isE303()?null:JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 if(isE303())verifyE303Scope();else if(event?.pull_request?.head?.ref==='codex/cor-e3-03')verifyE303Scope();else if(event?.pull_request?.head?.ref===refinoBranch)verifyRefinoScope(event);else if(event?.pull_request?.head?.ref===limpezaBranch)verifyLimpezaScope(event);else if(event?.pull_request?.head?.ref===e3Branch&&event?.pull_request?.base?.sha===E3_REC_BASE)verifyE3ReconciledScope(event);else if(event?.pull_request?.head?.ref===e3Branch)verifyE3Scope(event);else if(event?.pull_request?.head?.ref===e2Branch)verifyE2Scope(event);else if(event?.pull_request?.head?.ref===cv2Branch)verifyCorVis02Scope(event);else if(event?.pull_request?.head?.ref==='feat/cor-vis-01-official-corretor')verifyCorVis01Scope(event);else verifyCorrectionLocalScope();
}catch(e){console.error('Not correction-local scope:',e.message);process.exitCode=1}}
