import assert from 'node:assert/strict';
import gateway from './gateway.mjs';
import {portal,api} from './origins.mjs';
import {readFileSync} from 'node:fs';
const cap='/salta-questoes/api/capability';
const ask=(path,headers={},method='GET')=>gateway.fetch(new Request(api+path,{method,headers:{Origin:portal,...headers}}),{});
for(const path of [cap,'/auth/session']){
 assert.equal((await ask(path)).status,503);
 assert.equal((await ask(path,{Origin:portal+'.invalid'})).status,403);
}
for(const path of ['/diario/','/auth/new','/questoes/v2/editor','/__fixture/session/'])assert.equal((await ask(path)).status,404);
const preflight=h=>ask(cap,{'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':h},'OPTIONS');
assert.equal((await preflight('Authorization')).status,403);
const good=await preflight('X-Salta-Continuity');
assert.equal(good.status,204);
assert.equal(good.headers.get('Access-Control-Allow-Origin'),portal);
assert.equal(good.headers.get('Access-Control-Allow-Credentials'),'true');
const html=readFileSync(new URL('./generated/public/portal-do-aluno/plataforma/professor.html',import.meta.url),'utf8');
assert(html.includes(api+'/auth')&&!html.includes('salta-stats.dannyel-moises'));
assert.equal(html.split('id="loginForm"').length,2);
console.log('HML only: origin, preflight, disabled gateway, route exclusions and single login verified');
