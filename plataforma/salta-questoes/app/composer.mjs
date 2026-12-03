import {make,spellStatus,focusIn,focusLease} from './view.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
function mills(v){
 if(!/^\d{1,4}(?:[,.]\d{1,3})?$/u.test(v))return null;
 const [a,b='']=v.split(/[,.]/u),n=Number(a)*1000+Number(b.padEnd(3,'0'));
 return n>0&&n<=1000000?n:null;
}
const format=n=>(n/1000).toLocaleString('pt-BR',{useGrouping:false,maximumFractionDigits:3});
export function composer({ui,api,scope,onChange,composerV2}){
 let model=null,dirty=false,pending=null,waiting=false,mark=0;
 const status=t=>spellStatus(ui('draft-status'),t);
 function controls(){
   const blocked=waiting||!!pending||!scope();
   for(const group of ['create','reopen'])for(const field of ui(group).elements)field.disabled=blocked||dirty;
   for(const field of ui('slots').querySelectorAll('input,button'))field.disabled=blocked||field.dataset.limit==='1';
   ui('title').disabled=blocked||!model;ui('save').disabled=blocked||!model||!dirty||((model.lane===2||model.slots.some(s=>s.attachment==='text-v2'))&&!composerV2());
   ui('discard').hidden=!dirty||!model||!!pending;ui('discard').disabled=waiting;
   ui('retry').hidden=!pending||waiting;
   onChange();
 }
 function reset(){
   mark++;model=null;dirty=false;pending=null;waiting=false;ui('draft').hidden=true;
   ui('title').value='';ui('code').textContent='';ui('slots').replaceChildren();ui('create').reset();ui('reopen').reset();
   status('Crie ou reabra um rascunho.');controls();
 }
 function modified(){
   dirty=true;status('Alterações não salvas.');controls();
 }
 function action(text,fn,blocked=false){
   const b=make('button',text,'qapp-secondary');b.type='button';b.dataset.limit=blocked?'1':'0';b.addEventListener('click',fn);return b;
 }
 function rows(focus=null){
   ui('slots').replaceChildren();
   for(const [i,x]of model?.slots.entries()??[]){
     const li=make('li'),s=make('p','Questão '+(i+1)+' · '+x.questionId+' · revisão '+x.revision,'qapp-help');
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
   model={...d,lane:extended?d.lane:1,slots:d.slots.map(s=>({...s,raw:format(s.pointsMills)}))};ui('draft').hidden=false;
   ui('title').value=model.title;ui('code').textContent=model.id;ui('code-input').value=model.id;
   dirty=false;rows();
 }
 async function reopen(code,trigger){
   if(!scope()||waiting||pending)return;
   if(!uuid.test(code)){status('Informe o código do rascunho.');return;}
   const ticket=mark,here=scope(),focus=focusLease(trigger);waiting=true;controls();status('Abrindo rascunho…');
   try{
     const extended=composerV2();
     const r=await api(extended?'draft-v2':'draft',{params:{...here,id:code}});
     if(ticket===mark){accepted(r.draft,code,extended);status('Versão '+model.version+' reaberta.');if(focus.owns())focusIn(ui('composer'));}
   }catch(e){if(ticket===mark)status(e.message==='draft_requires_v2'?'Este rascunho requer o acesso aos formatos ampliados.':e.status===404?'Rascunho não encontrado neste escopo.':'Não foi possível reabrir este rascunho.');}
   finally{focus.close();if(ticket===mark){waiting=false;controls();}}
 }
 async function transmit(trigger){
   if(waiting||!pending||!scope())return;
   const ticket=mark,x=pending,here=scope(),focus=focusLease(trigger);waiting=true;controls();status('Confirmando gravação…');
   try{
     const r=await api(x.path,{params:here,body:x.body});
     if(ticket!==mark)return;
     const receipt=r.receipt;
     if(receipt?.id!==x.body.id||receipt.requestId!==x.body.requestId||receipt.version!==x.body.expectedVersion+1)throw Error('draft_protocol');
     if(x.path.endsWith('/create')){
       const d=await api('draft',{params:{...here,id:receipt.id}});if(ticket!==mark)return;
       accepted(d.draft,receipt.id,false);ui('new-title').value='';
     }else{
       model.version=receipt.version;if(x.path==='draft-v2/save')model.lane=2;model.title=x.body.title;ui('title').value=model.title;
       for(const [i,s]of model.slots.entries()){s.pointsMills=x.body.slots[i].pointsMills;s.raw=format(s.pointsMills);}
       dirty=false;rows();
     }
     pending=null;status('Salvo · versão '+receipt.version);
     if(focus.owns())focusIn(ui('composer'));
   }catch(e){
     if(ticket!==mark)return;
     if([400,404,409].includes(e.status)){
       pending=null;status(e.message==='version_conflict'?'Conflito de versão. Suas alterações foram mantidas.':
         e.message==='draft_requires_v2'?'O rascunho foi atualizado em outra sessão. Suas alterações foram mantidas.':
         e.message==='inactive_reference'?'Uma revisão ficou indisponível. Suas alterações foram mantidas.':'O servidor recusou a gravação.');
     }else status('Gravação não confirmada. Confirme a mesma operação.');
   }finally{
     const owns=focus.owns();focus.close();
     if(ticket===mark){waiting=false;controls();if(pending&&owns)focusIn(ui('retry'));}
   }
 }
 ui('create').addEventListener('submit',e=>{
   e.preventDefault();if(!scope()||waiting||pending||dirty)return;
   const title=ui('new-title').value.normalize('NFC').trim();if(!title){status('Informe o título do rascunho.');return;}
   pending={path:'draft/create',body:{id:crypto.randomUUID(),requestId:crypto.randomUUID(),expectedVersion:0,title,slots:[]}};void transmit(e.submitter);
 });
 ui('reopen').addEventListener('submit',e=>{e.preventDefault();if(!dirty)void reopen(ui('code-input').value.trim(),e.submitter);});
 ui('retry').addEventListener('click',()=>void transmit(ui('retry')));
 ui('discard').addEventListener('click',()=>{if(model&&confirm('Descartar suas alterações e recuperar a versão salva?'))void reopen(model.id,ui('discard'));});
 ui('title').addEventListener('input',()=>{if(model){model.title=ui('title').value;modified();}});
 ui('save').addEventListener('click',()=>{
   if(!scope()||waiting||pending||!model||!dirty)return;
   const title=ui('title').value.normalize('NFC').trim();if(!title){status('Informe o título do rascunho.');ui('title').focus();return;}
   const slots=[];
   for(const s of model.slots){
     if(s.availability==='unavailable'){status('Remova a revisão indisponível antes de salvar.');return;}
     const pts=mills(s.raw);
     if(pts===null){const field=document.getElementById('qapp-point-'+s.slotId);field.setAttribute('aria-invalid','true');field.focus();
       status('Informe de 0,001 a 1.000 pontos, com até três casas decimais.');return;}
     slots.push({slotId:s.slotId,questionId:s.questionId,revision:s.revision,pointsMills:pts});
   }
   const upgrade=model.lane===1&&model.slots.some(s=>s.attachment==='text-v2'),extended=upgrade||model.lane===2;
   if(extended&&!composerV2()){status('Os formatos ampliados estão indisponíveis. Suas alterações foram mantidas.');return;}
   if(upgrade&&!confirm('Salvar com formatos ampliados? Este rascunho deixará de abrir no modo anterior.'))return;
   pending={path:extended?'draft-v2/save':'draft/save',body:{id:model.id,requestId:crypto.randomUUID(),expectedVersion:model.version,title,slots,...(extended?{upgrade}:{})}};void transmit(ui('save'));
 });
 function mayAttach(){return !!scope()&&!!model&&!waiting&&!pending&&model.slots.length<24;}
 function attach(q,attachment){
   if(!mayAttach())return;
   const slotId=crypto.randomUUID();model.slots.push({slotId,questionId:q.id,revision:q.revision,availability:'active',raw:'1',attachment});
   modified();rows(slotId);
 }
 return {reset,attach,mayAttach,controls,hasWork:()=>dirty||!!pending,isWaiting:()=>waiting};
}
