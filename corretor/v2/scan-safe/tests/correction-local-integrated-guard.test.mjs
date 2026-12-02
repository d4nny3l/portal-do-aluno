// #141 post-squash governance: pure isolated mutations of real Git evidence.
// No event/environment rewrite, no worktree mutation and no fake passing CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {assertCorVis02Context,assertCorVis02Delta,expectedCorVis02Html,expectedCorVis02Css,assertCorVis01Context,assertHistoricalCorrectionContext,assertCorrectionLocalIntegratedEvidence,collectCorrectionLocalIntegratedEvidence,verifyCorrectionLocalIntegrated,expectedBibAccessHtml,assertBibAccessEvidence,isBibAccessSuccessor,BIB_ACCESS_BASE,expectedE2Html,expectedE2Css,assertE2Context,assertE2Delta,E2_BASE,e2Paths,assertBibReconciledEvidence,assertBibReconciledContext,BIB_RECONCILED_BASE,assertE3Context,assertE3Evidence,E3_BASE,assertE3ReconciledContext,assertE3ReconciledEvidence,E3_REC_BASE,assertLimpezaContext,assertLimpezaEvidence,LIMPEZA_BASE,LIMPEZA_PR,assertRefinoContext,assertRefinoEvidence,REFINO_BASE} from '../../../../scripts/verify-correction-local-scope.mjs';
const baseline=collectCorrectionLocalIntegratedEvidence();
const validContext={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{number:142,head:{ref:'feat/correction-local-01'},base:{ref:'main',sha:'d5eac2f4d6c0389058ba5061bf2851ec5680f55c'}}};
function rejects(change,pattern){const e=structuredClone(baseline);change(e);assert.throws(()=>assertCorrectionLocalIntegratedEvidence(e),pattern);}
test('historical #142 authorization stays exact; unrelated PR context rejected',()=>{
 assert.doesNotThrow(()=>assertHistoricalCorrectionContext(validContext));
 for(const mutate of [
  e=>e.repository.full_name='other/repo',e=>e.pull_request.number=156,
  e=>e.pull_request.head.ref='feat/design-salta-06-official-foundation',
  e=>e.pull_request.base.ref='other',e=>e.pull_request.base.sha='0'.repeat(40)
 ]){const e=structuredClone(validContext);mutate(e);assert.throws(()=>assertHistoricalCorrectionContext(e),/Unauthorized #141 context/);}
});
test('legitimate post-squash non-OMR checkout passes permanent integrity, not historical authorization',()=>{
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 assert.equal(baseline.historicalDelta.length,18);
 const e=structuredClone(validContext);e.pull_request.number=156;assert.throws(()=>assertHistoricalCorrectionContext(e),/Unauthorized #141 context/);
});
test('invalid squash parent or ancestry is rejected',()=>{
 rejects(e=>e.squashParents='invalid',/ancestry/);
 rejects(e=>e.baseAncestor=false,/ancestry/);
 rejects(e=>e.squashAncestor=false,/ancestry/);
});
test('historical delta must be exactly the 18 authorized files and no optical change',()=>{
 rejects(e=>e.historicalDelta.pop(),/historical delta/);
 rejects(e=>e.historicalDelta[0]='corretor/v2/omr/reader.mjs',/historical delta/);
 rejects(e=>e.historicalProtectedDelta.push('corretor/v2/omr/reader.mjs'),/Protected optical/);
});
test('adulterated historical snapshot or current approved HTML slot fails closed',()=>{
 rejects(e=>e.squashHtml+='<!-- tampered -->',/squash HTML/);
 rejects(e=>e.headHtml+='<!-- tampered -->',/HTML rollback/);
 rejects(e=>e.worktreeHtml+='<!-- tampered -->',/HTML rollback/);
});
test('rollback to original pre-#141 HTML is rejected',()=>rejects(e=>{e.headHtml=e.baseHtml;e.worktreeHtml=e.baseHtml;},/HTML rollback/));
test('rollback or unauthorized changes of integrated private correction modules rejected',()=>{
 for(const p of Object.keys(baseline.headBlobs)){
  rejects(e=>e.headBlobs[p]='0'.repeat(40),/module changed or rolled back/);
  rejects(e=>e.worktreeBlobs[p]='0'.repeat(40),/module changed or rolled back/);
  rejects(e=>e.squashBlobs[p]='0'.repeat(40),/squash pin/);
 }
});
test('committed optical, camera, assessment and backend changes rejected',()=>{
 for(const p of ['corretor/v2/omr/reader.mjs','corretor/v2/scan-safe/camera.mjs','corretor/v2/assessments/block-scoring.mjs','auth-worker/src/index.js','plataforma/corretor-v2.css'])rejects(e=>e.protectedDelta.push(p),/Integrated protected sources changed/);
});
test('uncommitted, staged and untracked optical alterations rejected',()=>{
 for(const key of ['protectedWorktreeDelta','protectedIndexDelta','protectedUntracked'])rejects(e=>e[key].push('corretor/v2/omr/reader.mjs'),/Uncommitted protected sources changed/);
});

test('CI-WATCHDOG-01 only exact approved test harness blob, ancestry, index and mode pass',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob']){
  rejects(e=>e[key]='0'.repeat(40),/Watchdog harness changed/);
  rejects(e=>e[key]=e.harnessAnchorBlob,/Watchdog harness changed/);
 }
 rejects(e=>e.harnessAnchorAncestor=false,/historical harness pin or ancestry/);
 rejects(e=>e.harnessSquashBlob='0'.repeat(40),/historical harness pin or ancestry/);
 rejects(e=>e.harnessAnchorBlob='0'.repeat(40),/historical harness pin or ancestry/);
 rejects(e=>e.harnessModes[3]='100755',/harness mode changed/);
 rejects(e=>e.protectedDelta=[],/Integrated protected sources changed/);
 for(const key of ['protectedWorktreeDelta','protectedIndexDelta','protectedUntracked'])rejects(e=>e[key].push('corretor/v2/scan-safe/tests/official-browser.mjs'),/Uncommitted protected sources changed/);
 rejects(e=>e.protectedDelta.push('corretor/v2/scan-safe/processor.mjs'),/Integrated protected sources changed/);
});

test('CI-WEBKIT-BASELINE-01 preserves exact watchdog ancestor and rejects rollback or arbitrary diagnostic blobs',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.baselineDiagnosticAnchorAncestor=false,/historical watchdog pin or ancestry/);
 rejects(e=>e.baselineDiagnosticAnchorBlob=e.harnessAnchorBlob,/historical watchdog pin or ancestry/);
 rejects(e=>e.baselineDiagnosticAnchorMode='100755',/historical watchdog pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob'])rejects(e=>e[key]=e.baselineDiagnosticAnchorBlob,/Watchdog harness changed/);
 rejects(e=>e.protectedDelta.push('corretor/v2/scan-safe/worker.mjs'),/Integrated protected sources changed/);
});

