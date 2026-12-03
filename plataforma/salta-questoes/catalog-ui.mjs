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
   picks.clear();clearStorage();items=[];nextCursor=null;drawList();drawPicks();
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
 root.hidden=false;
 for(const control of form.elements)control.disabled=true;
 drawPicks();state('status','circle-help','Preparando a amostra…');
 async function init(){
   try{
     ({tag}=await request('session',{}));
     if(expired)return;
     restore();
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
