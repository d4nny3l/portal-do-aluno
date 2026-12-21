const SESSION_TTL_SECONDS = 4 * 60 * 60;
const SESSION_COOKIE = "__Host-salta_session";
const LEGACY_COOKIE = "salta_session";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      if (url.pathname.startsWith("/professor/") || url.pathname.startsWith("/salta-questoes/api/")) return questRequest(request,env,url);
      if (url.pathname === "/login" && request.method === "POST") return login(request, env);
      if (url.pathname === "/session" && request.method === "GET") return session(request, env);
      if (url.pathname === "/logout" && request.method === "POST") return logout(request, env);
      return json({ ok: false, error: "Rota não encontrada." }, 404, request);
    } catch {
      return json({ ok: false, error: "Não foi possível concluir a autenticação." }, 500, request);
    }
  }
};

async function login(request, env, pilot = null) {
  if (!env.SESSIONS || !env.LOGIN_IP_LIMITER || !env.LOGIN_ACCOUNT_LIMITER) {
    return json({ ok: false, error: "Autenticação temporariamente indisponível." }, 503, request);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!ip) return json({ ok: false, error: "Autenticação temporariamente indisponível." }, 503, request);
  const ipLimit = await env.LOGIN_IP_LIMITER.limit({ key: ip });
  if (!ipLimit.success) return rateLimited(request);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Requisição inválida." }, 400, request);
  }

  const turnstileToken = String(body?.turnstileToken ?? "").trim();
  if (!env.TURNSTILE_SECRET_KEY) return json({ ok: false, error: "Autenticação temporariamente indisponível." }, 503, request);
  if (!(await verifyTurnstileToken(env.TURNSTILE_SECRET_KEY, turnstileToken, request, "professor_login"))) {
    return json({ ok: false, error: "A verificação de segurança não foi concluída. Atualize a página e tente novamente." }, 403, request);
  }

  const username = String(body?.username ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  if (!username || !password || username.length > 120 || password.length > 512) {
    return json({ ok: false, error: "Usuário e senha são obrigatórios." }, 400, request);
  }

  const accountLimit = await env.LOGIN_ACCOUNT_LIMITER.limit({ key: username });
  if (!accountLimit.success) return rateLimited(request);

  if (pilot && questUsers.includes(username)) return questLogin(request,env,pilot,questUsers.indexOf(username),password);
  const expectedUser = String(env.PROFESSOR_USER || "").trim().toLowerCase();
  const expectedPassword = String(env.PROFESSOR_PASSWORD || "");
  if (!expectedUser || !expectedPassword) {
    return json({ ok: false, error: "Autenticação não configurada no servidor." }, 503, request);
  }

  const passwordMatches = safeEqual(password, expectedPassword);
  if (username !== expectedUser || !passwordMatches) {
    return json({ ok: false, error: "Usuário ou senha incorretos." }, 401, request);
  }

  const sessionId = createSessionId();
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + SESSION_TTL_SECONDS;
  await sessionStore(env).fetch("https://sessions/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: sessionId, user: username, expiresAt })
  });

  const headers = corsHeaders(request);
  headers.set("Set-Cookie", sessionCookie(sessionId, SESSION_TTL_SECONDS));
  headers.append("Set-Cookie", expiredCookie(LEGACY_COOKIE));
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify({ ok: true, user: username }), { status: 200, headers });
}

async function verifyTurnstileToken(secret, token, request, expectedAction) {
  if (!secret || !token || token.length > 2048) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        response: token,
        remoteip: request.headers.get("CF-Connecting-IP") || undefined
      })
    });
    const result = await response.json().catch(() => null);
    return response.ok &&
      result?.success === true &&
      result.hostname === "d4nny3l.github.io" &&
      result.action === expectedAction;
  } catch {
    return false;
  }
}

