import {portal,api} from './origins.mjs';
import stats from './generated/stats.mjs';
import auth from './generated/auth.mjs';
import questions from './generated/questions.mjs';
export {SessionStore} from './generated/auth.mjs';

const authRoutes=new Map([['/auth/login','POST'],['/auth/session','GET'],['/auth/logout','POST']]);
const identities=['synthetic-teacher-a','synthetic-teacher-b','synthetic-no-entitlement'];
const headers={'Cache-Control':'no-store, private','Vary':'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'};
const cors={'Access-Control-Allow-Origin':portal,'Access-Control-Allow-Credentials':'true',...headers};
const reject=(status,error,admitted=false)=>Response.json({error},{status,headers:admitted?cors:headers});
function configured(env){
 const passwords=[env.HML_PASSWORD_A,env.HML_PASSWORD_B,env.HML_PASSWORD_DENIED];
 return env.HML_ENABLED==='true'&&env.TURNSTILE_SECRET_KEY&&env.SESSIONS&&env.QUESTOES_CATALOG_DB&&
  env.LOGIN_IP_LIMITER&&env.LOGIN_ACCOUNT_LIMITER&&new Set(passwords).size===3&&
  passwords.every(p=>typeof p==='string'&&p.length>=20&&p.length<=128)&&
  env.QUESTOES_CURSOR_SIGNING_SECRET!==env.QUESTOES_APP_CONTINUITY_KEY&&
  [env.QUESTOES_CURSOR_SIGNING_SECRET,env.QUESTOES_APP_CONTINUITY_KEY].every(k=>typeof k==='string'&&/^[A-Za-z0-9_-]{43}$/.test(k));
}
async function handle(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(url.origin!==api||request.headers.get('Origin')!==portal)return reject(403,'origin_denied');
 const method=authRoutes.get(path);
 if(!method&&!path.startsWith('/salta-questoes/api/'))return reject(404,'not_found',true);
 if(method&&url.search)return reject(400,'unexpected_query',true);
 const preflight=request.method==='OPTIONS';
 const verb=preflight?request.headers.get('Access-Control-Request-Method'):request.method;
 if(method?verb!==method:!['GET','POST'].includes(verb))return reject(405,'method_denied',true);
 if(preflight){
  const names=(request.headers.get('Access-Control-Request-Headers')||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
  if(names.some(k=>k!=='content-type'&&(method||k!=='x-salta-continuity')))return reject(403,'header_denied');
  return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':verb,
   'Access-Control-Allow-Headers':method?'Content-Type':'Content-Type, X-Salta-Continuity'}});
 }
 if(!configured(env))return reject(503,'staging_disabled',true);
 if(request.headers.has('Authorization'))return reject(403,'session_only',true);
 // The original Auth worker checks the password, limits, Turnstile and session.
 // Only select a preconfigured credential pair. Never accept roles from the client.
 const native={async fetch(r){
  const path=new URL(r.url).pathname;
  let i=0;
  if(path==='/login'){
   const size=Number(r.headers.get('Content-Length'));
   if(!size||size>4096)return reject(413,'login_size',true);
   const body=await r.clone().json().catch(()=>null);
   i=Math.max(0,identities.indexOf(String(body?.username??'').trim().toLowerCase()));
  }
  return auth.fetch(r,{SESSIONS:env.SESSIONS,TURNSTILE_SECRET_KEY:env.TURNSTILE_SECRET_KEY,
   LOGIN_IP_LIMITER:env.LOGIN_IP_LIMITER,LOGIN_ACCOUNT_LIMITER:env.LOGIN_ACCOUNT_LIMITER,
   PROFESSOR_USER:identities[i],PROFESSOR_PASSWORD:[env.HML_PASSWORD_A,env.HML_PASSWORD_B,env.HML_PASSWORD_DENIED][i]});
 }};
 const result=method?await stats.fetch(request,{AUTH:native}):await questions.fetch(request,{
  QUESTOES_AUTH:native,QUESTOES_APP_ORIGIN:api,QUESTOES_ADMITTED_ORIGIN:'https://salta-questoes-private.invalid',
  QUESTOES_CATALOG_DB:env.QUESTOES_CATALOG_DB,QUESTOES_APP_CONTINUITY_KEY:env.QUESTOES_APP_CONTINUITY_KEY,
  QUESTOES_CURSOR_SIGNING_SECRET:env.QUESTOES_CURSOR_SIGNING_SECRET,QUESTOES_APP_ENABLED:'true',
  QUESTOES_READ_ONLY_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true',QUESTOES_COMPOSER_ENABLED:'true',
  QUESTOES_COMPOSER_V2_ENABLED:'true',QUESTOES_DRAFT_RECOVERY_ENABLED:'true'
 });
 const out=new Response(result.body,result);
 for(const [k,v] of Object.entries(cors))out.headers.set(k,v);
 return out;
}
export default {async fetch(request,env){
 try{return await handle(request,env);}catch{return reject(503,'staging_unavailable');}
}};
