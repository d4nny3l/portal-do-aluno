import {mountLogicalVersions} from './version-preview-ui.mjs';
import {mountDraftAuthor} from './draft-author-ui.mjs';
// Local-only mounted view; loading this module on a deployed origin changes nothing.
if(location.hostname==='127.0.0.1'&&location.protocol==='http:'&&location.pathname==='/__q2/catalogo'){
  void mount();
}
async function mount(){
 const root=document.getElementById('q2-root');
 if(!root)return;
 const $=id=>root.querySelector('#q2-'+id);
 const form=$('search'), storageKey='salta.q2.fixture.references.v1';
 const difficulty={facil:'Fácil',media:'Média',dificil:'Difícil',avancada:'Avançada'};
 const topic={equacoes:'Equações',geometria:'Geometria',estatistica:'Estatística'};
 const maxSelection=15, picks=new Map();
 let draftUI;
 let tag='',items=[],nextCursor=null,query={},history=[null],index=0,expired=false,flight=0,detailFlight=0,retry=null,trigger=null;
 const element=(name,text)=>{const n=document.createElement(name);if(text!=null)n.textContent=text;return n;};
 const icon=name=>{
   const n=document.createElementNS('http://www.w3.org/2000/svg','svg'), use=document.createElementNS(n.namespaceURI,'use');
   n.setAttribute('viewBox','0 0 24 24');n.setAttribute('class','salta6-icon');
   n.setAttribute('aria-hidden','true');n.setAttribute('focusable','false');
   use.setAttribute('href','/__q2/icons.svg#v2-'+name);n.append(use);return n;
 };
 const withIcon=(node,name,text)=>node.replaceChildren(icon(name),document.createTextNode(text));
 const btn=(label,name,act)=>{
   const b=element('button');b.type='button';b.className='secondary';withIcon(b,name,label);
   b.addEventListener('click',()=>act(b));return b;
 };
 const state=(id,name,text)=>withIcon($(id),name,text);
 const save=()=>{try{sessionStorage.setItem(storageKey,JSON.stringify({tag,refs:[...picks.values()].map(({id,revision})=>({id,revision}))}));}catch{}};
 const clearStorage=()=>{try{sessionStorage.removeItem(storageKey);}catch{}};
 const closeDetail=(focus=true)=>{
   detailFlight++;$('detail').hidden=true;$('detail-body').replaceChildren();
   if(focus){if(trigger?.isConnected&&!trigger.disabled)trigger.focus();else $('result-title').focus();}
   trigger=null;
 };
 function expire(){
   if(expired)return;
   expired=true;flight++;closeDetail(false);retry=null;$('retry').hidden=true;
   picks.clear();clearStorage();items=[];nextCursor=null;draftUI?.end();drawList();drawPicks();
   for(const control of form.elements)control.disabled=true;
   $('rows').setAttribute('aria-busy','false');
   state('status','circle-x','Sessão da amostra encerrada. Recarregue para continuar.');
   $('result-title').focus();
 }
 async function request(route,data){
   const response=await fetch('/__q2/'+route,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await response.json();
   if(response.status===401||response.status===403){expire();throw new Error('fixture_auth');}
   if(!response.ok)throw new Error(result.error);
   return result;
 }
 const key=({id,revision})=>id+'@'+revision;
 const label=(x)=>x.title||x.id;
 function pickFocus(ref,action){
   const list=[...$('selected').querySelectorAll('[data-q2-ref]')].filter(x=>x.dataset.q2Ref===ref);
   return list.find(x=>x.dataset.q2Action===action)??list.find(x=>x.dataset.q2Action==='remove');
 }
 function drawPicks(){
   const ul=$('selected'), before=ul.contains(document.activeElement)?document.activeElement:null;
   const previous=before?.dataset.q2Ref, previousAction=before?.dataset.q2Action;
   ul.replaceChildren();
   const count=picks.size;
   state('selection-status',count?'list-checks':'circle-help',count===0?'Nenhuma questão selecionada.':count===1?'1 questão nesta sessão.':count+' questões nesta sessão.');
   for(const p of picks.values()){
     const row=element('li');
     const name=p.status==='valid'?label(p):p.id+' · revisão '+p.revision;
     row.append(element('strong',name));
     if(p.status!=='valid'){
       const note=element('p');note.className='q2-state';
       withIcon(note,p.status==='pending'?'circle-help':'circle-x',p.status==='pending'?'Conferindo revisão…':p.status==='unavailable'?'Revisão indisponível.':'Não foi possível conferir a revisão.');
       row.append(note);
     }
     const ref=key(p);
     const mark=(b,action)=>{b.dataset.q2Ref=ref;b.dataset.q2Action=action;row.append(b);};
     if(p.status==='error')mark(btn('Conferir '+p.id,'search',async()=>{await confirmPick(p);}), 'retry');
     mark(btn('Remover '+p.id,'x',()=>{
       const list=[...picks.keys()], pos=list.indexOf(ref), neighbor=list[pos+1]??list[pos-1];
       picks.delete(ref);save();drawPicks();drawList();
       (neighbor&&pickFocus(neighbor,'remove')||$('selected-title')).focus();
     }), 'remove');
     ul.append(row);
   }
   if(previous)pickFocus(previous,previousAction)?.focus();
   draftUI?.sync();
 }
 async function confirmPick(p){
   const k=key(p);
   try{
     const item=await request('detail',{id:p.id});
     if(!expired&&picks.get(k)===p)picks.set(k,item.revision===p.revision?{...p,title:item.title,status:'valid'}:{...p,title:null,status:'unavailable'});
   }catch(e){
     if(!expired&&picks.get(k)===p)picks.set(k,{...p,title:null,status:e.message==='question_absent'?'unavailable':'error'});
   }
   if(!expired)drawPicks();
 }
 function restore(){
   let payload;
   try{const s=sessionStorage.getItem(storageKey);if(s&&s.length<5000)payload=JSON.parse(s);}catch{}
   if(payload?.tag!==tag||!Array.isArray(payload.refs)){clearStorage();return;}
   for(const ref of payload.refs.slice(0,maxSelection)){
     if(typeof ref?.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(ref.id)||!Number.isSafeInteger(ref.revision)||ref.revision<1)continue;
     picks.set(key(ref),{id:ref.id,revision:ref.revision,status:'pending'});
   }
   drawPicks();
   for(const p of picks.values())void confirmPick(p);
 }
 async function showDetail(item,button){
   trigger=button;const mine=++detailFlight;
   $('detail').hidden=false;$('detail-title').textContent='Enunciado';$('detail-body').replaceChildren();
   $('detail-title').focus();state('detail-state','circle-help','Carregando ficha…');
   try{
     const detail=await request('detail',{id:item.id});
     if(expired||mine!==detailFlight)return;
     if(detail.revision!==item.revision)throw new Error('question_absent');
     $('detail-title').textContent=label(detail);
     $('detail-body').append(...detail.stem.map(x=>element('p',x)));
     state('detail-state','check-circle','Enunciado da revisão '+detail.revision+'.');
   }catch(e){
     if(expired||mine!==detailFlight)return;
     state('detail-state','circle-x',e.message==='question_absent'?'Esta revisão não está disponível.':'Não foi possível carregar a ficha.');
   }
 }
 function drawList(){
   const ul=$('rows');ul.replaceChildren();
   for(const item of items){
     const row=element('li');
     const title=element('h3',label(item));row.append(title);
     const topics=[...new Set(item.classifications.map(c=>topic[c.topic]).filter(Boolean))];
     const meta=element('p',[item.id,...topics,difficulty[item.difficulty]].filter(Boolean).join(' · '));
     meta.className='q2-meta';row.append(meta);
     const action=element('div');action.className='q2-actions';
     const open=btn('Ver enunciado','search',b=>void showDetail(item,b));
     open.setAttribute('aria-label','Ver enunciado de '+item.id);
     const selected=picks.has(key(item));
     const pick=btn(selected?'Selecionada':'Selecionar',selected?'check-circle':'plus',b=>{
       if(picks.has(key(item)))return $('selected-title').focus();
       if(picks.size>=maxSelection){state('selection-status','circle-x','Limite de 15 questões nesta sessão.');$('selected-title').focus();return;}
       const p={id:item.id,revision:item.revision,title:label(item),status:'valid'};
       picks.set(key(item),p);save();drawPicks();
       withIcon(b,'check-circle','Selecionada');b.setAttribute('aria-label','Selecionada '+item.id+', ir para a seleção');
     });
     pick.setAttribute('aria-label',selected?'Selecionada '+item.id+', ir para a seleção':'Selecionar '+item.id);
     action.append(open,pick);row.append(action);ul.append(row);
   }
   $('pages').hidden=expired||(!nextCursor&&index===0);
   $('prev').disabled=index===0;$('next').disabled=!nextCursor;$('page').textContent='Página '+(index+1);
 }
 async function search(q,tokens,pos,focus=false,didRestart=false){
   if(expired)return;
   const mine=++flight;
   $('retry').hidden=true;$('rows').setAttribute('aria-busy','true');
   state('status','circle-help','Buscando questões…');
   try{
     const page=await request('search',{...q,cursor:tokens[pos]});
     if(expired||mine!==flight)return;
     query=q;history=tokens;index=pos;items=page.items;nextCursor=page.nextCursor;
     closeDetail(false);
     drawList();
     if(focus)$('result-title').focus();
     const status=items.length===0?'Nenhuma questão encontrada.':items.length===1?'1 questão nesta página.':items.length+' questões nesta página.';
     state('status',items.length?'check-circle':'circle-help',didRestart?'O catálogo mudou. Voltamos à primeira página. '+status:status);
   }catch(e){
     if(expired||mine!==flight)return;
     if(!didRestart&&tokens[pos]&&['catalog_cursor_invalid','catalog_changed'].includes(e.message)){
       await search(q,[null],0,focus,true);return;
     }
     retry=()=>search(q,tokens,pos,focus,didRestart);$('retry').hidden=false;
     state('status','circle-x',items.length?'Não foi possível atualizar. Mantivemos os resultados anteriores.':'Não foi possível buscar. Tente novamente.');
   }finally{if(!expired&&mine===flight)$('rows').setAttribute('aria-busy','false');}
 }
 function fromForm(){
   const data=new FormData(form),value=String(data.get('term')).trim(),filters={};
   if(data.get('topic'))filters.topic=data.get('topic');
   if(data.get('difficulty'))filters.difficulty=data.get('difficulty');
   if(data.get('mode')==='id'&&value&&!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(value)){
     state('status','circle-x','Informe um identificador válido, como mat-01.');
     form.elements.term.focus();return;
   }
   void search({[data.get('mode')==='id'?'id':'text']:data.get('mode')==='id'?(value||null):value,filters,sort:data.get('sort')},[null],0,true);
 }
 form.addEventListener('submit',e=>{e.preventDefault();fromForm();});
 $('clear').addEventListener('click',()=>{form.reset();fromForm();});
 $('retry').addEventListener('click',()=>{if(retry)void retry();});
 $('prev').addEventListener('click',()=>{if(index>0)void search(query,history,index-1,true);});
 $('next').addEventListener('click',()=>{if(nextCursor)void search(query,[...history.slice(0,index+1),nextCursor],index+1,true);});
 $('detail-close').addEventListener('click',()=>closeDetail());
 $('detail').addEventListener('keydown',e=>{if(e.key==='Escape')closeDetail();});
 for(const [id,name,label] of [['submit','search','Buscar'],['clear','x','Limpar filtros'],['retry','search','Tentar novamente'],
  ['prev','chevron-left','Anterior'],['next','chevron-right','Próxima'],['detail-close','x','Fechar ficha']])withIcon($(id),name,label);
 draftUI=localDraftUI({element,root,request,withIcon,
   selection:()=>[...picks.values()],
   consume(refs){for(const r of refs)picks.delete(key(r));save();drawPicks();drawList();},
   verifySelection(){for(const p of picks.values())void confirmPick(p);}
 });
 root.hidden=false;
 for(const control of form.elements)control.disabled=true;
 drawPicks();state('status','circle-help','Preparando a amostra…');
 async function init(){
   try{
     ({tag}=await request('session',{}));
     if(expired)return;
     restore();
     void draftUI.boot(tag);
     for(const control of form.elements)control.disabled=false;
     await search({},[null],0);
   }catch{
     if(expired)return;
     retry=init;$('retry').hidden=false;
     state('status','circle-x','Não foi possível abrir a amostra. Tente novamente.');
   }
 }
 await init();
}

function localDraftUI({element,root,request,withIcon,selection,consume,verifySelection}){
 const $=id=>root.querySelector('#q3-'+id);
 const storeKey='salta.q3.fixture.current-ref.v1';
 let tag='',draft=null,pending=null,waiting=false,ended=false,ready=false,resumeId=null,conflict=false;
 const dirty=new Map();
 const debounceMs=450;
 let timer=null,serial=0,deferred=null,toShared=false,authorUI=null,versionUI=null;
 const status=(icon,text)=>withIcon($('status'),icon,text);
 const parseScore=raw=>{
   const value=raw.trim();
   if(!/^\d{1,4}(?:[,.]\d{1,3})?$/.test(value))return null;
   const [i,d='']=value.split(/[,.]/),v=Number(i)*1000+Number(d.padEnd(3,'0'));
   return v>0&&v<=1000000?v:null;
 };
 const display=v=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:3,useGrouping:false}).format(v/1000);
 const saveRef=id=>{try{sessionStorage.setItem(storeKey,JSON.stringify({tag,id}));}catch{}};
 const clearRef=()=>{try{sessionStorage.removeItem(storeKey);}catch{}};
 const findRef=()=>{
   try{const x=JSON.parse(sessionStorage.getItem(storeKey));
     if(x?.tag===tag&&/^draft-[a-f0-9-]{36}$/.test(x.id))return x.id;
   }catch{}
   clearRef();return null;
 };
 const actionButton=(label,icon,action,fn,slot='')=>{
   const b=element('button');b.className='secondary';b.type='button';b.dataset.draftAction=action;
   b.dataset.draftSlot=slot;withIcon(b,icon,label);b.addEventListener('click',fn);return b;
 };
 const currentFocus=()=>{
   const e=document.activeElement;
   return e&&$('draft-body').contains(e)?{action:e.dataset.draftAction,slot:e.dataset.draftSlot??''}:null;
 };
 const control=(a,s='')=>[...$('draft-body').querySelectorAll('[data-draft-action]')]
   .find(e=>e.dataset.draftAction===a&&(e.dataset.draftSlot??'')===s&&!e.disabled);
 const restore=f=>{
   if(!f)return;
   const alternative=f.action==='up'?'down':f.action==='down'?'up':null;
   (control(f.action,f.slot)??(alternative&&control(alternative,f.slot))??$('title')).focus();
 };
 function lock(){
   const busy=waiting||!!pending||ended;
   const structural=waiting&&(!pending?.field||pending.structuralModeChange);
   for(const e of $('draft-body').querySelectorAll('button,input,select')){
     e.disabled=ended||conflict||e.dataset.boundary==='true'||
       structural&&e.matches('input,select');
   }
   $('create').hidden=!ready||ended||!!draft||!!resumeId;
   $('create').disabled=busy;
   $('add').hidden=!draft||ended;
   const selected=selection(), blocked=selected.some(x=>x.status!=='valid');
   $('add').disabled=ended||conflict||selected.length===0||blocked;
   $('add-note').hidden=!draft||!blocked||ended;
   $('add-note').textContent=blocked?'Confira ou remova as revisões indisponíveis antes de adicionar.':'';
   authorUI?.update(ended?null:draft);
   versionUI?.update(ended?null:draft,committed());
 }
 function field(label,id,controlNode,action,slot=''){
   const field=element('div');field.className='q3-field';
   const l=element('label',label);l.htmlFor=id;controlNode.id=id;
   controlNode.dataset.draftAction=action;controlNode.dataset.draftSlot=slot;
   field.append(l,controlNode);return field;
 }
 const fieldKey=(action,slot='')=>action+'|'+slot;
 const buffered=(action,slot,otherwise)=>dirty.get(fieldKey(action,slot))?.raw??otherwise;
 function announce(){
   versionUI?.update(ended?null:draft,committed());
   const invalid=[...dirty.values()].find(x=>x.error);
   if(conflict)return;
   if(!waiting&&pending){status('circle-x','Não foi possível confirmar a gravação. A edição local foi mantida.');return;}
   if(invalid){status('circle-x','Edição não confirmada. '+invalid.error+(deferred?' A ação ainda aguarda correção e recibo.':''));return;}
   if(waiting){status('circle-help',dirty.size>(pending?.field?1:0)||deferred?
     'Salvando rascunho… Há edição ou ação ainda não confirmada.':'Salvando rascunho…');return;}
   if(deferred){status('circle-help','Edição não confirmada. A ação aguarda o recibo.');return;}
   status('circle-help','Edição não confirmada.');
 }
 function schedule(){
   clearTimeout(timer);
   timer=setTimeout(()=>{timer=null;pump();},debounceMs);
 }
 function inputAutosave(node,action,slot,parse){
   const key=fieldKey(action,slot);
   const update=()=>{
     const data={key,raw:node.value,generation:++serial,focus:{action,slot},...parse(node.value)};
     dirty.set(key,data);
     if(data.error)node.setAttribute('aria-invalid','true');else node.removeAttribute('aria-invalid');
     announce();schedule();
   };
   node.addEventListener('input',update);
   node.addEventListener('keydown',e=>{
     if(e.key==='Enter'){e.preventDefault();clearTimeout(timer);timer=null;pump();}
   });
   if(dirty.get(key)?.error)node.setAttribute('aria-invalid','true');
 }
 function scoringField(label,id,key,initial,slot=''){
   const input=element('input');input.type='text';input.inputMode='decimal';input.maxLength=8;
   input.value=buffered(key,slot,initial===null?'':display(initial));
   inputAutosave(input,key,slot,raw=>{
     const v=parseScore(raw);
     if(v===null)return {error:'Informe um valor positivo com até três casas decimais.'};
     return {command:slot?{type:'points',slotId:slot,pointsMilli:v}:{type:'scoring',mode:'shared',pointsMilli:v}};
   });
   return field(label,id,input,key,slot);
 }
 function render(){
   const body=$('draft-body');body.replaceChildren();
   if(!draft){lock();return;}
   const title=element('input');title.type='text';title.maxLength=180;
   title.value=buffered('title-field','',draft.title);
   inputAutosave(title,'title-field','',raw=>{
     const normalized=raw.normalize('NFC');
     return normalized.length<=180&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(normalized)?
       {command:{type:'title',title:normalized}}:{error:'Informe um título válido de até 180 caracteres.'};
   });
   const mode=element('select');
   for(const [v,word] of [['shared','Compartilhada'],['individual','Individual']]){
     const opt=element('option',word);opt.value=v;mode.append(opt);
   }
   mode.value=draft.scoring.mode==='individual'&&toShared?'shared':draft.scoring.mode;
   const modeField=field('Pontuação','q3-scoring',mode,'mode');
   let newShared=null;
   mode.addEventListener('change',()=>{
     if(draft.scoring.mode==='individual'){
       if(mode.value==='shared'){
         toShared=true;
         versionUI?.update(draft,false);
         if(!newShared){
           newShared=scoringField('Pontos compartilhados para aplicar','q3-explicit-shared','shared-points',null);
           modeField.after(newShared);
         }
         status('circle-help','Informe os pontos comuns para aplicar a pontuação compartilhada.');
         newShared.querySelector('input').focus();
       }else if(newShared){
         toShared=false;dirty.delete(fieldKey('shared-points'));
         newShared.remove();newShared=null;
         if(deferred&&!pending)pump();else if(dirty.size||pending)announce();else status('circle-help','Modo individual mantido.');
         versionUI?.update(draft,committed());
       }
     }else if(mode.value==='individual'){
       void write({type:'scoring',mode:'individual'},{action:'mode'});
     }
   });
   body.append(field('Título do rascunho','q3-draft-title',title,'title-field'),modeField);
   if(draft.scoring.mode==='shared')body.append(scoringField('Pontos por questão','q3-shared-points','shared-points',draft.scoring.pointsMilli));
   else if(toShared){newShared=scoringField('Pontos compartilhados para aplicar','q3-explicit-shared','shared-points',null);body.append(newShared);}
   const total=element('p','Valor total: '+display(draft.totalPointsMilli)+' pontos');total.className='q3-total';body.append(total);
   const history=element('div');history.className='q2-actions';
   for(const [cmd,word,icon,bound] of [['undo','Desfazer','chevron-left',!draft.canUndo],['redo','Refazer','chevron-right',!draft.canRedo]]){
     const b=actionButton(word,icon,cmd,()=>void write({type:cmd},{action:cmd}));b.dataset.boundary=String(bound);history.append(b);
   }
   body.append(history);
   if(!draft.slots.length){const empty=element('p');empty.className='q2-state';withIcon(empty,'circle-help','Nenhuma questão no rascunho.');body.append(empty);}
   const list=element('ol');list.setAttribute('aria-label','Ordem no rascunho');
   draft.slots.forEach((q,i)=>{
     const authored=q.sourceKind==='authored';
     const li=element('li'),heading=element('strong',q.id+' · revisão '+q.revision);li.append(heading);
     if(authored){const badge=element('p');badge.className='q2-state';withIcon(badge,'file-check','Autoral · revisão fixada');li.append(badge);}
     if(q.available)void request(authored?'author-read':'detail',authored?{draftId:draft.id,id:q.id,revision:q.revision,summary:true}:{id:q.id}).then(result=>{
       if(!ended&&heading.isConnected&&result.revision===q.revision&&result.title){
         heading.textContent=result.title+' · '+q.id+' · revisão '+q.revision;
       }
     }).catch(()=>{});
     if(!q.available){const n=element('p');n.className='q2-state';withIcon(n,'circle-x','Revisão indisponível, não substituída.');li.append(n);}
     if(draft.scoring.mode==='individual')li.append(scoringField('Pontos de '+q.id,'q3-points-'+q.slotId,'points',q.pointsMilli,q.slotId));
     const actions=element('div');actions.className='q2-actions';
     for(const [d,name,icon,delta] of [['up','Subir','chevron-up',-1],['down','Descer','chevron-down',1]]){
       const b=actionButton(name,icon,d,()=>void write({type:'move',slotId:q.slotId,position:i+1+delta},{action:d,slot:q.slotId}),q.slotId);
       b.dataset.boundary=String(i+delta<0||i+delta>=draft.slots.length);
       b.setAttribute('aria-label',name+' '+q.id);actions.append(b);
     }
     const neighbor=draft.slots[i+1]??draft.slots[i-1];
     const remove=actionButton('Remover do rascunho','x','remove',()=>void write({type:'remove',slotId:q.slotId},
       neighbor?{action:'remove',slot:neighbor.slotId}:{}),q.slotId);
     remove.setAttribute('aria-label','Remover '+q.id+' do rascunho');actions.append(remove);li.append(actions);list.append(li);
   });
   if(draft.slots.length)body.append(list);
   lock();
 }
 function options(){
   $('retry').hidden=ended||waiting||conflict||(!pending&&(!resumeId||draft));
   $('reload').hidden=ended||waiting||!conflict;
   lock();
 }
 async function readResume(id,discard=false){
   waiting=true;options();status('circle-help','Retomando rascunho…');
   try{
     const result=await request('draft-read',{id});
     if(ended)return;
     draft=result;resumeId=result.id;saveRef(result.id);
     if(discard){pending=null;conflict=false;dirty.clear();deferred=null;toShared=false;verifySelection();}
     render();
     status('check-circle',discard?'Estado salvo carregado. A edição local foi descartada.':'Rascunho retomado · revisão '+draft.revision+'.');
   }catch(e){
     if(ended)return;
     if(e.message==='draft_absent'){clearRef();resumeId=null;draft=null;pending=null;conflict=false;dirty.clear();deferred=null;toShared=false;render();status('circle-x','Rascunho anterior indisponível para esta sessão.');}
     else status('circle-x','Não foi possível carregar o rascunho. Tente novamente.');
   }finally{if(!ended){waiting=false;options();}}
 }
 async function transmit(){
   if(ended||!pending||waiting)return;
   const p=pending;
   let advance=false;
   waiting=true;options();announce();
   try{
     const {receipt,draft:next}=await request(p.route,p.body);
     if(ended)return;
     if(receipt.requestId!==p.body.requestId||receipt.action!==(p.body.command?.type??'create')||
        receipt.revision!==(p.body.expectedRevision??0)+1||receipt.id!==next.id||receipt.revision!==next.revision)
       throw new Error('draft_revision_conflict');
     if(p.body.id&&p.body.id!==next.id)throw new Error('draft_revision_conflict');
     draft=next;resumeId=next.id;saveRef(next.id);pending=null;conflict=false;waiting=false;
     if(next.scoring.mode==='shared')toShared=false;
     if(p.field&&dirty.get(p.field.key)?.generation===p.field.generation)dirty.delete(p.field.key);
     if(p.body.command?.type==='add')consume(p.body.command.refs.filter(r=>r.sourceKind!=='authored'));
     const focus=document.activeElement, fieldFocused=currentFocus();
     const selectionStart=focus?.selectionStart, selectionEnd=focus?.selectionEnd;
     const recover=focus===document.body||focus===$('retry')||focus===$('add')||focus===$('create')||$('draft-body').contains(focus);
     render();
     if(recover)restore(dirty.size&&fieldFocused?.action?fieldFocused:p.focus);
     if(dirty.size&&fieldFocused?.action&&Number.isInteger(selectionStart)&&document.activeElement?.setSelectionRange){
       document.activeElement.setSelectionRange(selectionStart,selectionEnd);
     }
     if(dirty.size||deferred||toShared)announce();else status('check-circle','Salvo · revisão '+receipt.revision+'.');
     advance=true;
     return receipt;
   }catch(e){
     if(ended)return;
     conflict=['draft_revision_conflict','draft_catalog_changed','draft_question_duplicate','draft_no_change','draft_history_empty','draft_capacity'].includes(e.message);
     status('circle-x',conflict?(e.message==='draft_catalog_changed'?'Uma revisão ficou indisponível. A seleção não foi descartada.':
       'A alteração não foi salva. Recarregue o estado para resolver o conflito.'):'Não foi possível confirmar a gravação. A edição local foi mantida.');
   }finally{
     if(!ended){
       waiting=false;options();
       // Complete this request's cleanup before a queued action owns waiting.
       if(advance){
         if(deferred&&!timer)pump();
         else if(dirty.size&&!timer)schedule();
       }
     }
   }
 }
 function alreadySaved(c){
   if(c.type==='title')return draft.title===c.title;
   if(c.type==='scoring')return draft.scoring.mode===c.mode&&(c.mode==='individual'||draft.scoring.pointsMilli===c.pointsMilli);
   if(c.type==='points')return draft.slots.find(x=>x.slotId===c.slotId)?.pointsMilli===c.pointsMilli;
   return false;
 }
 function begin(command,focus,field=null){
   pending={route:'draft-apply',body:{id:draft.id,expectedRevision:draft.revision,requestId:crypto.randomUUID(),command},
     focus:focus??currentFocus(),field,structuralModeChange:command.type==='scoring'&&command.mode!==draft.scoring.mode};
   return transmit();
 }
 function pump(){
   if(!draft||pending||waiting||ended||conflict)return;
   for(const edit of dirty.values()){
     if(edit.error){announce();return;}
     if(alreadySaved(edit.command)){dirty.delete(edit.key);continue;}
     return begin(edit.command,edit.focus,edit);
   }
   if(deferred&&!toShared){const job=deferred;deferred=null;return begin(job.command,job.focus);}
   versionUI?.update(draft,committed());
   if(!toShared)status('check-circle','Nenhuma alteração pendente.');
 }
 function write(command,focus){
   if(!draft||ended||conflict)return;
   if(pending&&!waiting){
     status('circle-x','Confirme a tentativa anterior antes de continuar. A edição foi mantida.');
     return;
   }
   if(waiting&&!pending?.field){
     status('circle-help','Uma ação já está sendo salva. Aguarde e tente novamente.');
     return;
   }
   if(dirty.size||pending||toShared){
     if(!deferred)deferred={command,focus:focus??currentFocus()};
     status('circle-help','Ação aguardando confirmação da edição.');
     clearTimeout(timer);timer=null;pump();return;
   }
   return begin(command,focus);
 }
 window.addEventListener('beforeunload',event=>{
   if((pending||dirty.size||deferred||toShared)&&!ended){event.preventDefault();event.returnValue='';}
 });
 $('create').addEventListener('click',()=>{
   if(draft||pending||waiting||ended)return;
   pending={route:'draft-create',body:{requestId:crypto.randomUUID()},focus:{action:'title-field'}};
   void transmit();
 });
 $('add').addEventListener('click',()=>{
   const refs=selection().map(({id,revision})=>({id,revision}));
   if(refs.length)void write({type:'add',refs},{action:'title-field'});
 });
 $('retry').addEventListener('click',()=>{if(pending)void transmit();else if(resumeId)void readResume(resumeId);});
 $('reload').addEventListener('click',()=>{if(draft)void readResume(draft.id,true);});
 for(const [id,icon,label] of [['create','plus','Criar rascunho'],['add','plus','Adicionar selecionadas ao rascunho'],
   ['retry','search','Tentar a mesma gravação'],['reload','x','Descartar edição local e recarregar']])withIcon($(id),icon,label);
 const committed=()=>!!draft&&!ended&&!waiting&&!pending&&!conflict&&!dirty.size&&!deferred&&!toShared;
 authorUI=mountDraftAuthor({root,element,withIcon,request,committed,
   attach(ref,position){return committed()?write({type:'add',refs:[ref],position},{}):undefined;}
 });
 versionUI=mountLogicalVersions({root,element,withIcon,request});
 return {
   sync:lock,
   boot(t){
     tag=t;ready=true;resumeId=findRef();
     if(resumeId)return readResume(resumeId);
     options();status('circle-help','Crie um rascunho privado para reunir a seleção.');
   },
   end(){ended=true;clearTimeout(timer);dirty.clear();deferred=null;toShared=false;pending=null;draft=null;resumeId=null;clearRef();render();options();status('circle-x','Rascunho oculto: sessão encerrada.');}
 };
}
