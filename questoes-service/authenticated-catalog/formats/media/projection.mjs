import {validId,availableRights} from '../../../../plataforma/salta-questoes/core/contract.mjs';
import {deny} from '../../authority.mjs';
const fail=()=>deny(400,'invalid_contextual_media');
export const MEDIA_KIND='media_question';
export const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
function images(x,out=[]){
 if(!x||typeof x!=='object')return out;
 if(x.kind==='image')out.push(x);
 else for(const v of Object.values(x))images(v,out);
 return out;
}
export function inventory(q,kind){
 const source=kind==='question'?q.content.stem:q.body;
 const visible=images(source),reserved=kind==='question'?
  [...images(q.resolution),...images(q.content.response?.expected),...(q.content.children??[]).flatMap(x=>images(x.response?.expected))]:[];
 const permitted=new Set([...visible,...reserved]);
 const all=kind==='question'?images([q.content,q.resolution]):images(q.body);
 if(all.some(x=>!permitted.has(x))||q.assets.length>8||visible.length>4||reserved.length>4||(!all.length&&q.assets.length))fail();
 const roles=new Map();
 function bind(n,role){
   const a=q.assets.find(x=>x.id===n.assetId);
   if(!a||a.sha256!==n.sha256||!a.adapted||a.print!=='grayscale'||!availableRights(a)||!a.rights.adaptation)fail();
   if(roles.has(a.id)&&roles.get(a.id).role!==role)fail();
   roles.set(a.id,{asset:a,role});
 }
 visible.forEach(x=>bind(x,'in_assessment'));reserved.forEach(x=>bind(x,'solution_reserved'));
 if(roles.size!==q.assets.length)fail();
 return roles;
}
export function mediaNodes(nodes,textOnly,{stored=false}={}){
 if(!Array.isArray(nodes)||nodes.length<1||nodes.length>20)fail();
 return nodes.map(n=>{
   if(n?.kind!=='image')return textOnly([n])[0];
   if(!validId(n.assetId)||typeof n.alt!=='string'||n.alt.trim().length<1||n.alt.length>512||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(n.alt)||
     (stored?Object.keys(n).length!==3:!hex(n.sha256)||Object.keys(n).length!==4))fail();
   return {kind:'image',assetId:n.assetId,alt:n.alt};
 });
}
