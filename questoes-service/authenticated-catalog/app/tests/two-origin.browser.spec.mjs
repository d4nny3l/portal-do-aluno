import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openLab,capability,search} from './two-origin-lab.mjs';
const browsers=createRequire(import.meta.url)('playwright');

for(const engine of (process.env.SALTA_BROWSERS??'chromium,firefox,webkit').split(',')){
 test(engine+' DEC80 | duas origens HTTPS, preflight e recusa sem sessão',async t=>{
  const lab=await openLab();t.after(()=>lab.close());
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const page=await browser.newPage({ignoreHTTPSErrors:true,serviceWorkers:'block'});
  await page.goto(lab.portal);
  const results=await page.evaluate(async({service,capability,search})=>{
   const results=[];
   for(const path of [capability,search]){
    const response=await fetch(service+path,{credentials:'include',redirect:'error',
     headers:path===search?{'X-Salta-Continuity':'synthetic-only'}:{}});
    results.push([response.type,response.status,await response.json()]);
   }
   return results;
  },{service:lab.service,capability,search});
  assert.deepEqual(results,[capability,search].map(()=>['cors',401,{error:'session_required'}]));
  assert.deepEqual(lab.events,[['GET',capability,401],['OPTIONS',search,204],['GET',search,401]]);
 });
}
