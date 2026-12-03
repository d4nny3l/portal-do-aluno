import test from 'node:test';
import assert from 'node:assert/strict';
import {createSnapshot} from '../salta-questoes/core/assembly.mjs';
import {simulateVersions,VersionPlanError} from '../salta-questoes/core/version-plan.mjs';

const line=value=>[{kind:'text',value}];
const rights={status:'verified',license:'Licença sintética',evidence:'https://example.invalid/prova',attribution:'Fixture',reproduction:true,adaptation:false};
const sources=[{id:'fonte',institution:null,exam:'Amostra sintética',year:null,booklet:null,originalItem:null,page:null,url:null,author:'Fixture',adapted:false,rights}];
const classifications=[{stage:'ef',schoolYear:'ano-08',mode:null,unit:null,topic:'algebra',subtopic:null,curriculum:[],tags:[]}];
function opts(n=4,locked=-1){return Array.from({length:n},(_,i)=>({id:'opt-'+(i+1),body:line('Alternativa sintética '+i),...(i===locked?{fixed:true}:{})}));}
const resp=(n=4,locked=-1)=>({kind:'multiple_choice',options:opts(n,locked),correct:['opt-2']});
function question(id,response=resp(),content={}){
 const q={schema:'salta.questao.v1',id,revision:1,scope:'official',assessmentId:null,state:'published',discipline:'matematica',
  difficulty:'media',title:'Questão '+id,content:{stem:line('Questão de teste.'),response,...content},resolution:line('Solução reservada.'),
  sources,assets:[],classifications,issues:[]};
 if(content.children)delete q.content.response;
 return structuredClone(q);
}
const stimulus=id=>({schema:'salta.estimulo.v1',id,revision:1,body:line('Estímulo '+id),sources,assets:[]});
const ref=id=>({id,revision:1});
function snapshot(questions,stimuli=[]){
 return createSnapshot({actor:{id:'prof',role:'teacher'},resource:{assessmentId:'draft-fixture',ownerId:'prof'},
  assessmentId:'draft-fixture',revision:7,headerRevision:'synthetic-no-print-v1',scoring:{mode:'individual'},stimuli,
  items:questions.map((q,i)=>({slotId:'slot-'+q.id,question:q,pointsMilli:1000+i*250})),
  publications:questions.map(q=>({id:q.id,revision:q.revision,state:'active'}))
 });
}
const plan=(s,extra={})=>simulateVersions({snapshot:s,seed:'ensaio-salta',modes:{A:'original',B:'both',C:'alternatives'},...extra});
const ids=v=>v.items.map(x=>x.id);
const sorted=v=>v.items.map(x=>[x.id,x.revision,x.pointsMilli]).sort();
const err=code=>e=>e instanceof VersionPlanError&&e.code===code;
test('same commitments and deterministic layouts with fixed positions, groups and locked choice ordinals',()=>{
 const first=question('one',resp(4,0),{stimulus:ref('source-a')}), second=question('two',null,{stimulus:ref('source-a'),
  children:[{id:'child-two',stem:line('Subitem.'),response:resp(4,1),stimulus:ref('source-b')}]});
 const third=question('three',undefined,{stimulus:ref('source-b')});
 const short=question('short',{kind:'short_text',accepted:['valor reservado']});
 const disc=question('written',{kind:'discursive',expected:line('Resposta esperada reservada.'),criteria:['Rubrica privada'],space:{kind:'lines',amount:5}});
 const s=snapshot([first,second,third,question('four'),question('five'),short,disc],[stimulus('source-a'),stimulus('source-b')]);
 const input={fixedSlots:[{slotId:'slot-two',position:2}],optionLocks:[{slotId:'slot-one',childId:null,optionId:'opt-3',position:3}]};
 const p=plan(s,input);assert.deepEqual(p,plan(s,{optionLocks:input.optionLocks,fixedSlots:input.fixedSlots}));
 assert.equal(p.draftRevision,7);assert.equal(p.totalPointsMilli,s.totalPointsMilli);assert.equal('correction' in p,false);
 assert.deepEqual(p.versions.map(v=>v.letter),['A','B','C']);assert.equal('selectedVersion' in p,false);
 for(const v of p.versions){
  assert.deepEqual(sorted(v),sorted(p.versions[0]));
  assert.deepEqual(ids(v).slice(0,3),['one','two','three']);
  assert.equal(ids(v).at(-1),'written');
  assert.equal(v.items.find(x=>x.id==='short').requiresManual,true);
  assert.equal(v.items.find(x=>x.id==='short').discursive,false);
  assert.equal(v.items[0].responses[0].options[0].id,'opt-1');
  assert.equal(v.items[0].responses[0].options[2].id,'opt-3');
  assert.equal(v.items[1].responses[0].options[1].id,'opt-2');
 }
 assert.notDeepEqual(p.versions[2].items.map(r=>r.responses),p.versions[0].items.map(r=>r.responses));
 assert.equal(JSON.stringify(p).includes('Rubrica privada'),false);
});
test('correction is typed, keyed to final marker/order without granting any physical OMR support',()=>{
 const binary=question('binary',{kind:'true_false',answer:true});
 const multi=question('multi',{kind:'multiple_answers',options:opts(4),correct:['opt-1','opt-4']});
 const order=question('order',{kind:'ordering',options:opts(3),correct:['opt-3','opt-1','opt-2']});
 const numeric=question('numeric',{kind:'numeric',value:'2.5',tolerance:'0.1',unit:'m'});
 const disc=question('disc',{kind:'text_production',expected:null,criteria:['Critério sintético'],space:{kind:'box',amount:1}});
 const s=snapshot([binary,multi,order,numeric,disc]);
 const p=plan(s,{includeKeys:true});
 for(let i=0;i<3;i++){
   const v=p.versions[i],k=p.correction[i];
   assert.equal(k.letter,v.letter);
   const {items}=k;
   const row=id=>items.find(r=>r.slotId==='slot-'+id).responses[0];
   assert.equal(row('binary').answer,true);
   assert.deepEqual(row('multi').selected.map(x=>x.id).sort(),['opt-1','opt-4']);
   for(const ans of row('multi').selected)assert.equal(ans.marker,v.items.find(x=>x.id==='multi').responses[0].options.find(x=>x.id===ans.id).marker);
   assert.equal(row('multi').requiresManual,true);
   assert.deepEqual(row('order').sequence.map(x=>x.marker),['c)','a)','b)']);
   assert.deepEqual([row('numeric').value,row('numeric').tolerance,row('numeric').unit],['2.5','0.1','m']);
   assert.deepEqual(row('disc').criteria,['Critério sintético']);
 }
 assert.equal(p.q4.sharedPhysicalManifestProved,false);
});
test('conservative logical layout explicitly fails permutations that move a 4-choice above a 5-choice row',()=>{
 const s=snapshot([question('four',resp(4)),question('five',resp(5))]);
 const p=plan(s,{modes:{A:'original',B:'questions',C:'original'}});
 assert.deepEqual(ids(p.versions[1]),['five','four']);
 assert.equal(p.q4.status,'incompatible_logical_layout');assert.equal(p.q4.sharedPhysicalManifestProved,false);
 assert.ok(p.warnings.some(x=>x.letter==='C'&&x.code==='same_layout'));
 const same=plan(snapshot([question('only')]),{modes:{A:'original',B:'questions',C:'questions'}});
 assert.equal(same.q4.status,'exact_manifest_unverified');
 assert.equal(same.warnings.filter(x=>x.code==='variation_not_found').length,2);
 assert.deepEqual(same.versions.map(ids),[['only'],['only'],['only']]);
});
test('noncontiguous, mixed or incorrect locks are rejected rather than silently moving content',()=>{
 const x=question('one',undefined,{stimulus:ref('shared')}),y=question('two',undefined,{stimulus:ref('shared')}),z=question('three');
 assert.throws(()=>plan(snapshot([x,z,y],[stimulus('shared')])),err('version_stimulus_not_contiguous'));
 const s=snapshot([x,y,z],[stimulus('shared')]);
 assert.throws(()=>plan(s,{fixedSlots:[{slotId:'slot-one',position:2}]}),err('version_slot_lock_conflict'));
 assert.throws(()=>plan(s,{optionLocks:[{slotId:'slot-one',childId:null,optionId:'ghost',position:1}]}),err('version_option_lock_conflict'));
 const bad=structuredClone(s);bad.items[0].question.content={stem:line('Grupo'),children:[
   {id:'obj',stem:line('Parte 1'),response:resp()},
   {id:'disc',stem:line('Parte 2'),response:{kind:'discursive',expected:null,criteria:['Rubrica'],space:{kind:'open',amount:null}}}
 ]};
 assert.throws(()=>plan(bad),err('version_mixed_group'));
 assert.throws(()=>plan(s,{seed:''}),err('version_input_invalid'));
});

