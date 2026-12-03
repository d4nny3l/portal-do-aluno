// Test-only, synthetic loopback. No private records, production mounts or grading data.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createTemplate} from '../../../corretor/v2/omr/template.mjs';
import {createSnapshot} from '../../../plataforma/salta-questoes/core/assembly.mjs';
import {simulateVersions} from '../../../plataforma/salta-questoes/core/version-plan.mjs';
import {createSyntheticCardHeaderReader,fingerprintSyntheticCardHeader} from '../../../plataforma/salta-questoes/core/card-header-artifact.mjs';
import {A4_LAYOUT_PROFILE,fingerprintVariantForSyntheticMeasurements,planSyntheticA4} from '../../../plataforma/salta-questoes/core/a4-layout.mjs';

export const a4Path='/__q4/previa';
const files={
 [a4Path]:['./q4-a4-preview.html','text/html; charset=utf-8'],
 '/__q4/a4-preview-ui.mjs':['../../../plataforma/salta-questoes/a4-preview-ui.mjs','text/javascript; charset=utf-8'],
 '/__q4/a4-preview-ui.css':['../../../plataforma/salta-questoes/a4-preview-ui.css','text/css; charset=utf-8'],
 '/__q4/theme.css':['../../../salta-theme.css','text/css; charset=utf-8'],
 '/__q4/foundation.css':['../../../plataforma/salta-visual/foundation.css','text/css; charset=utf-8'],
 '/__q4/icons.svg':['../../../plataforma/salta-visual/icons.svg','image/svg+xml'],
 '/__q4/logo.svg':['../../../plataforma/salta-visual/SALTA-logo-oficial.svg','image/svg+xml']
};
const base={ 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };
const node=s=>[{kind:'text',value:s}];
const options=[{id:'one',body:node('Primeira relação entre as grandezas apresentadas.')},
 {id:'two',body:node('Segunda relação entre as grandezas apresentadas.')},
 {id:'three',body:node('Terceira relação entre as grandezas apresentadas.')}];
