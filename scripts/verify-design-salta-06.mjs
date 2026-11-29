import {execFileSync as git} from 'node:child_process';import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';import assert from 'node:assert/strict';
import {verifyCorrectionLocalIntegrated} from './verify-correction-local-scope.mjs';
const visual='07d66f74f7508752e04d86fb4b36626c7980cdf3';
const base='470865018b46335e3e5838f1312cc2d8f0490fcc';const allowed=new Set(['favicon.svg','plataforma/index.html','plataforma/professor.html','plataforma/salta-visual/foundation.css','plataforma/salta-visual/InterVariable.woff2','plataforma/salta-visual/font-OFL.txt','plataforma/salta-visual/icons.svg','plataforma/salta-visual/ICONS-LICENSE.txt','scripts/verify-design-salta-06.mjs','scripts/verify-design-salta-06-browser.mjs','scripts/verify-design-salta-06-acceptance.mjs','plataforma/tests/design-salta-06.test.mjs','.github/workflows/test-design-salta-06.yml','docs/DESIGN_SALTA_06.md']);
const g=(...args)=>git('git',args,{encoding:'utf8'});const diff=g('diff','--name-only',base,visual).trim().split('\n');assert.ok(diff.every(p=>allowed.has(p)),diff.join('\n'));g('diff','--check',base,visual);
const files=g('ls-tree','-r','--name-only',base).trim().split('\n');const html=files.filter(p=>p.endsWith('.html')),css=files.filter(p=>p.endsWith('.css'));assert.equal(html.length,25);assert.equal(css.length,16);
const entries=html.map(path=>{const content=readFileSync(path,'utf8');return {path,resources:[...content.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)].map(m=>m[1]),links:[...new Set([...content.matchAll(/<a\b[^>]*?\bhref=["']([^"']+)["']/gi)].map(m=>m[1]))],inlineScripts:(content.match(/<script(?:\s[^>]*)?>/gi)||[]).length,dynamic:/innerHTML|createElement|insertAdjacentHTML/.test(content),auth:/auth|session/i.test(content),print:/window\.print|@media\s*print/.test(content)}});
const consumers=Object.fromEntries(css.map(path=>[path,entries.filter(e=>e.resources.some(x=>x.split('?')[0].split('/').pop()===path.split('/').pop())).map(e=>e.path)]));
mkdirSync('design-salta-06-evidence',{recursive:true});writeFileSync('design-salta-06-evidence/inventory.json',JSON.stringify({base,html:entries,css,consumers,diff},null,2));console.log('Scope PASS; 25 HTML and 16 base CSS inventoried.');

const before=p=>g('show',base+':'+p);const prof='plataforma/professor.html',entry='plataforma/index.html';const old=before(prof),now=readFileSync(prof,'utf8');const auth=s=>s.match(/<script>\s*const AUTH_API_URL[\s\S]*?<\/script>/)[0];assert.equal(auth(now),auth(old));const hrefs=s=>[...s.matchAll(/<a class="module-card" href="([^"]+)"/g)].map(m=>m[1]).sort();assert.deepEqual(hrefs(now),hrefs(old));for(const p of [prof,entry]){const urls=s=>[...s.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="(https?:[^"]+)"/g)].map(m=>m[1]);assert.deepEqual(urls(readFileSync(p,'utf8')),urls(before(p)));}console.log('Functional scripts and module URLs preserved; external imports unchanged.');

