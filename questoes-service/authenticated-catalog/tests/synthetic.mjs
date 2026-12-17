// Fully fabricated authority and Math records; no real school, teacher, item or media.
export const scopeA={institutionId:'inst-norte',classId:'turma-comum',periodId:'periodo-um'};
export const scopeA2={institutionId:'inst-norte',classId:'turma-dois',periodId:'periodo-dois'};
export const scopeB={institutionId:'inst-sul',classId:'turma-comum',periodId:'periodo-um'};
const vals=s=>[s.institutionId,s.classId,s.periodId];
const text=value=>[{kind:'text',value}];
const choices=['Primeira opção sintética','Segunda opção sintética','Terceira opção sintética','Quarta opção sintética']
  .map((value,i)=>({id:'alt-'+(i+1),content:text(value)}));
const doc={kind:'multiple_choice',stem:[{kind:'text',value:'Compare as expressões da situação sintética.'},{kind:'math',syntax:'plain',value:'x^2 + 4'}],choices};
const written={kind:'discursive',stem:text('Explique a relação matemática descrita.'),choices:[]};
const fixtureRows=[
 [scopeA,'q-001',1,'Equações originais','equacoes','facil','EF08MA07','old'],
 [scopeA,'q-001',2,'Equações equivalentes','equacoes','facil','EF08MA07','active'],
 [scopeA,'q-002',1,'Equações com incógnita','equacoes','facil','EF08MA07','active'],
 [scopeA,'q-003',1,'Equações em preparação','equacoes','facil','EF08MA07','pending'],
 [scopeA,'q-004',1,'Equações retiradas','equacoes','facil','EF08MA07','withdrawn'],
 [scopeA,'q-005',1,'Área de um retângulo','geometria','media','EF08MA19','active',written],
 [scopeA2,'q-007',1,'Equações de outro período','equacoes','facil','EF08MA07','active'],
 [scopeB,'q-009',1,'Equações de outra instituição','equacoes','facil','EF08MA07','active']
];
export async function seedSyntheticCatalog(db){
 const end=Date.now()+60*60*1000;
 for(const scope of [scopeA,scopeA2,scopeB])await db.prepare('INSERT INTO qac_scopes(institution_id,class_id,period_id) VALUES(?,?,?)').bind(...vals(scope)).run();
 for(const [key,role,scopes] of [
  ['teacher-a','teacher',[scopeA,scopeA2]],['teacher-b','teacher',[scopeB]],['mapped-owner','owner',[scopeB]],
  ['no-entitlement','teacher',[]],['student','student',[scopeA]],['disabled-teacher','teacher',[scopeA]]
 ]){
   await db.prepare('INSERT INTO qac_principals VALUES(?,?,?,?,?,1,?)').bind('fixture-'+key,'salta-auth','synthetic-'+key,role,key==='disabled-teacher'?0:1,end).run();
   for(const scope of scopes)await db.prepare('INSERT INTO qac_grants VALUES(?,?,?,?,1,1,?)').bind('fixture-'+key,...vals(scope),end).run();
 }
 for(const [scope,id,revision,title,topic,difficulty,bncc,state,data=doc] of fixtureRows){
   const base=[...vals(scope),id,revision];
   await db.prepare('INSERT INTO qac_versions VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(...base,title,'ef',topic,difficulty,bncc,JSON.stringify(data)).run();
   const tokens=[...new Set(title.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z]{2,}/g))];
   for(const term of tokens)await db.prepare('INSERT INTO qac_terms VALUES(?,?,?,?,?,?)').bind(...base,term).run();
   if(state!=='old')await db.prepare('INSERT INTO qac_live VALUES(?,?,?,?,?,?)').bind(...base,state).run();
 }
}
