import {documentFor,kindLabel as knownKind} from './render.mjs';
export const kindLabel=kind=>kind==='media_question'?'Questão com figura':knownKind(kind);
const flags=['form','wrappers','interpretation','items','stimulus','response'];
const id=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u;
const required=['institutionId','classId','periodId','id','revision','sourceKind','sourceId','sourceRevision','assetId'];
const fail=()=>{throw Error('media_unavailable');};
function sourcePath(node,scope,q,ref){
 if(typeof node.src!=='string'||!node.src.startsWith('/questoes/v2/catalog/media?'))fail();
 const u=new URL(node.src,location.origin),params=u.searchParams;
 if(u.origin!==location.origin||u.pathname!=='/questoes/v2/catalog/media'||u.hash||[...params].length!==required.length||
  required.some(k=>params.getAll(k).length!==1||!params.get(k)))fail();
 const expected={...scope,id:q.id,revision:String(q.revision),sourceKind:ref.kind,sourceId:ref.id,sourceRevision:String(ref.revision),assetId:node.assetId};
 if(required.some(k=>expected[k]!==params.get(k)))fail();
 return '/stage/api/catalog/media?'+params.toString();
}
export async function renderMedia(item,scope,signal){
 const copy=structuredClone(item), queue=[];
 function convert(nodes,ref){
   return nodes?.map(n=>{
     if(n.kind!=='image')return n;
     const {width,height}=n.layout??{};
     if(typeof n.assetId!=='string'||!id.test(n.assetId)||typeof n.alt!=='string'||!n.alt.trim()||n.alt.length>512||
       !Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>128||height>128)fail();
     const key=crypto.randomUUID(),src=sourcePath(n,scope,item,ref);
     queue.push({key,src,alt:n.alt,width,height});
     return {kind:'text',value:key};
   });
 }
 copy.stem=convert(copy.stem,{kind:'question',id:copy.id,revision:copy.revision});
 const p=copy.presentation;
 for(const entry of [p,...(p?.items??[])]){
   if(!entry?.stimulus)continue;
   const s=entry.stimulus;
   s.body=convert(s.body,{kind:'stimulus',id:s.id,revision:s.revision});
 }
 if(copy.kind==='media_question'){
   if(p?.form==='root_response'&&p.wrappers?.length===0){
     copy.kind=p.response.kind;copy.presentation=p.response.presentation;
   }else{
     if(!p||Object.keys(p).some(k=>!flags.includes(k)))fail();
     copy.kind='structured_question';
   }
 }
 if(!queue.length)return {node:documentFor(copy),release(){}};
 if(queue.length>24)fail();
 const node=documentFor(copy), urls=[];
 const release=()=>{for(const url of urls.splice(0))URL.revokeObjectURL(url);};
 const candidates=[...node.querySelectorAll('p')];
 try{
   const assets=await Promise.all(queue.map(async info=>{
     const resp=await fetch(info.src,{signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
     if(!resp.ok||resp.headers.get('Content-Type')?.split(';')[0]!=='image/png'||
        !resp.headers.get('Cache-Control')?.includes('no-store'))fail();
     const blob=await resp.blob();
     if(blob.size<57||blob.size>131072)fail();
     return {...info,blob};
   }));
   if(signal.aborted)fail();
   for(const asset of assets){
     const p=candidates.find(x=>x.textContent===asset.key);if(!p)fail();
     const fig=document.createElement('figure'),img=document.createElement('img'),caption=document.createElement('figcaption');
     const icon=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(icon.namespaceURI,'use');
     const url=URL.createObjectURL(asset.blob);urls.push(url);
     fig.className='stage-figure';img.src=url;img.alt=asset.alt;
     img.width=asset.width;img.height=asset.height;
     icon.setAttribute('aria-hidden','true');use.setAttribute('href','/stage/assets/icons.svg#v2-check-circle');icon.append(use);
     caption.append(icon,'PNG cinza verificado. ');
     const readable=document.createElement('span');readable.textContent=asset.alt;readable.setAttribute('aria-hidden','true');caption.append(readable);
     fig.append(img,caption);p.replaceWith(fig);
     await img.decode();
     if(signal.aborted)fail();
   }
   return {node,release};
 }catch(error){release();throw error;}
}
