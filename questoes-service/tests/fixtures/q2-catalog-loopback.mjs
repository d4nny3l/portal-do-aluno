// Test-only loopback fixture. No environment credentials, remote DB, upload or public mount.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {createLocalRepository,RepositoryError} from '../../repository.mjs';
import {createLocalCatalog} from '../../catalog.mjs';
import {createDraftRepository} from '../../draft-repository.mjs';
import {createLocalAuthoredDraft} from '../../authored-draft.mjs';
import {createLocalVersionPreview} from '../../version-preview.mjs';
import {ContractError} from '../../../plataforma/salta-questoes/core/contract.mjs';

export const fixturePath='/__q2/catalogo';
const paths={
 [fixturePath]:['./q2-catalog-preview.html','text/html; charset=utf-8'],
 '/__q2/version-preview-ui.mjs':['../../../plataforma/salta-questoes/version-preview-ui.mjs','text/javascript; charset=utf-8'],
 '/__q2/draft-author-ui.mjs':['../../../plataforma/salta-questoes/draft-author-ui.mjs','text/javascript; charset=utf-8'],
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
const routes=new Set(['/__q2/session','/__q2/search','/__q2/detail','/__q2/draft-create','/__q2/draft-read','/__q2/draft-apply','/__q2/draft-list','/__q2/author-list','/__q2/author-read','/__q2/author-create','/__q2/author-revise','/__q2/version-preview']);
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
const itemError=code=>{throw new RepositoryError(code,400);};
const keySet=(o,keys)=>strictKeys(o,keys)&&keys.every(k=>Object.hasOwn(o,k));
function inputText(raw,max,allowEmpty=true){
 if(typeof raw!=='string'||raw.length>max||(!allowEmpty&&!raw.trim()))itemError('author_form_invalid');
 return raw.trim().normalize('NFC');
}
const textLine=value=>[{kind:'text',value}];
function plainMath(raw){
 const value=inputText(raw,160);
 if(!value)return '';
 const lex=/\s+|\d+(?:[.,]\d+)?|[A-Za-z]|<=|>=|!=|[+\-*/^%=<>≤≥≠()]/gy, out=[];
 let at=0,depth=0,wantValue=true,percent=false;
 while(at<value.length){
   lex.lastIndex=at;const m=lex.exec(value);
   if(!m)itemError('author_math_invalid');
   at=lex.lastIndex;const x=m[0];
   if(!x.trim())continue;
   if(x==='('){
     if(!wantValue||++depth>12)itemError('author_math_invalid');
   }else if(x===')'){
     if(wantValue||--depth<0)itemError('author_math_invalid');
     percent=false;
   }else if(x==='%'){
     if(wantValue||percent)itemError('author_math_invalid');percent=true;
   }else if(/^[A-Za-z0-9]/.test(x)){
     if(!wantValue)itemError('author_math_invalid');
     wantValue=false;percent=false;
   }else if((x==='+'||x==='-')&&wantValue){
     if(out.at(-1)==='+'||out.at(-1)==='-')itemError('author_math_invalid');
   }else{
     if(wantValue)itemError('author_math_invalid');
     wantValue=true;percent=false;
   }
   out.push(x);
 }
 if(wantValue||depth!==0)itemError('author_math_invalid');
 const canonical=out.join(' ').replace(/\s+%/g,'%');
 if(canonical.length>160)itemError('author_math_too_long');
 return canonical;
}
function parseAuthorForm(form){
 const fields=['title','stem','math','kind'];
 if(form?.kind==='multiple_choice'){
   if(!keySet(form,[...fields,'options','correct'])||!Array.isArray(form.options)||form.options.length<2||form.options.length>5)
     itemError('author_form_invalid');
 }else if(form?.kind==='discursive'){
   if(!keySet(form,[...fields,'expected','criteria','space','amount'])||!Array.isArray(form.criteria)||form.criteria.length>6)
     itemError('author_form_invalid');
 }else itemError('author_form_invalid');
 const title=inputText(form.title,120)||null,stem=textLine(inputText(form.stem,1200,false)),formula=plainMath(form.math);
 if(formula)stem.push({kind:'math',syntax:'plain',value:formula});
 let response;
 if(form.kind==='multiple_choice'){
   const ids=new Set(),options=form.options.map(o=>{
     if(!keySet(o,['id','label'])||typeof o.id!=='string'||!/^opt-\d{1,5}$/.test(o.id)||ids.has(o.id))itemError('author_form_invalid');
     ids.add(o.id);return {id:o.id,body:textLine(inputText(o.label,240,false))};
   });
   if(!ids.has(form.correct))itemError('author_correct_required');
   response={kind:form.kind,options,correct:[form.correct]};
 }else{
   const expected=inputText(form.expected,900),criteria=form.criteria.map(x=>inputText(x,180,false));
   if(!expected&&!criteria.length)itemError('author_rubric_required');
   if(!['lines','box','open'].includes(form.space)||
     (form.space==='open'?form.amount!==null:!Number.isInteger(form.amount)||form.amount<1||form.amount>30))itemError('author_space_invalid');
   response={kind:form.kind,expected:expected?textLine(expected):null,criteria,space:{kind:form.space,amount:form.amount}};
 }
 return {title,content:{stem,response}};
}
const stable=(x)=>Array.isArray(x)?x.map(stable):x!==null&&typeof x==='object'?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
function authorForm(q){
 const c=q.content, x=c.response;
 if(Object.keys(c).some(k=>!['stem','response'].includes(k))||q.resolution!==null||q.assets.length||c.stem.length>2||
    c.stem[0]?.kind!=='text'||(c.stem[1]&&(c.stem[1].kind!=='math'||c.stem[1].syntax!=='plain')))
   throw new RepositoryError('author_form_unsupported',409);
 const base={title:q.title??'',stem:c.stem[0].value,math:c.stem[1]?.value??'',kind:x?.kind};
 let form;
 if(x?.kind==='multiple_choice'&&x.options.length<=5&&x.options.every(o=>!Object.hasOwn(o,'fixed')&&o.body.length===1&&o.body[0].kind==='text')){
   form={...base,options:x.options.map(o=>({id:o.id,label:o.body[0].value})),correct:x.correct[0]};
 }else if(x?.kind==='discursive'&&(x.expected===null||x.expected.length===1&&x.expected[0].kind==='text')){
   form={...base,expected:x.expected?.[0]?.value??'',criteria:x.criteria,space:x.space.kind,amount:x.space.amount};
 }else throw new RepositoryError('author_form_unsupported',409);
 try{
   const exact=parseAuthorForm(form);
   const original={title:q.title,content:q.content};
   if(JSON.stringify(stable(exact))!==JSON.stringify(stable(original)))throw new Error('projection changes canonical data');
 }catch{throw new RepositoryError('author_form_unsupported',409);}
 return form;
}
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
 db.exec(file('../../migrations/0004_local_authored_draft_questions.sql').toString('utf8'));
 db.exec(file('../../migrations/0005_local_mixed_draft_layout.sql').toString('utf8'));
 const sessions=new Map(), key=randomBytes(32), grants=[{...scope,enabled:true,epoch:1,expiresAt:now+100000}];
 let deny=false,failSearch=false,loseDraft=false,loseAuthor=false;
 const claims=(cred)=>{
   const base={enabled:true,epoch:1,expiresAt:now+100000,grants};
   if(cred===owner)return {...owner,...base,role:'owner'};
   if(typeof cred!=='string'||!sessions.has(cred)||sessions.get(cred).exp<=clock()||deny)return null;
   const {tag}=sessions.get(cred);
   return {...base,id:'teacher-'+tag,issuer:owner.issuer,subject:'subject-'+tag,role:'teacher'};
 };
 const opts={db,owner,resolvePrincipal:claims,clock:()=>now,mediaMode:true};
 const repo=createLocalRepository(opts),cat=createLocalCatalog({...opts,cursorKey:key}),drafts=createDraftRepository({...opts,cursorKey:key,mixedMode:true}), authored=createLocalAuthoredDraft({...opts,cursorKey:key}),
  versions=createLocalVersionPreview({...opts,cursorKey:key,mixedMode:true});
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
   if(target==='/__q2/version-preview'){
     if(!keySet(input,['id','expectedRevision','seed','modes']))return send(res,400,{error:'version_input_invalid'});
     return send(res,200,versions.preview(cred,{...input,scope,includeKeys:false}));
   }
   if(target==='/__q2/draft-list'){
     if(!strictKeys(input,[]))return send(res,400,{error:'draft_input_invalid'});
     return send(res,200,{items:drafts.listDrafts(cred,{scope})});
   }
   if(target==='/__q2/author-list'){
     if(!strictKeys(input,['draftId']))return send(res,400,{error:'author_input_invalid'});
     const refs=authored.listAuthored(cred,{scope,draftId:input.draftId});
     const items=refs.map(ref=>{
       const q=authored.getAuthoredRevision(cred,{scope,draftId:input.draftId,...ref}).question;
       return {...ref,title:q.title};
     });
     return send(res,200,{items});
   }
   if(target==='/__q2/author-read'){
     if(!strictKeys(input,['draftId','id','revision','summary']))return send(res,400,{error:'author_input_invalid'});
     if(Object.hasOwn(input,'summary')&&typeof input.summary!=='boolean')return send(res,400,{error:'author_input_invalid'});
     const {summary=false,...refs}=input;
     const a=authored.getAuthoredRevision(cred,{...refs,scope});
     const item={id:a.id,revision:a.revision,draftId:a.draftId,title:a.question.title};
     return send(res,200,summary?item:{...item,form:authorForm(a.question)});
   }
   if(target==='/__q2/author-create'||target==='/__q2/author-revise'){
     const create=target.endsWith('create'), allowed=['draftId','expectedDraftRevision','requestId','form'];
     if(!strictKeys(input,create?allowed:[...allowed,'id','expectedRevision']))return send(res,400,{error:'author_input_invalid'});
     const {form,...refs}=input, item=parseAuthorForm(form);
     const confirmed=create?authored.create(cred,{...refs,scope,item}):authored.revise(cred,{...refs,scope,item});
     if(loseAuthor){loseAuthor=false;return send(res,503,{error:'fixture_lost_author_receipt'});}
     const q=authored.getAuthoredRevision(cred,{scope,draftId:confirmed.draftId,id:confirmed.id,revision:confirmed.revision}).question;
     return send(res,200,{receipt:confirmed,title:q.title});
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
   loseNextAuthorReceipt(){loseAuthor=true;},
   seedEmphasizedAuthor({cookie,draftId,draftRevision,part}){
     // Local test harness only, never an HTTP route or an editor path.
     const text={kind:'text',value:'Texto da amostra',emphasis:'strong'};
     const content={stem:part==='stem'?[text]:textLine('Enunciado da amostra'),response:part==='expected'?
       {kind:'discursive',expected:[text],criteria:[],space:{kind:'open',amount:null}}:
       {kind:'multiple_choice',options:[
         {id:'opt-1',body:part==='option'?[text]:textLine('Primeira')},{id:'opt-2',body:textLine('Segunda')}
       ],correct:['opt-2']}};
     return authored.create(tokenOf({headers:{cookie}}),{scope,draftId,expectedDraftRevision:draftRevision,requestId:'rich-'+part,
       item:{title:'Autoral formatada '+part,content}});
   },
   hold(id){return repo.suspend(owner,{requestId:'fixture-hold-'+id,id,revision:1,expectedEpoch:1,state:'held'});},
   close(){return new Promise((resolve,reject)=>server.close(err=>{db.close();if(err)reject(err);else resolve();}));}
 };
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const server=await startFixture();
 console.log(server.origin+fixturePath);
}
