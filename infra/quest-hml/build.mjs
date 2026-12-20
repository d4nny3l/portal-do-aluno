// Staging only. Compile immutable upstream sources into a disposable directory.
// Fail on source drift. Never deploy the repository root or production bindings.
import {readFileSync,writeFileSync,mkdirSync,rmSync,copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {portal,api} from './origins.mjs';
const dir=dirname(fileURLToPath(import.meta.url)),root=join(dir,'../..'),out=join(dir,'generated');
const {buildSync}=createRequire(join(root,'assessments-lab/package.json'))('esbuild');
rmSync(out,{recursive:true,force:true});
const pub=join(out,'public'),base=join(pub,'portal-do-aluno');
mkdirSync(join(base,'plataforma/salta-visual'),{recursive:true});
mkdirSync(join(pub,'salta-questoes/assets'),{recursive:true});
function compile(file,edits){
 let source=readFileSync(join(root,file),'utf8');
 for(const [before,after] of edits){
  assert.equal(source.split(before).length,2,'Unexpected source in '+file);
  source=source.replace(before,()=>after);
 }
 return source;
}
const write=(target,value)=>writeFileSync(join(out,target),value);
for(const file of ['favicon.svg','salta-theme.css','plataforma/professor-theme.css','plataforma/admin-shell.mjs',
 ...['foundation.css','InterVariable.woff2','SALTA-logo-oficial.svg','icons.svg'].map(f=>'plataforma/salta-visual/'+f)])
 copyFileSync(join(root,file),join(base,file));
write('auth.mjs',compile('auth-worker/worker.js',[
 ['result.hostname === "d4nny3l.github.io"','result.hostname === '+JSON.stringify(new URL(portal).hostname)],
 ['"https://d4nny3l.github.io",\n    "http://localhost:5500",\n    "http://127.0.0.1:5500"',JSON.stringify(portal)]
]));
write('stats.mjs',compile('stats-worker/worker.js',[
 ['["https://d4nny3l.github.io", "http://localhost:5500", "http://127.0.0.1:5500"]',JSON.stringify([portal])]
]));
const html=compile('plataforma/professor.html',[
 ['https://salta-stats.dannyel-moises.workers.dev/auth',api+'/auth'],
 ['0x4AAAAAAFrCkP264Os1Y_O1','0x4AAAAAAG5M0jm5otC_jYJR'],
 ['</body>','<link rel="stylesheet" href="/salta-questoes/assets/app.css"><script type="module" src="/salta-questoes/assets/app.mjs"></script></body>']
]);
write('public/portal-do-aluno/plataforma/professor.html',html);
write('public/_redirects','/ /portal-do-aluno/plataforma/professor.html 302\n');
write('public/_headers','/*\n  Cache-Control: no-store\n  X-Frame-Options: DENY\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n');
copyFileSync(join(root,'plataforma/salta-questoes/app/app.css'),join(pub,'salta-questoes/assets/app.css'));
function bundle(file,target,edits){
 buildSync({stdin:{contents:compile(file,edits),resolveDir:dirname(join(root,file))},outfile:join(out,target),
  platform:'browser',format:'esm',bundle:true,target:'es2022'});
}
bundle('plataforma/salta-questoes/app/bootstrap.mjs','public/salta-questoes/assets/app.mjs',[
 ['new URL(apiRoot+path,location.origin)','new URL(apiRoot+path,'+JSON.stringify(api)+')'],
 ["credentials:'same-origin'","credentials:'include'"]
]);
// Separate admission policy for this pair of hosts. Preserve the actual Origin.
bundle('questoes-service/authenticated-catalog/app/worker.mjs','questions.mjs',[
 ["from&&from!==u.origin||site&&!['same-origin','none'].includes(site)||\n   req.method==='POST'&&from!==u.origin",
 "from!=="+JSON.stringify(portal)+"||site&&!['same-site','cross-site'].includes(site)"]
]);
