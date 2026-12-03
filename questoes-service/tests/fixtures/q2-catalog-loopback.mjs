// Test-only loopback fixture. No environment credentials, remote DB, upload or public mount.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {createLocalRepository,RepositoryError} from '../../repository.mjs';
import {createLocalCatalog} from '../../catalog.mjs';
import {createDraftRepository} from '../../draft-repository.mjs';
import {ContractError} from '../../../plataforma/salta-questoes/core/contract.mjs';

export const fixturePath='/__q2/catalogo';
const paths={
 [fixturePath]:['./q2-catalog-preview.html','text/html; charset=utf-8'],
 '/__q2/catalog-ui.mjs':['../../../plataforma/salta-questoes/catalog-ui.mjs','text/javascript; charset=utf-8'],
 '/__q2/catalog-ui.css':['../../../plataforma/salta-questoes/catalog-ui.css','text/css; charset=utf-8'],
 '/__q2/salta-theme.css':['../../../salta-theme.css','text/css; charset=utf-8'],
 '/__q2/foundation.css':['../../../plataforma/salta-visual/foundation.css','text/css; charset=utf-8'],
 '/__q2/icons.svg':['../../../plataforma/salta-visual/icons.svg','image/svg+xml'],
 '/__q2/SALTA-logo-oficial.svg':['../../../plataforma/salta-visual/SALTA-logo-oficial.svg','image/svg+xml'],
 '/__q2/InterVariable.woff2':['../../../plataforma/salta-visual/InterVariable.woff2','font/woff2'],
};
const scope={institutionId:'fixture-escola',classId:'fixture-turma',periodId:'fixture-periodo'};
const owner={id:'fixture-owner',issuer:'fixture-auth',subject:'titular-local'};
const routes=new Set(['/__q2/session','/__q2/search','/__q2/detail','/__q2/draft-create','/__q2/draft-read','/__q2/draft-apply']);
const now=1740000000000, ttl=20*60*1000;
const entries=[
 ['mat-01','Álgebra: equação do primeiro grau','equacoes','media','Resolva a equação 2x + 3 = 11.'],
 ['mat-02','Área do retângulo','geometria','facil','Calcule a área de um retângulo com lados 3 cm e 5 cm.'],
 ['mat-03','Equação com fração','equacoes','dificil','Determine x em x/2 + 3 = 8.'],
 ['mat-04','Média de temperaturas','estatistica','facil','Encontre a média de 12, 18 e 24 graus.'],
 ['mat-05','Ângulos de um triângulo','geometria','media','Dois ângulos medem 35° e 65°. Qual é o terceiro?'],
 ['mat-06','Equação na feira','equacoes','media','Escreva uma equação para três cadernos de mesmo preço.'],
 ['mat-07','Gráfico de frequências','estatistica','media','Compare as frequências 3, 5 e 6.'],
 ['mat-08','Perímetro do quadrado','geometria','facil','Calcule o perímetro do quadrado de lado 4 cm.'],
 ['mat-09','Equação em duas etapas','equacoes','media','Isole y em 4y − 2 = 10.'],
 ['mat-10','Rascunho interno','equacoes','media','Este registro não foi publicado.'],
 ['mat-11','Revisão retirada','geometria','facil','Este registro foi retirado.']
];
const body=(id,title,topic,difficulty,stem)=>({
 schema:'salta.questao.v1',id,revision:1,scope:'official',assessmentId:null,state:'draft',discipline:'matematica',difficulty,title,
 content:{stem:[{kind:'text',value:stem}],response:{kind:'short_text',accepted:['fixture-resposta-reservada']}},
 resolution:[{kind:'text',value:'fixture-resolucao-reservada'}],
 sources:[{id:'fixture-fonte',institution:null,exam:'Amostra sintética',year:null,booklet:null,originalItem:null,page:null,url:null,
   author:'Fixture',adapted:false,rights:{status:'verified',license:'prova sintética',evidence:'https://example.invalid/fixture',
   attribution:'Amostra de teste',reproduction:true,adaptation:false}}],
 assets:[],classifications:[{stage:'ef',schoolYear:'ano-08',mode:null,unit:null,topic,subtopic:null,curriculum:[],tags:[]}],issues:[]
});
const file=(rel)=>readFileSync(new URL(rel,import.meta.url));
function tokenOf(req){
 const raw=req.headers.cookie??'';
 const name='salta_q2_fixture=';
 return raw.split(/;\s*/u).find(x=>x.startsWith(name))?.slice(name.length);
}
const strictKeys=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).every(x=>keys.includes(x));
async function readJSON(req){
 let count=0;const parts=[];
 for await(const b of req){count+=b.length;if(count>12000)throw new RepositoryError('body_limit',413);parts.push(b);}
 try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw new RepositoryError('json_invalid',400);}
}
const noStore={
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
};
const send=(res,status,data,headers={})=>{
 res.writeHead(status,{...noStore,'Content-Type':'application/json; charset=utf-8',...headers});
 res.end(JSON.stringify(data));
};
export async function startFixture({clock=Date.now}={}){
 const db=new DatabaseSync(':memory:');
 db.exec(file('../../migrations/0001_questions_local.sql').toString('utf8'));
 db.exec(file('../../migrations/0002_questions_media_local.sql').toString('utf8'));
 db.exec(file('../../migrations/0003_assessment_drafts_local.sql').toString('utf8'));
 const sessions=new Map(), key=randomBytes(32), grants=[{...scope,enabled:true,epoch:1,expiresAt:now+100000}];
 let deny=false,failSearch=false,loseDraft=false;
 const claims=(cred)=>{
   const base={enabled:true,epoch:1,expiresAt:now+100000,grants};
   if(cred===owner)return {...owner,...base,role:'owner'};
   if(typeof cred!=='string'||!sessions.has(cred)||sessions.get(cred).exp<=clock()||deny)return null;
   const {tag}=sessions.get(cred);
   return {...base,id:'teacher-'+tag,issuer:owner.issuer,subject:'subject-'+tag,role:'teacher'};
 };
 const opts={db,owner,resolvePrincipal:claims,clock:()=>now,mediaMode:true};
 const repo=createLocalRepository(opts),cat=createLocalCatalog({...opts,cursorKey:key}),drafts=createDraftRepository({...opts,cursorKey:key});
 for(const [id,...rest] of entries){
   repo.saveQuestion(owner,{requestId:'save-'+id,expectedHead:0,question:body(id,...rest)});
   if(id==='mat-10')continue;
   repo.requestReview(owner,{requestId:'review-'+id,id,revision:1});
   repo.publish(owner,{requestId:'publish-'+id,id,revision:1,expectedEpoch:0});
   if(id==='mat-11')repo.suspend(owner,{requestId:'withdraw-'+id,id,revision:1,expectedEpoch:1,state:'withdrawn'});
 }
 const server=createServer(async(req,res)=>{
  const origin=`http://127.0.0.1:${server.address().port}`;
  try{
   if(req.headers.host!==origin.slice(7)||req.headers.origin&&req.headers.origin!==origin){
     return send(res,403,{error:'fixture_origin'});}
   const target=req.url;
   if(req.method==='GET'&&Object.hasOwn(paths,target)){
     const [path,mime]=paths[target];
     let cookie;
     if(target===fixturePath){
       const c=tokenOf(req);
       if(!sessions.has(c)||sessions.get(c).exp<=clock()){
         for(const [key,val] of sessions)if(val.exp<=clock())sessions.delete(key);
         if(sessions.size>=32)return send(res,503,{error:'fixture_capacity'});
         const t=randomBytes(24).toString('base64url');
         sessions.set(t,{tag:randomBytes(12).toString('hex'),exp:clock()+ttl});
         cookie=`salta_q2_fixture=${t}; SameSite=Strict; HttpOnly; Path=/__q2; Max-Age=${ttl/1000}`;
       }
     }
     res.writeHead(200,{...noStore,'Content-Type':mime,...(cookie?{'Set-Cookie':cookie}:{})});return res.end(file(path));
   }
   if(req.method!=='POST'||!routes.has(target))return send(res,404,{error:'fixture_missing'});
   const cred=tokenOf(req), session=sessions.get(cred);
   if(req.headers.origin!==origin)return send(res,403,{error:'fixture_origin'});
   if(!session||!claims(cred))return send(res,401,{error:'session_required'});
   if(req.headers['content-type']!=='application/json')return send(res,415,{error:'content_type'});
   const input=await readJSON(req);
   if(target==='/__q2/session'){
     if(!strictKeys(input,[]))return send(res,400,{error:'catalog_query_invalid'});
     return send(res,200,{tag:session.tag});
   }
   if(target==='/__q2/search'){
     if(!strictKeys(input,['id','text','filters','sort','cursor']))return send(res,400,{error:'catalog_query_invalid'});
     if(failSearch){failSearch=false;return send(res,503,{error:'fixture_retry'});}
     return send(res,200,cat.search(cred,{...input,scope,limit:3}));
   }
   if(target==='/__q2/draft-read'){
     if(!strictKeys(input,['id']))return send(res,400,{error:'draft_input_invalid'});
     return send(res,200,drafts.getDraft(cred,{...input,scope}));
   }
   if(target==='/__q2/draft-create'||target==='/__q2/draft-apply'){
     const create=target.endsWith('create');
     if(!strictKeys(input,create?['requestId']:['id','requestId','expectedRevision','command']))
       return send(res,400,{error:'draft_input_invalid'});
     const receipt=create?drafts.createDraft(cred,{...input,scope}):drafts.apply(cred,{...input,scope});
     if(loseDraft){loseDraft=false;return send(res,503,{error:'fixture_lost_receipt'});}
     // A replay acknowledges that specific transaction, never pretends it is current.
     const draft=drafts.getDraft(cred,{id:receipt.id,scope});
     return send(res,200,{receipt,draft});
   }
   if(!strictKeys(input,['id'])||typeof input.id!=='string')return send(res,400,{error:'catalog_query_invalid'});
   const q=cat.getQuestion(cred,{scope,id:input.id,showAnswers:false});
   if(!q)return send(res,404,{error:'question_absent'});
   const stem=q.content.stem.filter(n=>n.kind==='text').map(n=>n.value);
   return send(res,200,{id:q.id,revision:q.revision,title:q.title,stem});
  }catch(e){
   if(e instanceof RepositoryError)return send(res,e.status,{error:e.code});
   if(e instanceof ContractError)return send(res,400,{error:'catalog_query_invalid'});
   if(!res.headersSent)send(res,500,{error:'fixture_error'});else res.end();
  }
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return {
   origin:`http://127.0.0.1:${server.address().port}`,
   expire(){deny=true;},
   failNextSearch(){failSearch=true;},
   loseNextDraftReceipt(){loseDraft=true;},
   hold(id){return repo.suspend(owner,{requestId:'fixture-hold-'+id,id,revision:1,expectedEpoch:1,state:'held'});},
   close(){return new Promise((resolve,reject)=>server.close(err=>{db.close();if(err)reject(err);else resolve();}));}
 };
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const server=await startFixture();
 console.log(server.origin+fixturePath);
}
