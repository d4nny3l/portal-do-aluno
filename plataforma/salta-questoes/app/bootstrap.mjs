import {markup,link,spellStatus,focusIn} from './view.mjs';
import {catalog} from './catalog.mjs';
import {composer} from './composer.mjs';
import {references} from './references.mjs';
import {authoring} from './authoring.mjs';
import {versions} from './versions.mjs';
import {draftHistory} from './history.mjs';
import {autoAssembly} from './assembly.mjs';
const native=location.origin==='https://d4nny3l.github.io';
const apiOrigin=native?'https://salta-stats.dannyel-moises.workers.dev':location.origin;
const apiRoot='/salta-questoes/api/';
const fields=['institutionId','classId','periodId'];
const valid=x=>x&&fields.every(k=>typeof x[k]==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(x[k]));
const label=x=>fields.map(k=>x[k]).join(' · ');
function start(){
 const host=document.querySelector('[data-salta-questoes-app]'),shell=document.querySelector('#appShell'),tools=shell?.querySelector('[aria-labelledby="modulesTitle"]');
 const grid=tools?.querySelector('.modules-grid');
 if(!host||!shell||!grid||host.closest('#appShell')!==shell)return;
 const ui=markup(host);
 let active=false,scopes=[],selection=null,proof=null,entry=null,stamp=0,checking=false,terminated=false,paused=false,extended=false,recovery=false,referenceFlag=false,autoFlag=false,authorFlag=false,historyFlag=false,versionsFlag=false,recipesFlag=false;
 const notice=document.createElement('p');
 notice.setAttribute('role','status');
 notice.hidden=true;
 host.after(notice);
 function notify(text=''){notice.textContent=text;notice.hidden=!text;}
 let visibilityEpoch=0;
 const composerV2=()=>extended;
 const draftRecovery=()=>recovery;
 const scope=()=>active&&!paused?selection:null;
 const state=text=>spellStatus(ui('status'),text);
 function wipe(){
   notify();
   stamp++;selection=null;scopes=[];proof=null;paused=false;extended=false;recovery=false;referenceFlag=false;autoFlag=false;authorFlag=false;historyFlag=false;versionsFlag=false;recipesFlag=false;host.removeAttribute('data-suspended');ui('scope').replaceChildren();ui('selected').textContent='';
   listing.reset();draft.reset();refs.reset();assembly?.reset();author?.reset();timeline?.reset();preview?.reset();ui('search').reset();ui('filters').open=false;active=false;host.hidden=true;tools.hidden=false;entry?.remove();entry=null;
 }
 function deactivate(restore=false){
   notify();
   stamp++;listing.reset();draft.reset();refs.reset();assembly?.reset();author?.reset();timeline?.reset();preview?.reset();ui('search').reset();ui('filters').open=false;active=false;host.hidden=true;tools.hidden=false;
   selection=null;ui('scope').value='';ui('selected').textContent='';
   if(location.hash==='#questoes')history.replaceState(null,'','#inicio');
   if(restore)entry?.focus();
 }
 function activate(){
   if(!proof||terminated||shell.hidden)return;
   active=true;tools.hidden=true;host.hidden=false;history.replaceState(null,'','#questoes');focusIn(ui('heading'));
   state(recovery?'Acesso confirmado. Salvamento automático após edição válida.':'Acesso confirmado. Salvamento manual do rascunho.');draft.sync();refs.sync();assembly?.sync(composerV2());author?.sync();timeline?.sync();preview?.sync();
 }
 async function call(path,{params,body,signal,binary=false}={}){
   if(path!=='capability'&&(!active||paused||!proof))throw Error('app_paused');
   const u=new URL(apiRoot+path,apiOrigin);
   if(params)u.search=new URLSearchParams(params).toString();
   const headers={Accept:binary?'image/png':'application/json',...(path!=='capability'?{'X-Salta-Continuity':proof}:{}),
    ...(body?{'Content-Type':'application/json'}:{})};
   const response=await fetch(u,{signal,headers,cache:'no-store',credentials:native?'include':'same-origin',redirect:'error',...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   if(binary&&response.ok)return response;
   const data=await response.json().catch(()=>null);
   if(!response.ok||!data){
     const e=Object.assign(Error(data?.error??'app_unavailable'),{status:response.status});
     if(path!=='capability'&&([401,403].includes(e.status)||e.message==='app_disabled'))wipe();
     throw e;
   }
   return data;
 }
 const listing=catalog({ui,api:call,scope,attach:(q,mode)=>draft.attach(q,mode),mayAttach:()=>draft.mayAttach(),composerV2,onDetail:value=>refs.detail(value)});
 let assembly,author,timeline,preview;
 const draft=composer({ui,api:call,scope,onChange:()=>{listing.update();assembly?.sync(composerV2());author?.sync();timeline?.sync();preview?.sync();},composerV2,draftRecovery,privateAuthoring:()=>authorFlag,canLeaveAuthor:()=>!timeline?.hasWork()&&!preview?.hasWork()&&(author?.canLeave()??true)});
 const refs=references({ui,api:call,scope,enabled:()=>referenceFlag,open:(pin,trigger)=>listing.openReference(pin,trigger)});
 assembly=autoAssembly({ui,api:call,scope,enabled:()=>autoFlag&&draft.authorHeader()?.slotSchema!==2,draft});
 author=authoring({ui,api:call,scope,enabled:()=>authorFlag,draft});
 timeline=draftHistory({ui,api:call,scope,enabled:()=>historyFlag,draft,canClone:()=>!author.hasWork()&&!assembly.hasWork()});
 preview=versions({ui,api:call,scope,enabled:()=>versionsFlag,recipesEnabled:()=>recipesFlag,draft});
 const hasWork=()=>draft.hasWork()||refs.hasWork()||assembly.hasWork()||author.hasWork()||timeline.hasWork()||preview.hasWork();
 draft.reset();refs.reset();assembly.reset();author.reset();timeline.reset();preview.reset();
 async function refresh(){
   if(checking||terminated||shell.hidden||document.hidden)return;
   checking=true;const t=stamp,epoch=visibilityEpoch;
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),10000);
   try{
     const r=await call('capability',{signal:controller.signal});if(epoch!==visibilityEpoch||document.hidden||t!==stamp||terminated||shell.hidden)return;
     if(r.enabled!==true||r.contract!=='salta-questions-app-v1'||!Array.isArray(r.scopes)||!r.scopes.length||!r.scopes.every(valid)||
       typeof r.continuity!=='string'||!/^[a-f0-9]{64}$/u.test(r.continuity)){wipe();return;}
     if(proof&&proof!==r.continuity){wipe();}
     proof=r.continuity;
     const nextRecipes=r.versionRecipes===true;
     if(recipesFlag!==nextRecipes){recipesFlag=nextRecipes;preview.reset();}
     const nextVersions=r.versionPreview===true;
     if(versionsFlag!==nextVersions){versionsFlag=nextVersions;preview.reset();}
     const nextHistory=r.draftHistory===true;
     if(historyFlag!==nextHistory){historyFlag=nextHistory;timeline.reset();preview.reset();}
     const nextV2=r.composerV2===true;
     if(extended!==nextV2){extended=nextV2;listing.clearDetail();draft.resetList();timeline.reset();preview.reset();}
     const nextRecovery=r.draftRecovery===true;
     if(nextRecovery!==recovery){recovery=nextRecovery;draft.featureChanged();}
     const nextReferences=r.teacherReferences===true;
     if(referenceFlag!==nextReferences){referenceFlag=nextReferences;refs.reset();}
     const nextAuto=r.autoAssembly===true;
     if(autoFlag!==nextAuto){autoFlag=nextAuto;assembly.reset();}
     const nextAuthor=r.privateAuthoring===true;
     if(authorFlag!==nextAuthor){authorFlag=nextAuthor;author.reset();timeline.reset();preview.reset();if(!authorFlag)draft.featureAuthoringOff();}
     if(!entry)entry=link(grid,activate);
     if(JSON.stringify(scopes)!==JSON.stringify(r.scopes)){
       scopes=r.scopes;ui('scope').replaceChildren(new Option('Selecione o escopo',''),...scopes.map((x,i)=>new Option(label(x),String(i))));
       ui('scope').value=selection?String(scopes.findIndex(x=>label(x)===label(selection))):'';
     }
     notify();paused=false;host.removeAttribute('data-suspended');
     ui('scope').disabled=false;
     if(active){host.hidden=false;state(recovery?'Acesso confirmado. Salvamento automático após edição válida.':'Acesso confirmado. Salvamento manual do rascunho.');draft.sync();refs.sync();assembly?.sync(composerV2());author?.sync();timeline?.sync();preview?.sync();await listing.verify();}
     else if(location.hash==='#questoes')activate();
   }catch(e){
     if(t!==stamp||terminated||shell.hidden)return;
     if([401,403].includes(e.status)||e.message==='app_disabled'){wipe();return;}
     if(active&&proof){
        if(host.hidden)notify('Acesso não confirmado. Tentando reconectar sem exibir dados privados.');
        paused=true;host.setAttribute('data-suspended','');ui('scope').disabled=true;listing.reset();
        state('Acesso não confirmado. O rascunho fica nesta aba até a conexão voltar.');draft.suspend();refs.suspend();assembly.suspend();author.suspend();timeline.suspend();preview.suspend();draft.sync();refs.sync();assembly?.sync(composerV2());author?.sync();timeline?.sync();preview?.sync();
     }else wipe();
   }finally{clearTimeout(timeout);checking=false;if(epoch!==visibilityEpoch&&!document.hidden)void refresh();}
 }
 ui('scope').addEventListener('change',()=>{
   if(draft.isWaiting()||(hasWork()&&!confirm('Mudar de escopo e descartar as alterações não confirmadas?'))){
     ui('scope').value=selection?String(scopes.findIndex(x=>label(x)===label(selection))):'';return;
   }
   stamp++;selection=ui('scope').value===''?null:scopes[Number(ui('scope').value)];
   ui('selected').textContent=selection?'Escopo em uso: '+label(selection):'';
   ui('search').reset();ui('filters').open=false;
   listing.reset(selection?'Escopo selecionado. Pesquise para consultar as questões.':undefined);
   draft.reset();refs.reset();assembly.reset();author.reset();timeline.reset();preview.reset();draft.sync();refs.sync();assembly?.sync(composerV2());author?.sync();timeline?.sync();preview?.sync();
 });
 ui('exit').addEventListener('click',()=>{if(!draft.isWaiting()&&(!hasWork()||confirm('Descartar as alterações não confirmadas?')))deactivate(true);});
 // Preserve empty forms on the sign-in screen. Only poll while the native
 // Professor panel is visible. The service still authorizes every operation.
 let timer=null;
 function stopPolling(){
   if(timer!==null)clearInterval(timer);
   timer=null;
 }
 function syncPanel(){
   if(terminated||shell.hidden||document.hidden){
     stopPolling();
     if(shell.hidden)wipe();
     return;
   }
   if(timer===null)timer=setInterval(()=>void refresh(),3000);
   void refresh();
 }
 document.getElementById('sair')?.addEventListener('click',()=>{terminated=true;stopPolling();wipe();},{capture:true});
 new MutationObserver(syncPanel).observe(shell,{attributes:true,attributeFilter:['hidden']});
 window.addEventListener('beforeunload',e=>{if(hasWork()){e.preventDefault();e.returnValue='';}});
 window.addEventListener('focus',syncPanel);
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden){
     // Never reveal a previous draft on tab return until a fresh capability
     // confirms the same session and grants. Ignore pre-hide responses.
     visibilityEpoch++;
     if(active){host.hidden=true;paused=true;notify('Confirmando acesso ao Banco de Questões…');}
     listing.clearDetail();draft.suspend();refs.suspend();timeline.suspend();preview.suspend();}
   syncPanel();
 });
 window.addEventListener('pagehide',()=>{stopPolling();wipe();});
 window.addEventListener('pageshow',e=>{if(e.persisted)syncPanel();});
 syncPanel();
}
start();
