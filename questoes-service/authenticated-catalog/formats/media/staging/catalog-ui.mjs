import {renderMedia,kindLabel} from './media-ui.mjs';
// Isolated v2 read-only catalog. No answer controls, selection, or browser storage.
const $=s=>document.querySelector(s), form=$('#stage-search'), selector=$('#scope'), view=$('#stage-catalog'),
 list=$('#results'), itemPanel=$('#item-detail'), entry=$('#stage-entry'), logout=$('#stage-logout'), status=$('#stage-status'),
 pageNav=$('#pagination'), next=$('#next'), first=$('#first'), searchButton=$('#search');
const scopeKeys=['institutionId','classId','periodId'], id=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u, visiblePage=location.pathname==='/stage/questoes';
const filterKeys=['q','id','stage','topic','difficulty','bncc'];
const statusText=status.querySelector('span'), statusUse=status.querySelector('use');
const make=(tag,text,klass)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(klass)n.className=klass;return n;};
const labelScope=o=>scopeKeys.map(k=>o[k]).join(' · ');
const scoop=o=>o&&scopeKeys.every(k=>typeof o[k]==='string'&&id.test(o[k]));
let grants=[], selected=null, cursor=null, authorized=false, closing=false, authGeneration=0, permissionCheck=null,
 generation=0, queryAbort=null, detailAbort=null, page=0, busy=false;
let resultsRequest=0, itemRequest=0, openedPin=null, releaseFigure=null;
function releaseMedia(){releaseFigure?.();releaseFigure=null;}