const sources=[{id:'fonte',institution:null,exam:'Amostra sintética',year:null,booklet:null,originalItem:null,page:null,url:null,author:'Fixture',adapted:false,rights:{status:'verified',license:'Licença sintética',evidence:'https://example.invalid/prova',attribution:'Fixture',reproduction:true,adaptation:false}}];
const classifications=[{stage:'ef',schoolYear:'ano-08',mode:null,unit:null,topic:'algebra',subtopic:null,curriculum:[],tags:[]}];
const text='Leia atentamente a situação descrita. Compare os valores da tabela de resultados e justifique a relação entre as grandezas quando necessário.';
const stimulus={schema:'salta.estimulo.v1',id:'texto-comum',revision:1,body:node('Estímulo comum: em uma escola fictícia, três turmas registraram quantidades distintas de materiais para uma atividade.'),sources,assets:[]};
const item=(i,len,isOverflow)=>{
 const id='questao-'+(i+1),disc=i===len-1;
 const response=disc?{kind:'discursive',expected:null,criteria:['RUBRICA_PRIVADA_FIXTURE'],space:{kind:'lines',amount:5}}:
 {kind:'multiple_choice',options,correct:['two']};
 return {schema:'salta.questao.v1',id,revision:1,scope:'official',assessmentId:null,state:'published',discipline:'matematica',
 difficulty:'media',title:'Questão '+(i+1),content:{stem:node(isOverflow&&i===0?'Amostra de palavra longa. '+(text+' ').repeat(40).slice(0,4050):text+' Assinale a alternativa correspondente.'),response,
 ...(i<2&&len>2?{stimulus:{id:stimulus.id,revision:1}}:{})},resolution:node('RESOLUCAO_PRIVADA_FIXTURE'),sources,assets:[],classifications,issues:[]};
};
function fixture(kind){
 const len=kind==='long'?20:kind==='overflow'?3:4;
 const questions=Array.from({length:len},(_,i)=>item(i,len,kind==='overflow'));
 const hdr={id:'fixture-header',scope:'card-header-synthetic-v1',includeName:true,header:{visible:{studentName:true}},template:createTemplate([{type:'A-D',count:1,label:'Amostra'}],{identityMode:'manual',showName:true,title:'Matemática • avaliação sintética',schoolName:'Escola de demonstração'})};
 const header=createSyntheticCardHeaderReader({loadApproved:()=>({...hdr,...fingerprintSyntheticCardHeader(hdr)})}).read(hdr.id);
 const snapshot=createSnapshot({actor:{id:'prof',role:'teacher'},resource:{assessmentId:'fixture-q4',ownerId:'prof'},
  assessmentId:'fixture-q4',revision:1,headerRevision:hdr.id,scoring:{mode:'individual'},stimuli:[stimulus],
  items:questions.map((question,i)=>({slotId:'slot-'+(i+1),question,pointsMilli:1000})),
  publications:questions.map(q=>({id:q.id,revision:q.revision,state:'active'}))});
 const {versions}=simulateVersions({snapshot,seed:'fixture-medida',fixedSlots:[{slotId:'slot-2',position:2}],modes:{A:'original',B:'alternatives',C:'original'}});
 const variant=versions[0],seen=new Set();
 const items=variant.items.map((r,i)=>{
   const q=questions.find(q=>q.id===r.id&&q.revision===r.revision),response=q.content.response;
   const pins=r.stimulusRefs.filter(ref=>!seen.has(ref));pins.forEach(ref=>seen.add(ref));
   return {slotId:r.slotId,questionMarker:String(i+1).padStart(2,'0')+'.',stem:q.content.stem[0].value,
    stimuli:pins.map(ref=>({ref,text:stimulus.body[0].value})),
    alternatives:r.responses[0].options.map(o=>({marker:o.marker,text:response.options.find(x=>x.id===o.id).body[0].value})),
    lines:response.space?.amount??0};
 });
 return {variant,header,display:{schema:'salta.questoes.a4-browser-fixture.v1',profile:A4_LAYOUT_PROFILE,
   header:{fragment:header.fragment,fragmentSha256:header.fragmentSha256},items,letter:variant.letter}};
}
const response=(res,status,body,type='application/json; charset=utf-8')=>{
 res.writeHead(status,{...base,'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(body):body);
};
const tiny=async req=>{
 const chunks=[];let size=0;
 for await(const bytes of req){size+=bytes.length;if(size>12000)throw Error('too_long');chunks.push(bytes);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};
export async function startA4Loopback({fixtureKind='regular',forceMissingVerdana=false}={}){
 if(!['regular','long','overflow'].includes(fixtureKind))throw Error('fixture inválida');
 const fx=fixture(fixtureKind),proof=randomBytes(24).toString('hex');let origin,host;
 const server=createServer(async(req,res)=>{
   if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin||
     req.headers['sec-fetch-site']&& !['same-origin','none'].includes(req.headers['sec-fetch-site']))return response(res,403,{error:'origem'});
   const direct=Object.hasOwn(files,req.url)&&files[req.url];
   if(req.method==='GET'&&direct){const [rel,type]=direct;return response(res,200,readFileSync(new URL(rel,import.meta.url)),type);}
   if(req.method==='GET'&&req.url==='/__q4/fixture')return response(res,200,{...fx.display,proof,forceMissingVerdana});
   if(req.method!=='POST'||req.url!=='/__q4/arrange')return response(res,404,{error:'rota'});
   if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'||req.headers['x-fixture-proof']!==proof)return response(res,403,{error:'origem'});
   try{
    const data=await tiny(req);
    if(!data||Object.keys(data).sort().join(',')!=='fontMode,headerFragmentSha256,rows'||
      !['synthetic','local-verdana'].includes(data.fontMode)||forceMissingVerdana&&data.fontMode!=='synthetic')throw Error('schema');
    const plan=planSyntheticA4({variant:fx.variant,header:fx.header,measurement:{
      schema:A4_LAYOUT_PROFILE.schema,columnWidthUm:A4_LAYOUT_PROFILE.columnWidthUm,
      variantSha256:fingerprintVariantForSyntheticMeasurements(fx.variant),
      headerFragmentSha256:data.headerFragmentSha256,rows:data.rows
    }});
    return response(res,200,plan);
   }catch{return response(res,400,{error:'medida_sintetica_invalida'});}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 host='127.0.0.1:'+server.address().port;origin='http://'+host;
 return Object.freeze({origin,url:origin+a4Path,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))});
}
