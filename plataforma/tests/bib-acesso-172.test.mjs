import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateAssessmentClient,transientLibraryRead} from '../../corretor/v2/assessments/private-client.mjs';
const scope={institutionId:'school',classId:'class-A',periodId:'2026'},url='https://synthetic.invalid/assessments/v1';
const page=()=>Response.json({assessments:[],nextCursor:null});
test('BIB-172 GET retry at most once, excludes security 503, no retry on PUT',async()=>{
 let count=0,kind='network';
 const c=createPrivateAssessmentClient({enabled:true,baseUrl:url,retryDelayMs:1,maxRetryWaitMs:10,fetchFn:async(_,req)=>{
  count++;if(kind==='network'&&count===1)throw Error('network');
  if(kind==='custody')return Response.json({code:'custody_pending'},{status:503});
  if(kind==='record')return Response.json({code:'record_unavailable'},{status:503});
  if(kind==='put')throw Error('lost write');return page();
 }});
 await c.list(null,scope);assert.equal(count,2);
 for(const k of ['custody','record']){kind=k;count=0;await assert.rejects(()=>c.list(null,scope),e=>e.status===503&&!transientLibraryRead(e));assert.equal(count,1);}
 kind='put';count=0;await assert.rejects(()=>c.request('PUT','/assessments/one',{}));assert.equal(count,1);
});
test('BIB-172 timeout bounded even when transport ignores abort and cancellation prevents retry',async()=>{
 let calls=0;
 const c=createPrivateAssessmentClient({enabled:true,baseUrl:url,readTimeoutMs:10,retryDelayMs:1,maxRetryWaitMs:10,fetchFn:()=>{calls++;return new Promise(()=>{});}});
 await assert.rejects(()=>c.list(null,scope),e=>e.code==='timeout');assert.equal(calls,2);
 calls=0;const a=new AbortController();const pending=c.list(null,scope,{signal:a.signal});a.abort();await assert.rejects(()=>pending,e=>e.code==='aborted');assert.equal(calls,1);
});
test('BIB-172 Retry-After date/seconds and non-JSON denial remain fail closed',async()=>{
 let count=0,now=0;const c=createPrivateAssessmentClient({enabled:true,baseUrl:url,now:()=>now,fetchFn:async()=>{count++;return count===1?Response.json({code:'rate_limited'},{status:429,headers:{'Retry-After':'60'}}):new Response('denied',{status:403});}});
 await assert.rejects(()=>c.list(null,scope),e=>e.status===429&&e.retryAfterMs===60000);
 await assert.rejects(()=>c.list(null,scope),e=>e.status===429);assert.equal(count,1);
 now=60000;await assert.rejects(()=>c.list(null,scope),e=>e.status===403);assert.equal(count,2);
});
test('BIB-172 catalog rejects forbidden definition and mismatched fields',async()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const c=createPrivateAssessmentClient({enabled:true,baseUrl:url,fetchFn:async()=>Response.json({assessments:[{id,revision:1,title:'synthetic',...scope,definition:{answers:[]}}],nextCursor:null})});
 await assert.rejects(()=>c.list(null,scope),/Projeção/);
});