function note(text,icon='v2-clock'){
 statusText.textContent=text;statusUse.setAttribute('href','/stage/assets/icons.svg#'+icon);
}
function showResult(text){$('#list-status').textContent=text;}
function showItem(text){$('#item-status').textContent=text;}
function clearResults(message='Selecione um escopo para pesquisar.'){
 const caption=$('#selected-scope');
 caption.textContent=authorized&&selected?'Escopo em uso: '+labelScope(selected):'';
 caption.hidden=!caption.textContent;
 generation++;resultsRequest++;itemRequest++;openedPin=null;releaseMedia();queryAbort?.abort();detailAbort?.abort();queryAbort=detailAbort=null;
 busy=false;page=0;cursor=null;list.replaceChildren();itemPanel.replaceChildren();pageNav.hidden=true;
 next.disabled=true;first.disabled=true;showResult(message);showItem('Abra um resultado para ver a questão.');
 searchButton.disabled=!authorized||!selected;
}
function lock(message){
 authorized=false;grants=[];selected=null;form.reset();selector.replaceChildren(make('option','Selecione o escopo'));selector.firstChild.value='';
 entry.hidden=true;logout.hidden=true;view.hidden=true;$('#stage-title').textContent='Área do professor';
 clearResults();note(message,'v2-lock');
}
async function request(path,{query=null,signal,method='GET'}={}){
 const url=new URL('/stage/api/'+path,location.origin);
 if(query)for(const [k,v] of Object.entries(query))url.searchParams.set(k,v);
 const r=await fetch(url,{method,signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data)throw Object.assign(Error(data?.error??'staging_unavailable'),{status:r.status});
 return data;
}
function unavailable(err){return [401,403,503].includes(err?.status);}
function explain(err){
 if(err?.status===401)return 'Sessão encerrada. Entre novamente na SALTA para consultar Questões.';
 if(err?.status===403)return 'Seu acesso a Questões não está autorizado neste escopo.';
 return 'O catálogo de Questões está indisponível.';
}
function reconcile(list){
 const key=selected?labelScope(selected):'';
 const nextList=list.map(o=>Object.fromEntries(scopeKeys.map(k=>[k,o[k]])));
 if(JSON.stringify(nextList)!==JSON.stringify(grants)){
   const previous=selected;
   grants=nextList;selector.replaceChildren(make('option','Selecione o escopo'));selector.firstChild.value='';
   for(const [i,g] of grants.entries()){
     const o=make('option',labelScope(g));o.value=String(i);selector.append(o);
   }
   selected=grants.find(g=>labelScope(g)===key)??null;
   if(selected)selector.value=String(grants.indexOf(selected));
   if(previous&&!selected)clearResults('A concessão anterior mudou. Selecione um escopo autorizado.');
 }
}
async function refresh(){
 if(closing||permissionCheck)return;
 const ticket=authGeneration;
 permissionCheck=(async()=>{
   try{
     const session=await request('session');
     if(ticket!==authGeneration||closing)return;
     if(session.authenticated!==true||session.capability!=='salta-questions-read-only-catalog-v2-formats'||session.hasGrant!==true){
       lock('Não há escopo autorizado para Questões.');return;
     }
     const data=await request('grants');
     if(ticket!==authGeneration||closing)return;
     if(!Array.isArray(data.grants)||!data.grants.length||!data.grants.every(scoop)){
       lock('Não há escopo autorizado para Questões.');return;
     }
     authorized=true;reconcile(data.grants);
     entry.hidden=false;logout.hidden=false;
     if(visiblePage){entry.setAttribute('aria-current','page');view.hidden=false;$('#stage-title').textContent='Questões';}
     searchButton.disabled=busy||!selected;
     note('Acesso confirmado · catálogo somente leitura','v2-check-circle');
     await verifyOpenedPin();
   }catch(e){if(ticket===authGeneration&&!closing)lock(explain(e));}
 })();
 try{await permissionCheck;}finally{permissionCheck=null;}
}
function queryData(active,after){
 const f=new FormData(form), q={...active,limit:'1'};
 for(const field of filterKeys){
   const input=String(f.get(field)||'').trim();
   if(input)q[field]=field==='bncc'?input.toUpperCase():field==='topic'?input.toLowerCase():input;
 }
 if(after)q.cursor=after;
 return q;
}
const sameScope=(a,b)=>scoop(a)&&scoop(b)&&scopeKeys.every(k=>a[k]===b[k]);
function readSummary(q){
 return q&&typeof q.id==='string'&&id.test(q.id)&&Number.isInteger(q.revision)&&q.revision>0&&
  !!kindLabel(q.kind)&&typeof q.title==='string'&&q.title.length>0&&q.title.length<=160&&q.discipline==='matematica'&&typeof q.bncc==='string';
}
function placeFocus(heading){
 heading.focus({preventScroll:true});
 if(document.activeElement===heading)heading.scrollIntoView({block:'nearest',inline:'nearest'});
}
function paginationFocus(trigger){
 if(!trigger||document.activeElement!==trigger)return null;
 let owned=true;
 const focus=e=>{if(e.target!==trigger&&e.target!==document.body)owned=false;};
 const pointer=e=>{if(!trigger.contains(e.target))owned=false;};
 const tab=e=>{if(e.key==='Tab')owned=false;};
 document.addEventListener('focusin',focus,true);document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',tab,true);
 return {owned:()=>owned&&[trigger,document.body].includes(document.activeElement),close(){
   document.removeEventListener('focusin',focus,true);document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',tab,true);
 }};
}
async function find(after=null,trigger=null){
 if(!authorized||!selected||closing||busy)return;
 const scope=selected, mark=generation, req=++resultsRequest, focus=paginationFocus(trigger);itemRequest++;openedPin=null;releaseMedia();
 queryAbort?.abort();detailAbort?.abort();queryAbort=new AbortController();
 busy=true;searchButton.disabled=true;next.disabled=first.disabled=true;
 list.replaceChildren();itemPanel.replaceChildren();showItem('Abra um resultado para ver a questão.');showResult('Pesquisando…');
 try{
   const r=await request('catalog/search',{query:queryData(scope,after),signal:queryAbort.signal});
   if(mark!==generation||req!==resultsRequest||!authorized)return;
   if(!sameScope(scope,r.scope)||!Array.isArray(r.items)||r.items.length>1||!r.items.every(readSummary)||
     !(r.cursor===null||typeof r.cursor==='string'&&r.cursor.length<=650))throw Error('invalid_response');
   page=after?page+1:1;cursor=r.cursor;
   for(const q of r.items){
     const li=make('li'), button=make('button',q.title,'stage-secondary');button.type='button';
     button.addEventListener('click',()=>openItem(q,button));li.append(button,make('p',kindLabel(q.kind)+' · '+q.bncc,'stage-helper'),make('p',q.id+' · revisão '+q.revision,'stage-helper'));list.append(li);
   }
   showResult(r.items.length?'Página '+page+' · '+r.items.length+' resultado':'Nenhuma questão ativa nos filtros escolhidos.');
   pageNav.hidden=!cursor&&page===1;
   if(focus?.owned())placeFocus($('#list-heading'));
 }catch(e){
   if(mark!==generation||req!==resultsRequest||e.name==='AbortError')return;
   if(unavailable(e)){lock(explain(e));return;}
   clearResults(e.status===409?'O catálogo mudou. Pesquise novamente.':'Não foi possível pesquisar. Confira os filtros.');
 }finally{
   focus?.close();
   if(mark===generation&&req===resultsRequest){
     busy=false;searchButton.disabled=!authorized||!selected;next.disabled=!cursor;first.disabled=page<2;
   }
 }
}
async function verifyOpenedPin(){
 const saved=openedPin;
 if(!saved||!authorized||!selected||closing)return;
 const mark=generation,req=itemRequest;
 try{
   const r=await request('catalog/item',{query:{...selected,id:saved.id,revision:saved.revision}});
   if(mark!==generation||req!==itemRequest||closing)return;
   const item=r.item;
   if(!sameScope(selected,r.scope)||!readSummary(item)||item.id!==saved.id||item.revision!==saved.revision||item.kind!==saved.kind)
     clearResults('Não foi possível confirmar esta revisão. Pesquise novamente.');
 }catch(e){
   if(mark!==generation||req!==itemRequest||closing)return;
   if(unavailable(e)){lock(explain(e));return;}
   clearResults([404,409].includes(e.status)?'Esta revisão não está mais ativa. Pesquise novamente.':'Não foi possível confirmar esta revisão. Pesquise novamente.');
 }
}
async function openItem(q,activator){
 if(!authorized||!selected||closing)return;
 const active=selected, mark=generation, req=++itemRequest, beganFocused=document.activeElement===activator;
 openedPin=null;releaseMedia();
 detailAbort?.abort();detailAbort=new AbortController();
 itemPanel.replaceChildren();showItem('Abrindo revisão '+q.revision+'…');
 try{
   const r=await request('catalog/item',{query:{...active,id:q.id,revision:q.revision},signal:detailAbort.signal});
   if(mark!==generation||req!==itemRequest||!authorized)return;
   const item=r.item;
   if(!sameScope(active,r.scope)||!readSummary(item)||item.id!==q.id||item.revision!==q.revision||
     item.kind!==q.kind||!Array.isArray(item.stem))throw Error('invalid_response');
   const assembled=await renderMedia(item,active,detailAbort.signal);
   if(mark!==generation||req!==itemRequest||!authorized||document.hidden){assembled.release();return;}
   releaseFigure=assembled.release;itemPanel.replaceChildren(assembled.node);openedPin={id:q.id,revision:q.revision,kind:q.kind};showItem('Revisão ativa verificada.');
   if(beganFocused&&activator.isConnected&&document.activeElement===activator)placeFocus($('#item-heading'));
 }catch(e){
   if(mark!==generation||req!==itemRequest||e.name==='AbortError')return;
   if(unavailable(e)){lock(explain(e));return;}
   if([404,409].includes(e.status)){clearResults('Esta revisão não está mais ativa. Pesquise novamente.');return;}
   if(e.message==='media_unavailable'){clearResults('Não foi possível verificar a figura desta revisão. Pesquise novamente.');return;}
   showItem('Não foi possível abrir a questão.');
 }
}
selector.addEventListener('change',()=>{
 selected=selector.value===''?null:grants[Number(selector.value)]??null;
 for(const f of filterKeys)form.elements.namedItem(f).value='';
 clearResults(selected?'Escopo selecionado. Pesquise para ver as questões ativas.':undefined);
});
form.addEventListener('input',e=>{if(e.target!==selector&&selected)clearResults('Filtros alterados. Pesquise novamente.');});
form.addEventListener('change',e=>{if(e.target!==selector&&selected&&e.target.tagName==='SELECT')clearResults('Filtros alterados. Pesquise novamente.');});
form.addEventListener('submit',e=>{e.preventDefault();void find();});
next.addEventListener('click',()=>{if(cursor)void find(cursor,next);});first.addEventListener('click',()=>void find(null,first));
logout.addEventListener('click',async()=>{
 closing=true;authGeneration++;lock('Encerrando a sessão…');
 try{const r=await request('logout',{method:'POST'});if(r.ok!==true)throw Error('logout');note('Sessão encerrada.','v2-check-circle');}
 catch{note('O catálogo foi fechado, mas o servidor não confirmou a saída.','v2-circle-x');}
});
window.addEventListener('focus',()=>{void refresh();});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible')void refresh();
 else if(openedPin||detailAbort){clearResults('Confira a revisão ao voltar.');}
});
window.addEventListener('pagehide',()=>{clearResults('Confira a revisão ao voltar.');});
window.addEventListener('pageshow',e=>{if(e.persisted){lock('Verificando acesso…');void refresh();}});
void refresh();setInterval(()=>{if(document.visibilityState==='visible')void refresh();},5000);