async function session(request, env) {
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const authorization = request.headers.get("Authorization") || "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const sessionId = bearer || cookies[SESSION_COOKIE] || cookies[LEGACY_COOKIE] || "";
  if (!sessionId || !env.SESSIONS) return json({ ok: false, authenticated: false }, 401, request);

  const response = await sessionStore(env).fetch("https://sessions/read", {
    headers: { "X-Session-Id": sessionId }
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.user || Number(result.expiresAt) <= Math.floor(Date.now() / 1000)) {
    if (result?.expired) {
      await sessionStore(env).fetch("https://sessions/delete", {
        method: "POST",
        headers: { "X-Session-Id": sessionId }
      });
    }
    return json({ ok: false, authenticated: false }, 401, request);
  }
  return json({ ok: true, authenticated: true, user: result.user }, 200, request);
}

async function logout(request, env) {
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const authorization = request.headers.get("Authorization") || "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const sessionId = bearer || cookies[SESSION_COOKIE] || cookies[LEGACY_COOKIE] || "";
  if (sessionId && env.SESSIONS) {
    await sessionStore(env).fetch("https://sessions/delete", {
      method: "POST",
      headers: { "X-Session-Id": sessionId }
    });
  }

  const headers = corsHeaders(request);
  headers.set("Set-Cookie", expiredCookie(SESSION_COOKIE));
  headers.append("Set-Cookie", expiredCookie(LEGACY_COOKIE));
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

function sessionStore(env) {
  const id = env.SESSIONS.idFromName("salta-professor-sessions");
  return env.SESSIONS.get(id);
}

class SessionStore {
  constructor(state) {
    this.state = state;
  }

  async alarm() {
    const entries = await this.state.storage.list({ prefix: "session:" });
    const now = Math.floor(Date.now() / 1000);
    let nextExpiry = Infinity;
    for (const [key, value] of entries) {
      if (Number(value.expiresAt) <= now) await this.state.storage.delete(key);
      else nextExpiry = Math.min(nextExpiry, Number(value.expiresAt));
    }
    if (Number.isFinite(nextExpiry)) await this.state.storage.setAlarm(nextExpiry * 1000);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if(url.pathname==='/quest-pilot'&&request.method==='POST'){
      const command=await request.json();
      return this.state.storage.transaction(tx=>questTransaction(tx,command));
    }
    const id = request.headers.get("X-Session-Id") || "";
    if (url.pathname === "/create" && request.method === "POST") {
      const value = await request.json().catch(() => null);
      if (!value?.id || !value?.user || !Number.isFinite(Number(value.expiresAt))) {
        return new Response(null, { status: 400 });
      }
      const expiresAt = Number(value.expiresAt);
      await this.state.storage.put("session:" + value.id, {
        user: String(value.user),
        expiresAt
      });
      const currentAlarm = await this.state.storage.getAlarm();
      if (currentAlarm === null || expiresAt * 1000 < currentAlarm) {
        await this.state.storage.setAlarm(expiresAt * 1000);
      }
      return new Response(null, { status: 204 });
    }
    if (!id || id.length > 128) return new Response(null, { status: 400 });
    const key = "session:" + id;
    if (url.pathname === "/read" && request.method === "GET") {
      const value = await this.state.storage.get(key);
      if (!value) return Response.json({ authenticated: false }, { status: 404 });
      if (value.expiresAt <= Math.floor(Date.now() / 1000)) {
        await this.state.storage.delete(key);
        return Response.json({ expired: true }, { status: 404 });
      }
      return Response.json(value);
    }
    if (url.pathname === "/delete" && request.method === "POST") {
      await this.state.storage.delete(key);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  }
}

function rateLimited(request) {
  const response = json({ ok: false, error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, 429, request);
  response.headers.set("Retry-After", "60");
  return response;
}

function json(data, status, request) {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = new Set([
    "https://d4nny3l.github.io",
    "http://localhost:5500",
    "http://127.0.0.1:5500"
  ]);
  const headers = new Headers();
  if (allowed.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
  }
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  headers.set("Vary", "Origin");
  return headers;
}

function sessionCookie(value, maxAge) {
  return SESSION_COOKIE + "=" + encodeURIComponent(value) +
    "; Max-Age=" + maxAge + "; Path=/; HttpOnly; Secure; SameSite=None; Partitioned";
}

function expiredCookie(name) {
  return name + "=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=None; Partitioned";
}

function createSessionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function parseCookies(value) {
  const out = {};
  for (const part of value.split(";")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
    catch { /* Ignore malformed cookies. */ }
  }
  return out;
}

function safeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) difference |= (left[i] || 0) ^ (right[i] || 0);
  return difference === 0;
}

export { SessionStore };

// DEC83. Only the Stats service binding reaches these routes. No pilot token
// is ever written under session: or accepted by the legacy /session consumer.
const questUsers=['synthetic-teacher-a','synthetic-teacher-b','synthetic-no-entitlement'];
const questScope={institutionId:'inst-norte',classId:'turma-dois',periodId:'periodo-dois'};
const questCatalog=[
 ['q-007','Equações de outro período','Resolva 2x + 4 = 12.','equacoes','EF08MA07'],
 ['q-008','Área do retângulo','Determine a área de um retângulo de lados 3 cm e 8 cm.','geometria','EF08MA19']
].map(([id,title,value,topic,bncc])=>({id,title,revision:1,topic,bncc,stage:'ef',difficulty:'facil',
 kind:'discursive',stem:[{kind:'text',value}],choices:[]}));
const questError=(status,error)=>Response.json({error,authenticated:false,ok:false},{status,headers:{'Cache-Control':'no-store, private'}});
function questConfig(env,request){
 const secrets=[env.QUEST_PILOT_A,env.QUEST_PILOT_B,env.QUEST_PILOT_DENIED];
 const revision=Number(env.QUEST_PILOT_REVISION),version=env.QUEST_VERSION?.id;
 const stats=request.headers.get('X-Salta-Stats-Version');
 if(env.QUEST_NATIVE_ENABLED!=='true'||!Number.isSafeInteger(revision)||revision<1||
    !version||!stats||!env.PROFESSOR_PASSWORD||!env.PROFESSOR_USER||
    questUsers.includes(env.PROFESSOR_USER.trim().toLowerCase())||
    new Set([...secrets,env.PROFESSOR_PASSWORD]).size!==4||
    secrets.some(p=>typeof p!=='string'||p.length<20||p.length>128))return null;
 return {secrets,revision,version:version+':'+stats};
}
async function questCall(env,config,op,input){
 const response=await sessionStore(env).fetch('https://sessions/quest-pilot',{
  method:'POST',body:JSON.stringify({revision:config.revision,version:config.version,op,...input})
 });
 return response;
}
async function questLogin(request,env,config,index,password){
 if(!safeEqual(password,config.secrets[index]))return json({ok:false,error:'Usuário ou senha incorretos.'},401,request);
 const id=createSessionId(),ttl=1800;
 const saved=await questCall(env,config,'login',{index,id,expires:Date.now()+ttl*1000,
  continuity:crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')});
 if(!saved.ok)return saved;
 const result=json({ok:true,user:questUsers[index],questPilot:true,questAllowed:index<2},200,request);
 result.headers.append('Set-Cookie',sessionCookie(id,ttl));
 result.headers.append('Set-Cookie',expiredCookie(LEGACY_COOKIE));
 return result;
}
async function questRequest(request,env,url){
 if(url.hostname!=='salta-auth'||request.headers.get('Origin')!=='https://d4nny3l.github.io')
  return questError(403,'origin_denied');
 const config=questConfig(env,request);
 if(url.pathname==='/professor/login'&&request.method==='POST')return login(request,env,config);
 const checking=url.pathname==='/professor/session'&&request.method==='GET';
 const leaving=url.pathname==='/professor/logout'&&request.method==='POST';
 if(checking){
  const admin=await session(request,env);
  if(admin.ok||!config)return admin;
 }
 const tokens=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim())
  .filter(x=>/^(?:__Host-salta_session|salta_session)=/.test(x));
 const id=tokens.length===1&&/^__Host-salta_session=[A-Za-z0-9_-]{43}$/.test(tokens[0])?tokens[0].split('=')[1]:null;
 if(leaving){
  if(id&&config)await questCall(env,config,'logout',{id});
  return logout(request,env);
 }
 if(!config||!id||request.headers.has('Authorization'))return questError(401,'session_required');
 if(checking)return questCall(env,config,'session',{id});
 const op=url.pathname.slice('/salta-questoes/api/'.length);
 const write=['draft/create','draft/save','draft/autosave'].includes(op);
 if(!write&&!['capability','drafts','draft','catalog/search','catalog/item','compatible/item'].includes(op))
  return questError(404,'not_found');
 if(request.method!==(write?'POST':'GET'))return questError(405,'method_denied');
 if(url.search.length>1000||new Set(url.searchParams.keys()).size!==url.searchParams.size)return questError(400,'invalid_query');
 let body;
 if(write){
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json'||!request.body)return questError(400,'invalid_draft');
  const reader=request.body.getReader(),bytes=new Uint8Array(8192);
  let size=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(size+value.byteLength>bytes.length){void reader.cancel();return questError(413,'invalid_draft');}
   bytes.set(value,size);size+=value.byteLength;
  }
  try{body=JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)));}catch{return questError(400,'invalid_draft');}
 }
 return questCall(env,config,op,{id,proof:request.headers.get('X-Salta-Continuity'),params:Object.fromEntries(url.searchParams),body});
}
const questUuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
function questDraft(b){
 return b&&typeof b.title==='string'&&b.title.trim()&&b.title.length<=120&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(b.title)&&
  questUuid(b.id)&&questUuid(b.requestId)&&Number.isSafeInteger(b.expectedVersion)&&b.expectedVersion>=0&&
  Object.keys(b).length===5&&Array.isArray(b.slots)&&b.slots.length<=questCatalog.length&&
  b.slots.every(s=>s&&Object.keys(s).length===4&&questUuid(s.slotId)&&s.revision===1&&
   questCatalog.some(q=>q.id===s.questionId)&&Number.isInteger(s.pointsMills)&&s.pointsMills>0&&s.pointsMills<=1000000)&&
  new Set(b.slots.map(s=>s.slotId)).size===b.slots.length&&new Set(b.slots.map(s=>s.questionId)).size===b.slots.length;
}
// One current session per test principal. Serialize auth, version checks and
// bounded draft updates in the same existing Durable Object transaction.
async function questTransaction(tx,x){
 const ok=value=>Response.json(value,{headers:{'Cache-Control':'no-store, private'}});
 const epoch=await tx.get('quest:epoch');
 if(epoch&&(x.revision<epoch.revision||x.revision===epoch.revision&&x.version!==epoch.version))return questError(403,'revision_retired');
 if(x.op==='login'){
  if(!epoch||epoch.revision<x.revision)await tx.put('quest:epoch',{revision:x.revision,version:x.version});
  await tx.put('quest:session:'+x.index,x);
  return ok({ok:true});
 }
 const records=await tx.get(questUsers.map((_,i)=>'quest:session:'+i));
 const actor=[...records.values()].find(v=>v.id===x.id&&v.version===x.version&&v.revision===x.revision);
 if(!actor||actor.expires<=Date.now())return questError(401,'session_required');
 const i=actor.index;
 if(x.op==='logout'){await tx.delete('quest:session:'+i);return ok({ok:true});}
 if(x.op==='session')return ok({ok:true,authenticated:true,user:questUsers[i],questPilot:true,questAllowed:i<2});
 if(i>=2)return questError(403,'scope_denied');
 if(x.op==='capability')return ok({enabled:true,contract:'salta-questions-app-v1',scopes:[questScope],
  continuity:actor.continuity,draftRecovery:true});
 if(x.proof!==actor.continuity)return questError(403,'session_changed');
 const p=x.params;
 if(!Object.entries(questScope).every(([k,v])=>p[k]===v))return questError(403,'scope_denied');
 const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const match=t=>fold(t).includes(fold(p.q||''));
 if(x.op==='catalog/search')return ok({scope:questScope,cursor:null,items:questCatalog.filter(q=>match(q.title)&&
  ['id','topic','stage','difficulty','bncc'].every(k=>!p[k]||p[k]===q[k]))});
 if(x.op==='catalog/item'||x.op==='compatible/item'){
  const item=questCatalog.find(q=>q.id===p.id&&String(q.revision)===p.revision);
  return !item?questError(404,'not_found'):ok(x.op==='catalog/item'?{scope:questScope,item}:{attachable:true});
 }
 const key='quest:drafts:'+i,rows=await tx.get(key)||[];
 if(x.op==='drafts'){
  const items=rows.filter(d=>match(d.title)).map(({id,title,version,slots,updatedAt})=>({id,title,version,itemCount:slots.length,updatedAt,status:'draft'}));
  items.sort((a,b)=>p.sort==='title'?a.title.localeCompare(b.title,'pt-BR'):b.updatedAt-a.updatedAt);
  return ok({items,cursor:null});
 }
 if(x.op==='draft'){
  const d=rows.find(d=>d.id===p.id);
  if(!d)return questError(404,'draft_not_found');
  return ok({draft:{id:d.id,title:d.title,version:d.version,slots:d.slots.map(s=>({...s,availability:'available'}))}});
 }
 const b=x.body;
 if(!questDraft(b))return questError(400,'invalid_draft');
 const create=x.op==='draft/create',old=rows.find(d=>d.id===b.id);
 if(!create&&!old)return questError(404,'draft_not_found');
 const previous=rows.find(d=>d.requestId===b.requestId);
 if(previous)return previous.last===JSON.stringify([x.op,b])?ok({receipt:previous.receipt}):questError(409,'version_conflict');
 if(create&&(old||b.slots.length||rows.length>=10)||b.expectedVersion!==(old?.version??0))return questError(409,'version_conflict');
 const receipt={id:b.id,version:b.expectedVersion+1,requestId:b.requestId};
 const record={...receipt,title:b.title,slots:b.slots,updatedAt:Date.now(),receipt,last:JSON.stringify([x.op,b])};
 await tx.put(key,[...rows.filter(d=>d.id!==b.id),record]);
 return ok({receipt});
}
