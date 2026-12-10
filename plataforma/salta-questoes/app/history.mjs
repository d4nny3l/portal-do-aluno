import {spellStatus,focusIn,focusLease,logo} from './view.mjs';
const node=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
const button=(label,fn)=>{const b=node('button',label);b.type='button';b.className='qapp-secondary';b.addEventListener('click',fn);return b;};
export function draftHistory({ui,api,scope,enabled,draft,canClone}){
 const box=ui('history'),panel=ui('history-panel');
 const start=button('Ver versões salvas',()=>void list(null,start)),status=node('p'),listBox=node('div'),detail=node('div');
 status.className='qapp-status';status.innerHTML=logo('clock')+'<span></span>';status.setAttribute('role','status');status.setAttribute('aria-live','polite');detail.className='qapp-history-fields';
 panel.append(start,status,listBox,detail);
 let current=null,read=null,write=null,pending=null;
 const say=text=>spellStatus(status,text);

 const clear=()=>{read?.abort();write?.abort();read=null;write=null;pending=null;listBox.replaceChildren();detail.replaceChildren();say('');};
 function reset(){clear();current=null;box.hidden=true;}
 function sync(){
   const h=draft.authorHeader(),id=h?.id??null;
   // A switched draft is a different history. Never move responses across that boundary.
   if(!enabled()){reset();return;}
   if(scope()&&id!==current){clear();current=id;}
   box.hidden=!scope()||!id;
   start.disabled=!!write||!!pending||!scope();
 }
 function begin(){read?.abort();return read=new AbortController();}
 async function list(before,trigger){
   const here=scope(),id=current;if(!here||!id||pending||write)return;
   const ctl=begin(), focus=focusLease(trigger);
   try{
    const r=await api('history/list',{params:{...here,id,...(before?{before}:{})},signal:ctl.signal});
    if(ctl!==read||scope()!==here||current!==id)return;
    const heading=node('h5','Versões salvas'),items=node('ul');heading.tabIndex=-1;items.className='qapp-history-list';
    for(const v of r.versions){const li=node('li');li.append(button(v.kind==='technical'?'Registro técnico da cópia':'Versão '+v.version,ev=>void show(v.version,ev.currentTarget)));items.append(li);}
    listBox.replaceChildren(heading,items);
    if(r.next!==null)listBox.append(button('Versões anteriores',ev=>void list(r.next,ev.currentTarget)));
    if(before)listBox.append(button('Voltar às versões mais recentes',ev=>void list(null,ev.currentTarget)));
    say('Histórico carregado.');if(focus.owns())focusIn(heading);
   }catch(e){if(ctl===read&&!ctl.signal.aborted)say('Não foi possível consultar o histórico.');}finally{focus.close();}
 }
 async function show(version,trigger){
   const here=scope(),id=current;if(!here||!id||pending||write)return;
   const ctl=begin(), focus=focusLease(trigger);
   try{
    const r=await api('history/version',{params:{...here,id,version},signal:ctl.signal});
    if(ctl!==read||scope()!==here||current!==id)return;
    const v=r.version,h=node('h5',v.kind==='technical'?'Registro técnico da cópia':'Versão '+version);h.tabIndex=-1;
    detail.replaceChildren(h);
    if(v.kind==='technical')detail.append(node('p','Registro criado pelo sistema para abrir a cópia nos formatos ampliados. Não foi uma edição do professor.'));
    else if(!v.available)detail.append(node('p','Esta versão requer um recurso que não está habilitado.'));
    else{
     detail.append(node('p',v.title+' · '+v.count+(v.count===1?' questão':' questões')));
     if(v.savedAt===null)detail.append(node('p','Horário de gravação não registrado.'));
     for(const x of r.slots??[])detail.append(node('p','Questão '+x.ordinal+' · '+(x.availability==='active'?x.id+' · revisão '+x.revision:'Referência indisponível')+' · '+(x.pointsMills/1000).toLocaleString('pt-BR')+' ponto(s)'));
     if(v.reason==='mixed')detail.append(node('p','A duplicação ainda não está disponível para versões com questões autorais.'));
     else if(v.reason==='inactive')detail.append(node('p','Não é possível duplicar: há referências indisponíveis. Nenhuma questão será substituída.'));
     else if(v.reason==='unattested')detail.append(node('p','Não é possível duplicar: há referências cuja procedência não foi comprovada.'));
     else if(v.canClone){
      const input=node('input');input.maxLength=120;input.value=v.title;
      const label=node('label','Título da cópia');input.id='qapp-history-title';label.htmlFor=input.id;
      detail.append(label,input,button('Duplicar versão '+version,ev=>{
       const base=draft.baseForAssembly(),title=input.value.trim();
       if(!title){say('Informe um título para a cópia.');input.focus();return;}
       if(!base||base.id!==id||!canClone()){say('Conclua as alterações pendentes antes de duplicar.');return;}
       if(!confirm(v.lane===2?'Criar uma nova avaliação nos formatos ampliados com esta versão exata?':'Criar uma nova avaliação com esta versão exata?'))return;
       const body=Object.freeze({sourceId:id,sourceVersion:version,id:crypto.randomUUID(),requestId:crypto.randomUUID(),title,consentV2:v.lane===2});
       pending={here,base,body};void submit(ev.currentTarget);
      }));
     }
    }
    say('O rascunho aberto não foi alterado.');if(focus.owns())focusIn(h);
   }catch(e){if(ctl===read&&!ctl.signal.aborted)say('Não foi possível abrir esta versão.');}finally{focus.close();}
 }
 async function submit(trigger){
   const x=pending;if(!x||write||scope()!==x.here||!enabled())return;
   const lease=draft.lockAssembly(x.base);if(!lease){say('Conclua as alterações pendentes antes de tentar novamente.');return;}
   const focus=focusLease(trigger),ctl=write=new AbortController();sync();say('Confirmando duplicação.');
   let done=false;
   try{
    const {receipt}=await api('history/clone',{params:x.here,body:x.body,signal:ctl.signal});
    if(write!==ctl||pending!==x||scope()!==x.here)return;
    if(receipt?.id!==x.body.id||receipt.requestId!==x.body.requestId||receipt.version!==(x.body.consentV2?2:1))throw Error('history_protocol');
    await draft.confirmClone(receipt,lease,ctl.signal);
    if(write!==ctl||pending!==x){done=true;return;}
    done=true;pending=null;sync();say('Cópia confirmada.');if(focus.owns())focusIn(ui('composer'));
   }catch(e){
    if(write!==ctl||pending!==x)return;
    if([400,404,409].includes(e.status)){
     pending=null;say(e.message==='history_newer_head'?'A cópia foi confirmada, mas já tem uma versão mais recente. Abra-a em Minhas avaliações.':'A duplicação foi recusada. A versão original permanece intacta.');
    }else{
     say('Não foi possível confirmar a cópia. Tente confirmar a mesma operação; ela não será duplicada.');
     const retry=button('Confirmar a mesma duplicação',ev=>void submit(ev.currentTarget));detail.replaceChildren(retry);
     if(focus.owns())focusIn(retry);
    }
   }finally{draft.unlockAssembly(lease);if(write===ctl)write=null;sync();if(done&&focus.owns())focusIn(ui('composer'));focus.close();}
 }
 function suspend(){read?.abort();write?.abort();box.hidden=true;}
 return {reset,sync,suspend,hasWork:()=>!!pending||!!write};
}
