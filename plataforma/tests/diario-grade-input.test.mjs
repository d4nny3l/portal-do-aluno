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