// AV-06-01 incremental allowlist: only one production file may change.
const audited='b11bd870e0cbff052562e5f53923bf34f7d6544c';const av01='211bb72d1469845b0436bbc23e9faa3d7d7cf3c3';const incremental=g('diff','--name-only',audited,av01).trim().split('\n');const permitted=new Set(['plataforma/salta-visual/foundation.css','scripts/verify-design-salta-06-browser.mjs','scripts/verify-design-salta-06.mjs','scripts/verify-design-salta-06-acceptance.mjs','plataforma/tests/design-salta-06.test.mjs','.github/workflows/test-design-salta-06.yml','docs/DESIGN_SALTA_06.md']);assert.ok(incremental.every(p=>permitted.has(p)),incremental.join('\n'));assert.ok(incremental.includes('plataforma/salta-visual/foundation.css'));const foundation='plataforma/salta-visual/foundation.css';assert.ok(g('show',av01+':'+foundation).startsWith(g('show',audited+':'+foundation)));g('diff','--check',audited,av01);for(const p of ['salta-theme.css','plataforma/professor-theme.css','plataforma/admin-shell.mjs','scripts/verify-correction-local-scope.mjs','corretor/v2/scan-safe/tests/protected-sources.test.mjs','plataforma/corretor-v2.html','plataforma/corretor-v2.css'])assert.equal(g('rev-parse',audited+':'+p),g('rev-parse',visual+':'+p),p);console.log('AV-06-01 incremental scope PASS; protected sources unchanged.');

const av02Allowed=new Set(['plataforma/index.html','plataforma/professor.html','scripts/verify-design-salta-06-browser.mjs','scripts/verify-design-salta-06-acceptance.mjs','scripts/verify-design-salta-06.mjs','plataforma/tests/design-salta-06.test.mjs','docs/DESIGN_SALTA_06.md','.github/workflows/test-design-salta-06.yml']);const av02=g('diff','--name-only',av01,visual).trim().split('\n');assert.ok(av02.every(p=>av02Allowed.has(p)),av02.join('\n'));assert.equal(g('rev-parse',av01+':'+foundation),g('rev-parse',visual+':'+foundation));g('diff','--check',av01,visual);const sourceEntry=g('show',av01+':'+entry);assert.equal(readFileSync(entry,'utf8').trim(),sourceEntry.replace(' aria-label="SALTA — Plataforma educacional"','').trim());const sourceProf=g('show',av01+':'+prof);const adapter="<script type=\"module\">\n    import \"./admin-shell.mjs?v=20261110ux1\";\n    // AV-06-02: only this official professor page; shared shell stays unchanged.\n    const brand = document.querySelector(\"body.salta6.salta6-professor .teacher-shell-brand\");\n    if (brand) {\n      brand.removeAttribute(\"aria-label\");\n      brand.querySelector(\".teacher-shell-brand-mark\")?.setAttribute(\"aria-hidden\", \"true\");\n    }\n  </script>";assert.equal(readFileSync(prof,'utf8').trim(),sourceProf.replace(' aria-label="SALTA — voltar à plataforma"','').replace('<span class="brand-mark">S</span>','<span class="brand-mark" aria-hidden="true">S</span>').replace("<script type=\"module\" src=\"./admin-shell.mjs?v=20261110ux1\"></script>","<script type=\"module\" src=\"./admin-shell.mjs?v=20261110ux1\"></script>\n  <script type=\"module\">\n    import \"./admin-shell.mjs?v=20261110ux1\";\n    // AV-06-02: only this official professor page; shared shell stays unchanged.\n    const brand = document.querySelector(\"body.salta6.salta6-professor .teacher-shell-brand\");\n    if (brand) {\n      brand.removeAttribute(\"aria-label\");\n      brand.querySelector(\".teacher-shell-brand-mark\")?.setAttribute(\"aria-hidden\", \"true\");\n    }\n  </script>").trim());console.log('AV-06-02 scope PASS; only accessible names changed, AV-06-01 CSS byte-exact.');

