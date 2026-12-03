import {make,spellStatus,focusIn,focusLease} from './view.mjs';
import {autosave,immutableOperation} from './draft-autosave.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
function mills(v){
 if(!/^\d{1,4}(?:[,.]\d{1,3})?$/u.test(v))return null;
 const [a,b='']=v.split(/[,.]/u),n=Number(a)*1000+Number(b.padEnd(3,'0'));
 return n>0&&n<=1000000?n:null;
}
const format=n=>(n/1000).toLocaleString('pt-BR',{useGrouping:false,maximumFractionDigits:3});
export function composer({ui,api,scope,onChange,composerV2,draftRecovery,privateAuthoring,canLeaveAuthor}){
 let model=null,dirty=false,pending=null,waiting=false,mark=0,edit=0,conflict=false,blockedEdit=null,controller=null,listRun=0,listAbort=null,listScope=null,pages=[null],page=0,next=null,assemblyLock=null;
 const scheduler=autosave({ready:()=>!!scope()&&!assemblyLock&&!document.hidden&&draftRecovery()&&!!model&&dirty&&!waiting&&!pending&&!conflict&&blockedEdit!==edit,submit:()=>void save(null,true)});
 const status=t=>spellStatus(ui('draft-status'),t);
 function controls(){
   const blocked=waiting||!!pending||!!assemblyLock||!scope();
   const editingBlocked=!scope()||!!assemblyLock||((waiting||!!pending)&&!(draftRecovery()&&pending?.automatic));
   for(const group of ['create','reopen'])for(const field of ui(group).elements)field.disabled=blocked||dirty;
   for(const field of ui('slots').querySelectorAll('input,button'))field.disabled=editingBlocked||field.dataset.limit==='1';
   ui('title').disabled=editingBlocked||!model;ui('save').disabled=blocked||!model||!dirty||conflict||!!assemblyLock||((model.lane===2||model.slots.some(s=>s.attachment==='text-v2'))&&!composerV2());
   ui('discard').hidden=!dirty||!model||!!pending;ui('discard').disabled=waiting;
   ui('retry').hidden=!pending||waiting;
   ui('retry').disabled=!scope()||(pending?.path.startsWith('authoring/')&&!privateAuthoring())||(pending?.automatic&&!draftRecovery())||(pending?.path.startsWith('draft-v2')&&!composerV2());
   for(const button of ui('draft-list').querySelectorAll('button'))button.disabled=blocked;
   onChange();
 }
 function reset(){
   mark++;edit++;assemblyLock=null;conflict=false;blockedEdit=null;controller?.abort();controller=null;scheduler.cancel();resetList();ui('draft-query').value='';ui('draft-sort').value='recent';model=null;dirty=false;pending=null;waiting=false;ui('draft').hidden=true;
   ui('title').value='';ui('code').textContent='';ui('slots').replaceChildren();ui('create').reset();ui('reopen').reset();
   status('Crie ou reabra um rascunho.');controls();
 }
 function modified(){
   dirty=true;edit++;status(conflict?'Conflito de versão. Suas alterações foram mantidas.':'Alterações não salvas.');controls();scheduler.changed();
 }
 function action(text,fn,blocked=false){
   const b=make('button',text,'qapp-secondary');b.type='button';b.dataset.limit=blocked?'1':'0';b.addEventListener('click',fn);return b;
 }
 function rows(focus=null){
   ui('slots').replaceChildren();
   for(const [i,x]of model?.slots.entries()??[]){
     const li=make('li'),s=make('p',(x.sourceKind==='authored'?'Questão autoral ':'Questão ')+(i+1)+' · '+(x.label??x.questionId)+' · revisão '+x.revision,'qapp-help');
     li.append(s);
     if(x.availability==='unavailable')li.append(make('p','Revisão indisponível. Remova este vínculo para salvar.','qapp-help'));
     const label=make('label','Pontos da questão '+(i+1)),input=make('input');input.id='qapp-point-'+x.slotId;label.htmlFor=input.id;
     input.inputMode='decimal';input.maxLength=8;input.value=x.raw;
     input.addEventListener('input',()=>{x.raw=input.value;input.removeAttribute('aria-invalid');modified();});
     const move=delta=>{const [a]=model.slots.splice(i,1);model.slots.splice(i+delta,0,a);modified();rows(a.slotId);};
     li.append(label,input,action('Subir questão '+(i+1),()=>move(-1),i===0),action('Descer questão '+(i+1),()=>move(1),i===model.slots.length-1),
       action('Remover questão '+(i+1),()=>{model.slots.splice(i,1);modified();rows(model.slots[Math.min(i,model.slots.length-1)]?.slotId);}));
     ui('slots').append(li);
   }
   if(model&&!model.slots.length)ui('slots').append(make('li','Adicione uma questão compatível do catálogo.'));
   controls();
   if(focus){const field=document.getElementById('qapp-point-'+focus);if(field)focusIn(field);}
 }
 function accepted(d,id,extended){
   if(d?.id!==id||!Number.isSafeInteger(d.version)||(extended&&![1,2].includes(d.lane))||typeof d.title!=='string'||!Array.isArray(d.slots)||d.slots.length>24||
       !d.slots.every(s=>uuid.test(s.slotId)&&typeof s.questionId==='string'&&Number.isSafeInteger(s.revision)&&Number.isSafeInteger(s.pointsMills)&&['available','unavailable','active'].includes(s.availability)))throw Error('draft_protocol');
   model={...d,lane:extended?d.lane:1,slotSchema:d.slotSchema??1,slots:d.slots.map(s=>({...s,raw:format(s.pointsMills)}))};ui('draft').hidden=false;
   ui('title').value=model.title;ui('code').textContent=model.id;ui('code-input').value=model.id;
   dirty=false;conflict=false;blockedEdit=null;scheduler.cancel();rows();
 }
 async function getDraft(here,id,signal){
   if(privateAuthoring())return (await api('authoring/draft',{params:{...here,draftId:id},signal})).draft;
   return (await api(composerV2()?'draft-v2':'draft',{params:{...here,id},signal})).draft;
 }
 async function reopen(code,trigger){
   if(!scope()||waiting||pending||code!==model?.id&&!canLeaveAuthor())return;
   if(!uuid.test(code)){status('Informe o código do rascunho.');return;}
   const ticket=mark,here=scope(),focus=focusLease(trigger);waiting=true;scheduler.cancel();controls();status('Abrindo rascunho…');
   try{
     const extended=composerV2()||privateAuthoring();
     const r=await getDraft(here,code);
     if(ticket===mark){accepted(r,code,extended);status('Versão '+model.version+' reaberta.');if(focus.owns())focusIn(ui('composer'));}
   }catch(e){if(ticket===mark)status(e.message==='draft_requires_authored'?'Este rascunho requer autoria privada.':e.message==='draft_requires_v2'?'Este rascunho requer o acesso aos formatos ampliados.':e.status===404?'Rascunho não encontrado neste escopo.':'Não foi possível reabrir este rascunho.');}
   finally{focus.close();if(ticket===mark){waiting=false;controls();}}
 }
 async function transmit(trigger){
   if(waiting||!pending||!scope()||(pending.path.startsWith('authoring/')&&!privateAuthoring())||(pending.path.startsWith('draft-v2')&&!composerV2())||(pending.automatic&&(!draftRecovery()||document.hidden)))return;
   const ticket=mark,x=pending,here=scope(),focus=focusLease(trigger);waiting=true;scheduler.cancel();const own=new AbortController();controller=own;controls();status(x.automatic?'Salvando…':'Confirmando gravação…');
   try{
     const r=await api(x.path,{params:here,body:x.body,signal:own.signal});
     if(ticket!==mark)return;
     const receipt=r.receipt;
     if(receipt?.id!==x.body.id||receipt.requestId!==x.body.requestId||receipt.version!==x.body.expectedVersion+1)throw Error('draft_protocol');
     if(x.path.endsWith('/create')){
       const d=await api('draft',{params:{...here,id:receipt.id}});if(ticket!==mark)return;
       accepted(d.draft,receipt.id,false);ui('new-title').value='';
     }else if(x.automatic){
       const validated=x.path.startsWith('authoring/')?await getDraft(here,receipt.id,own.signal):
         (await api(x.path.startsWith('draft-v2')?'draft-v2':'draft',{params:{...here,id:receipt.id},signal:own.signal})).draft;
       if(ticket!==mark)return;
       if(validated?.id!==receipt.id||!Number.isSafeInteger(validated.version))throw Error('draft_protocol');
       if(validated.version>receipt.version)throw Object.assign(Error('version_conflict'),{status:409});
       const stored=validated.slots?.map(({slotId,questionId,revision,pointsMills,sourceKind})=>({slotId,...(sourceKind?{sourceKind}:{}),questionId,revision,pointsMills}));
       if(validated.version!==receipt.version||validated.title!==x.body.title||JSON.stringify(stored)!==JSON.stringify(x.body.slots))throw Error('draft_protocol');
       model.version=receipt.version;
       if(x.edit===edit){dirty=false;for(const [i,s]of model.slots.entries())s.pointsMills=x.body.slots[i].pointsMills;}
     }else{
       model.version=receipt.version;if(x.path.startsWith('authoring/')){model.lane=r.lane;model.slotSchema=2;}
       else if(x.path==='draft-v2/save')model.lane=2;model.title=x.body.title;ui('title').value=model.title;
       for(const [i,s]of model.slots.entries()){s.pointsMills=x.body.slots[i].pointsMills;s.raw=format(s.pointsMills);if(x.path.startsWith('authoring/'))s.sourceKind=x.body.slots[i].sourceKind;s.authoredPending=false;}
       dirty=false;rows();
     }
     pending=null;status(dirty?'Alterações não salvas.':'Salvo · versão '+receipt.version);
     if(draftRecovery()&&!document.hidden){
       if(ui('library').contains(document.activeElement))spellStatus(ui('list-status'),'Avaliação atualizada. Atualize a lista para ver a nova versão.');
       else void loadList();
     }
     if(!x.automatic&&focus.owns())focusIn(ui('composer'));
   }catch(e){
     if(ticket!==mark)return;
     if([400,404,409].includes(e.status)){
       pending=null;blockedEdit=edit;conflict=['version_conflict','draft_requires_v2'].includes(e.message);status(e.message==='version_conflict'?'Conflito de versão. Suas alterações foram mantidas.':
         e.message==='draft_requires_v2'?'O rascunho foi atualizado em outra sessão. Suas alterações foram mantidas.':
         e.message==='inactive_reference'?'Uma revisão ficou indisponível. Suas alterações foram mantidas.':'O servidor recusou a gravação.');
       if(conflict&&model&&draftRecovery()){
         try{
           const current=await api(composerV2()?'draft-v2':'draft',{params:{...here,id:model.id},signal:own.signal});
           if(ticket===mark&&current.draft?.id===model.id&&Number.isSafeInteger(current.draft.version))
             status('Conflito de versão. Versão '+current.draft.version+' no servidor. Suas alterações foram mantidas.');
         }catch{}
       }
     }else status('Gravação não confirmada. Confirme a mesma operação.');
   }finally{
     const owns=focus.owns();focus.close();
     if(ticket===mark){controller=null;waiting=false;controls();if(pending&&owns)focusIn(ui('retry'));scheduler.schedule();}
   }
 }
 ui('create').addEventListener('submit',e=>{
   e.preventDefault();if(!scope()||waiting||pending||dirty||assemblyLock||!canLeaveAuthor())return;
   const title=ui('new-title').value.normalize('NFC').trim();if(!title){status('Informe o título do rascunho.');return;}
   pending=immutableOperation('draft/create',{id:crypto.randomUUID(),requestId:crypto.randomUUID(),expectedVersion:0,title,slots:[]},edit);void transmit(e.submitter);
 });
 ui('reopen').addEventListener('submit',e=>{e.preventDefault();if(!dirty)void reopen(ui('code-input').value.trim(),e.submitter);});
 ui('retry').addEventListener('click',()=>void transmit(ui('retry')));
 ui('discard').addEventListener('click',()=>{if(model&&confirm('Descartar suas alterações e recuperar a versão salva?'))void reopen(model.id,ui('discard'));});
 ui('title').addEventListener('input',()=>{if(model){model.title=ui('title').value;modified();}});
 function save(trigger,automatic){
   if(!scope()||waiting||pending||!model||!dirty||conflict||(automatic&&(!draftRecovery()||document.hidden)))return;
   const title=ui('title').value.normalize('NFC').trim();if(!title||[...title].length>120||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(title)){blockedEdit=edit;status('Informe um título válido. As alterações não foram salvas.');if(!automatic)focusIn(ui('title'));return;}
   const slots=[],mixed=model.slotSchema===2||model.slots.some(s=>s.sourceKind==='authored'),promote=mixed&&model.slotSchema!==2;
   if(mixed&&!privateAuthoring()){blockedEdit=edit;status('A autoria privada está indisponível.');return;}
   if(automatic&&model.slots.some(s=>s.authoredPending)){blockedEdit=edit;status('Confirme a inclusão ou a troca de revisão no botão Salvar rascunho.');return;}
   for(const s of model.slots){
     if(s.availability==='unavailable'){blockedEdit=edit;status('Remova a revisão indisponível antes de salvar.');return;}
     const pts=mills(s.raw);
     if(pts===null){const field=document.getElementById('qapp-point-'+s.slotId);field.setAttribute('aria-invalid','true');blockedEdit=edit;if(!automatic)focusIn(field);
       status('Informe de 0,001 a 1.000 pontos, com até três casas decimais.');return;}
     slots.push({slotId:s.slotId,...(mixed?{sourceKind:s.sourceKind??'official'}:{}),questionId:s.questionId,revision:s.revision,pointsMills:pts});
   }
   const upgrade=model.lane===1&&model.slots.some(s=>s.attachment==='text-v2'),extended=upgrade||model.lane===2;
   if(extended&&!composerV2()){blockedEdit=edit;status('Os formatos ampliados estão indisponíveis. Suas alterações foram mantidas.');return;}
   if(upgrade&&automatic){blockedEdit=edit;status('Confirme no botão Salvar rascunho para usar formatos ampliados.');return;}
   if(promote&&!confirm('Salvar a revisão autoral neste rascunho? Ele passará a exigir autoria privada.'))return;
   if(upgrade&&!confirm('Salvar com formatos ampliados? Este rascunho deixará de abrir no modo anterior.'))return;
   const root=mixed?'authoring':extended?'draft-v2':'draft';
   pending=immutableOperation(root+'/'+(automatic?'autosave':'save'),{id:model.id,requestId:crypto.randomUUID(),expectedVersion:model.version,title,slots,...(mixed?{promote,upgrade}:extended?{upgrade}:{})},edit,automatic);
   void transmit(trigger);
 }
 ui('save').addEventListener('click',()=>save(ui('save'),false));
 function saveOnEnter(e){if(e.key==='Enter'&&draftRecovery()&&!e.isComposing){e.preventDefault();scheduler.cancel();save(null,true);}}
 ui('title').addEventListener('keydown',saveOnEnter);
 ui('slots').addEventListener('keydown',e=>{if(e.target instanceof HTMLInputElement)saveOnEnter(e);});
 function mayAttach(){return !!scope()&&!!model&&!waiting&&!pending&&!assemblyLock&&model.slots.length<24;}
 function attach(q,attachment){
   if(!mayAttach())return;
   const slotId=crypto.randomUUID();model.slots.push({slotId,questionId:q.id,revision:q.revision,availability:'active',raw:'1',attachment});
   modified();rows(slotId);
 }
 function resetList(){
   listRun++;listAbort?.abort();listAbort=null;listScope=null;pages=[null];page=0;next=null;
   ui('draft-list').replaceChildren();ui('draft-prev').hidden=true;ui('draft-next').hidden=true;
   spellStatus(ui('list-status'),'Selecione um escopo para ver suas avaliações.');
 }
 async function loadList(after=null,target=0,trigger=null){
   if(!draftRecovery()||!scope()||document.hidden)return;
   const here=scope(),n=++listRun,focus=focusLease(trigger);
   listAbort?.abort();listAbort=new AbortController();
   ui('draft-prev').hidden=true;ui('draft-next').hidden=true;
   ui('draft-list').replaceChildren();spellStatus(ui('list-status'),'Carregando avaliações…');
   const q=ui('draft-query').value.trim(),sort=ui('draft-sort').value;
   try{
     const r=await api('drafts',{signal:listAbort.signal,params:{...here,sort,...(q?{q}:{}),...(after?{cursor:after}:{})}});
     if(n!==listRun||here!==scope()||!draftRecovery()||!Array.isArray(r.items)||r.items.length>10)return;
     page=target;pages[page]=after;pages.length=page+1;next=r.cursor;
     for(const x of r.items){
       if(!uuid.test(x.id)||x.status!=='draft'||typeof x.title!=='string'||!Number.isSafeInteger(x.version)||!Number.isSafeInteger(x.itemCount)||
         x.updatedAt!==null&&!Number.isSafeInteger(x.updatedAt))throw Error('draft_list_protocol');
       const item=make('li'),button=action(x.title,()=>{
         if(waiting||pending||assemblyLock||dirty&&!confirm('Descartar alterações não confirmadas para abrir esta avaliação?'))return;
         void reopen(x.id,button);
       });
       const when=x.updatedAt===null?'Data indisponível':new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(x.updatedAt);
       item.append(button,make('p','Rascunho · versão '+x.version+' · '+x.itemCount+(x.itemCount===1?' questão':' questões')+' · '+when,'qapp-help'));
       ui('draft-list').append(item);
     }
     ui('draft-prev').hidden=page===0;ui('draft-next').hidden=!next;
     spellStatus(ui('list-status'),r.items.length?'Rascunhos encontrados. Página '+(page+1)+'.':'Nenhum rascunho encontrado.');
     controls();if(focus.owns())focusIn(ui('library-heading'));
   }catch(e){
     if(n!==listRun||e.name==='AbortError')return;
     ui('draft-list').replaceChildren();
     spellStatus(ui('list-status'),e.status===409?'Lista mudou. Atualize para ver a página inicial.':'Não foi possível carregar suas avaliações.');
     if(focus.owns())focusIn(ui('library-heading'));
   }finally{focus.close();}
 }
 ui('draft-filter').addEventListener('submit',e=>{e.preventDefault();void loadList(null,0,e.submitter);});
 ui('draft-query').addEventListener('input',()=>{resetList();listScope=scope();spellStatus(ui('list-status'),'Atualize a lista para aplicar o filtro.');});
 ui('draft-sort').addEventListener('change',()=>void loadList());
 ui('draft-prev').addEventListener('click',()=>{if(page>0)void loadList(pages[page-1],page-1,ui('draft-prev'));});
 ui('draft-next').addEventListener('click',()=>{if(next)void loadList(next,page+1,ui('draft-next'));});
 function suspend(){scheduler.cancel();resetList();if(pending?.automatic)controller?.abort();}
 function featureChanged(){
   resetList();scheduler.cancel();if(!draftRecovery()&&pending?.automatic)controller?.abort();
 }
 function sync(){
   if(pending?.automatic&&pending.path.startsWith('draft-v2')&&!composerV2())controller?.abort();
   controls();ui('library').hidden=!draftRecovery();
   if(draftRecovery()&&scope()&&listScope!==scope()){
     listScope=scope();void loadList();
   }
   if(!scope()){scheduler.cancel();resetList();}else scheduler.schedule();
 }
 function baseForAssembly(){
   return scope()&&model&&model.slotSchema!==2&&!dirty&&!pending&&!waiting&&!conflict?{id:model.id,version:model.version,lane:model.lane}:null;
 }
 function authorHeader(){return scope()&&model?{id:model.id,version:model.version,slotSchema:model.slotSchema}:null;}
 function authorContext(){return scope()&&model&&!dirty&&!pending&&!waiting&&!conflict&&!assemblyLock?{id:model.id,version:model.version,slots:model.slots.map(({sourceKind,questionId,revision})=>({sourceKind,questionId,revision}))}:null;}
 function attachAuthor(item){
   if(!privateAuthoring()||!model||!scope()||waiting||pending||assemblyLock||conflict)return false;
   const current=model.slots.find(s=>s.sourceKind==='authored'&&s.questionId===item.id);
   if(current){if(current.revision===item.revision)return false;current.revision=item.revision;current.label=item.title;current.authoredPending=true;
    modified();rows(current.slotId);return true;}
   if(model.slots.length>=24)return false;
   const slotId=crypto.randomUUID();model.slots.push({slotId,sourceKind:'authored',questionId:item.id,revision:item.revision,label:item.title,raw:'1',availability:'active',authoredPending:true});
   modified();rows(slotId);return true;
 }
 function sharedPoints(raw){
   if(!model||!scope()||!model.slots.length||pending||waiting||assemblyLock||conflict||mills(raw)===null)return false;
   for(const s of model.slots)s.raw=raw;modified();rows();return true;
 }
 function featureAuthoringOff(){if(model?.slotSchema===2||model?.slots.some(s=>s.sourceKind==='authored')||pending?.path.startsWith('authoring/'))reset();}
 function lockAssembly(expected){
   const b=baseForAssembly();
   if(assemblyLock||!b||b.id!==expected.id||b.version!==expected.version||b.lane!==expected.lane)return null;
   assemblyLock=Symbol('assembly');scheduler.cancel();controls();return assemblyLock;
 }
 function unlockAssembly(lease){if(lease&&assemblyLock===lease){assemblyLock=null;controls();}}
 async function confirmAssembly(lease,receipt,signal){
   const here=scope(),ticket=mark;if(!here||assemblyLock!==lease)throw Error('assembly_context');
   const extended=composerV2(),r=await api(extended?'draft-v2':'draft',{params:{...here,id:receipt.id},signal});
   if(ticket!==mark||assemblyLock!==lease||scope()!==here||document.hidden)throw Error('assembly_context');
   if(r.draft?.version!==receipt.version)throw Object.assign(Error('assembly_newer_head'),{status:409});
   accepted(r.draft,receipt.id,extended);
   status('Salvo · versão '+receipt.version);
   if(draftRecovery()&&!document.hidden)void loadList();
 }
 async function confirmClone(receipt,lease,signal){
   const here=scope(),ticket=mark;
   if(!here||assemblyLock!==lease)throw Error('history_context');
   const latest=await getDraft(here,receipt.id,signal);
   if(ticket!==mark||assemblyLock!==lease||scope()!==here||document.hidden)throw Error('history_context');
   if(latest?.version!==receipt.version)throw Object.assign(Error('history_newer_head'),{status:409});
   accepted(latest,receipt.id,composerV2()||privateAuthoring());
   status('Cópia confirmada na versão '+latest.version+'.');
   if(draftRecovery()&&!document.hidden)void loadList();
 }
 return {confirmClone,reset,attach,mayAttach,controls,sync,suspend,featureChanged,resetList,authorHeader,authorContext,attachAuthor,sharedPoints,featureAuthoringOff,baseForAssembly,lockAssembly,unlockAssembly,confirmAssembly,hasWork:()=>dirty||!!pending||!!assemblyLock,isWaiting:()=>waiting&&!pending?.automatic};
}