test('CI-WEBKIT-BASELINE-02 only the authorized new harness pin passes; diagnostic rollback rejected',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.baselineSolutionAnchorAncestor=false,/historical diagnostic pin or ancestry/);
 rejects(e=>e.baselineSolutionAnchorBlob=e.baselineDiagnosticAnchorBlob,/historical diagnostic pin or ancestry/);
 rejects(e=>e.baselineSolutionAnchorMode='100755',/historical diagnostic pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob'])rejects(e=>e[key]=e.baselineSolutionAnchorBlob,/Watchdog harness changed/);
});

test('CI-WEBKIT-STABILITY-01 pins the observation-only harness and rejects solution rollback',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.stabilityAnchorAncestor=false,/historical solution pin or ancestry/);
 rejects(e=>e.stabilityAnchorBlob=e.baselineSolutionAnchorBlob,/historical solution pin or ancestry/);
 rejects(e=>e.stabilityAnchorMode='100755',/historical solution pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob'])rejects(e=>e[key]=e.stabilityAnchorBlob,/Watchdog harness changed/);
});

test('CI-WEBKIT-BASELINE-ISOLATION-01 pins the isolated harness and rejects stability rollback',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.isolationAnchorAncestor=false,/historical stability pin or ancestry/);
 rejects(e=>e.isolationAnchorBlob=e.stabilityAnchorBlob,/historical stability pin or ancestry/);
 rejects(e=>e.isolationAnchorMode='100755',/historical stability pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob'])rejects(e=>e[key]=e.isolationAnchorBlob,/Watchdog harness changed/);
});

test('OMR-CI-WEBKIT-08 retains published isolation pin and rejects unauthorized harness changes',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.webkit08AnchorAncestor=false,/published isolation pin or ancestry/);
 rejects(e=>e.webkit08AnchorBlob=e.isolationAnchorBlob,/published isolation pin or ancestry/);
 rejects(e=>e.webkit08AnchorMode='100755',/published isolation pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob']){
  rejects(e=>e[key]=e.webkit08AnchorBlob,/Watchdog harness changed/);
  rejects(e=>e[key]='0'.repeat(40),/Watchdog harness changed/);
 }
 rejects(e=>e.harnessModes[3]='100755',/Watchdog harness mode changed/);
 rejects(e=>e.protectedDelta.push('corretor/v2/scan-safe/camera.mjs'),/Integrated protected sources changed/);
});

test('OMR-CI-WEBKIT-09 retains AV final manual producer pin and rejects rollback or tampering',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.webkit09AnchorAncestor=false,/approved manual pin or ancestry/);
 rejects(e=>e.webkit09AnchorBlob=e.webkit08AnchorBlob,/approved manual pin or ancestry/);
 rejects(e=>e.webkit09AnchorMode='100755',/approved manual pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob']){
  rejects(e=>e[key]=e.webkit09AnchorBlob,/Watchdog harness changed/);
  rejects(e=>e[key]='0'.repeat(40),/Watchdog harness changed/);
 }
 for(let i=0;i<4;i++)rejects(e=>e.harnessModes[i]='100755',/harness mode changed/);
 for(const key of ['protectedWorktreeDelta','protectedIndexDelta','protectedUntracked'])rejects(e=>e[key].push('corretor/v2/scan-safe/tests/official-browser.mjs'),/Uncommitted protected sources changed/);
 rejects(e=>e.protectedDelta.push('corretor/v2/scan-safe/camera.mjs'),/Integrated protected sources changed/);
});

test('OMR-CI-WEBKIT-10 retains exact handshake predecessor and rejects rollback or tampering',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.webkit10AnchorAncestor=false,/handshake predecessor pin or ancestry/);
 rejects(e=>e.webkit10AnchorBlob=e.webkit09AnchorBlob,/handshake predecessor pin or ancestry/);
 rejects(e=>e.webkit10AnchorMode='100755',/handshake predecessor pin or ancestry/);
 for(const key of ['harnessHeadBlob','harnessIndexBlob','harnessWorktreeBlob']){
  rejects(e=>e[key]=e.webkit10AnchorBlob,/Watchdog harness changed/);
  rejects(e=>e[key]='0'.repeat(40),/Watchdog harness changed/);
 }
 for(let i=0;i<4;i++)rejects(e=>e.harnessModes[i]='100755',/harness mode changed/);
 for(const key of ['protectedWorktreeDelta','protectedIndexDelta','protectedUntracked'])rejects(e=>e[key].push('corretor/v2/scan-safe/tests/official-browser.mjs'),/Uncommitted protected sources changed/);
 rejects(e=>e.protectedDelta.push('corretor/v2/scan-safe/camera.mjs'),/Integrated protected sources changed/);
});

test('COR-VIS-01 exact baseline, HTML/CSS pins, index and modes; no arbitrary visual bypass',()=>{
 assert.equal(assertCorrectionLocalIntegratedEvidence(baseline),true);
 rejects(e=>e.e1Ancestor=false,/COR-VIS-01 baseline/);
 rejects(e=>e.e1BaseHtml+='<!-- changed -->',/COR-VIS-01 baseline/);
 rejects(e=>e.e1BaseHtmlBlob='0'.repeat(40),/COR-VIS-01 baseline/);
 rejects(e=>{e.headHtml=e.e1BaseHtml;e.worktreeHtml=e.e1BaseHtml;},/HTML rollback/);
 for(const key of ['e1CssHead','e1CssIndex','e1CssWorktree'])rejects(e=>e[key]='0'.repeat(40),/CSS changed or rolled back/);
 rejects(e=>e.e1HtmlIndex='0'.repeat(40),/index or mode changed/);
 rejects(e=>e.e1Modes[4]='100755',/index or mode changed/);
 rejects(e=>e.protectedDelta=e.protectedDelta.filter(p=>p!=='plataforma/salta-visual/corretor.css'),/Integrated protected sources changed/);
 for(const key of ['protectedWorktreeDelta','protectedIndexDelta','protectedUntracked'])rejects(e=>e[key].push('plataforma/salta-visual/corretor.css'),/Uncommitted protected sources changed/);
});

