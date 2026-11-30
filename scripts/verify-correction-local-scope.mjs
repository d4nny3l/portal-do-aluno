// Issue #141, post-squash baseline. No production deployment.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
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
// BIB-172: a nominal successor to the E1 tree, not an E1 or #142 fast path.
// The guard's own blob is independently pinned in the PR evidence; its path,
// mode, tracked/index/worktree state and all other candidate blobs are checked.
export const BIB_ACCESS_BASE='6733f90d471e3db55695bf319946fec454a40295';
const bibE1='63f31d7e5691fe29cdebdef55b88be8c84210b3a';
const bibPins=Object.freeze({
 "assessments-service/worker.mjs": "b577143d3cfccc631bd13a00b500d027f92db7db",
 "assessments-service/dependencies.json": "724f1a69ff7c3950f92e76cfec5eabbc00934099",
 "corretor/v2/assessments/private-client.mjs": "bf24f6d7f7a1a1a5897d3a079e26fb49dc539eaa",
 "corretor/v2/assessments/private-library.mjs": "2dfa9a23ef292fae4a070c6a6e41a5bc2da961ec",
 "plataforma/catalogo-avaliacoes.mjs": "63a84eee52201055f5102d13f0e803495726cd0b",
 "plataforma/avaliacoes-biblioteca.mjs": "2e6e5110939be9ea937638dc7808843b2ca89d93",
 "plataforma/corretor-v2.html": "42e9415d042c541197da62e52c4ac199f1b2d2ff",
 "plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs": "f51c377d29f22ea088fbaecc7c2394c895717e24",
 "assessments-service/tests/catalog-pages.test.mjs": "169f7dc6ca786a7a3fee37e574a2a246a1b60ae9",
 "plataforma/tests/bib-acesso-172.test.mjs": "77e47c3f6a4a5f22c32a6ac5a8d2ddb963a89931",
 "assessments-service/integrity.mjs": "84d4a7fd121e558748366540902ae2a31d0d8c30",
 "corretor/v2/scan-safe/tests/protected-sources.test.mjs": "5eb72c20c8276c1edce5c4d9cdb057aedaa0c041",
 "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "ea400ff7bb115cff855ae7f1e058b4bc57eb1cd9",
 "plataforma/tests/design-salta-09.test.mjs": "ee2f49797a0cac693e7ee3c8b0b8541d2b0799aa",
 ".github/workflows/test-design-salta-09.yml": "6d8a25350e6a007d781dca81564428a679db8802",
 ".github/workflows/test-assessments-embedded.yml": "588cafee84d3a04273e268fe983388111e6b319a",
 "docs/avaliacoes/BIB_ACESSO_172.md": "d27dffb9fbaaffa1e33c377a095a6bea7e1fa6ea",
 "plataforma/tests/piloto-avaliacoes-isolado.test.mjs": "a215020dfb8af2420d9b647d6723ba83fb616efe",
 ".github/workflows/test-pilot-pages-isolated.yml": "1f8549344d0692554814efaab3acc3a976085a68"
});
const bibGuard='scripts/verify-correction-local-scope.mjs';
export const bibAccessPaths=Object.freeze([...Object.keys(bibPins),bibGuard]);
const bibProtected=Object.freeze(bibAccessPaths.filter(p=>
 p!=='plataforma/corretor-v2.html'&&
 p!=='corretor/v2/scan-safe/tests/protected-sources.test.mjs'&&
 p!=='corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs'&&
 (p.startsWith('assessments-service/')||p.startsWith('corretor/v2/')||p==='plataforma/avaliacoes-biblioteca.mjs')));
