// #141 post-squash governance: pure isolated mutations of real Git evidence.
// No event/environment rewrite, no worktree mutation and no fake passing CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {assertCorVis02Context,assertCorVis02Delta,expectedCorVis02Html,expectedCorVis02Css,assertCorVis01Context,assertHistoricalCorrectionContext,assertCorrectionLocalIntegratedEvidence,collectCorrectionLocalIntegratedEvidence,verifyCorrectionLocalIntegrated,expectedBibAccessHtml,assertBibAccessEvidence,isBibAccessSuccessor,BIB_ACCESS_BASE,expectedE2Html,expectedE2Css,assertE2Context,assertE2Delta,E2_BASE,e2Paths,assertBibReconciledEvidence,assertBibReconciledContext,BIB_RECONCILED_BASE} from '../../../../scripts/verify-correction-local-scope.mjs';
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
 assert.equal(expectedE2Html(expectedBibAccessHtml(visual)),baseline.headHtml);
 assert.equal(expectedE2Html(expectedCorVis02Html(baseline.bib.previousBibHtml)),baseline.headHtml);
 assert.equal(expectedE2Css(expectedCorVis02Css(baseline.cv2HistoricalCss)),baseline.cv2HeadCss);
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
 assert.equal(expectedBibAccessHtml(expectedE2Html(baseline.e2.html)),baseline.headHtml);
 assert.equal(expectedE2Css(baseline.e2.css),baseline.cv2HeadCss);
 assert.throws(()=>expectedE2Html(baseline.headHtml),/Invalid E2 HTML slot/);
 assert.throws(()=>expectedE2Css(baseline.cv2HeadCss),/Invalid E2 CSS slot/);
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
