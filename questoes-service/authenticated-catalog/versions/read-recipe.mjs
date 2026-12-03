import {deny} from '../authority.mjs';
import {hash} from '../assembly/proposal.mjs';
import {simulateVersions,VersionPlanError} from '../../../plataforma/salta-questoes/core/version-plan.mjs';
import {publicPlan} from './projection.mjs';
import {normalize} from './contract.mjs';
import {readSnapshot} from './snapshot.mjs';
import {minimal,algo} from './recipe-journal.mjs';
export function compilePlan(snapshot,input,features){
 let logical;
 try{logical=simulateVersions({snapshot,...input,allowAuthored:features.mixed,includeKeys:false});}
 catch(e){if(e instanceof VersionPlanError)deny(409,e.code);throw e;}
 return {logical,plan:publicPlan(snapshot,logical)};
}
export async function readExactRecipe(db,a,s,g,row,features){
 if(row.algorithm!==algo)deny(409,'recipe_algorithm_unavailable');
 const read=await readSnapshot(db,a,s,g,row.draft_id,row.draft_version,features,{historical:true});
 if(await hash(read.snapshot)!==row.canonical_hash||JSON.stringify(read.seal)!==row.sealed)deny(409,'recipe_snapshot_changed');
 const configuration=normalize(JSON.parse(row.config)),{logical,plan}=compilePlan(read.snapshot,configuration,features);
 const order=minimal(plan);
 if(await hash(order)!==row.order_hash||JSON.stringify(order)!==row.ordering)deny(409,'recipe_order_changed');
 return {...read,configuration,logical,plan};
}
