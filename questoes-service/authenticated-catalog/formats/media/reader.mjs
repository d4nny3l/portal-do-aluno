import {deny,scopeValues} from '../../authority.mjs';
import {MEDIA_KIND} from './projection.mjs';
import {byteDigest,pngLimit} from './png-proof.mjs';

export async function mediaInstalled(db){
 const guard=await db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name IN ('qmd_switch','qmd_live','qmd_stimulus_guard','qmd_question_guard')").first();
 return guard?.n===4;
}
export async function mediaEnabled(env){
 if(env.QUESTOES_SYNTHETIC_MEDIA_ENABLED!=='true'||!env.QUESTOES_PRIVATE_PNG?.get)return false;
 const db=env.QUESTOES_CATALOG_DB;
 if(!await mediaInstalled(db))return false;
 return (await db.prepare('SELECT enabled FROM qmd_switch WHERE id=1').first())?.enabled===1;
}
const subject="a.institution_id=v.institution_id AND a.class_id=v.class_id AND a.period_id=v.period_id AND a.entity_kind='question' AND a.entity_id=v.id AND a.revision=v.revision";
export function mediaEligible(enabled,stimuli,pins){
 const direct=enabled?
  "(json_extract(v.public_doc,'$.kind')<>'media_question' OR (EXISTS(SELECT 1 FROM qmd_live a WHERE "+subject+
  ") AND NOT EXISTS(SELECT 1 FROM qmd_assignments a JOIN qmd_quarantine h ON h.assignment_id=a.id WHERE "+subject+")))"
  :"json_extract(v.public_doc,'$.kind')<>'media_question'";
 if(!stimuli)return direct;
 const live="FROM ("+pins+") pin JOIN qst_current s ON s.stimulus_id=pin.id AND s.revision=pin.rev WHERE "+
  "s.institution_id=v.institution_id AND s.class_id=v.class_id AND s.period_id=v.period_id";
 const unproven=enabled?
  "AND NOT EXISTS(SELECT 1 FROM qmd_live a WHERE a.institution_id=s.institution_id AND a.class_id=s.class_id AND a.period_id=s.period_id "+
  "AND a.entity_kind='stimulus' AND a.entity_id=s.stimulus_id AND a.revision=s.revision AND a.content_digest=s.digest "+
  "AND a.role='in_assessment' AND a.asset_id=json_extract(img.value,'$.assetId'))":"";
 return "("+direct+" AND NOT EXISTS(SELECT 1 "+live+" AND EXISTS(SELECT 1 FROM json_each(s.public_body) img "+
  "WHERE json_extract(img.value,'$.kind')='image' "+unproven+")))";
}
function locate(item){
 const descriptors=[];
 const add=(nodes,kind,id,revision)=>{
   for(const n of nodes??[])if(n.kind==='image')descriptors.push({node:n,kind,id,revision,asset:n.assetId});
 };
 add(item.stem,'question',item.id,item.revision);
 const p=item.presentation;
 for(const x of [p,...(p?.items??[])])if(x?.stimulus)add(x.stimulus.body,'stimulus',x.stimulus.id,x.stimulus.revision);
 return descriptors;
}
const same=(a,b)=>a.kind===b.kind&&a.id===b.id&&a.revision===b.revision&&a.asset===b.asset;
const missing=()=>deny(404,'item_not_found');
export function requestedAsset(p){
 const kind=p.get('sourceKind'),id=p.get('sourceId'),version=p.get('sourceRevision'),asset=p.get('assetId');
 if(!['question','stimulus'].includes(kind)||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(id??'')||
  !/^[1-9]\d{0,8}$/u.test(version??'')||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(asset??''))deny(400,'invalid_filter');
 return {kind,id,revision:Number(version),asset};
}
export async function verifyMedia(env,scope,item,enabled,target=null){
 const descriptors=locate(item);
 if(!enabled&&(descriptors.length||item.kind===MEDIA_KIND||target))return missing();
 if(descriptors.length>24)return missing();
 const local=[];
 for(const s of descriptors){
   let loaded=local.find(r=>same(s,r));
   if(!loaded){
     const r=await env.QUESTOES_CATALOG_DB.prepare("SELECT derived_key,derived_sha,byte_length,width,height FROM qmd_live WHERE institution_id=? AND class_id=? AND period_id=? AND entity_kind=? AND entity_id=? AND revision=? AND asset_id=? AND role='in_assessment'")
      .bind(...scopeValues(scope),s.kind,s.id,s.revision,s.asset).first();
     if(!r||r.byte_length>pngLimit||r.byte_length<57)return missing();
     let bytes;
     try{
       const object=await env.QUESTOES_PRIVATE_PNG.get(r.derived_key);
       if(!object||object.size!==r.byte_length)return missing();
       bytes=new Uint8Array(await object.arrayBuffer());
       if(bytes.length!==r.byte_length||await byteDigest(bytes)!==r.derived_sha)return missing();
     }catch{return missing();}
     loaded={...s,bytes,width:r.width,height:r.height};local.push(loaded);
   }
   const qs=new URLSearchParams({...scope,id:item.id,revision:String(item.revision),sourceKind:s.kind,sourceId:s.id,sourceRevision:String(s.revision),assetId:s.asset});
   s.node.layout={width:loaded.width,height:loaded.height};
   s.node.src='/questoes/v2/catalog/media?'+qs.toString();
 }
 if(target){
   const match=local.find(x=>same(target,x));if(!match)return missing();
   return match.bytes;
 }
 return item;
}