// Technical increment explicitly authorized by Directorate #7239738239.
// All historical visual assertions above still execute, against the audited
// visual pin. The actual candidate may differ only in these four test files.
const technical=new Set(['scripts/verify-correction-local-scope.mjs','corretor/v2/scan-safe/tests/protected-sources.test.mjs','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs','scripts/verify-design-salta-06.mjs']);
const repaired='5ea094f3d88ddcc0e43a993853c16ff85fc5c558';
const selectorPin='99fbcc2baf93a1e797085a4a998295bf02985abe';
g('merge-base','--is-ancestor',visual,repaired);const technicalDelta=g('diff','--no-renames','--name-only',visual,repaired,'--').split('\n').filter(Boolean);assert.equal(technicalDelta.length,technical.size);assert.ok(technicalDelta.every(p=>technical.has(p)),technicalDelta.join('\n'));g('diff','--check',visual,repaired);
const rest=[...technical].map(p=>':(exclude)'+p);assert.equal(g('diff','--no-ext-diff','--name-only',visual,repaired,'--','.',...rest).trim(),'');assert.equal(g('diff','--no-ext-diff','--name-only',selectorPin,'HEAD','--','.',...rest,':(exclude).github/workflows/test-corretor-integrated.yml',':(exclude)scripts/verify-camera-harness-selection.test.mjs',':(exclude)corretor/v2/scan-safe/tests/official-browser.mjs').trim(),'');
assert.equal(verifyCorrectionLocalIntegrated(),true);git('node',['--test','corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs'],{stdio:'inherit'});console.log('Technical #141 increment PASS; all other visual HEAD files byte-exact; integrated guard and counterexamples executed.');

