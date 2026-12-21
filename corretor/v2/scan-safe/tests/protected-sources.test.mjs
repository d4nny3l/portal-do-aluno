import {isE303,E303_BASE} from '../../../../scripts/verify-e3-03-scope.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {legacyOpticalSource,SCOPED_OPTICS} from '../validation/legacy-optical-source.mjs';
import {verifyCorrectionLocalIntegrated,isLimpezaSuccessor,LIMPEZA_BASE,isBibAccessSuccessor,bibAccessPaths,BIB_ACCESS_BASE} from '../../../../scripts/verify-correction-local-scope.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const base='195585572bdcefee809981aada4ee7614b7e023f';
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:30*1024*1024});
test('frozen laboratory, optical engines, private library and all production services remain byte-exact',()=>{
 const paths=['laboratorio/salta-omr-scan-safe-02','corretor/v2/omr','assessments-service',
  'stats-worker','auth-worker',
  'plataforma/avaliacoes-biblioteca.mjs','plataforma/avaliacoes-biblioteca.css'];
 const files=git('ls-tree','-r','--name-only','-z',base,'--',...paths).toString().split('\0').filter(p=>p&&p!=='assessments-service/tests/embedded-browser.mjs');
 assert.ok(files.length>80);
 // Unconditional: returning to the pre-#141 module must not bypass integrity.
 assert.equal(verifyCorrectionLocalIntegrated(),true);
 for(const file of files){
  // Library transport changed by #141; its pre-mission bytes must still match
  // the historical pin. The new dedicated scope guard checks the actual delta.
  let current=readFileSync(new URL(file,new URL('../../../../',import.meta.url)));
  // DEC83: validate the exact maintained bytes before replaying the prior
  // historical comparison. verifyCorrectionLocalIntegrated also checks modes.
  const revised={
   'auth-worker/worker.js':'0137ef980e1ce470ef898a0ab8e3cf904d7933d6',
   'auth-worker/wrangler.toml':'dc87f58570def8fef0bc0c9359bcb9c3ef5e2085',
   'stats-worker/worker.js':'e013a093b4425bc542c08238cff1a7a29d7538fd',
   'stats-worker/wrangler.toml':'ef34e45aeb4ba17603f39297e2e6a889b9ead75f',
  };
  if(Object.hasOwn(revised,file)){
   assert.equal(git('hash-object','--no-filters',file).toString().trim(),revised[file]);
   assert.deepEqual(current,git('cat-file','blob',revised[file]));
   current=git('show','0f7da9c863afc656f992660fbf4d32adeb4c0bec:'+file);
  }
  // DEC77-A: undo exactly the approved return-field edit for the historical
  // byte comparison below. The published guard independently pins the live blob.
  if(file==='stats-worker/worker.js'){
   const fixed='nome:turma.name},ocorrencias:occurrences},request);';
   const original='nome:turma.name},ocorrencias},request);';
   const offset=current.indexOf(fixed);
   assert.notEqual(offset,-1,'DEC77-A frequency return missing');
   assert.equal(current.lastIndexOf(fixed),offset,'DEC77-A ambiguous frequency return');
   current=Buffer.concat([current.subarray(0,offset),Buffer.from(original),current.subarray(offset+fixed.length)]);
  }
  // Current backend v4 delta is exact-pinned by the unconditional guard above.
  // Optical/library historical comparison still uses the original approved bytes.
  if(isE303()&&file.startsWith('assessments-service/'))current=git('show',E303_BASE+':'+file);
  if(file==='plataforma/avaliacoes-biblioteca.mjs'){
   assert.notDeepEqual(current,git('show',base+':'+file),'#141 correction local rollback');
   current=git('show','d5eac2f4d6c0389058ba5061bf2851ec5680f55c:'+file);
  }
  if(isLimpezaSuccessor()&&file==='plataforma/avaliacoes-biblioteca.css'){
   assert.equal(git('hash-object','--no-filters','--',file).toString().trim(),'8dfdb5c07635306376297a4c08f6a8f21f5e58e3');
   assert.equal(git('rev-parse',LIMPEZA_BASE+':'+file).toString().trim(),'af8de96f63f8cbe4dc9b759945f39c85e8a89bef');
   current=git('show',LIMPEZA_BASE+':'+file);
  }
  if(isLimpezaSuccessor()&&file==='assessments-service/tests/lifecycle-browser.mjs'){
   // The exact candidate test pin is enforced by the unconditional successor guard.
   assert.equal(git('rev-parse',LIMPEZA_BASE+':'+file).toString().trim(),'e140ca37b0cb2ba2632efb21f97566416f853921');
   current=git('show',LIMPEZA_BASE+':'+file);
  }
  // The successor guard above verifies current blobs/modes and clean index.
  // Compare the historical backend bytes separately, never exempt an optics file.
  if(file.startsWith('assessments-service/')&&isBibAccessSuccessor()&&bibAccessPaths.includes(file))current=git('show',BIB_ACCESS_BASE+':'+file);
  assert.deepEqual(SCOPED_OPTICS.includes(file)?Buffer.from(legacyOpticalSource(file,current.toString('utf8'))):current,git('show',base+':'+file),file);
 }
 const dossier='docs/SALTA_SCAN_SAFE_V2_DOSSIE_INTEGRACAO_20261125.md';
 assert.deepEqual(readFileSync(new URL(dossier,new URL('../../../../',import.meta.url))),git('show','7309f448a48d5e522232080b613b157d3caa1503:'+dossier));
});
test('official grade rules remain byte-exact; new CSS only appends camera presentation',()=>{
 const file='plataforma/corretor-v2.html',before=git('show',base+':'+file).toString(),after=readFileSync(new URL(file,new URL('../../../../',import.meta.url)),'utf8');
 for(const selector of ['#corrigir #cameraGrade{','#corrigir .camera-grade-title{','#corrigir .camera-grade-title svg{','#corrigir #cameraGradeValue{','#corrigir .camera-grade-accent{']){
  const rule=s=>s.slice(s.indexOf(selector),s.indexOf('}',s.indexOf(selector))+1);
  assert.equal(rule(after),rule(before),selector);
 }
 const css='plataforma/corretor-v2.css';assert.ok(readFileSync(new URL(css,new URL('../../../../',import.meta.url)),'utf8').startsWith(git('show',base+':'+css).toString()));
});
