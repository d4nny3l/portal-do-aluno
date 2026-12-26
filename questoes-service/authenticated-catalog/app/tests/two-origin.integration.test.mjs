import test from 'node:test';
import assert from 'node:assert/strict';
import {capability,search,localReadPolicy} from './two-origin-lab.mjs';

const portal='https://127.0.0.1:5500',service='https://127.0.0.2:8800';
const req=(path,method='GET',headers={})=>new Request(service+path,{method,headers:{Origin:portal,...headers}});
const check=r=>localReadPolicy(r,portal,service,true);
const preflight={'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'x-salta-continuity'};

test('DEC80 | desligado por padrão e restrito ao laboratório de leitura',()=>{
 assert.equal(localReadPolicy(req(capability),portal,service).status,404);
 assert.equal(check(req('/auth/session')).status,404);
 assert.equal(check(req(search,'POST')).status,405);
 assert.equal(check(req(capability,'GET',{Origin:'https://127.0.0.1:5501'})).status,403);
 assert.equal(check(new Request(service+capability)).status,403);
 assert.equal(check(req(capability,'GET',{Origin:'null'})).status,403);
 assert.equal(localReadPolicy(req(search),portal,'https://other.invalid',true).status,404);
});

test('DEC80 | autorização de transporte não concede acesso ao catálogo',async()=>{
 const pre=check(req(search,'OPTIONS',preflight));
 assert.equal(pre.status,204);
 assert.equal(pre.headers.get('Access-Control-Allow-Methods'),'GET');
 assert.equal(pre.headers.get('Access-Control-Allow-Headers'),'X-Salta-Continuity');
 for(const path of [capability,search]){
  const res=check(req(path));
  assert.equal(res.status,401);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),portal);
  assert.equal(res.headers.get('Access-Control-Allow-Credentials'),'true');
  assert.equal(res.headers.get('Cache-Control'),'no-store');
  assert.equal(res.headers.has('Set-Cookie'),false);
  assert.deepEqual(await res.json(),{error:'session_required'});
 }
});

test('DEC80 | recusar métodos e cabeçalhos fora do contrato sem liberar CORS',()=>{
 for(const change of [{'Access-Control-Request-Method':'POST'},
  {'Access-Control-Request-Headers':'X-Salta-Continuity, Authorization'},{Origin:'https://other.invalid'}]){
  const res=check(req(search,'OPTIONS',{...preflight,...change}));
  assert.equal(res.status,403);
  assert.equal(res.headers.has('Access-Control-Allow-Origin'),false);
 }
});
