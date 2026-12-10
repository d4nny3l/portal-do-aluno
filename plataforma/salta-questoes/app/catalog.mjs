import {documentFor,kindLabel as knownKind} from '../../../questoes-service/authenticated-catalog/formats/staging/render.mjs';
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
 return params;
}
export async function renderMedia(item,scope,signal,api){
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
     const resp=await api('catalog/media',{params:info.src,signal,binary:true});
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
     icon.setAttribute('aria-hidden','true');use.setAttribute('href','./salta-visual/icons.svg#v2-check-circle');icon.append(use);
     caption.append(icon,'PNG cinza verificado. ');
     const readable=document.createElement('span');readable.textContent=asset.alt;readable.setAttribute('aria-hidden','true');caption.append(readable);
     fig.append(img,caption);p.replaceWith(fig);
     await img.decode();
     if(signal.aborted)fail();
   }
   return {node,release};
 }catch(error){release();throw error;}
}

import {make,focusIn} from './view.mjs';
const compare=(a,b)=>!!a&&!!b&&['institutionId','classId','periodId'].every(k=>a[k]===b[k]);
export function catalog({ui,api,scope,attach,mayAttach,composerV2,onDetail}){
 let seq=0,itemSeq=0,nextCursor=null,read=null,find=null,release=null,current=null,inlineError=null;
 function clearDetail(){
   itemSeq++;read?.abort();read=null;release?.();release=null;current=null;
   if(inlineError)inlineError.textContent='';inlineError=null;
   ui('detail').replaceChildren();ui('compatibility').textContent='';ui('attach').hidden=true;onDetail(null);
 }
 function reset(m='Selecione um escopo para pesquisar.'){
   seq++;find?.abort();find=null;nextCursor=null;ui('results').replaceChildren();ui('next').hidden=true;ui('search-status').textContent=m;
   clearDetail();
 }
 async function findItems(after=null,focus=false){
   const here=scope();if(!here)return;
   const query=ui('query').value.trim(),run=++seq;
   const filters=Object.fromEntries(['id','stage','topic','difficulty','bncc'].map(k=>[k,ui('filter-'+k).value.trim()]).filter(([,v])=>v));
   if(filters.bncc)filters.bncc=filters.bncc.toUpperCase();
   find?.abort();find=new AbortController();
   ui('results').replaceChildren();ui('next').hidden=true;ui('search-status').textContent='Pesquisando…';clearDetail();
   try{
     const r=await api('catalog/search',{params:{...here,limit:5,...(query?{q:query}:{}),...filters,...(after?{cursor:after}:{})},signal:find.signal});
     if(run!==seq)return;
     if(!compare(here,r?.scope)||!Array.isArray(r.items))throw Error('catalog_protocol');
     for(const x of r.items){
       if(!kindLabel(x.kind)||typeof x.title!=='string')throw Error('catalog_protocol');
       const li=make('li'),b=make('button',x.title,'qapp-secondary');
       const status=make('span',undefined,'qapp-help');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
       b.type='button';b.addEventListener('click',()=>void openItem(x,b,status));
       li.append(b,status,make('p',kindLabel(x.kind)+' · '+x.id+' · revisão '+x.revision,'qapp-help'));ui('results').append(li);
     }
     nextCursor=r.cursor;ui('next').hidden=!nextCursor;
     ui('search-status').textContent=r.items.length?r.items.length+' questões neste resultado.':'Nenhuma questão ativa nos filtros.';
     if(focus&&[document.body,ui('next')].includes(document.activeElement))focusIn(ui('catalog'));
   }catch(e){
     if(run!==seq||e.name==='AbortError')return;
     reset(e.status===409?'O catálogo mudou. Pesquise novamente.':'Não foi possível pesquisar neste escopo.');
   }
 }
 async function openItem(q,trigger,nearby=null){
   const here=scope();if(!here)return;
   const focused=document.activeElement===trigger;
   clearDetail();const ticket=itemSeq,controller=new AbortController();read=controller;
   ui('compatibility').textContent='Abrindo revisão fixa…';
   try{
     const params={...here,id:q.id,revision:q.revision},r=await api('catalog/item',{params,signal:controller.signal}), part=r?.item;
     if(ticket!==itemSeq)return;
     if(!compare(here,r?.scope)||part?.id!==q.id||part?.revision!==q.revision||(q.kind&&part?.kind!==q.kind))throw Error('catalog_protocol');
     const rendered=await renderMedia(part,here,controller.signal,api);
     if(ticket!==itemSeq||!compare(here,scope())||document.hidden){rendered.release();return;}
     release=rendered.release;ui('detail').replaceChildren(rendered.node);
     current={params,q:{id:part.id,revision:part.revision,kind:part.kind,title:part.title},attachment:null};onDetail({id:part.id,revision:part.revision});
     if(focused&&document.activeElement===trigger)focusIn(ui('item'));
     // Server authoritative compatibility, not inferred from title or response kind.
     const extended=composerV2();
     const gate=await api(extended?'draft-v2/eligible':'compatible/item',{params,signal:controller.signal});
     if(ticket!==itemSeq||!current||extended!==composerV2())return;
     current.attachment=extended?(['legacy','text-v2'].includes(gate.attachment)?gate.attachment:null):(gate.attachable===true?'legacy':null);
     ui('compatibility').textContent=current.attachment?'Revisão compatível com o rascunho.':'Revisão disponível apenas para consulta.';
     update();return true;
   }catch(e){
     if(ticket!==itemSeq||e.name==='AbortError')return;
     clearDetail();
     if([404,409].includes(e.status))reset('Esta revisão não está mais ativa. Pesquise novamente.');
     else if(nearby?.isConnected){
       inlineError=nearby;nearby.textContent='Não foi possível abrir. Selecione a questão novamente para tentar.';
       if(document.activeElement===trigger){
         const bounds=trigger.parentElement.getBoundingClientRect();
         const bar=document.querySelector('.teacher-shell-topbar')?.getBoundingClientRect();
         const top=Math.max(0,bar?.bottom??0);
         if(bounds.top<top||bounds.bottom>innerHeight)nearby.scrollIntoView({block:'nearest'});
       }
     }else ui('compatibility').textContent='Não foi possível verificar esta revisão.';
     return false;
   }
 }
 function update(){ui('attach').hidden=!current?.attachment||!mayAttach()||(current?.attachment==='text-v2'&&!composerV2());}
 async function verify(){
   const active=current,ticket=itemSeq;if(!active)return;
   try{
     const r=await api('catalog/item',{params:active.params,signal:read?.signal});
     if(ticket!==itemSeq)return;
     if(r.item?.id!==active.q.id||r.item?.revision!==active.q.revision)reset('Pesquise novamente para confirmar a revisão.');
   }catch(e){if(ticket===itemSeq&&e.name!=='AbortError')reset('Esta revisão não está mais ativa. Pesquise novamente.');}
 }
 ui('search').addEventListener('submit',e=>{e.preventDefault();void findItems();});
 for(const field of ['query','filter-id','filter-stage','filter-topic','filter-difficulty','filter-bncc']){
   ui(field).addEventListener('input',()=>reset('Pesquise com os filtros atuais.'));
 }
 ui('next').addEventListener('click',()=>{if(nextCursor)void findItems(nextCursor,true);});
 ui('attach').addEventListener('click',()=>{if(current?.attachment&&mayAttach()&&(current.attachment!=='text-v2'||composerV2()))attach(current.q,current.attachment);});
 return {reset,clearDetail,update,verify,openReference:(pin,trigger)=>openItem(pin,trigger)};
}
