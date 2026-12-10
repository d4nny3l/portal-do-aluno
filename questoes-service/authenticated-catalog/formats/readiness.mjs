import {deny} from '../authority.mjs';
export async function requireFamilyGuard(db){
 try{
   const marker=await db.prepare("SELECT capability FROM qfmt_meta WHERE capability='salta-questions-format-family-v2' AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='qfmt_family_guard')").first();
   if(!marker)deny(503,'formats_schema_required');
 }catch{deny(503,'formats_schema_required');}
}