test('remaining response formats keep typed correction and never receive invented positional choices',()=>{
 const rows=[
   question('right-wrong',{kind:'right_wrong',answer:false}),
   question('one-choice',resp()),
   question('blank',{kind:'blanks',fields:[{id:'f1',label:'Campo',accepted:['quatro']}]}),
   question('matching',{kind:'matching',left:opts(2),right:[{id:'a',body:line('A')},{id:'b',body:line('B')}],pairs:[['opt-1','b'],['opt-2','a']]}),
   question('short',{kind:'short_text',accepted:['4','quatro']})
 ];
 const p=plan(snapshot(rows),{includeKeys:true});
 p.correction.forEach((k,i)=>{
   const select=id=>k.items.find(x=>x.slotId==='slot-'+id).responses[0];
   assert.equal(select('right-wrong').answer,false);
   assert.deepEqual(select('blank').fields,[{id:'f1',accepted:['quatro']}]);
   assert.deepEqual(select('matching').pairs,[['opt-1','b'],['opt-2','a']]);
   assert.deepEqual(select('short').accepted,['4','quatro']);
   const v=p.versions[i].items.find(x=>x.id==='one-choice').responses[0];
   assert.deepEqual(select('one-choice').selected,[v.options.find(o=>o.id==='opt-2')]);
 });
});
