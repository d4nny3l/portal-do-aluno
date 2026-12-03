import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prepareQuestion,digest} from '../../editor/contract.mjs';
import {projectV2,LEGACY,EXTENDED} from '../projection.mjs';
import {prepareStimulus} from '../stimulus-contract.mjs';
import {scopeB} from '../../tests/synthetic.mjs';

const tx=value=>[{kind:'text',value}];
const math=value=>({kind:'math',syntax:'plain',value});
const origin='https://questoes-editorial-fixture.invalid/staging/';
const ref=(prefix,n)=>prefix+n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const cmd=(id,expectedVersion,extra={})=>({id,expectedVersion,requestId:randomUUID(),...extra});
const fixtureSource=()=>[{id:'referencia-sintetica',institution:'Fonte sintética do ensaio',exam:null,year:null,booklet:null,originalItem:null,
 page:null,url:origin+'origem',author:'Autoria sintética do ensaio',adapted:false,rights:{status:'verified',license:'Testemunho privado sintético',evidence:origin+'evidencia',
 attribution:'Autoria da fixture',reproduction:true,adaptation:false}}];
function fixture(title,response){
 return {title,difficulty:'facil',content:{stem:[...tx('Enunciado sintético de matemática.'),math('x + 2 ≤ 7')],response},
  resolution:tx('RESOLUÇÃO PRIVADA NÃO RENDERIZÁVEL'),sources:fixtureSource(),
  classifications:[{stage:'ef',schoolYear:null,mode:null,unit:null,topic:'equacoes',subtopic:null,curriculum:[{
   system:'bncc',code:'EF08MA07',matrix:'BNCC',revision:'fixture',evidence:origin+'classificacao',status:'verified'}],tags:[]}],issues:[]};
}
const options=words=>words.map(([id,value])=>({id,body:tx(value)}));
const mc={kind:'multiple_choice',options:options([['op-a','Dois'],['op-b','Quatro'],['op-c','Seis'],['op-d','Oito']]),correct:['op-a']};
const discursive={kind:'discursive',expected:null,criteria:['CRITÉRIO PRIVADO'],space:{kind:'lines',amount:5}};
const matching={kind:'matching',left:options([['esq-a','Expressão alfa'],['esq-b','Expressão beta']]),
 right:options([['dir-b','Termo em segundo lugar'],['dir-a','Termo em primeiro lugar']]),pairs:[['esq-a','dir-a'],['esq-b','dir-b']]};
