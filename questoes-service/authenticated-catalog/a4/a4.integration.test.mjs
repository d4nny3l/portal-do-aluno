import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {startApp} from '../app/tests/shell-loopback.mjs';
import {scopeA,scopeB} from '../tests/synthetic.mjs';
const mode='technical-liberation-serif-9pt-v1';
async function client(s,actor){
 const Cookie='__Host-salta_session='+await s.token(actor),cap=await s.dispatch('capability',{headers:{Cookie}}),data=await cap.json();
 return {status:cap.status,flag:data.technicalA4,async go(path,params,body){
  const r=await s.dispatch(path+'?'+new URLSearchParams(params),{method:body?'POST':'GET',headers:{Cookie,Origin:s.origin,
   'X-Salta-Continuity':data.continuity,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.match(r.headers.get('cache-control'),/no-store/u);return [r.status,await r.json()];
 }};
}
test('exact authorized A/B/C recipe drives official technical geometry without outputs',async t=>{
 const s=await startApp({enabled:true,composerV2:true,privateAuthoring:true,versionPreview:true,versionRecipes:true,technicalA4:true,populatedA4:true});
 t.after(()=>s.close());
 const base=await s.seedA4Recipe(),unsupported=await s.seedA4Recipe({unsupported:true});
 const teacher=await client(s,'teacher-b');assert.equal(teacher.flag,true);
 const params={...scopeB,id:base.recipeId,letter:'B'};
 const open=await teacher.go('a4/source',params);assert.equal(open[0],200,JSON.stringify(open[1]));
 const source=open[1];assert.equal(source.kind,'technical-only');assert.equal(source.physicalOutputProved,false);assert.equal(source.letter,'B');
 assert.deepEqual(source.items.map(i=>i.slotId),base.ordered.map(i=>i.slotId));
 assert.equal(source.items[0].slotId,base.slots[0].slotId);assert.equal(source.items[0].choices[0].body[0].text,'Dois');
 assert(source.items.some((x,i)=>x.slotId!==base.slots[i].slotId));
 assert.equal(source.items[3].lines,30);
 assert.match(source.header.fragment,/class="card-header"/u);assert.match(source.header.fragment,/>NOME:</u);
 assert.doesNotMatch(source.header.fragment,/fiducial|registration|bubble|student-code|<image/u);
 assert.equal(createHash('sha256').update(source.header.fragment).digest('hex'),source.header.sha256);
 assert.doesNotMatch(JSON.stringify(source),/NÃO EXPOR|official.answers|witness|criteria|correct|RESOLUÇÃO PRIVADA|sources/u);
 const rows=source.items.map(i=>({slotId:i.slotId,heightUm:i.lines?185000:25000})),command={ticket:source.ticket,fontMode:mode,measurements:rows};
 const arranged=await teacher.go('a4/arrange',params,command);assert.equal(arranged[0],200,JSON.stringify(arranged[1]));const plan=arranged[1];
 assert.equal(plan.profile.widthUm,210000);assert.equal(plan.profile.heightUm,297000);
 assert.deepEqual(plan.logicalSlotOrder,source.items.map(x=>x.slotId));assert.equal(plan.pages.length,2);
 assert.deepEqual(plan.pages.map(x=>[x.numberText,!!x.headerRevision,x.columns.length]),[['1',true,2],['2',false,2]]);
 assert.deepEqual(await teacher.go('a4/arrange',{...params,letter:'A'},command),[409,{error:'a4_source_changed'}]);
 assert.deepEqual(await teacher.go('a4/arrange',params,{...command,measurements:[...rows].reverse()}),[409,{error:'a4_source_changed'}]);
 assert.deepEqual(await teacher.go('a4/arrange',params,{...command,measurements:rows.map((m,i)=>i?m:{...m,heightUm:292000})}),[409,{error:'a4_whole_item_no_fit'}]);
 assert.deepEqual(await teacher.go('a4/source',{...params,id:unsupported.recipeId}),[409,{error:'a4_format_unsupported'}]);
 const outsider=await client(s,'teacher-a');assert.equal((await outsider.go('a4/source',{...scopeA,id:base.recipeId,letter:'B'}))[0],404);
 assert.equal((await client(s,'mapped-owner')).status,403);
 assert.equal((await teacher.go('a4/download',params))[0],404);
 const journal=await s.db.prepare('SELECT COUNT(*) AS n FROM qvp_recipes').first();assert.equal(journal.n,2);
 await s.db.prepare("UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id=?")
 .bind(...Object.values(scopeB),base.slots[0].questionId).run();
 assert.deepEqual(await teacher.go('a4/source',params),[409,{error:'a4_recipe_unavailable'}]);
 assert.equal((await teacher.go('a4/arrange',params,command))[0],409);
});
test('technical feature defaults to off without a verified engine binding',async t=>{
 const s=await startApp({enabled:true,privateAuthoring:true,versionPreview:true,versionRecipes:true,technicalA4:true,a4Binding:false});t.after(()=>s.close());
 const teacher=await client(s,'teacher-b');assert.equal(teacher.flag,false);
 assert.equal((await teacher.go('a4/source',{...scopeB,id:'58dac907-525d-41ba-abef-a07b5f454478',letter:'B'}))[0],503);
});
