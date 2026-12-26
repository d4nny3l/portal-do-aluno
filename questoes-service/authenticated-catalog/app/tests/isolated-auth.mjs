// Test-only transport for the internal audience selected by the server.
// No user-supplied audience, role or cookie can choose an administrative route.
import auth from '../../../../auth-worker/worker.js';
import {professorAccess} from '../professor-access.mjs';
export {SessionStore} from '../../../../auth-worker/worker.js';
export default {
 fetch(request,env){
  const access=professorAccess(auth,env);
  if(new URL(request.url).pathname==='/questions-session')
   return access.questions.fetch(new Request('https://salta-auth/session',request));
  return access.professor.fetch(request);
 }
};
