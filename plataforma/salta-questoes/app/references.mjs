import {make,spellStatus,focusIn,focusLease} from './view.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const qid=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const pinOk=p=>typeof p?.id==='string'&&qid.test(p.id)&&Number.isSafeInteger(p.revision)&&p.revision>0;
const same=(a,b)=>!!a&&!!b&&a.id===b.id&&a.revision===b.revision;
const favorites='favorites';
export function references({ui,api,scope,enabled,open}){
 let selected=favorites,version=null,folders=[],pin=null,flags=null,run=0,membershipRun=0,epoch=0,viewRead=null,memberRead=null,write=null,
   here=null,pending=null,waiting=false,ready=false,page=0,starts=[null],next=null;
 const status=t=>spellStatus(ui('ref-status'),t);
 const allowed=()=>enabled()&&!!scope();
 const title=()=>folders.find(x=>x.id===selected)?.title;
 function controls(){
   ui('references').hidden=!allowed();ui('ref-actions').hidden=!allowed()||!pin||!flags||!ready;
   const blocked=!allowed()||!ready||waiting||!!pending;
   for(const name of ['ref-create','ref-rename'])for(const control of ui(name).elements)control.disabled=blocked;
   ui('ref-select').disabled=blocked;ui('ref-rename').hidden=selected===favorites;
   ui('ref-favorite').disabled=blocked;
   ui('ref-favorite').textContent=flags?.favorite?'Remover dos favoritos':'Favoritar revisão';
   ui('ref-add').hidden=selected===favorites;ui('ref-add').disabled=blocked;
   ui('ref-add').textContent=flags?.selected?'Remover da coleção selecionada':'Adicionar à coleção selecionada';
   ui('ref-prev').hidden=page===0;ui('ref-next').hidden=next===null;
   for(const name of ['ref-prev','ref-next'])ui(name).disabled=blocked;
   ui('ref-reload').disabled=!allowed()||waiting||!!pending;
   ui('ref-retry').hidden=!pending||waiting;ui('ref-retry').disabled=!allowed();
   for(const b of ui('ref-list').querySelectorAll('button'))b.disabled=blocked;
 }
 function suspend(){
   epoch++;run++;membershipRun++;here=null;ready=false;waiting=false;
   viewRead?.abort();memberRead?.abort();write?.abort();
   viewRead=null;memberRead=null;write=null;pin=null;flags=null;
   ui('ref-list').replaceChildren();ui('ref-select').replaceChildren();ui('ref-selected').textContent='';
   status(pending?'Mudança não confirmada. Confirme a mesma operação.':'Aguardando confirmação do acesso.');controls();
 }
 function reset(){
   suspend();selected=favorites;version=null;folders=[];pending=null;page=0;starts=[null];next=null;
   ui('ref-create').reset();ui('ref-rename').reset();status('Selecione um escopo.');controls();
 }
 function button(label,fn){
   const b=make('button',label,'qapp-secondary');b.type='button';b.addEventListener('click',fn);return b;
 }
 async function membership(){
   const exact=pin,folder=selected,active=scope(),stamp=++membershipRun;
   memberRead?.abort();flags=null;controls();
   if(!exact||!allowed()||!ready||document.hidden)return;
   const controller=new AbortController();memberRead=controller;
   try{
     const data=await api('references/membership',{params:{...active,collection:folder,id:exact.id,revision:exact.revision},signal:controller.signal});
     if(stamp===membershipRun&&same(pin,exact)&&scope()===active&&folder===selected&&allowed()&&typeof data.favorite==='boolean'&&typeof data.selected==='boolean'){
       flags=data;controls();
     }
   }catch(e){if(stamp===membershipRun&&e.name!=='AbortError')status('Não foi possível confirmar esta referência.');}
 }
 async function load({after=null,target=0,trigger=null,quiet=false}={}){
   if(!allowed()||document.hidden)return;
   const active=scope(),folder=selected,stamp=++run,focus=focusLease(trigger);
   viewRead?.abort();const controller=new AbortController();viewRead=controller;ready=false;ui('ref-list').replaceChildren();controls();
   if(!quiet)status('Carregando referências…');
   try{
     const data=await api('references',{params:{...active,collection:folder,...(after!==null?{before:after,version}:{})},signal:controller.signal});
     if(stamp!==run||active!==scope()||folder!==selected||!allowed())return;
     if(!Number.isSafeInteger(data.version)||!Array.isArray(data.collections)||data.collections.length>24||!Array.isArray(data.entries)||
      data.entries.length>10||data.next!==null&&!Number.isSafeInteger(data.next)||
      data.collections.some(f=>!uuid.test(f.id)||typeof f.title!=='string')||
      data.entries.some(e=>!pinOk(e)||!['verify','unavailable'].includes(e.availability)))throw Error('invalid_references');
     version=data.version;folders=data.collections;starts[target]=after;starts.length=target+1;page=target;next=data.next;ready=true;
     const select=ui('ref-select');
     select.replaceChildren(new Option('Favoritos',favorites),...folders.map(f=>new Option(f.title,f.id)));select.value=folder;
     ui('ref-selected').textContent='Em uso: '+(title()??'Favoritos');
     const rows=ui('ref-list');rows.replaceChildren();
     for(const item of data.entries){
       const li=make('li'),label=item.id+' · revisão '+item.revision;
       const availability=make('p',item.availability==='unavailable'?'Revisão indisponível. Nenhuma substituição foi feita.':'Revisão fixada. Confira ao abrir.','qapp-help');
       li.append(make('p',label),availability);
       if(item.availability==='verify'){
         const openButton=button('Abrir referência '+label,async()=>{
           const state=await open(item,openButton);
           if(state===false&&stamp===run&&active===scope()&&li.isConnected){availability.textContent='Não foi possível abrir a revisão fixada. Nenhuma substituição foi feita.';status(availability.textContent);}
         });
         li.append(openButton);
       }
       const remove=button('Remover referência '+label,()=>mutate('remove',folder,null,item,remove));
       li.append(remove);rows.append(li);
     }
     if(!quiet)status(data.entries.length?'Referências guardadas. Página '+(page+1)+'.':'Nenhuma referência guardada.');
     controls();void membership();
     if(focus.owns())focusIn(ui('ref-heading'));
   }catch(e){
     if(stamp!==run||e.name==='AbortError')return;
     ui('ref-list').replaceChildren();flags=null;ready=false;page=0;starts=[null];next=null;controls();
     status(e.status===409?'Conflito nas referências. Atualize para continuar.':'Não foi possível carregar as referências.');
   }finally{focus.close();}
 }
 function detail(value){pin=pinOk(value)?{id:value.id,revision:value.revision}:null;void membership();}
 function sync(){
   if(!allowed()){controls();return;}
   if(here!==scope()){
     here=scope();void load();
   }else controls();
 }
 async function transmit(trigger){
   if(!allowed()||!pending||waiting||document.hidden)return;
   const stamp=epoch,active=scope(),job=pending,focus=focusLease(trigger),controller=new AbortController();
   write=controller;waiting=true;controls();status('Confirmando mudança…');
   try{
     const result=await api('references/change',{params:active,body:job,signal:controller.signal});
     if(stamp!==epoch||active!==scope()||!allowed())return;
     if(result.receipt?.requestId!==job.requestId||result.receipt?.version!==job.expectedVersion+1)throw Error('invalid_reference_receipt');
     pending=null;version=result.receipt.version;
     if(job.op==='create'){selected=job.collection;ui('ref-new').value='';}
     if(job.op==='rename')ui('ref-name').value='';
     if(focus.owns())focusIn(ui('ref-heading'));
     status(({add:'Referência guardada.',remove:'Referência removida.',create:'Coleção criada.',rename:'Coleção atualizada.'})[job.op]);
     await load({quiet:true});
   }catch(e){
     if(stamp!==epoch)return;
     if([400,409,404].includes(e.status)){
       pending=null;
       status(e.message==='exact_reference_unavailable'||e.message==='reference_catalog_changed'?'Não foi possível guardar a revisão. Confira a disponibilidade.':
        e.message==='references_changed'?'Conflito nas referências. Confira a lista e tente novamente.':'Não deu para mudar as referências. Verifique se já existe ou se o limite foi atingido.');
       await load({quiet:true});
     }else status('Mudança não confirmada. Confirme a mesma operação.');
   }finally{
     if(stamp===epoch){waiting=false;write=null;controls();if(pending&&focus.owns())focusIn(ui('ref-retry'));}
     focus.close();
   }
 }
 function mutate(op,collection,title,pin,trigger){
   if(!allowed()||!ready||waiting||pending||version===null)return;
   const exact=pin?{id:pin.id,revision:pin.revision}:null;
   pending=Object.freeze({op,collection,title,pin:exact?Object.freeze(exact):null,expectedVersion:version,requestId:crypto.randomUUID()});void transmit(trigger);
 }
 ui('ref-select').addEventListener('change',()=>{selected=ui('ref-select').value;ui('ref-name').value=title()??'';flags=null;void load();});
 ui('ref-create').addEventListener('submit',e=>{e.preventDefault();const t=ui('ref-new').value.normalize('NFC').trim();if(t)mutate('create',crypto.randomUUID(),t,null,e.submitter);});
 ui('ref-rename').addEventListener('submit',e=>{e.preventDefault();const t=ui('ref-name').value.normalize('NFC').trim();if(t&&selected!==favorites)mutate('rename',selected,t,null,e.submitter);});
 ui('ref-favorite').addEventListener('click',()=>{if(pin&&flags)mutate(flags.favorite?'remove':'add',favorites,null,pin,ui('ref-favorite'));});
 ui('ref-add').addEventListener('click',()=>{if(pin&&flags&&selected!==favorites)mutate(flags.selected?'remove':'add',selected,null,pin,ui('ref-add'));});
 ui('ref-reload').addEventListener('click',()=>void load({trigger:ui('ref-reload')}));
 ui('ref-retry').addEventListener('click',()=>void transmit(ui('ref-retry')));
 ui('ref-prev').addEventListener('click',()=>{if(page>0)void load({target:page-1,after:starts[page-1],trigger:ui('ref-prev')});});
 ui('ref-next').addEventListener('click',()=>{if(next!==null)void load({target:page+1,after:next,trigger:ui('ref-next')});});
 return {detail,sync,suspend,reset,hasWork:()=>!!pending};
}
