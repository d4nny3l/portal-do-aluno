import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {expectedCorVis01Html,verifyCorrectionLocalIntegrated} from './verify-correction-local-scope.mjs';
const base='92c812cf0ee5b1836674da80e12e05ab1253c818',c='a44a314634ab396e05cc3a373ba66e509b3d45bb',allow=["plataforma/corretor-v2.html","plataforma/salta-visual/corretor.css","scripts/verify-correction-local-scope.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs",".github/workflows/test-design-salta-08.yml",".github/workflows/test-design-salta-09.yml","scripts/verify-design-salta-09.mjs","scripts/verify-design-salta-09-browser.mjs","plataforma/tests/design-salta-09.test.mjs","docs/DESIGN_SALTA_09.md"];
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:32*1024*1024});
const tree=ref=>new Map(git('ls-tree','-r','-z',ref).split('\0').filter(Boolean).map(x=>{const i=x.indexOf('\t');return [x.slice(i+1),x.slice(0,i)]}));
git('merge-base','--is-ancestor',base,'HEAD');assert.equal(git('rev-parse',base+'^{tree}'),git('rev-parse',c+'^{tree}'));
const b=tree(base),a=tree('HEAD'),delta=[...new Set([...b.keys(),...a.keys()])].filter(p=>b.get(p)!==a.get(p)).sort();
assert.deepEqual(delta,[...allow].sort());for(const p of allow){assert.match(a.get(p),/^100644 blob /);if(b.has(p))assert.match(b.get(p),/^100644 blob /);}
assert.equal(git('status','--porcelain','--untracked-files=all').trim(),'');git('diff','--check',base,'HEAD');
const html='plataforma/corretor-v2.html';assert.equal(readFileSync(html,'utf8'),expectedCorVis01Html(git('show',base+':'+html)));
assert.equal(verifyCorrectionLocalIntegrated(),true);
const wp='.github/workflows/test-design-salta-08.yml',historical=git('show',base+':'+wp).replace('ref: ${{ github.event.pull_request.head.sha }}','ref: '+c).replace('test "$(git rev-parse HEAD)" = "${{ github.event.pull_request.head.sha }}"','test "$(git rev-parse HEAD)" = "'+c+'"\n          test "$(git rev-parse HEAD^{tree})" = "$(git rev-parse '+base+'^{tree})"\n          git merge-base --is-ancestor '+base+' "${{ github.event.pull_request.head.sha }}"');
assert.equal(readFileSync(wp,'utf8'),historical,'C workflow exact historical transfer');
mkdirSync('design-salta-09-evidence',{recursive:true});writeFileSync('design-salta-09-evidence/scope.json',JSON.stringify({base,head:git('rev-parse','HEAD').trim(),baselineFiles:b.size,candidateFiles:a.size,identical:[...b].filter(([p,v])=>a.get(p)===v).length,delta,protected:Object.fromEntries([...b].filter(([p])=>!allow.includes(p))),historicalC:c},null,2));console.log('COR-VIS-01 exact ten-path scope, G0, all other blobs/modes and C historical PASS');
