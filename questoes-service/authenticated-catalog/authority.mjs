// Trust boundary: Auth proves only the issuer subject. D1 owns roles and grants.
export const capability='salta-questions-read-only-catalog-v1';
export const issuer='salta-auth';
export const scopeNames=['institutionId','classId','periodId'];
const id=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const cookieName='__Host-salta_session';

export class CatalogFault extends Error{
 constructor(status,code){super(code);this.status=status;this.code=code;}
}
export function deny(status,code){throw new CatalogFault(status,code);}
export function cookieFrom(request){
 if(request.headers.has('Authorization'))deny(401,'session_required');
 const raw=request.headers.get('Cookie')||'';
 if(raw.length>8192||/[\u0000-\u001f\u007f]/u.test(raw))deny(401,'session_required');
 const tokens=raw.split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
 if(tokens.length!==1||!/^[-_a-zA-Z0-9]{32,128}$/u.test(tokens[0].slice(cookieName.length+1)))deny(401,'session_required');
 return tokens[0];
}
export function scopeFrom(params){
 const fields=scopeNames.map(k=>params.get(k));
 if(!fields.every(x=>typeof x==='string'&&id.test(x)))deny(400,'invalid_scope');
 return Object.fromEntries(scopeNames.map((k,i)=>[k,fields[i]]));
}
export const scopeValues=scope=>scopeNames.map(k=>scope[k]);
const actorKey=a=>[a.id,a.subject,a.role,a.epoch,a.expires_at];
export const assertSameActor=(a,b)=>{if(JSON.stringify(actorKey(a))!==JSON.stringify(actorKey(b)))deny(403,'authority_changed');};
export async function authenticate(env,cookie){
 let res;
 try{res=await env.QUESTOES_AUTH.fetch(new Request('https://salta-auth/session',{
   method:'GET',headers:{Cookie:cookie,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(4000)
 }));}catch{deny(503,'auth_unavailable');}
 if(res.status===401)deny(401,'session_required');
 if(res.status===403)deny(403,'scope_denied');
 if(res.status!==200||res.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')deny(503,'auth_unavailable');
 const s=await res.json().catch(()=>null);
 if(s?.ok!==true||s.authenticated!==true||typeof s.user!=='string'||s.user.length<1||s.user.length>120||
   /[\u0000-\u001f\u007f]/u.test(s.user))deny(401,'session_required');
 const actor=await env.QUESTOES_CATALOG_DB.prepare(
   "SELECT id,subject,role,epoch,expires_at FROM qac_principals WHERE issuer=? AND subject=? AND enabled=1 AND expires_at>? AND role IN ('teacher','owner')"
 ).bind(issuer,s.user,Date.now()).first();
 if(!actor)deny(403,'catalog_access_denied');
 return actor;
}
export async function authorizedScope(db,actor,scope){
 const grant=await db.prepare(`SELECT g.epoch,g.expires_at,s.generation FROM qac_grants g
  JOIN qac_scopes s USING (institution_id,class_id,period_id)
  JOIN qac_principals p ON p.id=g.principal_id
  WHERE p.id=? AND p.epoch=? AND p.enabled=1 AND p.expires_at>? AND g.institution_id=? AND g.class_id=? AND g.period_id=?
    AND g.enabled=1 AND g.expires_at>?`).bind(actor.id,actor.epoch,Date.now(),...scopeValues(scope),Date.now()).first();
 if(!grant)deny(403,'scope_denied');
 return grant;
}
export async function authorizedGrants(db,actor){
 const {results}=await db.prepare(`SELECT g.institution_id AS institutionId,g.class_id AS classId,g.period_id AS periodId,g.epoch,g.expires_at
  FROM qac_grants g JOIN qac_principals p ON p.id=g.principal_id
  WHERE p.id=? AND p.epoch=? AND p.enabled=1 AND p.expires_at>? AND g.enabled=1 AND g.expires_at>?
  ORDER BY g.institution_id,g.class_id,g.period_id LIMIT 51`).bind(actor.id,actor.epoch,Date.now(),Date.now()).all();
 if(results.length>50)deny(503,'grant_capacity');
 return results;
}
