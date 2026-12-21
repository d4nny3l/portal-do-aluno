// Candidate for use inside the existing Auth worker. No public entry point.
// The caller selects the audience by server-side routing, never by request data.
// Legacy administrative consumers retain the unmodified native Auth binding.
const denied=(status=401)=>Response.json({ok:false,authenticated:false},{
 status,headers:{'Cache-Control':'no-store, private'}
});
const names=['synthetic-teacher-a','synthetic-teacher-b','synthetic-no-entitlement'];
const normalize=name=>String(name??'').trim().toLowerCase();

function pilot(env){
 if(env.QUEST_PILOT_ENABLED!=='true')return null;
 const revision=env.QUEST_PILOT_REVISION;
 const passwords=[env.QUEST_PILOT_A,env.QUEST_PILOT_B,env.QUEST_PILOT_DENIED];
 if(!/^[1-9][0-9]{0,11}$/.test(revision??'')||!env.SESSIONS||
    !env.PROFESSOR_PASSWORD||!normalize(env.PROFESSOR_USER)||
    names.includes(normalize(env.PROFESSOR_USER))||
    passwords.some(s=>typeof s!=='string'||s.length<20||s.length>128)||
    new Set([...passwords,env.PROFESSOR_PASSWORD]).size!==4)return null;
 // Same SessionStore class and binding. The native administrative lookup
 // cannot resolve a pilot session, even if this adapter is later removed.
 const sessions={
  idFromName:()=>env.SESSIONS.idFromName('salta-professor-quest-pilot-'+revision),
  get:id=>env.SESSIONS.get(id)
 };
 return {passwords,sessions};
}

export function professorAccess(native,env){
 const config=pilot(env);
 const legacy=request=>native.fetch(request,env);
 const restricted=(request,index=0)=>native.fetch(request,{...env,SESSIONS:config.sessions,
  PROFESSOR_USER:names[index],PROFESSOR_PASSWORD:config.passwords[index]});
 async function session(request,forQuestions){
  if(!config||request.method!=='GET'||new URL(request.url).pathname!=='/session'||
     request.headers.has('Authorization'))return denied();
  const cookies=(request.headers.get('Cookie')??'').split(';').map(x=>x.trim())
   .filter(x=>/^(?:__Host-salta_session|salta_session)=/.test(x));
  if(cookies.length!==1||!/^__Host-salta_session=[A-Za-z0-9_-]{43}$/.test(cookies[0]))return denied();
  const response=await restricted(request);
  if(!response.ok)return denied();
  const data=await response.clone().json();
  if(data.authenticated!==true||!names.includes(data.user))return denied();
  if(forQuestions&&data.user===names[2])return denied(403);
  return response;
 }
 async function professor(request){
  const path=new URL(request.url).pathname;
  if(path==='/login'&&request.method==='POST'&&config){
   // Service bindings can stream a body without Content-Length.
   if(!request.body)return denied(400);
   const reader=request.body.getReader(),bytes=new Uint8Array(8192);
   let used=0;
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    if(used+value.byteLength>bytes.length){void reader.cancel();return denied(413);}
    bytes.set(value,used);used+=value.byteLength;
   }
   request=new Request(request,{body:bytes.slice(0,used)});
   const body=await request.clone().json().catch(()=>null);
   const i=names.indexOf(normalize(body?.username));
   if(i>=0)return restricted(request,i);
  }
  if(path==='/session'&&request.method==='GET'&&config){
   const existing=await legacy(request.clone());
   if(existing.status!==401)return existing;
   return session(request,false);
  }
  if(path==='/logout'&&request.method==='POST'&&config){
   const result=await restricted(request.clone());
   if(!result.ok)return result;
  }
  return legacy(request);
 }
 return {professor:{fetch:professor},questions:{fetch:r=>session(r,true)}};
}
