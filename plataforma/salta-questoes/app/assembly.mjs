import {make,spellStatus,focusIn,focusLease} from './view.mjs';
const same=(a,b)=>!!a&&!!b&&a.id===b.id&&a.version===b.version&&a.lane===b.lane;
const names={facil:'Fácil',media:'Média',dificil:'Difícil',avancada:'Avançada'};
function mill(raw){
 if(!/^\d{1,4}(?:[,.]\d{1,3})?$/u.test(raw))return null;
 const [whole,part='']=raw.split(/[,.]/u),n=Number(whole)*1000+Number(part.padEnd(3,'0'));return n>0&&n<=1000000?n:null;
}
const f=n=>(n/1000).toLocaleString('pt-BR',{maximumFractionDigits:3,useGrouping:false});
export function autoAssembly({ui,api,scope,enabled,draft}){
 let optionScope=null,options=null,run=0,stamp=0,key=0,rows=[],proposal=null,previewBase=null,waiting=false,pending=null,lock=null,previewRead=null,applyRead=null,knownReceipt=null,formatV2=true;
 const status=t=>spellStatus(ui('auto-status'),t);
 const allowed=()=>enabled()&&!!scope();
 function controls(){
   const ok=allowed(),settled=draft.baseForAssembly();
   ui('auto').hidden=!ok;
   ui('auto-help').textContent=settled?'Matemática · questões oficiais verificadas. A prévia não altera o rascunho.':
     'Matemática · questões oficiais verificadas. Abra um rascunho salvo e confirme suas alterações para começar.';
   for(const el of ui('auto-form').elements)el.disabled=!ok||!settled||!!pending||(el.type==='submit'&&waiting)||
    (el.dataset.limit==='add'&&rows.length>=12)||(el.dataset.limit==='remove'&&rows.length===1);
   ui('auto-add').disabled=!ok||!settled||!!pending||rows.length>=12;
   ui('auto-apply').hidden=!proposal?.complete||!!pending;
   ui('auto-apply').disabled=!ok||waiting||!same(settled,proposal?.base)||(proposal?.requiresUpgrade&&!formatV2);
   ui('auto-retry').hidden=!pending||waiting;
   ui('auto-retry').disabled=!ok||(!formatV2&&pending?.requiresV2);
 }
 function clearPreview(){
   run++;previewRead?.abort();previewRead=null;previewBase=null;waiting=false;proposal=null;
   ui('auto-result').hidden=true;ui('auto-counts').replaceChildren();ui('auto-items').replaceChildren();
 }
 function changed(){
   if(pending)return;
   clearPreview();status('Ajuste os critérios e gere uma nova prévia.');controls();
 }
 function field(wrap,label,x,type='input'){
   const id='qapp-auto-q-'+key+'-'+x;
   const l=make('label',label),n=make(type);l.htmlFor=id;n.id=id;wrap.append(l,n);return n;
 }
 function add(trigger){
   const box=make('fieldset'),heading=make('legend');
   ++key;box.append(heading);
   const count=field(box,'Quantidade','qty');count.type='number';count.min='1';count.max='24';count.required=true;count.value='1';
   const topic=field(box,'Conteúdo (identificador do catálogo)','topic');topic.maxLength=64;
   const listed=make('datalist');listed.id='qapp-auto-topics-'+key;topic.setAttribute('list',listed.id);box.append(listed);
   const difficulty=field(box,'Dificuldade','difficulty','select');difficulty.append(new Option('Qualquer',''),...Object.entries(names).map(([v,k])=>new Option(k,v)));
   const skill=field(box,'Habilidade BNCC verificada','skill','select');
   const manual=make('details'),summary=make('summary','Informar a referência BNCC completa');manual.append(summary);
   const code=field(manual,'Código BNCC','code'),matrix=field(manual,'Matriz BNCC','matrix'),revision=field(manual,'Revisão da matriz','revision');
   for(const input of [code,matrix,revision])input.maxLength=150;
   box.append(manual);
   const remove=make('button','Remover critério','qapp-secondary');remove.type='button';remove.dataset.limit='remove';box.append(remove);
   const r={box,heading,count,topic,listed,difficulty,skill,manual,code,matrix,revision,remove};rows.push(r);
   remove.addEventListener('click',()=>{const i=rows.indexOf(r);rows=rows.filter(x=>x!==r);box.remove();number();changed();focusIn(rows[Math.min(i,rows.length-1)].count);});
   skill.addEventListener('change',()=>{code.value='';matrix.value='';revision.value='';});
   for(const input of [code,matrix,revision])input.addEventListener('input',()=>{skill.value='';});
   ui('auto-criteria').append(box);number();fill(r);
   if(trigger){changed();focusIn(count);}
 }
 function number(){for(const [i,row]of rows.entries()){row.heading.textContent='Critério '+(i+1);row.remove.textContent='Remover critério '+(i+1);}}
 function fill(r){
   const previous=r.skill.value;
   r.listed.replaceChildren(...(options?.topics??[]).map(s=>new Option(s,s)));
   r.skill.replaceChildren(new Option('Qualquer habilidade',''),...(options?.skills??[]).map(s=>new Option(s.code+' · '+s.matrix+' · '+s.revision,JSON.stringify(s))));
   if([...r.skill.options].some(x=>x.value===previous))r.skill.value=previous;
 }
 async function load(){
   const here=scope(),t=stamp;
   try{
     const o=await api('assembly/options',{params:here});
     if(t!==stamp||here!==scope()||!allowed())return;
     if(!Array.isArray(o.topics)||!Array.isArray(o.skills))throw Error('assembly_options');
     options=o;for(const r of rows)fill(r);
   }catch(err){
     if(t!==stamp||here!==scope()||!allowed())return;
     if(err.message==='assembly_pool_bound')status('Catálogo amplo. Informe conteúdo ou a referência BNCC completa para refinar.');
     else status('Não foi possível carregar opções. Você pode informar o conteúdo e a referência BNCC completa.');
   }
 }
 function reset(){
   stamp++;applyRead?.abort();applyRead=null;const held=lock;lock=null;pending=null;knownReceipt=null;optionScope=null;options=null;
   clearPreview();ui('auto-criteria').replaceChildren();ui('auto-form').reset();rows=[];add();status('Nenhuma prévia gerada.');draft.unlockAssembly(held);controls();
 }
 function suspend(){
   stamp++;optionScope=null;
   if(pending){applyRead?.abort();applyRead=null;waiting=false;status('Aplicação não confirmada. Confirme o mesmo pedido após recuperar o acesso.');}
   else clearPreview();
   controls();
 }
 function sync(v2=true){
   const modeChanged=formatV2!==v2;formatV2=v2;
   if(!allowed()){controls();return;}
   if(modeChanged){optionScope=null;if(!v2&&pending?.requiresV2)applyRead?.abort();}
   if(scope()!==optionScope){optionScope=scope();void load();}
   if(!pending&&((previewBase&&(modeChanged||!same(draft.baseForAssembly(),previewBase)))||
      (proposal&&(!same(draft.baseForAssembly(),proposal.base)||(proposal.requiresUpgrade&&!formatV2)))))changed();
   controls();
 }
 function payload(base){
   const pointsMills=mill(ui('auto-points').value.trim());if(!pointsMills)throw Error('Informe de 0,001 a 1.000 pontos por questão.');
   const quotas=rows.map(r=>{
     const q=Number(r.count.value),topic=r.topic.value.trim().toLowerCase();
     if(!Number.isSafeInteger(q)||q<1||q>24)throw Error('Informe a quantidade de cada critério.');
     if(topic&&!/^[a-z][a-z0-9-]{0,63}$/u.test(topic))throw Error('Use o identificador de conteúdo que aparece no catálogo.');
     const data=[r.code.value.trim().toUpperCase(),r.matrix.value.trim(),r.revision.value.trim()];
     if(data.some(Boolean)&&!data.every(Boolean))throw Error('Informe código, matriz e revisão da habilidade.');
     const skill=r.skill.value?JSON.parse(r.skill.value):data.every(Boolean)?{system:'bncc',code:data[0],matrix:data[1],revision:data[2]}:null;
     return {count:q,topic:topic||null,difficulty:r.difficulty.value||null,skill};
   });
   if(quotas.reduce((s,x)=>s+x.count,0)>24)throw Error('A seleção pode ter até 24 questões, incluindo as já guardadas no rascunho.');
   return {draftId:base.id,version:base.version,discipline:'matematica',pointsMills,quotas};
 }
 function describe(e){
   return ({assembly_pool_bound:'Há mais de 128 candidatas no recorte. Refine os critérios; nenhuma seleção parcial foi feita.',
    assembly_existing_unavailable:'Remova as revisões indisponíveis no rascunho antes de gerar uma prévia.',
    assembly_draft_capacity:'O rascunho comporta até 24 questões, incluindo as que já estão nele.',
    version_conflict:'O rascunho mudou. Reabra a versão salva antes de gerar outra prévia.',
    assembly_preview_expired:'Prévia expirada. Gere outra seleção.',assembly_catalog_changed:'O catálogo mudou. Gere uma nova prévia.',
    assembly_unavailable_reference:'Uma revisão perdeu a disponibilidade. Gere uma nova prévia.',
    draft_requires_v2:'Os formatos ampliados não estão disponíveis neste momento.',
    invalid_assembly_skill:'Confira código, matriz e revisão verificada da habilidade.',
    assembly_newer_head:'A aplicação foi confirmada, mas já existe versão mais recente. Reabra o rascunho para revisar.'
   })[e.message]??'Não foi possível confirmar a montagem automática.';
 }
 async function preview(trigger){
   if(!allowed()||document.hidden||pending||waiting)return;
   const base=draft.baseForAssembly(),here=scope(),mark=stamp;
   if(!base){status('Abra e salve o rascunho antes de gerar a seleção.');return;}
   let body;try{body=payload(base);}catch(x){status(x.message);return;}
   clearPreview();const seq=run,controller=new AbortController(),focus=focusLease(trigger);previewRead=controller;previewBase=base;waiting=true;controls();status('Buscando questões elegíveis…');
   try{
     const r=await api('assembly/preview',{params:here,body,signal:controller.signal});
     if(mark!==stamp||seq!==run||here!==scope()||!same(base,draft.baseForAssembly()))return;
     if(typeof r.complete!=='boolean'||r.complete!==(typeof r.proposal==='string')||!Array.isArray(r.items)||!Array.isArray(r.counts))throw Error('assembly_protocol');
     proposal={...r,base};
     for(const [i,c]of r.counts.entries())ui('auto-counts').append(make('li','Critério '+(i+1)+': '+c.found+' de '+c.requested+' questões'+(c.missing?' · faltam '+c.missing+'.':'.')));
     for(const item of r.items)ui('auto-items').append(make('li',item.title+' · revisão '+item.revision+' · '+f(item.pointsMills)+(item.pointsMills===1000?' ponto.':' pontos.')));
     ui('auto-result').hidden=false;status(r.complete?'Prévia pronta. Revise antes de aplicar.':'Seleção incompleta. Ajuste os critérios ou continue no montador manual.');
     if(focus.owns())focusIn(ui('auto-result-heading'));
   }catch(e){if(mark===stamp&&seq===run&&e.name!=='AbortError')status(describe(e));}
   finally{if(mark===stamp&&seq===run){previewBase=null;waiting=false;controls();}focus.close();}
 }
 async function transmit(trigger){
   if(!allowed()||document.hidden||!pending||waiting||(!formatV2&&pending.requiresV2))return;
   const here=scope(),mark=stamp,choice=pending,controller=new AbortController(),focus=focusLease(trigger);
   applyRead=controller;waiting=true;controls();status('Confirmando aplicação…');
   try{
     if(!knownReceipt){
       const result=await api('assembly/apply',{params:here,body:choice.body,signal:controller.signal});
       if(mark!==stamp||here!==scope())return;
       const p=result.receipt;
       if(p?.id!==choice.base.id||p.version!==choice.base.version+1||p.requestId!==choice.body.requestId)throw Error('assembly_protocol');
       knownReceipt=p;
     }
     await draft.confirmAssembly(lock,knownReceipt,controller.signal);
     if(mark!==stamp||here!==scope())return;
     const n=knownReceipt.version;pending=null;knownReceipt=null;
     clearPreview();status('Seleção aplicada. Rascunho na versão '+n+'.');
     if(focus.owns())focusIn(ui('auto-heading'));
   }catch(e){
     if(mark!==stamp)return;
     if([400,404,409].includes(e.status)){
       pending=null;knownReceipt=null;clearPreview();status(describe(e));
     }else status('Aplicação não confirmada. Confirme o mesmo pedido.');
   }finally{
     if(mark===stamp){
       waiting=false;applyRead=null;
       if(!pending){const held=lock;lock=null;draft.unlockAssembly(held);}
       controls();if(pending&&focus.owns())focusIn(ui('auto-retry'));
     }
     focus.close();
   }
 }
 function apply(){
   if(!allowed()||!proposal?.complete||pending||waiting||!same(proposal.base,draft.baseForAssembly()))return;
   const p=proposal,consentV2=p.requiresUpgrade===true;
   if(consentV2&&(!formatV2||!confirm('Incluir formatos ampliados? Este rascunho deixará de abrir no modo anterior.')))return;
   lock=draft.lockAssembly(p.base);if(!lock){changed();return;}
   pending=Object.freeze({base:p.base,requiresV2:consentV2||p.base.lane===2,body:Object.freeze({proposal:p.proposal,requestId:crypto.randomUUID(),consentV2})});
   void transmit(ui('auto-apply'));
 }
 ui('auto-form').addEventListener('submit',ev=>{ev.preventDefault();void preview(ev.submitter);});
 ui('auto-form').addEventListener('input',changed);ui('auto-form').addEventListener('change',changed);
 ui('auto-add').dataset.limit='add';ui('auto-add').addEventListener('click',()=>add(true));
 ui('auto-apply').addEventListener('click',apply);ui('auto-retry').addEventListener('click',()=>void transmit(ui('auto-retry')));
 add();return {reset,suspend,sync,hasWork:()=>!!pending};
}
