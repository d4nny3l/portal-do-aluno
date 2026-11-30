import test from 'node:test';
import assert from 'node:assert/strict';
import {validPrecision,configuration,decimalText,manual,external,legacy,edit,commit,contextKey,receiptOk} from '../diario-grade-input.mjs';
test('D03 manual precision explicitly controls decimal units, not maximum',()=>{
 for(const [p,raw,text,score] of [[0,'10','10',10],[1,'10','1,0',1],[1,'100','10,0',10],[2,'245','2,45',2.45],[2,'1000','10,00',10],[2,'1','0,01',.01],[1,'1','0,1',.1]]){
  const r=manual(raw,p,10);assert.equal(r.ok,true);assert.equal(r.text,text);assert.equal(r.score,score);
 }
 for(const p of [undefined,null,'1',-1,3,1.1]){assert.equal(validPrecision(p),false);assert.equal(manual('10',p,10).ok,false);}
 for(const [p,raw] of [[0,'11'],[1,'101'],[1,'1000'],[2,'1001'],[2,'10000']])assert.equal(manual(raw,p,10).ok,false);
});
test('D03 exact fractional and >10 maximum, no rounding or clamp',()=>{
 for(const [p,max,good,bad] of [[0,2.5,'2','3'],[1,2.55,'25','26'],[2,2.55,'255','256'],[2,2.549,'254','255'],[0,20,'20','21'],[2,100,'10000','10001']]){
  assert.equal(manual(good,p,max).ok,true);assert.equal(manual(bad,p,max).ok,false);
 }
 assert.equal(configuration(2,0.001).limit,0n);assert.equal(configuration(2,Infinity),null);
 assert.equal(decimalText(1e-7),'0.0000001');assert.equal(decimalText(2.3456789),'2.3456789');
});
test('D03 conventional paste and independent commit do not reinterpret values',()=>{
 assert.equal(external('10',2,10).text,'10,00');assert.equal(external('2,45',2,10).score,2.45);assert.equal(external('2.45',2,10).score,2.45);
 for(const raw of ['11','12,2222','2,345','10,01','-1','1e1','2,,4','2.',' 2','2 4','abc'])assert.equal(external(raw,2,10).ok,false);
 assert.equal(commit('11',null,2,10).ok,false);assert.equal(commit('1,0',1,1,10).changed,false);
 assert.equal(commit('0,00',null,2,10).score,0);assert.equal(commit('',0,2,10).score,null);assert.equal(commit('',null,2,10).changed,false);
});
test('D03 legacy exact values retained when precision missing or incompatible',()=>{
 for(const p of [undefined,0,1,2]){const l=legacy(2.345678,p,10);assert.equal(l.text,'2,345678');assert.equal(l.score,2.345678);assert.equal(l.legacy,true);}
 assert.equal(legacy(0,2,10).text,'0,00');assert.equal(legacy(null,2,10).text,'');assert.equal(legacy(2.5,2,10).text,'2,50');
 assert.equal(legacy(2.5,0,10).text,'2,5');
});
test('D03 insertion, selection, deletion and silent rejection preserve value and cursor',()=>{
 let x=edit('',0,0,'insert','2',2,10);assert.equal(x.text,'0,02');
 x=edit(x.text,x.end,x.end,'insert','4',2,10);assert.equal(x.text,'0,24');
 x=edit(x.text,x.end,x.end,'insert','5',2,10);assert.equal(x.text,'2,45');
 const rejected=edit(x.text,4,4,'insert','9',2,10);assert.deepEqual(rejected,{ok:false,text:'2,45',start:4,end:4});
 assert.equal(edit('2,45',0,4,'insert','1',2,10).text,'0,01');
 assert.equal(edit('2,45',4,4,'backspace',null,2,10).text,'0,24');
 assert.equal(edit('2,45',0,4,'delete',null,2,10).text,'');
 assert.equal(edit('2,345',0,1,'insert','1',2,10).ok,false);assert.equal(edit('2,345',0,5,'insert','1',2,10).text,'0,01');
 assert.deepEqual(edit('2,45',1,3,'paste','11',2,10),{ok:false,text:'2,45',start:1,end:3});
 assert.equal(edit('2,45',0,4,'paste','3',2,10).text,'3,00');
 assert.equal(edit('2,45',0,4,'external','2,345',2,10).ok,false);
});
test('D03 context and receipt must be exact',()=>{
 assert.notEqual(contextKey(1,1,10),contextKey(2,1,10));assert.notEqual(contextKey(1,1,10),contextKey(1,2,10));
 for(const r of [null,{}, {ok:true},{ok:true,saved:0},{ok:true,saved:'1'},{ok:false,saved:1},{ok:true,saved:2}])assert.equal(receiptOk(r),false);
 assert.equal(receiptOk({ok:true,saved:1}),true);
});


import {readFileSync} from 'node:fs';

