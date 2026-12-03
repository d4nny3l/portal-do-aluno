import {validateStimulus,shape,ContractError} from '../../../plataforma/salta-questoes/core/contract.mjs';
import {deny} from '../authority.mjs';
import {verifiedOrigin} from '../editor/contract.mjs';
import {stem} from './projection.mjs';
export function prepareStimulus(x,id,revision){
 try{
   shape(x,['body','sources'],[],'stimulus');
   const q=validateStimulus({...x,schema:'salta.estimulo.v1',id,revision,assets:[]});
   if(q.sources.length!==1||q.sources[0].adapted||!q.sources[0].author||!q.sources[0].institution||
      !verifiedOrigin(q.sources[0].url)||(q.sources[0].rights.evidence!==null&&!verifiedOrigin(q.sources[0].rights.evidence)))
     deny(400,'invalid_stimulus_provenance');
   const publicBody=JSON.stringify(stem(q.body));
   if(publicBody.length>16000)deny(400,'invalid_stimulus');
   return {canonical:q,publicBody};
 }catch(e){
   if(e instanceof ContractError||e instanceof TypeError||e?.code==='catalog_record_invalid')deny(400,'invalid_stimulus');
   throw e;
 }
}
