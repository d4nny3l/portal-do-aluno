import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {prepareQuestion,digest} from '../../../editor/contract.mjs';
import {prepareStimulus} from '../../stimulus-contract.mjs';
import {projectV2,LEGACY,EXTENDED} from '../../projection.mjs';
import {admit} from '../editorial-witness.mjs';
import {byteDigest} from '../png-proof.mjs';
import {scopeB} from '../../../tests/synthetic.mjs';

const tx=value=>[{kind:'text',value}];
const id=(prefix,n)=>prefix+n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const command=(id,expectedVersion,rest={})=>({id,expectedVersion,requestId:randomUUID(),...rest});
const synthetic='https://questoes-editorial-fixture.invalid/media-stage/';
const right={status:'verified',license:'Licença sintética',evidence:synthetic+'right',attribution:'Fixture',reproduction:true,adaptation:true};
const sources=()=>[{id:'test-source',institution:'Fixture',exam:null,year:null,booklet:null,originalItem:null,page:null,
 url:synthetic+'source',author:'Autoria sintética',adapted:false,rights:{...right}}];
const disc={kind:'discursive',expected:null,criteria:['CRITÉRIO PRIVADO'],space:{kind:'lines',amount:5}};
const q=title=>({title,difficulty:'facil',content:{stem:tx('Enunciado de matemática com figura sintética.'),response:disc},
 resolution:tx('RESOLUÇÃO PRIVADA'),sources:sources(),assets:[],
 classifications:[{stage:'ef',schoolYear:null,mode:null,unit:null,topic:'equacoes',subtopic:null,
  curriculum:[{system:'bncc',code:'EF08MA07',matrix:'BNCC',revision:'fixture',evidence:synthetic+'classification',status:'verified'}],tags:[]}],issues:[]});
function chunk(type,payload){
 const data=Buffer.concat([Buffer.from(type),payload]),buf=Buffer.alloc(data.length+8);
 let c=0xffffffff;for(const v of data){c^=v;for(let i=0;i<8;i++)c=c&1?0xEDB88320^(c>>>1):c>>>1;}
 buf.writeUInt32BE(payload.length);data.copy(buf,4);buf.writeUInt32BE((c^0xffffffff)>>>0,buf.length-4);return buf;
}
function png(w,h,values){
 const head=Buffer.alloc(13);head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;
 const raw=Buffer.alloc((w+1)*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw[y*(w+1)+x+1]=values(x,y);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
async function picture(name,alt,pattern){
 // Draw three genuinely different grayscale illustrations, then derive exact 2x box samples.
 const w=96,h=64;
 const original=png(w,h,pattern);
 const derivative=png(w/2,h/2,(x,y)=>Math.floor((pattern(2*x,2*y)+pattern(2*x+1,2*y)+pattern(2*x,2*y+1)+pattern(2*x+1,2*y+1))/4));
 const sha256=await byteDigest(derivative);
 return {original,derivative,ref:{kind:'image',assetId:name,sha256,alt},asset:{id:name,sha256,print:'grayscale',adapted:true,rights:{...right}}};
}
export const direct={id:id('qe-',31),title:'Questão sintética com figura direta',alt:'Diagrama em cinza: barras de alturas diferentes alinhadas sobre um eixo.'};
export const shared={id:id('qe-',33),title:'Questão sintética com figura no estímulo',alt:'Diagrama em cinza: grade com quadrados concêntricos no estímulo da revisão 1.'};
const sid=id('qs-',33);
export async function seedMedia({db,objects,actor,request}){
 const keys=Object.values(scopeB);
 async function call(lane,c){
   const r=await request(lane,actor,scopeB,c),packet=await r.json();
   assert.equal(r.status,200,JSON.stringify(packet));return packet.receipt;
 }
 const visible=await picture('grafico-das-barras',direct.alt,(x,y)=>{
   const bar=(x>=15&&x<=26&&y>=39)||(x>=42&&x<=55&&y>=26)||(x>=70&&x<=83&&y>=13);
   if(y===57||x===8)return 37;
   return bar&&y<57?55+(Math.floor(x/8)%3)*34:y%10===0?220:245;
 });
 const privateImage=await picture('solucao-reservada','FIGURA RESERVADA DO TESTE',(x,y)=>((x+y)%16)*14);
 const shownStimulus=await picture('grade-do-estimulo',shared.alt,(x,y)=>{
   const a=Math.max(Math.abs(1.4*(x-48)),Math.abs(y-32));
   return [10,21,28].some(d=>Math.abs(a-d)<=2)?65:((x%12===0||y%12===0)?191:242);
 });
 async function attested(kind,canonical,picture){
   return admit({db,objects,scope:scopeB,kind,canonical,assetId:picture.asset.id,
    original:picture.original,derivative:picture.derivative,evidenceDigest:'b'.repeat(64),attestationId:randomUUID()});
 }
 const s={body:[...tx('Estímulo sintético: observe a grade.'),shownStimulus.ref],sources:sources(),assets:[shownStimulus.asset]};
 assert.equal((await call('/stimulus/create',command(sid,0,{stimulus:s}))).action,'draft');
 const canonical=prepareStimulus(s,sid,1,{allowMedia:true}).canonical,stDigest=await digest(canonical);
 const stAsset=await attested('stimulus',canonical,shownStimulus);
 const approval=randomUUID();
 await db.prepare('INSERT INTO qst_approvals VALUES(?,?,?,?,?,?,?,?)').bind(approval,...keys,sid,1,stDigest,'salta-synthetic-stimulus-v1').run();
 assert.equal((await call('/stimulus/publish',command(sid,1,{approvalId:approval}))).action,'publish');
 async function question(entry,body,pictures=[],refs=[]){
   assert.equal((await call('/editor/create',command(entry.id,0,{question:body}))).action,'draft');
   const typed=prepareQuestion(body,entry.id,1,{types:[...LEGACY,...EXTENDED],project:projectV2}).q;
   const registered=await Promise.all(pictures.map(picture=>attested('question',typed,picture)));
   const proof=randomUUID();
   await db.prepare('INSERT INTO qed_witnesses VALUES(?,?,?,?,?,?,?,?)').bind(proof,...keys,entry.id,1,await digest(typed),'salta-synthetic-rights-fixture-v1').run();
   for(const [id,sha] of refs)await db.prepare('INSERT INTO qst_question_members VALUES(?,?,?,?)').bind(proof,id,1,sha).run();
   assert.equal((await call('/editor/review',command(entry.id,1,{witnessId:proof}))).action,'review');
   assert.equal((await call('/editor/publish',command(entry.id,2))).action,'publish');
   return registered;
 }
 const d=q(direct.title);
 d.content.stem.push(visible.ref);d.resolution.push(privateImage.ref);d.assets=[visible.asset,privateImage.asset];
 const [directAsset]=await question(direct,d,[visible,privateImage]);
 const b=q(shared.title);delete b.assets;b.content.stimulus={id:sid,revision:1};
 await question(shared,b,[],[[sid,stDigest]]);
 return {
   loseDirect:()=>objects.delete(directAsset.derivedKey),
   quarantineDirect:()=>db.prepare('INSERT INTO qmd_quarantine VALUES(?)').bind(directAsset.id).run(),
   withdrawStimulus:()=>call('/stimulus/withdraw',command(sid,2)),
   quarantineStimulus:()=>db.prepare('INSERT INTO qmd_quarantine VALUES(?)').bind(stAsset.id).run()
 };
}
