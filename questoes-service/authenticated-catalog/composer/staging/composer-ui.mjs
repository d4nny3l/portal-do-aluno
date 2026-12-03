const $=id=>document.getElementById(id), stage=$('composer'), scope=$('scope'), title=$('draft-title'), points=$('draft-slots');
const id=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u, uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const fields=['institutionId','classId','periodId'];
const fmt=g=>fields.map(k=>g[k]).join(' · ');
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
let grants=[],active=null,model=null,dirty=false,busy=false,pending=null,stopping=false,heartbeat=false,stamp=0,lookupStamp=0,cursor=null,lease=null,paused=false;
const allowed=g=>g&&fields.every(k=>typeof g[k]==='string'&&id.test(g[k]));
const allowedRef=q=>q&&typeof q.id==='string'&&id.test(q.id)&&Number.isSafeInteger(q.revision)&&q.revision>0;
function status(target,text,icon){
 const n=$(target);n.querySelector('span').textContent=text;n.querySelector('use').setAttribute('href','/stage/assets/icons.svg#'+icon);
}
const draftStatus=(s,icon='v2-clock')=>status('draft-state',s,icon);
const searchStatus=s=>$('lookup-status').textContent=s;
function pickerClear(){lookupStamp++;cursor=null;$('picker').replaceChildren();$('chooser-pages').hidden=true;searchStatus('');}
function wipeDraft(){
 model=null;dirty=false;busy=false;pending=null;title.value='';$('draft-id').textContent='';points.replaceChildren();$('draft-body').hidden=true;
 $('create').reset();$('reopen').reset();draftStatus('Crie ou reabra um rascunho.');
}
function drop(text){
 stamp++;active=null;grants=[];lease=null;paused=false;$('verify-access').hidden=true;scope.replaceChildren(new Option('Selecione o escopo',''));$('composer-scope').textContent='';$('composer-scope').hidden=true;
 $('lookup').reset();pickerClear();wipeDraft();stage.hidden=true;$('stage-entry').hidden=true;$('stage-logout').hidden=true;
 status('stage-status',text,'v2-lock');
}
async function api(path,{params=null,body}={}){
 const u=new URL('/stage/api/'+path,location.origin);
 if(params)for(const [k,v]of Object.entries(params))u.searchParams.set(k,String(v));
 const r=await fetch(u,{credentials:'same-origin',redirect:'error',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...(lease?{'X-Composer-Session':lease}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const packet=await r.json().catch(()=>null);
 if(!r.ok||!packet)throw Object.assign(Error(packet?.error??'composer_unavailable'),{status:r.status});
 return packet;
}
function lost(e){
 if([401,403].includes(e?.status)||['composer_disabled','catalog_disabled'].includes(e?.message)){
   drop(e.status===401?'Sessão encerrada.':e.status===403?'Acesso ao montador não autorizado.':'Montador indisponível.');
   return true;
 }
 return false;
}
function pause(){
 paused=true;lookupStamp++;stage.hidden=true;$('verify-access').hidden=false;$('stage-entry').hidden=true;
 status('stage-status','Acesso não confirmado. Alterações ficam nesta aba até reconectar.','v2-clock');controls();
}
async function refresh(){
 if(stopping||heartbeat)return;
 heartbeat=true;const ticket=stamp;
 try{
   const result=await api('composer/availability');
   const g=await api('grants');
   const proof=await api('composer/availability');
   if(ticket!==stamp||stopping)return;
   if(typeof proof.lease!=='string'||!/^[-_A-Za-z0-9]{43}$/u.test(proof.lease)||proof.lease!==result.lease){drop('A sessão mudou. Verifique o acesso novamente.');return;}
   if(lease&&lease!==proof.lease){drop('A sessão mudou. O rascunho foi fechado.');return;}
   if(result.available!==true||proof.available!==true||!Array.isArray(g.grants)||!g.grants.length||!g.grants.every(allowed)){drop('Acesso ao montador não autorizado.');return;}
   if(JSON.stringify(g.grants)!==JSON.stringify(grants)){
     if(active&&!g.grants.some(x=>fmt(x)===fmt(active))){drop('O escopo anterior não está mais autorizado.');return;}
     grants=g.grants;
     scope.replaceChildren(new Option('Selecione o escopo',''),...grants.map((x,i)=>new Option(fmt(x),String(i))));
     scope.value=active?String(grants.findIndex(x=>fmt(x)===fmt(active))):'';
   }
   lease=proof.lease;paused=false;$('verify-access').hidden=true;
   stage.hidden=false;$('stage-entry').hidden=false;$('stage-logout').hidden=false;
   status('stage-status','Acesso confirmado · rascunho privado','v2-check-circle');controls();
 }catch(e){if(ticket===stamp&&!stopping&&!lost(e))pause();}
 finally{heartbeat=false;}
}
function controls(){
 scope.disabled=paused||busy||dirty||Boolean(pending);
 for(const x of ['create','reopen'])for(const n of $(x).elements)n.disabled=!active||busy||dirty||Boolean(pending);
 for(const n of $('lookup').elements)n.disabled=!active||busy||Boolean(pending);
 for(const n of [...$('picker').querySelectorAll('button'),...points.querySelectorAll('button,input')])
   n.disabled=busy||Boolean(pending)||!model||n.dataset.limit==='1';
 $('more').disabled=busy||Boolean(pending)||!cursor;
 title.disabled=!model||busy||Boolean(pending);
 $('save').disabled=paused||busy||Boolean(pending)||!model||!dirty;
 $('retry').hidden=!pending||busy;$('retry').disabled=paused||busy;
 $('recover').hidden=!dirty||!model||Boolean(pending);$('recover').disabled=busy;
}
scope.addEventListener('change',()=>{
 stamp++;active=scope.value===''?null:grants[Number(scope.value)];pickerClear();wipeDraft();$('lookup').reset();
 $('composer-scope').textContent=active?'Escopo em uso: '+fmt(active):'';$('composer-scope').hidden=!active;
 controls();
});
function flagDirty(){
 dirty=true;draftStatus('Alterações não salvas.');controls();
}
function number(s){
 if(!/^\d{1,4}(?:[,.]\d{1,3})?$/u.test(s))return null;
 const [a,b='']=s.split(/[,.]/u), n=Number(a)*1000+Number(b.padEnd(3,'0'));
 return n>0&&n<=1000000?n:null;
}
const formatted=n=>(n/1000).toLocaleString('pt-BR',{useGrouping:false,maximumFractionDigits:3});
function action(text,fun,blocked=false){
 const b=el('button',text);b.className='stage-secondary';b.type='button';b.dataset.limit=blocked?'1':'0';
 b.addEventListener('click',fun);return b;
}
function renderSlots(focusId=null){
 points.replaceChildren();
 if(!model?.slots.length)points.append(el('li','Adicione questões do catálogo.'));
 for(const [i,s] of model?.slots.entries()??[]){
   const row=el('li');row.dataset.slot=s.slotId;const heading=el('strong','Questão '+(i+1)+' · '+s.questionId+' · revisão '+s.revision);
   row.append(heading);
   if(s.availability==='unavailable'){
     const hint=el('p','Revisão indisponível. Remova este vínculo para salvar.');hint.className='stage-helper';
     const icon=document.createElementNS('http://www.w3.org/2000/svg','svg'), use=document.createElementNS(icon.namespaceURI,'use');
     icon.setAttribute('aria-hidden','true');use.setAttribute('href','/stage/assets/icons.svg#v2-lock');icon.append(use);hint.prepend(icon,' ');row.append(hint);
   }
   const label=el('label','Pontos da questão '+(i+1)), input=el('input');label.htmlFor='point-'+s.slotId;input.id=label.htmlFor;
   input.inputMode='decimal';input.maxLength=8;input.value=s.raw;input.addEventListener('input',()=>{s.raw=input.value;input.removeAttribute('aria-invalid');flagDirty();});
   const buttons=el('div');buttons.className='composer-actions';
   const move=(j)=>{const [picked]=model.slots.splice(i,1);model.slots.splice(j,0,picked);flagDirty();renderSlots(s.slotId);};
   buttons.append(action('Subir questão '+(i+1),()=>move(i-1),i===0),action('Descer questão '+(i+1),()=>move(i+1),i===model.slots.length-1),
     action('Remover questão '+(i+1),()=>{model.slots.splice(i,1);flagDirty();renderSlots(model.slots[Math.min(i,model.slots.length-1)]?.slotId);if(!model.slots.length)$('draft-heading').focus();}));
   row.append(label,input,buttons);points.append(row);
 }
 controls();
 if(focusId)$('point-'+focusId)?.focus();
}
function add(q){
 if(!model||busy||pending||paused)return;
 if(model.slots.length>=24){draftStatus('O rascunho comporta até 24 questões.','v2-circle-x');return;}
 const slotId=crypto.randomUUID();model.slots.push({slotId,questionId:q.id,revision:q.revision,raw:'1',availability:'active'});flagDirty();renderSlots(slotId);
}
async function browse(after=null){
 if(!active||busy||pending||paused)return;const gen=stamp,seq=++lookupStamp;
 const params={...active,limit:3};const q=$('lookup-text').value.trim();if(q)params.q=q;if(after)params.cursor=after;
 searchStatus('Pesquisando…');$('picker').replaceChildren();$('chooser-pages').hidden=true;cursor=null;
 try{
   const r=await api('catalog/search',{params});if(gen!==stamp||seq!==lookupStamp||paused)return;
   if(!allowed(r.scope)||fmt(r.scope)!==fmt(active)||!Array.isArray(r.items)||!r.items.every(x=>allowedRef(x)&&typeof x.title==='string'&&x.title.length<=160))throw Error('protocol');
   for(const x of r.items){
     const row=el('li');row.append(el('strong',x.title),el('p',x.id+' · revisão '+x.revision),action('Adicionar '+x.title,()=>add(x)));$('picker').append(row);
   }
   cursor=typeof r.cursor==='string'?r.cursor:null;$('chooser-pages').hidden=!cursor;
   searchStatus(r.items.length?(!model?'Crie ou reabra um rascunho para adicionar.':r.items.length+' questões nesta página.'):'Nenhuma questão ativa encontrada.');
   controls();
 }catch(e){if(gen===stamp&&seq===lookupStamp&&!lost(e))searchStatus('Não foi possível pesquisar. Tente novamente.');}
}
$('lookup').addEventListener('submit',e=>{e.preventDefault();void browse();});
$('lookup-text').addEventListener('input',pickerClear);
$('more').addEventListener('click',()=>void browse(cursor));
function fromServer(r,c){
 if(r?.id!==c||!Number.isSafeInteger(r.version)||typeof r.title!=='string'||!Array.isArray(r.slots)||r.slots.length>24||
  !r.slots.every(s=>uuid.test(s.slotId)&&allowedRef({id:s.questionId,revision:s.revision})&&Number.isSafeInteger(s.pointsMills)&&s.pointsMills>0&&s.pointsMills<=1000000&&['active','unavailable'].includes(s.availability)))throw Error('protocol');
 model={...r,slots:r.slots.map(s=>({...s,raw:formatted(s.pointsMills)}))};
 title.value=r.title;$('draft-id').textContent=r.id;$('draft-code').value=r.id;
 $('draft-body').hidden=false;dirty=false;renderSlots();
}
function leaseFocus(trigger){
 if(!trigger||document.activeElement!==trigger)return {owns:()=>false,close(){}};
 let owned=true;
 const focus=e=>{if(e.target!==trigger&&e.target!==document.body)owned=false;};
 const pointer=e=>{if(!trigger.contains(e.target))owned=false;};
 const tab=e=>{if(e.key==='Tab')owned=false;};
 document.addEventListener('focusin',focus,true);document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',tab,true);
 return {owns:()=>owned&&[trigger,document.body].includes(document.activeElement),close(){
   document.removeEventListener('focusin',focus,true);document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',tab,true);
 }};
}
async function reopen(c,{recover=false,trigger=null}={}){
 if(!active||busy||pending||paused)return;
 if(!uuid.test(c)){draftStatus('Informe um código de rascunho válido.','v2-circle-x');return;}
 const gen=stamp, focus=leaseFocus(trigger);busy=true;controls();draftStatus('Abrindo rascunho…');
 try{const r=await api('composer/draft',{params:{...active,id:c}});if(gen!==stamp||paused)return;
   fromServer(r.draft,c);draftStatus('Versão '+model.version+' reaberta.','v2-check-circle');
   if(focus.owns())$('draft-heading').focus();
 }catch(e){if(gen===stamp&&!lost(e))draftStatus(e.status===404?'Rascunho não encontrado neste escopo.':recover?'A recuperação falhou; suas alterações continuam aqui.':'Não foi possível reabrir.','v2-circle-x');}
 finally{focus.close();if(gen===stamp){busy=false;controls();}}
}
$('reopen').addEventListener('submit',e=>{e.preventDefault();void reopen($('draft-code').value.trim(),{trigger:e.submitter});});
$('recover').addEventListener('click',()=>{if(model&&confirm('Descartar alterações locais e recuperar a versão salva?'))void reopen(model.id,{recover:true,trigger:$('recover')});});
title.addEventListener('input',()=>{if(model){model.title=title.value;flagDirty();}});
async function transmit(trigger){
 if(!pending||busy||!active||paused)return;
 const gen=stamp, x=pending, focus=leaseFocus(trigger);busy=true;controls();draftStatus('Confirmando gravação…');
 try{
   const r=await api('composer/'+x.route,{params:active,body:x.body});if(gen!==stamp)return;
   if(paused)throw Error('authority_pending');
   const receipt=r.receipt;
   if(!receipt||receipt.id!==x.body.id||receipt.requestId!==x.body.requestId||receipt.version!==x.body.expectedVersion+1)throw Error('protocol');
   if(x.route==='create'){
     const opened=await api('composer/draft',{params:{...active,id:receipt.id}});if(gen!==stamp)return;if(paused)throw Error('authority_pending');
     fromServer(opened.draft,receipt.id);$('create-title').value='';
   }else{
     model.version=receipt.version;model.title=x.body.title;title.value=model.title;dirty=false;
     for(const [i,s]of model.slots.entries()){s.pointsMills=x.body.slots[i].pointsMills;s.raw=formatted(s.pointsMills);}
     renderSlots();
   }
   pending=null;
   draftStatus('Salvo · versão '+receipt.version,'v2-check-circle');
   if(focus.owns())$('draft-heading').focus();
 }catch(e){
   if(gen!==stamp||lost(e))return;
   if(e.status===409||e.status===400||e.status===404){
     pending=null;
     const text=e.message==='version_conflict'?'Conflito: outra sessão salvou uma versão mais nova. Suas alterações continuam aqui.':
      e.message==='inactive_reference'?'Existe uma revisão indisponível. Suas alterações continuam aqui.':
      e.message==='draft_capacity'?'Limite de rascunhos neste escopo atingido.':'O servidor recusou a gravação.';
     draftStatus(text,'v2-circle-x');
   }else draftStatus('Gravação não confirmada. Tente confirmar a mesma operação.','v2-circle-x');
 }finally{
  const owns=focus.owns();focus.close();
  if(gen===stamp){busy=false;controls();if(pending&&!paused&&owns)$('retry').focus();}
 }
}
$('create').addEventListener('submit',e=>{
 e.preventDefault();if(!active||dirty||busy||pending||paused)return;
 const name=$('create-title').value.trim().normalize('NFC');
 if(!name){draftStatus('Informe o título do novo rascunho.','v2-circle-x');return;}
 pending={route:'create',body:{id:crypto.randomUUID(),requestId:crypto.randomUUID(),expectedVersion:0,title:name,slots:[]}};void transmit(e.submitter);
});
$('retry').addEventListener('click',()=>void transmit($('retry')));
$('verify-access').addEventListener('click',()=>void refresh());
$('save').addEventListener('click',()=>{
 if(pending||!model||!dirty||busy||paused)return;
 const name=title.value.trim().normalize('NFC');if(!name){draftStatus('Informe o título do rascunho.','v2-circle-x');title.focus();return;}
 const slots=[];
 for(const s of model.slots){
   const n=number(s.raw);if(n===null){
     draftStatus('Informe pontos de 0,001 a 1.000, com até três casas decimais.','v2-circle-x');
     const field=$('point-'+s.slotId);field.setAttribute('aria-invalid','true');field.focus();return;
   }
   if(s.availability==='unavailable'){draftStatus('Remova a revisão indisponível antes de salvar.','v2-circle-x');return;}
   slots.push({slotId:s.slotId,questionId:s.questionId,revision:s.revision,pointsMills:n});
 }
 pending={route:'save',body:{id:model.id,requestId:crypto.randomUUID(),expectedVersion:model.version,title:name,slots}};void transmit($('save'));
});
$('stage-logout').addEventListener('click',async()=>{
 if((dirty||pending)&&!confirm('Sair e deixar as alterações não confirmadas?'))return;
 stopping=true;drop('Encerrando a sessão…');
 try{const r=await fetch('/stage/api/logout',{method:'POST',credentials:'same-origin'});if(!r.ok)throw Error();drop('Sessão encerrada.');}
 catch{drop('Montador fechado; o servidor não confirmou a saída.');}
});
window.addEventListener('focus',()=>void refresh());
window.addEventListener('pageshow',e=>{if(e.persisted){drop('Verificando acesso…');document.visibilityState==='visible'&&void refresh();}});
window.addEventListener('beforeunload',e=>{if(dirty||pending){e.preventDefault();e.returnValue='';}});
void refresh();setInterval(()=>{if(document.visibilityState==='visible')void refresh();},3000);
