import {digest} from '../../editor/contract.mjs';
import {inventory,hex} from './projection.mjs';
import {proveDerivative} from './png-proof.mjs';
import {scopeValues} from '../../authority.mjs';

// Trusted fixture provisioner only: no request handler or upload surface.
export async function admit({db,objects,scope,kind,canonical,assetId,original,derivative,evidenceDigest,attestationId}){
 if(!hex(evidenceDigest))throw Error('invalid_media_evidence');
 const binding=inventory(canonical,kind).get(assetId);
 if(!binding)throw Error('unbound_media_context');
 const {source,print}=await proveDerivative(original,derivative);
 if(print.sha!==binding.asset.sha256)throw Error('wrong_derivative_bytes');
 const tuple=[...scopeValues(scope),kind,canonical.id,canonical.revision,assetId];
 const privateKey='original/'+attestationId+'/'+source.sha, derivedKey='derivative/'+attestationId+'/'+print.sha;
 // Separate immutable-by-provisioning aliases. Runtime service has no write/delete route.
 await objects.put(privateKey,original);
 await objects.put(derivedKey,derivative);
 await db.prepare("INSERT INTO qmd_assignments VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(attestationId,...tuple,binding.role,await digest(canonical),source.sha,print.sha,
    await digest(binding.asset.rights),evidenceDigest,privateKey,derivedKey,print.width,print.height,print.bytes).run();
 return {id:attestationId,derivedKey}; // Only test harness receives this, never HTTP.
}
