import assert from 'node:assert/strict';
export const widths = [390, 1440];
export const engines = ['chromium', 'webkit'];
export const screens = [
  {id:'entrada', path:'/plataforma/', selector:'a.salta6-tile'},
  {id:'professor-login', path:'/plataforma/professor.html', selector:'#loginForm'},
  {id:'aluno-acesso', path:'/index.html', selector:'#studentCode'},
  {id:'avisos-bloqueado', path:'/plataforma/mensagens.html', selector:'#lockedPanel'},
  {id:'atelie', path:'/plataforma/atelie-salta.html', selector:'#v2-screen-choice', attached:true}
];
export const expectedKeys=engines.flatMap(e=>widths.flatMap(w=>screens.map(s=>e+'-'+w+'-'+s.id)));
export function compareReferences(reference, captures) {
  assert.ok(reference && ['pending','approved'].includes(reference.status),'Estado de referência inválido');
  assert.deepEqual(Object.keys(captures).sort(), [...expectedKeys].sort(),'Inventário de capturas incompleto ou inesperado');
  for(const hash of Object.values(captures)) assert.match(hash,/^[a-f0-9]{64}$/);
  assert.ok(reference.hashes && typeof reference.hashes==='object'&&!Array.isArray(reference.hashes));
  if(reference.status==='pending'){
    assert.deepEqual(reference.hashes,{},'Referência pendente não pode conter hashes');
    return {status:'PENDING_OWNER_APPROVAL',compared:0,mismatches:[]};
  }
  assert.ok(typeof reference.approvedSource==='string' && reference.approvedSource.trim(),'Origem da homologação obrigatória');
  assert.deepEqual(Object.keys(reference.hashes).sort(),[...expectedKeys].sort(),'Inventário homologado incompleto');
  for(const hash of Object.values(reference.hashes)) assert.match(hash,/^[a-f0-9]{64}$/);
  const mismatches=expectedKeys.filter(key=>reference.hashes[key]!==captures[key]);
  return {status:mismatches.length?'MISMATCH':'MATCH',compared:expectedKeys.length,mismatches};
}
