import {make,spellStatus,focusIn,focusLease} from './view.mjs';
const tag=(x,id)=>'qapp-author-'+x+'-'+id;
export function authoring({ui,api,scope,enabled,draft}){
 const parent=ui('author-panel'),say=make('p',undefined,'qapp-status');
 say.setAttribute('role','status');say.setAttribute('aria-live','polite');
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(svg.namespaceURI,'use');
 svg.setAttribute('viewBox','0 0 24 24');svg.classList.add('salta6-icon');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.append(use);
 say.append(svg,make('span'));const status=t=>spellStatus(say,t);
 const form=make('form'),editorTitle=make('h5','Nova questão autoral'),objective=make('fieldset'),discursive=make('fieldset');
 form.setAttribute('aria-label','Editar questão autoral');
 const info=make('p','Questões privadas de Matemática, só neste rascunho. Nesta etapa: múltipla escolha com 2 a 5 alternativas ou discursiva, sem mídia.','qapp-help');
 function field(to,caption,id,input='input'){
   const lbl=make('label',caption),el=make(input);el.id=tag('field',id);lbl.htmlFor=el.id;to.append(lbl,el);return el;
 }
 function button(to,text,fn,primary=false){
   const b=make('button',text,primary?'qapp-primary':'qapp-secondary');b.type='button';b.addEventListener('click',fn);to.append(b);return b;
 }
 const list=field(parent,'Revisões autorais recentes','list','select');
 const open=button(parent,'Abrir revisão autoral',()=>void editOne());
 const fresh=button(parent,'Nova questão autoral',()=>{if(!draftWarning())return;clearForm();form.hidden=false;focusIn(title);controls();});
 const attach=button(parent,'Anexar revisão autoral',()=>attachOne());attach.hidden=true;
 const pinNote=make('p','', 'qapp-help');parent.append(pinNote,say,info,form);
 form.append(editorTitle);
 const title=field(form,'Título da questão autoral','title'),stem=field(form,'Enunciado autoral','stem','textarea'),math=field(form,'Expressão matemática simples','math');
 title.maxLength=120;stem.maxLength=1200;math.maxLength=160;
 const kind=field(form,'Tipo da questão autoral','kind','select');
 kind.append(new Option('Múltipla escolha','multiple_choice'),new Option('Discursiva','discursive'));
 form.append(objective,discursive);
 objective.append(make('legend','Alternativas e chave obrigatória'));
 const n=field(objective,'Número de alternativas','count','select');
 for(const size of [2,3,4,5])n.append(new Option(String(size),String(size)));
 const options=Array.from({length:5},(_,i)=>{const span=make('div'),el=field(span,'Alternativa '+String.fromCharCode(65+i),'option-'+i);el.maxLength=320;objective.append(span);return {span,el};});
 const correct=field(objective,'Alternativa correta (obrigatória a cada revisão)','correct','select');
 discursive.append(make('legend','Resposta, critérios e espaço'));
 const expected=field(discursive,'Resposta esperada nova','expected','textarea'),rubrics=field(discursive,'Novos critérios, um por linha','criteria','textarea');
 expected.maxLength=900;rubrics.maxLength=2171;
 const space=field(discursive,'Espaço de resposta','space','select'),amount=field(discursive,'Quantidade de linhas ou quadros','amount');
 amount.type='number';amount.min='1';amount.max='30';
 space.append(new Option('Linhas','lines'),new Option('Quadro','box'),new Option('Aberto','open'));
 const save=button(form,'Salvar questão autoral',()=>{},true);save.type='submit';
 const retry=button(parent,'Confirmar a mesma autoria',()=>void transmit(retry));
 const shared=field(parent,'Pontos comuns às questões do rascunho','points');shared.inputMode='decimal';shared.maxLength=8;shared.value='1';
 const share=button(parent,'Aplicar pontos a todas as questões',()=>{if(draft.sharedPoints(shared.value.trim()))status('Pontos comuns aplicados às questões atuais. Acompanhe a gravação no rascunho.');else status('Informe pontos válidos e abra um rascunho com questões.');});
 let bound=null,items=[],edited=null,pending=null,busy=false,dirty=false,run=0,read=null,write=null,loaded=false,settled=null;
 const own=()=>enabled()&&!!scope()&&!!bound;
 const selected=()=>items.find(x=>x.id===list.value);
 const currentPin=x=>(settled?.slots??[]).find(s=>s.sourceKind==='authored'&&s.questionId===x?.id);
 function mode(resetKey=false){
   const yes=kind.value==='multiple_choice',count=Number(n.value);
   objective.hidden=!yes;discursive.hidden=yes;
   options.forEach((r,i)=>{r.span.hidden=i>=count;if(i>=count)r.el.value='';});
   const last=resetKey?'':correct.value;
   correct.replaceChildren(new Option('Escolha a alternativa',''),...Array.from({length:count},(_,i)=>new Option(String.fromCharCode(65+i),String(i))));
   if([...correct.options].some(x=>x.value===last))correct.value=last;
   amount.disabled=space.value==='open';
 }
 function controls(){
   ui('author').hidden=!own();const x=selected(),pinned=currentPin(x);
   const locked=!own()||!settled||!!pending||busy;
   for(const el of form.elements)el.disabled=locked||(el===amount&&space.value==='open');
   open.disabled=locked||!x;fresh.disabled=locked;list.disabled=locked||!loaded;
   attach.hidden=!x||pinned?.revision===x?.revision||!settled;attach.disabled=locked||dirty;
   attach.textContent=pinned?'Trocar para revisão '+x.revision:'Anexar revisão autoral';
   pinNote.textContent=pinned?'No rascunho: revisão '+pinned.revision+'. Editar aqui não troca a revisão anexada.':'';
   shared.disabled=share.disabled=locked||!settled?.slots.length;
   retry.hidden=!pending||busy;retry.disabled=!own()||!settled;
 }
 function clearForm(){
   form.reset();title.value='';stem.value='';math.value='';options.forEach(x=>{x.el.value='';});
   kind.value='multiple_choice';n.value='4';correct.value='';expected.value='';rubrics.value='';space.value='lines';amount.value='4';
   edited=null;dirty=false;editorTitle.textContent='Nova questão autoral';mode(true);
 }
 function reset(){
   run++;read?.abort();write?.abort();read=null;write=null;bound=null;items=[];pending=null;busy=false;loaded=false;settled=null;
   list.replaceChildren(new Option('Escolha uma revisão',''));clearForm();form.hidden=true;shared.value='1';status('Abra um rascunho salvo.');controls();
 }
 function suspend(){
   run++;read?.abort();write?.abort();busy=false;loaded=false;
   status(pending?'Autoria não confirmada. Confirme a mesma gravação.':'Aguardando confirmação de acesso.');controls();
 }
 async function load(){
   const here=scope(),id=bound,mark=run;
   if(!own()||document.hidden)return;
   read?.abort();const controller=new AbortController();read=controller;
   try{
     const r=await api('authoring/list',{params:{...here,draftId:id},signal:controller.signal});
     if(mark!==run||scope()!==here||bound!==id||controller.signal.aborted)return;
     if(r.draftId!==id||!Array.isArray(r.items))throw Error('author_protocol');
     const selectedId=list.value;items=r.items;loaded=true;
     list.replaceChildren(new Option('Escolha uma revisão',''),...items.map(x=>new Option(x.title+' · revisão '+x.revision,x.id)));
     if(items.some(x=>x.id===selectedId))list.value=selectedId;
     controls();
   }catch(e){if(mark===run&&e.name!=='AbortError')status('Não foi possível carregar as questões autorais.');}
 }
 function sync(){
   const model=draft.authorHeader(),current=draft.authorContext();
   if(!enabled()){controls();return;}
   if(model&&model.id!==bound){reset();bound=model.id;settled=current;void load();}
   else if(!model&&scope()&&bound){reset();}
   else if(model&&bound===model.id&&!!current&&!loaded&&(!read||read.signal.aborted))void load();
   settled=current;controls();
 }
 function draftWarning(){
   return !pending&&!dirty||confirm('Descartar a edição ou confirmação autoral pendente?');
 }
 async function editOne(){
   const x=selected(),here=scope(),id=bound,mark=run;
   if(!x||!settled||!draftWarning())return;
   busy=true;controls();const focus=focusLease(open);
   try{
     const data=await api('authoring/item',{params:{...here,draftId:id,id:x.id,revision:x.revision}});
     if(mark!==run||bound!==id||scope()!==here)return;
     if(data.draftId!==id||data.item?.id!==x.id||data.item.revision!==x.revision)throw Error('author_protocol');
     const item=data.item,r=item.response;clearForm();edited={id:item.id,revision:item.revision};form.hidden=false;
     editorTitle.textContent='Revisão '+item.revision+' · Questão autoral';
     title.value=item.title;stem.value=item.stem;math.value=item.math;kind.value=r.kind;
     if(r.kind==='multiple_choice'){
       n.value=String(r.options.length);mode(true);r.options.forEach((v,i)=>{options[i].el.value=v;});
     }else{space.value=r.space.kind;amount.value=r.space.amount??4;mode(true);}
     status('Revisão aberta. Informe novamente a chave ou os critérios para salvar outra revisão.');
     if(focus.owns())focusIn(title);
   }catch(e){if(mark===run)status('Não foi possível abrir esta revisão autoral.');}
   finally{if(mark===run){busy=false;controls();}focus.close();}
 }
 function attachOne(){
   const x=selected(),pin=currentPin(x);if(!x||!settled||dirty)return;
   if(pin&&!confirm('Trocar o vínculo para a revisão '+x.revision+'? A revisão anterior permanece guardada.'))return;
   if(draft.attachAuthor(x)){status('Revisão '+x.revision+' escolhida. Confirme no botão Salvar rascunho.');}
 }
 function payload(){
   const common={title:title.value,stem:stem.value.replace(/\r?\n/gu,' '),math:math.value};
   if(kind.value==='multiple_choice'){
     if(correct.value==='')throw Error('Informe novamente a alternativa correta.');
     return {...common,response:{kind:kind.value,options:options.slice(0,Number(n.value)).map(x=>x.el.value),correct:Number(correct.value)}};
   }
   const criteria=rubrics.value.split(/\r?\n/u).map(x=>x.trim()).filter(Boolean),answer=expected.value.replace(/\r?\n/gu,' ');
   if(!answer.trim()&&!criteria.length)throw Error('Informe uma nova resposta esperada ou novos critérios.');
   return {...common,response:{kind:kind.value,expected:answer,criteria,space:{kind:space.value,amount:space.value==='open'?null:amount.valueAsNumber}}};
 }
 async function transmit(trigger){
   if(!own()||!settled||!pending||busy||document.hidden)return;
   const here=scope(),mark=run,id=bound,x=pending,controller=new AbortController(),focus=focusLease(trigger);
   write=controller;busy=true;controls();status('Confirmando revisão autoral…');
   try{
     const result=await api(x.path,{params:here,body:x.body,signal:controller.signal});
     if(mark!==run||scope()!==here||bound!==id)return;
     const r=result.receipt;
     if(r?.requestId!==x.body.requestId||r.id!==x.body.id||r.revision!==x.body.expectedRevision+1||
      r.draftId!==id||r.draftVersion!==x.body.expectedDraftVersion)throw Error('authored_protocol');
     pending=null;clearForm();form.hidden=true;await load();
     if(mark!==run)return;
     list.value=r.id;controls();status('Questão autoral salva · revisão '+r.revision+'.');
     if(focus.owns())focusIn(list);
   }catch(e){
     if(mark!==run)return;
     if([400,404,409].includes(e.status)){
       pending=null;
       status(({authored_key_required:'Informe novamente a alternativa correta.',authored_rubric_required:'Informe a resposta esperada ou critérios.',
        authored_space_invalid:'Confira como deseja o espaço da resposta.',author_draft_changed:'O rascunho mudou; sua edição foi mantida.',
        author_revision_conflict:'Outra versão foi salva. Seu texto foi mantido.'})[e.message]??'O servidor não aceitou a revisão; sua edição foi mantida.');
     }else status('Autoria não confirmada. Confirme a mesma gravação.');
   }finally{if(mark===run){busy=false;write=null;controls();if(pending&&focus.owns())focusIn(retry);}focus.close();}
 }
 form.addEventListener('submit',e=>{
   e.preventDefault();if(!settled||pending||busy)return;
   let item;try{item=payload();}catch(err){status(err.message);return;}
   pending={path:edited?'authoring/revise':'authoring/create',body:{draftId:bound,expectedDraftVersion:settled.version,
    id:edited?.id??crypto.randomUUID(),expectedRevision:edited?.revision??0,requestId:crypto.randomUUID(),item}};
   void transmit(e.submitter);
 });
 form.addEventListener('input',()=>{dirty=true;status('Edição autoral não confirmada.');controls();});
 kind.addEventListener('change',()=>{options.forEach(x=>{x.el.value='';});expected.value='';rubrics.value='';mode(true);controls();});
 n.addEventListener('change',()=>mode(true));space.addEventListener('change',()=>{mode();controls();});
 list.addEventListener('change',controls);
 clearForm();form.hidden=true;controls();
 return {reset,suspend,sync,hasWork:()=>dirty||!!pending,canLeave:draftWarning};
}