export function expectedBibAccessHtml(html){
 const old='./avaliacoes-biblioteca.mjs?v=20261126local01';
 assert(html.split(old).length===2,'BIB-172 HTML cache-bust slot');
 return html.replace(old,'./avaliacoes-biblioteca.mjs?v=20261130bib01');
}
export const isBibAccessSuccessor=()=>ancestor(BIB_ACCESS_BASE,'HEAD')&&git('rev-parse','HEAD')!==BIB_ACCESS_BASE;
function collectBibAccessEvidence(){
 return {baseAncestor:ancestor(BIB_ACCESS_BASE,'HEAD'),e1Ancestor:ancestor(bibE1,BIB_ACCESS_BASE),
  e1TreeEquivalent:git('rev-parse',BIB_ACCESS_BASE+'^{tree}')===git('rev-parse',bibE1+'^{tree}'),
  delta:diffNames(BIB_ACCESS_BASE,'HEAD'),head:Object.fromEntries(bibAccessPaths.map(p=>[p,git('ls-tree','HEAD','--',p).split('\t')[0]])),
  worktreeDelta:list('diff','--no-ext-diff','--no-renames','--name-only','-z','HEAD','--'),
  indexDelta:list('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z','HEAD','--'),
  untracked:list('ls-files','--others','--exclude-standard','-z')};
}
export function assertBibAccessEvidence(e){
 assert(e?.baseAncestor&&e.e1Ancestor&&e.e1TreeEquivalent,'BIB-172 historical E1 ancestry');
 assert(e.delta.length===bibAccessPaths.length&&new Set(e.delta).size===bibAccessPaths.length&&bibAccessPaths.every(p=>e.delta.includes(p)),'BIB-172 exact nominal delta');
 assert(Object.keys(e.head).length===bibAccessPaths.length,'BIB-172 exact head paths');
 for(const [p,pin] of Object.entries(bibPins))assert(e.head[p]==='100644 blob '+pin,'BIB-172 blob/mode changed or rolled back: '+p);
 assert(/^100644 blob [a-f0-9]{40}$/.test(e.head[bibGuard]),'BIB-172 guard mode');
 assert(e.worktreeDelta.length===0&&e.indexDelta.length===0&&e.untracked.length===0,'BIB-172 uncommitted/index/untracked change');
 return true;
}
export function verifyBibAccessScope(){
 if(process.env.GITHUB_EVENT_NAME==='pull_request'){
  const e=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),pr=e.pull_request;
  assert(e.repository?.full_name==='d4nny3l/portal-do-aluno'&&pr?.head?.ref==='feat/bib-acesso-172'&&pr?.base?.ref==='main'&&pr?.base?.sha===BIB_ACCESS_BASE&&pr.head.sha===git('rev-parse','HEAD'),'BIB-172 unauthorized candidate context');
 }
 assert(isBibAccessSuccessor(),'BIB-172 missing successor ancestry');
 assert(verifyCorrectionLocalIntegrated()===true,'BIB-172 integrated integrity');
 console.log('BIB-172 nominal exact candidate scope PASS');
 return true;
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
 const bib=e.bib!=null;if(bib)assertBibAccessEvidence(e.bib);
 const currentVisual=bib?expectedBibAccessHtml(visual):visual;
 assert(e.e1Ancestor&&e.e1BaseHtml===expected&&e.e1BaseHtmlBlob===pins[e1Html],'Invalid COR-VIS-01 baseline ancestry or historical HTML pin');
 assert(e.headHtml===currentVisual&&e.worktreeHtml===currentVisual,'Integrated correction HTML rollback or unauthorized slot change');
 assert(e.e1CssHead===e1CssPin&&e.e1CssIndex===e1CssPin&&e.e1CssWorktree===e1CssPin,'COR-VIS-01 CSS changed or rolled back');
 assert(e.e1HtmlIndex===(bib?bibPins[e1Html]:e1HtmlPin)&&e.e1Modes.length===5&&e.e1Modes.every(x=>x==='100644'),'COR-VIS-01 index or mode changed');
 for(const [p,pin] of Object.entries(pins)){
  assert(e.squashBlobs[p]===pin,'Invalid #141 squash pin: '+p);
  const current=bib&&Object.hasOwn(bibPins,p)?bibPins[p]:p===e1Html?e1HtmlPin:pin;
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
  bib:isBibAccessSuccessor()?collectBibAccessEvidence():null,
  squashParents:git('rev-list','--parents','-n','1',squash),
  baseAncestor:ancestor(base,squash),squashAncestor:ancestor(squash,'HEAD'),
  historicalDelta:diffNames(base,squash),historicalProtectedDelta:diffNames(base,squash,historicProtected),
  e1Ancestor:ancestor(squash,e1Base)&&ancestor(e1Base,'HEAD'),e1BaseHtml:show(e1Base,p),e1BaseHtmlBlob:blobAt(e1Base,p),e1CssHead:blobAt('HEAD',e1Css),e1CssIndex:git('rev-parse',':'+e1Css),e1CssWorktree:fileBlob(e1Css),e1HtmlIndex:git('rev-parse',':'+e1Html),e1Modes:[git('ls-tree',e1Base,'--',e1Html),git('ls-tree','HEAD','--',e1Html),git('ls-tree','HEAD','--',e1Css),git('ls-files','--stage','--',e1Html),git('ls-files','--stage','--',e1Css)].map(x=>x.split(' ')[0]),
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
if(process.argv[1]===fileURLToPath(import.meta.url)){try{
 const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 if(event?.pull_request?.head?.ref==='feat/cor-vis-01-official-corretor')verifyCorVis01Scope(event);else verifyCorrectionLocalScope();
}catch(e){console.error('Not correction-local scope:',e.message);process.exitCode=1}}
