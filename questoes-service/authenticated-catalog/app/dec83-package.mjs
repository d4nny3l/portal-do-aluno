// Offline assembly only. Preserve the historical gateway as an opaque ES module.
import {buildLifecycleGateway} from '../../../assessments-service/build-gateway.mjs';
import {ROOT,sha256} from '../../../assessments-service/build.mjs';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

export const legacyDigest='bf46a0eddc46ef95bb349abe632a8704e6cbac3a88ae6880b5b3a2ea23f460e8';
export async function composePilot(){
 const work=await mkdtemp(join(tmpdir(),'salta-dec83-'));
 try{
  const original=await buildLifecycleGateway(work);
  const legacy=await readFile(join(work,'stats-lifecycle-candidate.mjs'),'utf8');
  assert.equal(original.sha256,legacyDigest);
  assert.equal(sha256(legacy),legacyDigest);
  const stats=await readFile(join(ROOT,'stats-worker/worker.js'),'utf8');
  const auth=await readFile(join(ROOT,'auth-worker/worker.js'),'utf8');
  assert.equal(sha256(stats),'ab27379bb3ca51b5d2c92ae75be83fad8f76d7ade7e52863646b529d2b3508cf');
  assert.equal(sha256(auth),'551b9ff0927c6a116ac7d086f1afa4a212440b2fad6484a9881593e105f90c1f');
  function section(start,end){
   const a=stats.indexOf(start),b=end?stats.indexOf(end):stats.length;
   assert(a>=0&&b>a&&stats.lastIndexOf(start)===a);
   return stats.slice(a,b);
  }
  const entry=[
   "import legacy from './stats-lifecycle-candidate.mjs';",
   section('const ALLOWED_ORIGINS =','function diaryFailure('),
   section('async function proxyAuth(','async function authenticated('),
   section('async function questProxy('),
   `export default {fetch(request,env,ctx){
    const url=new URL(request.url);
    if(url.pathname.startsWith('/salta-questoes/api/'))return questProxy(request,env,url);
    if(env.QUEST_NATIVE_ENABLED==='true' && env.QUEST_VERSION?.id &&
       request.headers.get('Origin')==='https://d4nny3l.github.io' &&
       request.method!=='OPTIONS' && ['/auth/login','/auth/session','/auth/logout'].includes(url.pathname))
     return proxyAuth(request,env,url);
    return legacy.fetch(request,env,ctx);
   }};`
  ].join('\n');
  assert(!entry.includes('d04-v1')&&!legacy.includes('d04-v1'));
  // Dashboard may omit a new sidecar module. Keep all gateway statements
  // byte-identical. Only exchange the static module boundary, never eval code.
  const tail='export {\n  lifecycle_entry_default as default\n};\n';
  const head="import legacy from './stats-lifecycle-candidate.mjs';\n";
  assert(legacy.endsWith(tail)&&entry.startsWith(head));
  assert.equal(entry.split('export default ').length,2);
  const single=legacy.slice(0,-tail.length)+'export default (function(legacy){\n'+
   entry.slice(head.length).replace('export default ','return ')+'\n})(lifecycle_entry_default);\n';
  return {'stats-gateway.mjs':single,'stats-entry.mjs':entry,'stats-lifecycle-candidate.mjs':legacy,'auth-entry.mjs':auth};
 }finally{await rm(work,{recursive:true,force:true});}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const files=await composePilot();
 const dir=process.argv[2];
 assert(dir,'Specify a new output directory');
 await mkdir(dir,{mode:0o700});
 const hashes={};
 for(const [name,code] of Object.entries(files)){
  await writeFile(join(dir,name),code,{flag:'wx'});
  hashes[name]=sha256(code);
 }
 await writeFile(join(dir,'manifest.json'),JSON.stringify({hashes,deployed:false},null,2)+'\n',{flag:'wx'});
 console.log(hashes);
}