test('COR-VIS-01 classifier is separate and exact; historical #142 still rejects E1',()=>{const event={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{head:{ref:'feat/cor-vis-01-official-corretor'},base:{ref:'main',sha:'92c812cf0ee5b1836674da80e12e05ab1253c818'}}};assert.doesNotThrow(()=>assertCorVis01Context(event));assert.throws(()=>assertHistoricalCorrectionContext(event),/Unauthorized #141 context/);for(const mutate of [x=>x.repository.full_name='other/repo',x=>x.pull_request.head.ref='other',x=>x.pull_request.base.sha='0'.repeat(40)]){const e=structuredClone(event);mutate(e);assert.throws(()=>assertCorVis01Context(e),/Unauthorized COR-VIS-01 context/);}});

test('COR-VIS-02 exact E1 successor, historical tree and cache/surface transformations',()=>{
 const visual=expectedCorVis02Html(baseline.cv2HistoricalHtml);
 assert.equal(visual,baseline.bib.publishedHtml);
 assert.equal(expectedE2Html(expectedBibAccessHtml(visual)),baseline.e3Rec?.bibHtml??baseline.headHtml);
 assert.equal(expectedE2Html(expectedCorVis02Html(baseline.bib.previousBibHtml)),baseline.e3Rec?.bibHtml??baseline.headHtml);
 assert.equal(expectedE2Css(expectedCorVis02Css(baseline.cv2HistoricalCss)),baseline.e3Rec?.bibCss??baseline.cv2HeadCss);
 assert.throws(()=>expectedCorVis02Html(baseline.headHtml),/Invalid COR-VIS-02 HTML slot/);
 assert.throws(()=>expectedCorVis02Css(baseline.cv2HeadCss),/Invalid COR-VIS-02 CSS slot/);
 assert.throws(()=>expectedCorVis02Html(baseline.cv2HistoricalHtml+baseline.cv2HistoricalHtml),/Invalid COR-VIS-02 HTML slot/);
 assert.throws(()=>expectedCorVis02Css(baseline.cv2HistoricalCss+baseline.cv2HistoricalCss),/Invalid COR-VIS-02 CSS slot/);
 for(const key of ['cv2BaseTree','cv2AuditTree','cv2Parents'])rejects(e=>e[key]='0'.repeat(40),/published E1 ancestry\/tree/);
 rejects(e=>e.cv2Ancestor=false,/published E1 ancestry\/tree/);
 for(const key of ['cv2HistoricalCssBlob','cv2HistoricalHtmlBlob'])rejects(e=>e[key]='0'.repeat(40),/historical E1 pins/);
 rejects(e=>e.cv2HistoricalModes[0]='100755',/historical E1 pins/);
 rejects(e=>e.cv2HistoricalHtml+='<!-- altered -->',/historical E1 pins/);
 for(const key of ['headHtml','worktreeHtml']){
  rejects(e=>e[key]=e.cv2HistoricalHtml,/HTML rollback/);
  rejects(e=>e[key]+='<!-- altered -->',/HTML rollback/);
 }
 for(const key of ['cv2HeadCss','cv2WorktreeCss']){
  rejects(e=>e[key]=e.cv2HistoricalCss,/CSS transformation changed or rolled back/);
  rejects(e=>e[key]+='body{color:red}',/CSS transformation changed or rolled back/);
 }
 for(const key of ['e1CssHead','e1CssIndex','e1CssWorktree'])rejects(e=>e[key]=e.cv2HistoricalCssBlob,/CSS changed or rolled back/);
 rejects(e=>e.e1HtmlIndex=e.cv2HistoricalHtmlBlob,/index or mode changed/);
 for(const key of ['headBlobs','worktreeBlobs'])rejects(e=>e[key]['plataforma/corretor-v2.html']=e.cv2HistoricalHtmlBlob,/module changed or rolled back/);
 for(const key of ['protectedWorktreeDelta','protectedIndexDelta','protectedUntracked'])rejects(e=>e[key].push('plataforma/corretor-v2.html'),/Uncommitted protected sources changed/);
});
test('COR-VIS-02 classifier requires exact repository, branch, base and seven unique paths',()=>{
 const event={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{head:{ref:'fix/cor-vis-02-mobile-overlay'},base:{ref:'main',sha:'6733f90d471e3db55695bf319946fec454a40295'}}};
 assert.doesNotThrow(()=>assertCorVis02Context(event));assert.throws(()=>assertCorVis01Context(event),/Unauthorized COR-VIS-01 context/);assert.throws(()=>assertHistoricalCorrectionContext(event),/Unauthorized #141 context/);
 for(const mutate of [x=>x.repository.full_name='other/repo',x=>x.pull_request.head.ref='other',x=>x.pull_request.base.ref='other',x=>x.pull_request.base.sha='0'.repeat(40)]){const e=structuredClone(event);mutate(e);assert.throws(()=>assertCorVis02Context(e),/Unauthorized COR-VIS-02 context/);}
 const paths=['plataforma/corretor-v2.html','plataforma/salta-visual/corretor.css','scripts/verify-correction-local-scope.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','scripts/verify-cor-vis-02-browser.mjs','.github/workflows/test-design-salta-09.yml','plataforma/tests/design-salta-09.test.mjs'];
 assert.doesNotThrow(()=>assertCorVis02Delta(paths));
 for(const bad of [paths.slice(1),[...paths,'salta-theme.css'],[...paths.slice(1),paths[1]]])assert.throws(()=>assertCorVis02Delta(bad),/Unauthorized COR-VIS-02 delta/);
});

test('BIB-172 nominal successor: exact ancestry, deltas, blobs/modes and dirty checkout fail closed',()=>{
 assert.ok(isBibAccessSuccessor());assert.equal(assertBibAccessEvidence(baseline.bib),true);
 for(const mutate of [
  e=>e.baseAncestor=false,e=>e.e1TreeEquivalent=false,e=>e.e1Ancestor=false,
  e=>e.previousBibAncestor=false,e=>e.publishedTree='0'.repeat(40),e=>e.previousBibTree='0'.repeat(40),e=>e.publishedParents='0'.repeat(40),e=>e.auditTree='0'.repeat(40),
  e=>e.fromPreviousBib.pop(),e=>e.fromE1.push('unapproved.mjs'),
  e=>e.publishedHtml+='<!-- changed -->',e=>e.previousBibHtml+='<!-- changed -->',
  e=>e.head['plataforma/salta-visual/corretor.css']='100644 blob '+'0'.repeat(40),
  e=>e.head['scripts/verify-cor-vis-02-browser.mjs']='100644 blob '+'0'.repeat(40),
  e=>e.index['plataforma/corretor-v2.html']='100644 '+'0'.repeat(40)+' 0',
  e=>e.worktree['plataforma/corretor-v2.html']='100644 blob '+'0'.repeat(40),
  e=>e.delta.pop(),e=>e.delta.push('corretor/v2/omr/reader.mjs'),
  e=>e.head['assessments-service/worker.mjs']='100644 blob '+ '0'.repeat(40),
  e=>e.head['plataforma/avaliacoes-biblioteca.mjs']='100755 blob '+ '0'.repeat(40),
  e=>e.indexDelta.push('assessments-service/worker.mjs'),
  e=>e.worktreeDelta.push('corretor/v2/omr/reader.mjs'),
  e=>e.untracked.push('unapproved.mjs')
 ]){const e=structuredClone(baseline.bib);mutate(e);assert.throws(()=>assertBibAccessEvidence(e),/BIB-172/);}
});

test('BIB-172 + COR-VIS-02: either cache rollback or repeated transform fails closed',()=>{
 const e=structuredClone(baseline);assert.equal(isBibAccessSuccessor(),true);
 assert.equal(BIB_ACCESS_BASE,'d57fda7cb48719ad39a27ff6a9d8a635cb2282b5');
 for(const html of [e.bib.publishedHtml,e.bib.previousBibHtml]){
  rejects(x=>x.headHtml=html,/HTML rollback/);rejects(x=>x.worktreeHtml=html,/HTML rollback/);
 }
 assert.throws(()=>expectedBibAccessHtml(e.headHtml),/BIB-172 HTML cache-bust slot/);
});

test('E2.01 exact published successor, no rollback to COR-VIS-02, with separate BIB-172 reconciliation proof',()=>{
 assert.equal(expectedBibAccessHtml(expectedE2Html(baseline.e2.html)),baseline.e3Rec?.bibHtml??baseline.headHtml);
 assert.equal(expectedE2Css(baseline.e2.css),baseline.e3Rec?.bibCss??baseline.cv2HeadCss);
 if(baseline.e3){assert.equal(expectedE2Html(baseline.e2.html),baseline.e3.publishedHtml);assert.equal(expectedE2Css(baseline.e2.css),baseline.e3.publishedCss);}
 assert.throws(()=>expectedE2Html(baseline.headHtml),/Invalid E2 HTML slot/);
 assert.throws(()=>expectedE2Css(baseline.e3Rec?.bibCss??baseline.cv2HeadCss),/Invalid E2 CSS slot/);
 assert.throws(()=>expectedE2Html(baseline.e2.html+baseline.e2.html),/Invalid E2 HTML slot/);
 for(const k of ['tree','auditTree','parents'])rejects(e=>e.e2[k]='0'.repeat(40),/E2 published COR-VIS-02 ancestry\/tree/);
 rejects(e=>e.e2.ancestor=false,/E2 published COR-VIS-02 ancestry\/tree/);
 for(const k of ['htmlBlob','cssBlob','html','css'])rejects(e=>e.e2[k]='0'.repeat(40),/E2 historical COR-VIS-02 pins/);
 for(const k of ['headHtml','worktreeHtml'])rejects(e=>e[k]=e.e2.html,/HTML rollback/);
 for(const k of ['cv2HeadCss','cv2WorktreeCss'])rejects(e=>e[k]=e.e2.css,/CSS transformation changed or rolled back/);
 for(const k of ['e1CssHead','e1CssIndex','e1CssWorktree'])rejects(e=>e[k]=e.e2.cssBlob,/CSS changed or rolled back/);
 rejects(e=>e.e1HtmlIndex=e.e2.htmlBlob,/index or mode changed/);
 for(const k of ['headBlobs','worktreeBlobs'])rejects(e=>e[k]['plataforma/corretor-v2.html']=e.e2.htmlBlob,/module changed or rolled back/);
 rejects(e=>e.e2.delta.push('plataforma/avaliacoes-biblioteca.mjs'),/Unauthorized E2 delta/);
 rejects(e=>e.e2.delta.pop(),/Unauthorized E2 delta/);
 for(const k of ['headHtml','worktreeHtml'])rejects(e=>e[k]=e[k].replace(' tabindex="0" role="region" aria-labelledby="previewTitle"',''),/HTML rollback/);
 for(const k of ['cv2HeadCss','cv2WorktreeCss'])rejects(e=>e[k]=e[k].replace('.salta9-corretor #cartoes #preview:focus-visible{outline:3px solid #166AA6;outline-offset:2px}',''),/CSS transformation changed or rolled back/);
 rejects(e=>e.e2.delta=e.e2.delta.filter(p=>p!=='plataforma/tests/admin-shell.test.mjs'),/Unauthorized E2 delta/);
 for(const k of ['adminTestHead','adminTestIndex','adminTestWorktree']){
  rejects(e=>e.e2[k]='875f267a5b67aff6d297e882b96e20578ad7d356',/E2 admin-shell assertion pin changed or rolled back/);
  rejects(e=>e.e2[k]='0'.repeat(40),/E2 admin-shell assertion pin changed or rolled back/);
 }
 rejects(e=>e.e2.modes[0]='100755',/E2 modes/);
 for(const k of ['dirty','staged','untracked'])rejects(e=>e.e2[k].push('plataforma/corretor-v2.html'),/E2 uncommitted/);
});
test('E2.01 has its own exact classifier, distinct from #141/E1/COR-VIS-02',()=>{
 const e={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{head:{ref:'feat/cor-editor-e2-01'},base:{ref:'main',sha:E2_BASE}}};
 assert.doesNotThrow(()=>assertE2Context(e));assert.throws(()=>assertCorVis02Context(e),/Unauthorized COR-VIS-02 context/);assert.throws(()=>assertCorVis01Context(e),/Unauthorized COR-VIS-01 context/);assert.throws(()=>assertHistoricalCorrectionContext(e),/Unauthorized #141 context/);
 for(const mutate of [x=>x.repository.full_name='other/repo',x=>x.pull_request.head.ref='feat/bib-acesso-172',x=>x.pull_request.base.ref='other',x=>x.pull_request.base.sha='0'.repeat(40)]){const c=structuredClone(e);mutate(c);assert.throws(()=>assertE2Context(c),/Unauthorized E2 context/);}
 assert.equal(e2Paths.length,9);assert.ok(e2Paths.includes('plataforma/tests/admin-shell.test.mjs'));
 assert.doesNotThrow(()=>assertE2Delta(e2Paths));for(const bad of [e2Paths.slice(1),[...e2Paths,'plataforma/avaliacoes-biblioteca.mjs'],[...e2Paths.slice(1),e2Paths[1]]])assert.throws(()=>assertE2Delta(bad),/Unauthorized E2 delta/);
});

test('BIB-172-REC rejects ancestry, delta, mode, stale index, dirty and unauthorized context',()=>{
 assert.equal(assertBibReconciledEvidence(baseline.rec),true);
 for(const mutate of [e=>e.ancestry=false,e=>e.bibTree='0'.repeat(40),e=>e.mainTree='0'.repeat(40),e=>e.e2Tree='0'.repeat(40),e=>e.mainParents='',e=>e.delta.pop(),e=>e.fromBib.push('auth-worker/worker.js'),e=>e.mainHtml+='x',e=>e.bibHtml+='x',e=>e.head['assessments-service/worker.mjs']='100755 blob '+'0'.repeat(40),e=>e.index['plataforma/corretor-v2.html']='invalid',e=>e.worktree['plataforma/corretor-v2.html']='invalid',e=>e.dirty.push('x'),e=>e.staged.push('x'),e=>e.untracked.push('x')]){const e=structuredClone(baseline.rec);mutate(e);assert.throws(()=>assertBibReconciledEvidence(e),/BIB-172-REC/);}
 const event={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{number:175,head:{ref:'feat/bib-acesso-172',sha:'candidate'},base:{ref:'main',sha:BIB_RECONCILED_BASE}}};
 assert.equal(assertBibReconciledContext(event,'candidate'),true);
 for(const mutate of [e=>e.repository.full_name='x',e=>e.pull_request.number=176,e=>e.pull_request.head.sha='other',e=>e.pull_request.head.ref='other',e=>e.pull_request.base.sha=BIB_ACCESS_BASE]){const e=structuredClone(event);mutate(e);assert.throws(()=>assertBibReconciledContext(e,'candidate'),/unauthorized context/);}
});

test('E3 nominal context, exact approved foundation and immutable pins',()=>{
 const e={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{number:177,head:{ref:'feat/cor-e3-01-foundation'},base:{ref:'main',sha:E3_BASE}}};
 assert.doesNotThrow(()=>assertE3Context(e));assert.throws(()=>assertE2Context(e),/Unauthorized E2 context/);
 for(const change of [x=>x.repository.full_name='other/repo',x=>x.pull_request.number=175,x=>x.pull_request.head.ref='other',x=>x.pull_request.base.ref='other',x=>x.pull_request.base.sha='0'.repeat(40)]){const c=structuredClone(e);change(c);assert.throws(()=>assertE3Context(c),/Unauthorized E3 context/);}
 assert.ok(baseline.e3);assert.equal(assertE3Evidence(baseline.e3),true);
 for(const change of [x=>x.ancestor=false,x=>x.baseTree='0'.repeat(40),x=>x.auditTree='0'.repeat(40),x=>x.foundationTree='0'.repeat(40),x=>x.delta.pop(),x=>x.delta.push('corretor/v2/scan-safe/camera.mjs'),x=>x.foundationDelta.pop(),x=>x.dirty.push('plataforma/corretor-v2.html'),x=>x.staged.push('plataforma/corretor-v2.html'),x=>x.untracked.push('plataforma/extra.mjs'),x=>x.head['corretor/v2/assessments/key-set.mjs']='100644 blob '+'0'.repeat(40),x=>x.index['plataforma/corretor-v2.html']='100755 '+'0'.repeat(40)+' 0',x=>x.worktree['plataforma/corretor-v2.html']='100644 blob '+'0'.repeat(40)]){const c=structuredClone(baseline.e3);change(c);assert.throws(()=>assertE3Evidence(c),/E3/);}
});

// FIX01 adds only the six nominally authorized consumers; every literal pin
// remains mandatory, including the historical negative tests inside each file.
test('E3 FIX01 six consumer pins cannot be omitted or replaced',()=>{
 const paths=['plataforma/tests/corretor-camera-progress-p1.test.mjs','plataforma/tests/corretor-camera-torch-ui.test.mjs','plataforma/tests/corretor-omr-camera-cross-integration.test.mjs','plataforma/tests/corretor-stale-grade-audit-p1.test.mjs','plataforma/tests/corretor-visual-flow.test.mjs','assessments-lab/tests/pr38-revisions.test.mjs'];
 for(const p of paths){
  assert.ok(baseline.e3.delta.includes(p));
  const missing=structuredClone(baseline.e3);missing.delta=missing.delta.filter(x=>x!==p);
  assert.throws(()=>assertE3Evidence(missing),/E3 exact delta/);
  for(const slot of ['head','index','worktree']){
   const changed=structuredClone(baseline.e3);changed[slot][p]=changed[slot][p].replace(/[0-9a-f]{40}/,'0'.repeat(40));
   assert.throws(()=>assertE3Evidence(changed),/E3 blob/);
  }
 }
});


test('COR-E3-02-REC exact dual-parent candidate, pinned predecessor trees, deltas and context',()=>{
 const rec=baseline.e3Rec;assert.ok(rec);assert.equal(assertE3ReconciledEvidence(rec),true);
 const event={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{number:177,head:{ref:'feat/cor-e3-01-foundation',sha:rec.headSha},base:{ref:'main',sha:E3_REC_BASE}}};
 assert.equal(assertE3ReconciledContext(event,rec.headSha),true);
 assert.throws(()=>assertE3Context(event),/Unauthorized E3 context/);
 assert.throws(()=>assertBibReconciledContext(event,rec.headSha),/unauthorized context/);
 for(const change of [x=>x.repository.full_name='other/repo',x=>x.pull_request.number=175,x=>x.pull_request.head.ref='other',x=>x.pull_request.head.sha='0'.repeat(40),x=>x.pull_request.base.ref='other',x=>x.pull_request.base.sha=E3_BASE]){
  const c=structuredClone(event);change(c);assert.throws(()=>assertE3ReconciledContext(c,rec.headSha),/E3-02-REC unauthorized context/);
 }
 assert.equal(rec.delta.length,20);assert.equal(rec.fromE3.length,23);
 for(const change of [
  x=>x.ancestry=false,x=>x.parents=x.headSha+' '+E3_REC_BASE,x=>x.parents+=' '+'0'.repeat(40),
  x=>x.bibParents='bad',x=>x.bibTree='0'.repeat(40),x=>x.bibAuditTree='0'.repeat(40),
  x=>x.e3Parents='bad',x=>x.e3Tree='0'.repeat(40),x=>x.bibGuardPin='0'.repeat(40),x=>x.e3GuardPin='0'.repeat(40),
  x=>x.delta.pop(),x=>x.delta.push('corretor/v2/omr/reader.mjs'),x=>x.delta[0]=x.delta[1],
  x=>x.fromE3.pop(),x=>x.fromE3.push('auth-worker/worker.js'),
  x=>x.bibHtml+='x',x=>x.bibCss+='x',x=>x.e3Html+='x',x=>x.e3Css+='x',
  x=>x.dirty.push('plataforma/corretor-v2.html'),x=>x.staged.push('plataforma/corretor-v2.html'),x=>x.untracked.push('extra.mjs'),
  x=>x.head['assessments-service/worker.mjs']='100755 blob '+'0'.repeat(40),
  x=>x.index['plataforma/corretor-v2.html']='invalid',x=>x.worktree['plataforma/corretor-v2.html']='invalid',
  x=>delete x.head['plataforma/avaliacoes-biblioteca.mjs'],x=>x.index.extra='invalid'
 ]){const c=structuredClone(rec);change(c);assert.throws(()=>assertE3ReconciledEvidence(c),/E3-02-REC/);}
 // Both old proofs are mandatory; the combined current tree cannot stand in for either.
 rejects(x=>x.e3=null,/E3-02-REC/);rejects(x=>x.rec=null,/E3-02-REC/);rejects(x=>x.bib=null,/E3-02-REC/);
 rejects(x=>x.e3Rec.delta.pop(),/E3-02-REC/);
});
test('COR-E3-02-REC all materialized paths, untouched BIB/E3 paths and self-guard mode are fail-closed',()=>{
 const rec=baseline.e3Rec;
 for(const p of Object.keys(rec.head)){
  const self=p==='scripts/verify-correction-local-scope.mjs';
  for(const slot of ['head','index','worktree']){
   const c=structuredClone(rec);c[slot][p]=c[slot][p].replace(/[0-9a-f]{40}/,'0'.repeat(40));
   if(self&&slot==='head')c[slot][p]='100755 blob '+'0'.repeat(40);
   assert.throws(()=>assertE3ReconciledEvidence(c),/E3-02-REC/);
  }
 }
});

test('COR-LIMPEZA-01 exact published REC tree, nominal draft identity, FIX04 exact 17 paths and clean checkout',()=>{
 const l=baseline.limpeza;assert.ok(l);assert.equal(assertLimpezaEvidence(l),true);
 const ev={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{number:LIMPEZA_PR,head:{ref:'fix/cor-limpeza-01',sha:l.headSha,repo:{full_name:'d4nny3l/portal-do-aluno'}},base:{ref:'main',sha:LIMPEZA_BASE,repo:{full_name:'d4nny3l/portal-do-aluno'}}}};
 assert.equal(assertLimpezaContext(ev,l.headSha),true);
 assert.throws(()=>assertE3ReconciledContext(ev,l.headSha),/E3-02-REC unauthorized context/);
 assert.throws(()=>assertBibReconciledContext(ev,l.headSha),/unauthorized context/);
 for(const mutate of [
  x=>x.repository.full_name='other/repo',x=>x.pull_request.number=177,x=>x.pull_request.head.ref='other',x=>x.pull_request.head.sha='0'.repeat(40),x=>x.pull_request.head.repo.full_name='other/repo',x=>x.pull_request.base.ref='other',x=>x.pull_request.base.sha=E3_REC_BASE,x=>x.pull_request.base.repo.full_name='other/repo'
 ]){const x=structuredClone(ev);mutate(x);assert.throws(()=>assertLimpezaContext(x,l.headSha),/COR-LIMPEZA-01 unauthorized context/);}
 // Independent nominal expectations, not derived from guard constants.
 const fix01Paths=[".github/workflows/test-design-salta-09.yml","assessments-service/tests/lifecycle-browser.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","corretor/v2/scan-safe/tests/protected-sources.test.mjs","plataforma/avaliacoes-biblioteca.css","plataforma/avaliacoes-biblioteca.mjs","plataforma/corretor-v2.html","plataforma/salta-visual/corretor.css","plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs","plataforma/tests/corretor-interface.test.mjs","plataforma/tests/design-salta-09.test.mjs","scripts/verify-cor-limpeza-browser.mjs","scripts/verify-correction-local-scope.mjs","scripts/verify-direct-pdf-browser.mjs","scripts/verify-economy-browser.mjs"];
 const fix01Increment=["corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs","scripts/verify-economy-browser.mjs","scripts/verify-direct-pdf-browser.mjs","scripts/verify-correction-local-scope.mjs"];
 const fix02Increment=["plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs","scripts/verify-economy-browser.mjs","scripts/verify-direct-pdf-browser.mjs","scripts/verify-direct-pdf-mobile.mjs",".github/workflows/test-economy-print.yml","scripts/verify-correction-local-scope.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs"];
 const fix02Paths=[...fix01Paths,'scripts/verify-direct-pdf-mobile.mjs','.github/workflows/test-economy-print.yml'];
 const samePaths=(actual,expected)=>assert.deepEqual([...actual].sort(),[...expected].sort());
 const fix03Increment=['scripts/verify-cor-limpeza-browser.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','scripts/verify-correction-local-scope.mjs'];
 assert.equal(l.delta.length,17);assert.equal(l.fromPrevious.length,3);
 const fix04Increment=['scripts/verify-cor-limpeza-browser.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','scripts/verify-correction-local-scope.mjs'];
 samePaths(l.delta,fix02Paths);samePaths(l.fromPrevious,fix04Increment);
 assert.equal(l.fix03Delta.length,17);assert.equal(l.fix03FromFix02.length,3);
 samePaths(l.fix03Delta,fix02Paths);samePaths(l.fix03FromFix02,fix03Increment);
 assert.equal(l.previousParents,'b02c6d02422611e1ef5b59f22be2c225453cddae 9acfa0b57d961c27f6fd26c667973b20fbd820c1');
 assert.equal(l.previousTree,'38cf994cf7301d55e48903967ac1eda2ce75b406');
 assert.equal(l.previousGuard,'61e8d8383445868b70cfcd1f54f8e5b8a6b04287');
 assert.equal(l.fix03Runner,'44d8ab2a61412a74bc486988087aac75f16df12c');
 assert.equal(l.fix02Delta.length,17);assert.equal(l.fix02FromFix01.length,7);
 samePaths(l.fix02Delta,fix02Paths);samePaths(l.fix02FromFix01,fix02Increment);
 assert.equal(l.fix02Parents,'9acfa0b57d961c27f6fd26c667973b20fbd820c1 f42c276258a8436e03366619a6386d7e82a4059e');
 assert.equal(l.fix02Tree,'0bd114ad46b245b19fbedbd70d5585264bb13f3a');
 assert.equal(l.fix02Guard,'b4f0985d5b429901340c045171d0b74658a807d4');
 assert.equal(l.fix01Delta.length,15);assert.equal(l.fix01FromInitial.length,5);
 samePaths(l.fix01Delta,fix01Paths);samePaths(l.fix01FromInitial,fix01Increment);
 assert.equal(l.fix01Parents,'f42c276258a8436e03366619a6386d7e82a4059e 001f9b0c5a09b7d57c95ccec0ba8ecbd1f7595da');
 assert.equal(l.fix01Tree,'7cebc91da511d43bd174c91626a77e72ef143ad4');
 assert.equal(l.fix01Guard,'e2f981d3efa78c7331f373c8f553c7c9c5863b49');
 assert.equal(l.initialParents,'001f9b0c5a09b7d57c95ccec0ba8ecbd1f7595da 409a95272991b0d304a38fe605633934639a0f41');
 assert.equal(l.initialTree,'130b13237b6d81544b5fe382407ed478dae616e8');
 assert.equal(l.initialGuard,'f114e35986e1aaffa8efea55f0f6f361d8f15a86');
 for(const mutate of [
  x=>x.ancestry=false,x=>x.parents='bad',x=>x.baseParents='bad',x=>x.baseTree='0'.repeat(40),x=>x.recTree='0'.repeat(40),x=>x.anchorTree='0'.repeat(40),x=>x.anchorParents='bad',x=>x.recGuard='0'.repeat(40),
  x=>x.delta.pop(),x=>x.delta.push('corretor/v2/omr/reader.mjs'),x=>x.delta[0]=x.delta[1],
  x=>x.previousParents='bad',x=>x.previousTree='0'.repeat(40),x=>x.previousGuard='0'.repeat(40),x=>x.fromPrevious.pop(),x=>x.fromPrevious.push('corretor/v2/omr/reader.mjs'),x=>x.historicalEconomy='0'.repeat(40),x=>x.historicalPdf='0'.repeat(40),
  x=>x.initialParents='bad',x=>x.initialTree='0'.repeat(40),x=>x.initialGuard='0'.repeat(40),
  x=>x.fix01Delta.pop(),x=>x.fix01FromInitial.pop(),x=>x.fix01Delta.push('scripts/verify-direct-pdf-mobile.mjs'),x=>x.fix01FromInitial[0]='.github/workflows/test-economy-print.yml',
  x=>x.historicalMobile='0'.repeat(40),x=>x.historicalEconomyWorkflow='0'.repeat(40),
  x=>x.delta=x.delta.filter(p=>p!=='scripts/verify-direct-pdf-mobile.mjs'),
  x=>x.delta=x.delta.filter(p=>p!=='.github/workflows/test-economy-print.yml'),
  x=>x.fix02FromFix01=x.fix02FromFix01.map(p=>p==='scripts/verify-direct-pdf-mobile.mjs'?'scripts/verify-cor-limpeza-browser.mjs':p),
  x=>x.fix02FromFix01=x.fix02FromFix01.map(p=>p==='.github/workflows/test-economy-print.yml'?'.github/workflows/test-design-salta-09.yml':p),
  x=>x.fix01Parents='bad',x=>x.fix01Tree='0'.repeat(40),x=>x.fix01Guard='0'.repeat(40),
  x=>x.fix02Delta.pop(),x=>x.fix02FromFix01.pop(),x=>x.fix02Delta[0]=x.fix02Delta[1],x=>x.fix02FromFix01[0]=x.fix02FromFix01[1],
  x=>x.fromPrevious=x.fromPrevious.filter(p=>p!=='scripts/verify-cor-limpeza-browser.mjs'),
  x=>x.fromPrevious=x.fromPrevious.map(p=>p==='scripts/verify-cor-limpeza-browser.mjs'?'plataforma/avaliacoes-biblioteca.mjs':p),
  x=>x.fromPrevious=x.fromPrevious.map(p=>p==='corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs'?'scripts/verify-direct-pdf-mobile.mjs':p),
  x=>x.fix02Parents='bad',x=>x.fix02Tree='0'.repeat(40),x=>x.fix02Guard='0'.repeat(40),
  x=>x.fix03Delta.pop(),x=>x.fix03FromFix02.pop(),x=>x.fix03Delta[0]=x.fix03Delta[1],x=>x.fix03FromFix02[0]=x.fix03FromFix02[1],
  x=>x.fix03FromFix02=x.fix03FromFix02.map(p=>p==='scripts/verify-cor-limpeza-browser.mjs'?'plataforma/avaliacoes-biblioteca.mjs':p),
  x=>x.fix03Runner='0'.repeat(40),
  x=>x.dirty.push('a'),x=>x.staged.push('a'),x=>x.untracked.push('a'),x=>x.head.extra='bad'
 ]){const x=structuredClone(l);mutate(x);assert.throws(()=>assertLimpezaEvidence(x),/COR-LIMPEZA-01/);}
 for(const p of Object.keys(l.head))for(const slot of ['head','index','worktree']){
  const x=structuredClone(l);
  x[slot][p]=x[slot][p].replace(/[0-9a-f]{40}/,'0'.repeat(40));
  if(p==='scripts/verify-correction-local-scope.mjs'&&slot==='head')x[slot][p]='100755 blob '+'0'.repeat(40);
  assert.throws(()=>assertLimpezaEvidence(x),/COR-LIMPEZA-01/);
 }
 rejects(x=>x.limpeza=null,/HTML rollback|CSS transformation|module changed|protected sources/);
 rejects(x=>x.e3Rec=null,/COR-LIMPEZA-01|E3-02-REC/);
});

test('COR-UI-REFINO-01 exact published LIMPEZA predecessor, nominal branch, current pins and tamper rejection',()=>{
 const e=baseline.refino;assert.ok(e);assert.equal(assertRefinoEvidence(e),true);
 assert.equal(baseline.limpeza.headSha,'b2f0208ba625e94a6b99a2b6d5829fd2d7341b6f');
 const paths=['plataforma/salta-visual/corretor.css','plataforma/avaliacoes-biblioteca.mjs','plataforma/corretor-v2.html','plataforma/tests/design-salta-09.test.mjs','scripts/verify-cor-limpeza-browser.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','scripts/verify-correction-local-scope.mjs','.github/workflows/test-design-salta-09.yml'];
 assert.deepEqual([...e.delta].sort(),paths.sort());
 const ctx={repository:{full_name:'d4nny3l/portal-do-aluno'},pull_request:{number:179,head:{ref:'fix/cor-ui-refino-01',sha:e.headSha,repo:{full_name:'d4nny3l/portal-do-aluno'}},base:{ref:'main',sha:REFINO_BASE,repo:{full_name:'d4nny3l/portal-do-aluno'}}}};
 assert.equal(assertRefinoContext(ctx,e.headSha),true);
 for(const mutate of [x=>x.repository.full_name='foreign/repo',x=>x.pull_request.number=178,x=>x.pull_request.head.ref='other',x=>x.pull_request.head.sha='0'.repeat(40),x=>x.pull_request.head.repo.full_name='foreign/repo',x=>x.pull_request.base.ref='other',x=>x.pull_request.base.sha=LIMPEZA_BASE,x=>x.pull_request.base.repo.full_name='foreign/repo']){
  const x=structuredClone(ctx);mutate(x);assert.throws(()=>assertRefinoContext(x,e.headSha),/COR-UI-REFINO-01 unauthorized context/);
 }
 for(const mutate of [x=>x.ancestry=false,x=>x.parents='bad',x=>x.baseParents='bad',x=>x.baseTree='0'.repeat(40),x=>x.auditTree='0'.repeat(40),x=>x.auditGuard='0'.repeat(40),x=>x.delta.pop(),x=>x.delta.push('corretor/v2/omr/reader.mjs'),x=>x.delta[0]=x.delta[1],x=>x.dirty.push('a'),x=>x.staged.push('a'),x=>x.untracked.push('a'),x=>x.head.extra='bad']){
  const x=structuredClone(e);mutate(x);assert.throws(()=>assertRefinoEvidence(x),/COR-UI-REFINO-01/);
 }
 for(const p of paths)for(const slot of ['head','index','worktree']){
  const x=structuredClone(e);x[slot][p]=x[slot][p].replace(/[0-9a-f]{40}/,'0'.repeat(40));
  if(p==='scripts/verify-correction-local-scope.mjs'&&slot==='head')x[slot][p]='100755 blob '+'0'.repeat(40);
  assert.throws(()=>assertRefinoEvidence(x),/COR-UI-REFINO-01/);
 }
 rejects(x=>x.refino=null,/HTML rollback|CSS transformation|module changed/);
 rejects(x=>x.limpeza=null,/protected sources/);
});

// E3-03 checks its own nominal context; no historical PR event is substituted.
import {execFileSync} from 'node:child_process';
import {isE303,E303_BASE,assertE303Context,verifyE303Scope} from '../../../../scripts/verify-e3-03-scope.mjs';
test('E3-03 CI context: exact PR HEAD, repository, branch and base; predecessor contexts rejected',()=>{
 if(!isE303())return;
 const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const repo='d4nny3l/portal-do-aluno';
 const event={repository:{full_name:repo},pull_request:{number:180,head:{ref:'codex/cor-e3-03',sha:head,repo:{full_name:repo}},base:{ref:'main',sha:E303_BASE,repo:{full_name:repo}}}};
 assert.doesNotThrow(()=>assertE303Context(event));
 assert.equal(verifyE303Scope(),true);
 for(const mutate of [e=>e.repository.full_name='foreign/repo',e=>e.pull_request.number=179,e=>e.pull_request.head.ref='fix/cor-ui-refino-01',e=>e.pull_request.head.repo.full_name='foreign/repo',e=>e.pull_request.base.repo.full_name='foreign/repo',e=>e.pull_request.base.ref='other',e=>e.pull_request.base.sha='0'.repeat(40),e=>e.pull_request.head.sha='ff7f134ffde68907c2ef791a544e8f5d77aba5cb']){
  const bad=structuredClone(event);mutate(bad);assert.throws(()=>assertE303Context(bad));
 }
 assert.throws(()=>assertRefinoContext(event,head),/COR-UI-REFINO-01 unauthorized context/);
});