const ordering={kind:'ordering',options:options([['ord-c','Centena'],['ord-u','Unidade'],['ord-d','Dezena']]),correct:['ord-u','ord-d','ord-c']};
const kinds=[
 ['Múltipla escolha',mc],['Discursiva',discursive],['Certo ou errado',{kind:'right_wrong',answer:false}],
 ['Verdadeiro ou falso',{kind:'true_false',answer:true}],['Resposta curta',{kind:'short_text',accepted:['RESPOSTA PRIVADA CURTA']}],
 ['Numérica',{kind:'numeric',value:'98125.33',tolerance:'0.19',unit:'cm'}],
 ['Produção de texto',{kind:'text_production',expected:tx('TEXTO PRIVADO'),criteria:[],space:{kind:'lines',amount:7}}],
 ['Múltiplas respostas',{kind:'multiple_answers',options:mc.options,correct:['op-c','op-a']}],
 ['Ordenação',ordering],['Lacunas',{kind:'blanks',fields:[{id:'lac-1',label:'Primeira lacuna',accepted:['LACUNA PRIVADA']}]}],['Associação',matching]
];
export const cases=Object.freeze(kinds.map(([label,response],i)=>({label,kind:response.kind,id:ref('qe-',i+1),title:'Questão sintética de '+label})));
export const extras=Object.freeze([
 {label:'Interpretação de texto',id:ref('qe-',12),title:'Questão sintética de Interpretação de texto'},
 {label:'Subitens',id:ref('qe-',13),title:'Questão sintética de Subitens'},
 {label:'Estímulo compartilhado',id:ref('qe-',14),title:'Questão sintética de Estímulo compartilhado'}
]);
const qa=ref('qs-',1),qb=ref('qs-',2);
const sA={body:[...tx('Estímulo principal: use a relação matemática dada.'),math('3x ≤ 27')],sources:fixtureSource()};
const sB={body:[...tx('Estímulo do subitem: compare estas expressões independentes.'),math('a + b = 12')],sources:fixtureSource()};
export async function publishFixtures({db,actor,request}){
 async function call(path,body){
   const r=await request(path,actor,scopeB,body);
   const result=await r.json();assert.equal(r.status,200,JSON.stringify(result));return result.receipt;
 }
 async function standalone(id,q){
   const prepared=prepareStimulus(q,id,1).canonical,hash=await digest(prepared),approval=randomUUID();
   assert.equal((await call('/stimulus/create',cmd(id,0,{stimulus:q}))).action,'draft');
   await db.prepare('INSERT INTO qst_approvals VALUES(?,?,?,?,?,?,?,?)')
    .bind(approval,...Object.values(scopeB),id,1,hash,'salta-synthetic-stimulus-v1').run();
   assert.equal((await call('/stimulus/publish',cmd(id,1,{approvalId:approval}))).action,'publish');return hash;
 }
 const [digestA,digestB]=await Promise.all([standalone(qa,sA),standalone(qb,sB)]);
 async function question(entry,q,refs=[]){
   const q0=prepareQuestion(q,entry.id,1,{types:[...LEGACY,...EXTENDED],project:projectV2}).q;
   assert.equal((await call('/editor/create',cmd(entry.id,0,{question:q}))).action,'draft');
   const witness=randomUUID();
   await db.prepare('INSERT INTO qed_witnesses VALUES(?,?,?,?,?,?,?,?)')
    .bind(witness,...Object.values(scopeB),entry.id,1,await digest(q0),'salta-synthetic-rights-fixture-v1').run();
   for(const [id,sha] of refs)await db.prepare('INSERT INTO qst_question_members VALUES(?,?,?,?)').bind(witness,id,1,sha).run();
   assert.equal((await call('/editor/review',cmd(entry.id,1,{witnessId:witness}))).action,'review');
   assert.equal((await call('/editor/publish',cmd(entry.id,2))).action,'publish');
 }
 for(const [i,entry] of cases.entries())await question(entry,fixture(entry.title,kinds[i][1]));
 const reading=fixture(extras[0].title,mc);
 reading.content.interpretation=[...tx('Texto-base sintético de interpretação.'),math('x ≤ 4')];
 await question(extras[0],reading);
 const grouped=fixture(extras[1].title,mc);
 grouped.content={stem:tx('Enunciado para subitens ordenados.'),children:[
  {id:'sub-b',stem:tx('Primeiro subitem apresentado.'),response:ordering},
  {id:'sub-a',stem:tx('Segundo subitem apresentado.'),response:discursive}
 ]};
 await question(extras[1],grouped);
 const combined=fixture(extras[2].title,mc);
 combined.content={stem:[...tx('Compare as relações e leia os subitens.'),math('x ≤ 9')],
  interpretation:tx('Interpretação na raiz da questão.'),stimulus:{id:qa,revision:1},children:[
   {id:'grupo-b',stem:tx('Primeiro subitem: associe as expressões.'),interpretation:tx('Interpretação no primeiro subitem.'),
    stimulus:{id:qb,revision:1},response:matching},
   {id:'grupo-a',stem:tx('Segundo subitem: leia o espaço de resposta.'),response:{kind:'text_production',expected:null,
    criteria:['CRITÉRIO PRIVADO DO GRUPO'],space:{kind:'box',amount:6}}}
 ]};
 await question(extras[2],combined,[[qa,digestA],[qb,digestB]]);
 return async()=>assert.equal((await call('/stimulus/withdraw',cmd(qb,2))).action,'withdraw');
}