function d03Harness(html,math){
 const block=html.match(/\/\/ D03-BEGIN[\s\S]*?\/\/ D03-END/)[0].replace(/const gradeInputReady=import\([^\n]+\);/,'const gradeInputReady=Promise.resolve(math);');
 const load=html.match(/^async function loadGradebook\(\)[\s\S]*?(?=^function formatActivityDate\()/m)[0];
 const factory=new Function('math','h',[
  'const {$,state,document,api,status,fillPeriodSelect}=h;const esc=String;',
  'function renderGradebook(){h.render(gradeContext,gradeNoteInput);}',
  block,load,
  'gradeMath=math;gradeContext={classId:1,period:1,data:state.gradeData,generation:0,mode:"notas"};bindGradeInputs();renderGradebook();',
  'return {loadGradebook,openGradeEdit,gradeOperation,finishGradeEdit,context:()=>gradeContext,pending:()=>gradePending.size};'
 ].join('\n'));
 const snapshot=(a=2.55,b=5)=>({itens:[{id:10,kind:'avaliacao',title:'Teste',max_score:10}],alunos:[{id:1,name:'A'},{id:2,name:'B'}],registros:[...(a===null?[]:[{student_id:1,item_id:10,score:a}]),...(b===null?[]:[{student_id:2,item_id:10,score:b}])]});
 const initial=snapshot(),state={entryMode:'notas',gradeData:initial},requests=[],messages=[],handlers=new Map();
 const cl=()=>({contains:()=>true,remove(){},add(){},toggle(){}});
 const selector={value:'2',dataset:{gradePrecision:'10'},closest:s=>s.includes('data-grade-precision')?selector:null,matches:()=>false};
 const elements={entryClass:{value:'1'},entryPeriod:{value:'1'},'section-lancamentos':{classList:cl()},frequencyPanel:{},entryList:{},entryDetail:{hidden:false},gradeSaveState:{textContent:''}};
 let cells=[],document={activeElement:null};
 const host={addEventListener:(type,fn)=>{if(!handlers.has(type))handlers.set(type,[]);handlers.get(type).push(fn);},querySelectorAll:()=>cells,querySelector:s=>s.includes('data-grade-config-state')?null:cells.find(x=>s.includes('data-student="'+x.dataset.student+'"')),contains:x=>cells.includes(x)};
 elements.gradeEditor=host;
 const h={$:id=>elements[id],state,document,status:(m,error)=>messages.push({m,error}),fillPeriodSelect(){},api:(path,options={})=>new Promise((resolve,reject)=>requests.push({path,method:options.method||'GET',body:options.body,resolve,reject})),render:(c,note)=>{for(const x of cells)x.isConnected=false;cells=c.data.alunos.map(student=>{const record=c.data.registros.find(r=>r.student_id===student.id),markup=note(c.data.itens[0],student,record),label={textContent:'',classList:cl()},x={dataset:{item:'10',student:String(student.id)},value:markup.match(/ value="([^"]*)"/)[1],disabled:markup.includes('disabled '),readOnly:markup.includes('readonly '),isConnected:true,selectionStart:0,selectionEnd:0,parentElement:{querySelector:()=>label},select(){this.selectionStart=0;this.selectionEnd=this.value.length;},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;},closest(s){return s.includes('input')?this:null;},matches(s){return s.includes('input');}};return x;});}};
 const controller=factory(math,h);
 const dispatch=(type,event)=>{for(const fn of handlers.get(type)||[])fn(event);};
 dispatch('change',{target:selector});
 const cell=(i=0)=>cells[i];
 const edit=(i,value)=>{const x=cell(i);document.activeElement=x;const e=controller.openGradeEdit(x);if(!e)throw Error('Cell not editable');controller.gradeOperation(x,e,'paste',value,[0,x.value.length]);return x;};
 const take=(method)=>{const i=requests.findIndex(r=>r.method===method);if(i<0)throw Error('Missing '+method);return requests.splice(i,1)[0];};
 const put=(i,value)=>controller.finishGradeEdit(edit(i,value));
 return {controller,snapshot,requests,messages,selector,document,dispatch,cell,edit,take,put,elements,state};
}
async function d03Probe(html,math,kind){
 const h=d03Harness(html,math),c=h.controller,receipt={ok:true,saved:1},tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 if(kind==='focus'||kind==='pointer'){
  const x=h.edit(0,'1,25');
  if(kind==='pointer')h.dispatch('pointerdown',{target:h.selector});
  h.document.activeElement=h.selector;h.dispatch('focusout',{target:x,relatedTarget:kind==='focus'?h.selector:null});
  h.selector.value='1';h.dispatch('change',{target:h.selector});
  const writes=h.requests.filter(r=>r.method==='PUT').length;
  if(writes){h.take('PUT').resolve(receipt);await tick();}
  return {writes,value:h.cell().value};
 }
 if(kind==='late'){
  const saving=h.put(0,'1,25'),put=h.take('PUT'),loading=c.loadGradebook(),get=h.take('GET');
  put.resolve(receipt);await saving;get.resolve(h.snapshot());await loading;
  const value=h.cell().value;
  const later=c.loadGradebook();h.take('GET').resolve(h.snapshot(3.25));await later;
  return {value,later:h.cell().value,pending:c.pending()};
 }
 if(kind==='reconcile'){
  const saving=h.put(0,'1,25'),put=h.take('PUT'),loading=c.loadGradebook();h.take('GET').resolve(h.snapshot());await loading;
  put.resolve(receipt);await tick();const recon=h.take('GET');recon.reject(Error('503 sintético'));await saving;
  return {value:h.cell().value,disabled:h.cell().disabled,pending:c.pending(),error:h.messages.some(x=>x.error&&x.m.includes('503'))};
 }
 if(kind==='multiple'){
  const a=h.put(0,'0'),pa=h.take('PUT'),b=h.put(1,''),pb=h.take('PUT'),loading=c.loadGradebook(),get=h.take('GET');
  pb.resolve(receipt);await b;pa.resolve(receipt);await a;get.resolve(h.snapshot());await loading;
  return {values:[h.cell(0).value,h.cell(1).value],pending:c.pending()};
 }
 if(kind==='draft'){
  const a=h.put(0,'1,25'),pa=h.take('PUT'),loading=c.loadGradebook();h.take('GET').resolve(h.snapshot());await loading;
  h.edit(1,'4,25');pa.resolve(receipt);await tick();h.take('GET').resolve(h.snapshot(1.25));await a;
  return {values:[h.cell(0).value,h.cell(1).value],pending:c.pending()};
 }
 if(kind==='newer'){
  const a=h.put(0,'1,25'),pa=h.take('PUT'),loading=c.loadGradebook();h.take('GET').resolve(h.snapshot());await loading;
  pa.resolve(receipt);await tick();const oldRead=h.take('GET');
  const b=h.put(0,'3,25');h.take('PUT').resolve(receipt);await b;
  oldRead.resolve(h.snapshot(1.25));await a;
  return {value:h.cell().value,pending:c.pending()};
 }
 if(kind==='context'){
  const a=h.put(0,'1,25'),pa=h.take('PUT');
  h.elements.entryClass.value='2';const b=c.loadGradebook();h.take('GET').resolve(h.snapshot(7.25));await b;
  const foreign=h.cell().value,readonly=h.cell().readOnly;
  h.elements.entryClass.value='1';const back=c.loadGradebook(),oldRead=h.take('GET');pa.resolve(receipt);await a;oldRead.resolve(h.snapshot());await back;
  return {foreign,readonly,value:h.cell().value,pending:c.pending()};
 }
 if(kind==='failed'||kind==='invalid'){
  const a=h.put(0,'1,25'),pa=h.take('PUT'),loading=c.loadGradebook();h.take('GET').resolve(h.snapshot());await loading;
  h.edit(1,'4,25');if(kind==='failed')pa.reject(Error('503 sintético PUT'));else pa.resolve({ok:true,saved:0});await a;
  return {values:[h.cell(0).value,h.cell(1).value],disabled:h.cell(0).disabled,pending:c.pending(),label:h.cell(0).parentElement.querySelector('.cell-state').textContent,extraGets:h.requests.filter(r=>r.method==='GET').length};
 }
 if(kind==='failed-load'){
  const a=h.put(0,'1,25'),pa=h.take('PUT'),loading=c.loadGradebook(),get=h.take('GET');pa.resolve(receipt);await a;get.reject(Error('503 sintético GET'));try{await loading;}catch{}
  return {value:h.cell().value,disabled:h.cell().disabled,pending:c.pending()};
 }
 throw Error('Unknown probe');
}

const d03Html=readFileSync(new URL('../diario-teste.html',import.meta.url),'utf8'),d03Math={validPrecision,configuration,decimalText,manual,external,legacy,edit,commit,contextKey,receiptOk};
test("D03-FIX-01 exact controller focus",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"focus"),{"writes":0,"value":"2,55"}));
test("D03-FIX-01 exact controller pointer",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"pointer"),{"writes":0,"value":"2,55"}));
test("D03-FIX-01 exact controller late",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"late"),{"value":"1,25","later":"3,25","pending":0}));
test("D03-FIX-01 exact controller reconcile",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"reconcile"),{"value":"1,25","disabled":false,"pending":0,"error":true}));
test("D03-FIX-01 exact controller multiple",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"multiple"),{"values":["0,00",""],"pending":0}));
test("D03-FIX-01 exact controller draft",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"draft"),{"values":["1,25","4,25"],"pending":0}));
test("D03-FIX-01 exact controller newer",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"newer"),{"value":"3,25","pending":0}));
test("D03-FIX-01 exact controller context",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"context"),{"foreign":"7,25","readonly":true,"value":"1,25","pending":0}));
test("D03-FIX-01 exact controller failed",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"failed"),{"values":["2,55","4,25"],"disabled":false,"pending":0,"label":"Falha ao salvar","extraGets":0}));
test("D03-FIX-01 exact controller invalid",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"invalid"),{"values":["2,55","4,25"],"disabled":false,"pending":0,"label":"Falha ao salvar","extraGets":0}));
test("D03-FIX-01 exact controller failed-load",async()=>assert.deepEqual(await d03Probe(d03Html,d03Math,"failed-load"),{"value":"1,25","disabled":false,"pending":0}));
