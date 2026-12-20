// Only bundled into the ephemeral HTTPS loopback harness. The native Auth
// handles the password, challenge, limits, session creation, expiry and logout.
// Production presently has a single credential pair. Select an isolated binding
// for each test identity here, sharing one SessionStore across all three.
import auth from '../../../../auth-worker/worker.js';
export {SessionStore} from '../../../../auth-worker/worker.js';
export default {
 async fetch(request,env){
  if(request.method==='POST'&&new URL(request.url).pathname==='/login'){
   const body=await request.clone().json().catch(()=>null);
   const user=String(body?.username??'').trim().toLowerCase();
   const index=['synthetic-teacher-a','synthetic-teacher-b','synthetic-no-entitlement'].indexOf(user);
   if(index>=0)return auth.fetch(request,{...env,PROFESSOR_USER:user,PROFESSOR_PASSWORD:env['LOCAL_PASSWORD_'+index]});
  }
  return auth.fetch(request,env);
 }
};
