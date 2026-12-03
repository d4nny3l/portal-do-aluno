import test from 'node:test';
import assert from 'node:assert/strict';
import {A4_LAYOUT_PROFILE as p} from '../../plataforma/salta-questoes/core/a4-layout.mjs';
import {startA4Loopback} from './fixtures/q4-a4-loopback.mjs';

test('loopback uses exact synthetic fixture, approved header and native A1; projected text omits private correction',async t=>{
 const f=await startA4Loopback({forceMissingVerdana:true});t.after(()=>f.close());
 const html=await fetch(f.url);
 assert.equal(html.status,200);assert.equal(html.headers.get('cache-control'),'no-store');assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(await html.text(),/Prévia técnica A4/);
 const res=await fetch(f.origin+'/__q4/fixture'),data=await res.json();
 assert.equal(data.forceMissingVerdana,true);assert.deepEqual(data.profile,p);
 assert.match(data.header.fragment,/card-header.*NOME:/u);assert.doesNotMatch(data.header.fragment,/omr-fiducial|omr-answer-bubble|omr-card-border/);
 assert.doesNotMatch(JSON.stringify(data),/RUBRICA_PRIVADA|RESOLUCAO_PRIVADA|correct|accepted|schoolName/i);
 assert.equal(data.items.flatMap(x=>x.stimuli).length,1);
 const submit=(payload,over={})=>fetch(f.origin+'/__q4/arrange',{method:'POST',headers:{origin:f.origin,'content-type':'application/json','x-fixture-proof':data.proof,...over},body:JSON.stringify(payload)});
 // Intentionally synthetic HTTP transport units only; real browser heights tested separately.
 const payload={fontMode:'synthetic',headerFragmentSha256:data.header.fragmentSha256,rows:data.items.map(x=>({slotId:x.slotId,heightUm:40000,stimuli:x.stimuli.map(s=>s.ref)}))};
 const pass=await submit(payload);assert.equal(pass.status,200);
 const a=await pass.json();assert.equal(a.status,'synthetic_geometry_only');assert.deepEqual(a.logicalSlotOrder,data.items.map(x=>x.slotId));
 assert.equal(a.pages[0].headerFragmentSha256,data.header.fragmentSha256);
 assert.equal((await submit({...payload,fontMode:'local-verdana'})).status,400);
 assert.equal((await submit({...payload,headerFragmentSha256:'0'.repeat(64)})).status,400);
 assert.equal((await submit({...payload,rows:payload.rows.slice().reverse()})).status,400);
 assert.equal((await submit(payload,{origin:'https://outside.invalid'})).status,403);
 assert.equal((await submit(payload,{'x-fixture-proof':'no'})).status,403);
 assert.equal((await fetch(f.origin+'/__q4/fixture',{headers:{'sec-fetch-site':'cross-site'}})).status,403);
 assert.equal((await fetch(f.origin+'/__q4/fixture?other=true')).status,404);
 assert.equal((await fetch(f.origin+'/__q4/download')).status,404);
});