// P0 camera selector, Directorate #7240145610. Previous repair is pinned above.
const cameraPaths=new Set(['.github/workflows/test-corretor-integrated.yml','scripts/verify-design-salta-06.mjs','scripts/verify-camera-harness-selection.test.mjs']);
g('merge-base','--is-ancestor',repaired,selectorPin);const cameraDelta=g('diff','--no-renames','--name-only',repaired,selectorPin,'--').split('\n').filter(Boolean);assert.equal(cameraDelta.length,cameraPaths.size);assert.ok(cameraDelta.every(p=>cameraPaths.has(p)),cameraDelta.join('\n'));g('diff','--check',repaired,selectorPin);
const cameraRest=[...cameraPaths].map(p=>':(exclude)'+p);assert.equal(g('diff','--no-ext-diff','--name-only',repaired,selectorPin,'--','.',...cameraRest).trim(),'');assert.equal(g('diff','--no-ext-diff','--name-only','HEAD','--','.',...cameraRest).trim(),'');
// Preserve every workflow byte outside the selection block and test invocation.
const oldWorkflow=g('show',repaired+':.github/workflows/test-corretor-integrated.yml');const currentWorkflow=g('show',selectorPin+':.github/workflows/test-corretor-integrated.yml');const oldSelection="          if node scripts/verify-correction-local-scope.mjs || node scripts/verify-scan-integration-scope.mjs; then\n            SALTA_SCAN_CYCLES=100 SALTA_PLAYWRIGHT_MODULE=\"$RUNNER_TEMP/salta-camera-browser/node_modules/playwright/index.mjs\" node corretor/v2/scan-safe/tests/official-browser.mjs\n          else\n            SALTA_PLAYWRIGHT_MODULE=\"$RUNNER_TEMP/salta-camera-browser/node_modules/playwright/index.mjs\" node scripts/verify-camera-focus-browser.mjs\n          fi";const newSelection="          node --test scripts/verify-camera-harness-selection.test.mjs\n          # BEGIN camera harness selection (tested verbatim)\n          if git merge-base --is-ancestor b8968b70b7eebbe4d34b29acdb0336ba5e568f20 HEAD; then\n            node --input-type=module -e \"import {verifyCorrectionLocalIntegrated} from './scripts/verify-correction-local-scope.mjs'; if (verifyCorrectionLocalIntegrated() !== true) throw Error('Integrated correction integrity not established')\"\n            echo 'Camera harness: official Scan Safe (verified post-squash)'\n            SALTA_SCAN_CYCLES=100 SALTA_PLAYWRIGHT_MODULE=\"$RUNNER_TEMP/salta-camera-browser/node_modules/playwright/index.mjs\" node corretor/v2/scan-safe/tests/official-browser.mjs\n          else\n            ancestry_status=$?\n            if [ \"$ancestry_status\" -ne 1 ]; then\n              echo \"Cannot determine integrated squash ancestry (exit $ancestry_status)\" >&2\n              exit \"$ancestry_status\"\n            fi\n            if node scripts/verify-correction-local-scope.mjs || node scripts/verify-scan-integration-scope.mjs; then\n              echo 'Camera harness: official Scan Safe (authorized historical scope)'\n              SALTA_SCAN_CYCLES=100 SALTA_PLAYWRIGHT_MODULE=\"$RUNNER_TEMP/salta-camera-browser/node_modules/playwright/index.mjs\" node corretor/v2/scan-safe/tests/official-browser.mjs\n            else\n              echo 'Camera harness: legacy pre-integration scope'\n              SALTA_PLAYWRIGHT_MODULE=\"$RUNNER_TEMP/salta-camera-browser/node_modules/playwright/index.mjs\" node scripts/verify-camera-focus-browser.mjs\n            fi\n          fi\n          # END camera harness selection";assert.equal(currentWorkflow,oldWorkflow.replace(oldSelection,newSelection));
git('node',['--test','scripts/verify-camera-harness-selection.test.mjs'],{stdio:'inherit'});console.log('P0 camera selection scope PASS; #141 repair and all other sources byte-exact; selector counterexamples executed.');

 // CI-WATCHDOG-01, authorization #7244702718: exact six paths, no other delta.
 const watchdogPin='cc2658bcf94f3669ff658038435ab940544ee83e';
 const watchdogPaths=new Set([".github/workflows/test-corretor-integrated.yml","scripts/verify-correction-local-scope.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","scripts/verify-design-salta-06.mjs","scripts/verify-camera-harness-selection.test.mjs","corretor/v2/scan-safe/tests/official-browser.mjs"]);
 g('merge-base','--is-ancestor',selectorPin,watchdogPin);
 const watchdogDelta=g('diff','--no-renames','--name-only',selectorPin,watchdogPin,'--').split('\n').filter(Boolean);
 assert.equal(watchdogDelta.length,watchdogPaths.size);assert.ok(watchdogDelta.every(p=>watchdogPaths.has(p)),watchdogDelta.join('\n'));
 g('diff','--check',selectorPin,watchdogPin);
 const watchdogRest=[...watchdogPaths].map(p=>':(exclude)'+p);
 assert.equal(g('diff','--no-ext-diff','--name-only',selectorPin,watchdogPin,'--','.',...watchdogRest).trim(),'');
 assert.equal(g('diff','--no-ext-diff','--name-only','HEAD','--','.',...watchdogRest).trim(),'');
 assert.equal(g('diff','--cached','--name-only','HEAD','--','.',...watchdogRest).trim(),'');
 assert.equal(g('rev-parse',watchdogPin+':corretor/v2/scan-safe/tests/official-browser.mjs').trim(),'27eee5bfbfaaac17841198a199b553fc9e93b1aa');
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 console.log('CI-WATCHDOG-01 exact six-path incremental scope PASS; remaining sources byte-exact.');

 // CI-WEBKIT-BASELINE-01, Directorate #7245806083. Preserve all previous
 // visual/guard assertions against their exact historical pins.
 const diagnosticPaths=new Set(["corretor/v2/scan-safe/tests/official-browser.mjs","scripts/verify-correction-local-scope.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","scripts/verify-design-salta-06.mjs","scripts/verify-camera-harness-selection.test.mjs"]);
 const diagnosticPin='a4e4064e08861559173cb19cf4c7ec45e36264bf';
 g('merge-base','--is-ancestor',watchdogPin,diagnosticPin);
 g('merge-base','--is-ancestor',diagnosticPin,'HEAD');
 const diagnosticDelta=g('diff','--no-renames','--name-only',watchdogPin,diagnosticPin,'--').split('\n').filter(Boolean);
 assert.equal(diagnosticDelta.length,diagnosticPaths.size);assert.ok(diagnosticDelta.every(p=>diagnosticPaths.has(p)),diagnosticDelta.join('\n'));
 g('diff','--check',watchdogPin,diagnosticPin);
 const diagnosticRest=[...diagnosticPaths].map(p=>':(exclude)'+p);
 assert.equal(g('diff','--no-ext-diff','--name-only',watchdogPin,diagnosticPin,'--','.',...diagnosticRest).trim(),'');
 assert.equal(g('diff','--no-ext-diff','--name-only','HEAD','--','.',...diagnosticRest).trim(),'');
 assert.equal(g('diff','--cached','--name-only','HEAD','--','.',...diagnosticRest).trim(),'');
 assert.equal(g('rev-parse',diagnosticPin+':corretor/v2/scan-safe/tests/official-browser.mjs').trim(),'a169a4214f6686b892f4280fb8b1abe0138b8b73');
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 console.log('CI-WEBKIT-BASELINE-01 five-path observation-only scope PASS; workflow and all other sources byte-exact.');

 // CI-WEBKIT-BASELINE-02, Directorate #7245986684: same five nominal paths.
 const solutionPin='2e3796a5751a0760368c65ad15b6c1d447d77f3e';
 g('merge-base','--is-ancestor',diagnosticPin,solutionPin);g('merge-base','--is-ancestor',solutionPin,'HEAD');
 const solutionDelta=g('diff','--no-renames','--name-only',diagnosticPin,solutionPin,'--').split('\n').filter(Boolean);
 assert.equal(solutionDelta.length,diagnosticPaths.size);assert.ok(solutionDelta.every(p=>diagnosticPaths.has(p)),solutionDelta.join('\n'));
 g('diff','--check',diagnosticPin,solutionPin);
 assert.equal(g('diff','--no-ext-diff','--name-only',diagnosticPin,solutionPin,'--','.',...diagnosticRest).trim(),'');
 assert.equal(g('rev-parse',solutionPin+':corretor/v2/scan-safe/tests/official-browser.mjs').trim(),'60d95d5e096574296827a03eee280f6f6c1c0176');
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 console.log('CI-WEBKIT-BASELINE-02 exact five-path scope and approved harness PASS; workflow and all other sources byte-exact.');

 // CI-WEBKIT-STABILITY-01, Directorate #7246244761: exact five paths.
 const stabilityPin='edc32fdc8986768edb57ade35e4a8ad7fe7f2cf6';
 g('merge-base','--is-ancestor',solutionPin,stabilityPin);g('merge-base','--is-ancestor',stabilityPin,'HEAD');
 const stabilityDelta=g('diff','--no-renames','--name-only',solutionPin,stabilityPin,'--').split('\n').filter(Boolean);
 assert.equal(stabilityDelta.length,diagnosticPaths.size);assert.ok(stabilityDelta.every(p=>diagnosticPaths.has(p)),stabilityDelta.join('\n'));
 g('diff','--check',solutionPin,stabilityPin);
 assert.equal(g('diff','--no-ext-diff','--name-only',solutionPin,stabilityPin,'--','.',...diagnosticRest).trim(),'');
 assert.equal(g('rev-parse',stabilityPin+':corretor/v2/scan-safe/tests/official-browser.mjs').trim(),'5c8dd5622c450ace738f593d47f95228675eaa1c');
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 console.log('CI-WEBKIT-STABILITY-01 exact five-path scope and approved harness PASS; workflow and all other sources byte-exact.');

 // CI-WEBKIT-BASELINE-ISOLATION-01, Directorate #7247693582: exact five paths.
 const isolationDelta=g('diff','--no-renames','--name-only',stabilityPin,'HEAD','--').split('\n').filter(Boolean);
 assert.equal(isolationDelta.length,diagnosticPaths.size);assert.ok(isolationDelta.every(p=>diagnosticPaths.has(p)),isolationDelta.join('\n'));
 g('diff','--check',stabilityPin,'HEAD');
 assert.equal(g('diff','--no-ext-diff','--name-only',stabilityPin,'HEAD','--','.',...diagnosticRest).trim(),'');
 assert.equal(g('rev-parse','HEAD:corretor/v2/scan-safe/tests/official-browser.mjs').trim(),'c0865e4897fe0f4d495dff1621354113176bc730');
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 console.log('CI-WEBKIT-BASELINE-ISOLATION-01 exact five-path scope and approved harness PASS; workflow and all other sources byte-exact.');
