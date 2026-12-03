// Structured private authorship; mounted only inside the synthetic loopback composer.
export function mountDraftAuthor({root,element,withIcon,request,attach,committed}){
 const mount=root.querySelector('#q3-author');
 if(!mount)return null;
 const make=(tag,id,value)=>{
   const n=element(tag,value);
   if(id)n.id='q3-author-'+id;
   return n;
 };
 const status=make('p','status');status.className='q2-state';
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.setAttribute('aria-atomic','true');
 const say=(symbol,message)=>withIcon(status,symbol,message);
 const line=(label,control)=>{
   const wrap=element('div');wrap.className='q3-field';
   const l=element('label',label);l.htmlFor=control.id;wrap.append(l,control);return wrap;
 };
 const button=(id,label,symbol,work)=>{
   const b=make('button',id);b.type='button';b.className='secondary';withIcon(b,symbol,label);
   b.addEventListener('click',work);return b;
 };
 const select=(id,entries)=>{
   const n=make('select',id);
   for(const [value,name] of entries){const o=element('option',name);o.value=value;n.append(o);}
   return n;
 };
 const field=(id,max,textarea=false)=>{
   const n=make(textarea?'textarea':'input',id);n.maxLength=max;
   if(textarea)n.rows=2;else n.type='text';
   return n;
 };
 const title=make('h3','title','Questões autorais');title.tabIndex=-1;
 mount.setAttribute('aria-labelledby',title.id);
 const pick=select('pick',[['','Escolha uma revisão']]);
 const position=make('input','position');position.type='number';position.min='1';position.step='1';
 const positionField=line('Posição no rascunho',position);
 const form=make('form','form');form.setAttribute('aria-label','Editar questão autoral');form.noValidate=true;form.hidden=true;
 const heading=make('h4','form-title','Nova questão autoral');heading.tabIndex=-1;
 const titleInput=field('question-title',120), stem=field('stem',1200,true), math=field('math',160);
 const kind=select('kind',[['multiple_choice','Múltipla escolha'],['discursive','Discursiva']]);
 const expected=field('expected',900,true), criteria=field('criteria',1085,true);
 const space=select('space',[['lines','Linhas'],['box','Quadro'],['open','Aberto']]);
 const amount=make('input','amount');amount.type='number';amount.min='1';amount.max='30';amount.step='1';
 const amountField=line('Quantidade de linhas ou quadros',amount);
 const objective=element('fieldset'), discourse=element('fieldset');
 objective.append(element('legend','Alternativas e gabarito'));
 discourse.append(element('legend','Resposta e critérios'),line('Resposta esperada',expected),line('Critérios (um por linha)',criteria),line('Espaço para resposta',space),amountField);
 const choices=element('div');choices.className='q3-author-options';
 const actionRow=element('div');actionRow.className='q2-actions';
 const saveButton=button('save','Salvar questão autoral','plus',()=>{});saveButton.className='button-primary';saveButton.type='submit';saveButton.setAttribute('form',form.id);
 const retryButton=button('retry','Tentar a mesma autoria','search',()=>void deliver());retryButton.hidden=true;
 const authorNotice=make('p','notice');authorNotice.className='q2-meta';authorNotice.hidden=true;
 const formsHelp=element('p','Nesta prévia: múltipla escolha com 2 a 5 alternativas ou discursiva. Outros tipos e mídia ainda não estão no editor.');
 formsHelp.className='q2-meta';
 const formulaHelp=make('p','math-help','Exemplos: 20% ou x<y>0. Campo de matemática simples, sem comandos.');
 formulaHelp.className='q2-meta';math.setAttribute('aria-describedby',formulaHelp.id);
 const recordControls=element('div');recordControls.className='q2-actions';
 let draft=null,items=[],editing=null,proposal=null,waiting=false,dirty=false,
     choicesModel=[],correct='',serial=0,epoch=0,attaching=false,unavailable=false,blocked=false;
 const key=x=>x.id+'@'+x.revision;
 const sameDraft=id=>draft?.id===id;
 const selected=()=>items.find(x=>key(x)===pick.value);
 const attached=x=>x&&draft?.slots.find(s=>s.sourceKind==='authored'&&s.id===x.id);
 function state(){
   mount.hidden=!draft;
   const x=selected(), pinned=attached(x);
   const busy=waiting||!!proposal;
   saveButton.hidden=form.hidden;saveButton.disabled=busy||blocked||unavailable;
   newButton.disabled=busy;
   openButton.disabled=!x||busy;
   pick.disabled=busy;
   addOption.disabled=busy||choicesModel.length>=5;
   for(const control of form.querySelectorAll('input,select,textarea,[data-option-remove]'))control.disabled=busy||
     control.closest('fieldset')?.hidden===true||control.dataset.optionRemove==='true'&&choicesModel.length<=2;
   retryButton.hidden=!proposal||waiting;
   cancelButton.hidden=(!dirty&&!proposal&&!blocked&&!unavailable)||waiting;
   positionField.hidden=!x||!!pinned;
   position.disabled=!x||busy;
   attachButton.disabled=!x||!!pinned||busy||attaching;
   authorNotice.hidden=!pinned;
   authorNotice.textContent=pinned?
     'No rascunho: revisão '+pinned.revision+'. Editar aqui não troca a revisão anexada.':'';
   withIcon(newButton,'plus',dirty?'Descartar edição e criar nova':'Nova questão autoral');
   withIcon(openButton,'search',dirty?'Descartar edição e abrir revisão':'Abrir revisão');
 }
 function mark(){dirty=true;state();}
 function drawChoices(focusId){
   choices.replaceChildren();
   choicesModel.forEach((o,i)=>{
     const row=element('div');row.className='q3-author-option';
     const input=field('option-'+o.id,240);input.value=o.label;
     input.addEventListener('input',()=>{o.label=input.value;mark();});
     const ck=make('input','correct-'+o.id);ck.type='radio';ck.name='q3-author-correct';ck.value=o.id;ck.checked=correct===o.id;
     ck.addEventListener('change',()=>{correct=o.id;mark();});
     const remove=button('remove-'+o.id,'Remover alternativa '+(i+1),'x',()=>{
       const pos=choicesModel.indexOf(o);choicesModel.splice(pos,1);if(correct===o.id)correct='';
       mark();drawChoices(choicesModel[Math.min(pos,choicesModel.length-1)]?.id);
     });
     remove.dataset.optionRemove='true';
     row.append(line('Alternativa '+(i+1),input),line('Correta para alternativa '+(i+1),ck),remove);
     choices.append(row);
   });
   state();
   if(focusId)choices.querySelector('#q3-author-option-'+focusId)?.focus();
 }
 function reset(open=false){
   editing=null;proposal=null;blocked=false;unavailable=false;dirty=false;serial=2;correct='';
   choicesModel=[{id:'opt-1',label:''},{id:'opt-2',label:''}];
   titleInput.value='';stem.value='';math.value='';kind.value='multiple_choice';
   expected.value='';criteria.value='';space.value='lines';amount.value='4';
   form.hidden=!open;
   heading.textContent='Nova questão autoral';
   renderKind();drawChoices();
 }
 function renderKind(){
   objective.hidden=kind.value!=='multiple_choice';
   discourse.hidden=kind.value!=='discursive';
   amountField.hidden=space.value==='open';
   state();
 }
 function fill(formState,entry){
   editing=entry;proposal=null;blocked=false;unavailable=false;dirty=false;form.hidden=false;
   heading.textContent='Questão autoral · revisão '+entry.revision;
   // A different record owns both type buffers, including its inactive type.
   choicesModel=[{id:'opt-1',label:''},{id:'opt-2',label:''}];serial=2;correct='';
   expected.value='';criteria.value='';space.value='lines';amount.value='4';
   titleInput.value=formState.title;stem.value=formState.stem;math.value=formState.math;kind.value=formState.kind;
   if(formState.kind==='multiple_choice'){
     choicesModel=formState.options.map(x=>({...x}));correct=formState.correct;
     serial=Math.max(0,...choicesModel.map(x=>Number(x.id.split('-').at(-1))));
   }else{
     expected.value=formState.expected;criteria.value=formState.criteria.join('\n');space.value=formState.space;amount.value=formState.amount??4;
   }
   renderKind();drawChoices();titleInput.focus();
 }
 function refreshControls(keep=''){
   const option=element('option','Escolha uma revisão');option.value='';
   pick.replaceChildren(option);
   for(const x of items){
     const o=element('option',(x.title||'Questão autoral')+' · revisão '+x.revision);o.value=key(x);pick.append(o);
   }
   if(items.some(x=>key(x)===keep))pick.value=keep;
   state();
 }
 async function refresh(draftId,keep=''){
   const mine=epoch;
   try{
     const list=await request('author-list',{draftId});
     if(!sameDraft(draftId)||mine!==epoch)return;
     const known=new Map(list.items.map(x=>[key(x),x]));
     for(const entry of draft.slots.filter(x=>x.sourceKind==='authored')){
       if(known.has(key(entry)))continue;
       const x=await request('author-read',{draftId,id:entry.id,revision:entry.revision,summary:true});
       if(!sameDraft(draftId)||mine!==epoch)return;
       known.set(key(x),x);
     }
     const remembered=items.find(x=>key(x)===keep);
     if(remembered&&!known.has(keep))known.set(keep,remembered);
     items=[...known.values()];refreshControls(keep);
   }catch{
     if(sameDraft(draftId)&&mine===epoch)say('circle-x','Não foi possível consultar as revisões autorais.');
   }
 }
 async function openChosen(){
   const x=selected();if(!x||waiting||proposal||!draft)return;
   const draftId=draft.id,mine=++epoch;
   waiting=true;state();say('circle-help','Abrindo revisão autoral…');
   try{
     const result=await request('author-read',{draftId,id:x.id,revision:x.revision});
     if(!sameDraft(draftId)||mine!==epoch)return;
     if(result.id!==x.id||result.revision!==x.revision)throw Error('author_form_unsupported');
     waiting=false;fill(result.form,x);
     say('check-circle','Revisão autoral '+x.revision+' aberta.');
   }catch(e){
     if(sameDraft(draftId)&&mine===epoch)say('circle-x',e.message==='author_form_unsupported'?
       'Esta revisão usa um formato que este editor local não altera.':'Não foi possível abrir a revisão autoral.');
   }finally{
     if(sameDraft(draftId)&&mine===epoch){waiting=false;state();}
   }
 }
 function values(){
   const base={title:titleInput.value,stem:stem.value,math:math.value,kind:kind.value};
   if(!base.stem.trim()){say('circle-x','Escreva o enunciado.');stem.focus();return null;}
   if(kind.value==='multiple_choice'){
     if(choicesModel.some(x=>!x.label.trim())){say('circle-x','Preencha todas as alternativas.');return null;}
     if(!choicesModel.some(x=>x.id===correct)){say('circle-x','Escolha a alternativa correta.');return null;}
     return {...base,options:choicesModel.map(x=>({...x})),correct};
   }
   const cr=criteria.value.split('\n').map(s=>s.trim()).filter(Boolean);
   if(!expected.value.trim()&&!cr.length){say('circle-x','Informe a resposta esperada ou ao menos um critério.');return null;}
   if(cr.length>6){say('circle-x','Use até seis critérios neste editor.');return null;}
   const qty=space.value==='open'?null:amount.valueAsNumber;
   if(qty!==null&&(!Number.isInteger(qty)||qty<1||qty>30)){say('circle-x','Informe de 1 a 30 para esse espaço.');return null;}
   return {...base,expected:expected.value,criteria:cr,space:space.value,amount:qty};
 }
 const errors={
   author_form_invalid:'Confira os campos da questão.',
   author_correct_required:'Escolha a alternativa correta.',
   author_rubric_required:'Informe a resposta esperada ou ao menos um critério.',
   author_space_invalid:'Confira a configuração do espaço de resposta.',
   author_math_invalid:'Use apenas uma expressão matemática simples, sem tags ou comandos.',
   author_math_too_long:'A expressão com espaços tem mais de 160 caracteres. Encurte a expressão sem alterar seu significado.',
   author_markup_forbidden:'Use texto e o campo de matemática, sem HTML.',
   author_draft_changed:'O rascunho mudou. O texto está mantido; confirme o rascunho e tente de novo.',
   author_revision_conflict:'Esta questão ganhou outra revisão. O texto está mantido; abra uma revisão explícita para continuar.',
   author_request_conflict:'O pedido não corresponde à tentativa registrada. Nada foi substituído.',
   author_input_invalid:'Confira os campos e os limites desta questão.'
 };
 async function deliver(){
   if(!proposal||waiting||!draft)return;
   const p=proposal,mine=epoch;
   let focusAfter=null;
   waiting=true;state();say('circle-help','Salvando revisão autoral…');
   try{
     const result=await request(p.route,p.body);
     if(!sameDraft(p.body.draftId)||mine!==epoch||proposal!==p)return;
     const r=result.receipt;
     if(r?.requestId!==p.body.requestId||r.draftId!==p.body.draftId||r.draftRevision!==p.body.expectedDraftRevision||
        r.revision!==(p.body.expectedRevision??0)+1||r.action!==(p.body.id?'author.revise':'author.create')||
        (p.body.id&&p.body.id!==r.id)||typeof r.id!=='string')throw new Error('receipt_not_confirmed');
     const entry={id:r.id,revision:r.revision,title:result.title};
     // Only the receipt's exact revision is selected, never the database head by inference.
     editing=entry;proposal=null;dirty=false;blocked=false;waiting=false;
     if(!items.some(x=>key(x)===key(entry)))items=[...items,entry];
     heading.textContent='Questão autoral · revisão '+entry.revision;
     refreshControls(key(entry));say('check-circle','Autoria salva · revisão '+entry.revision+'.');
     focusAfter=pick;
     void refresh(draft.id,key(entry));
   }catch(e){
     if(!sameDraft(p.body.draftId)||mine!==epoch)return;
     if(errors[e.message]){
       proposal=null;blocked=['author_revision_conflict','author_request_conflict'].includes(e.message);
       say('circle-x',errors[e.message]);
       if(blocked)void refresh(draft.id,editing?key(editing):'');
     }else{
       say('circle-x','Não foi possível confirmar a autoria. A edição está mantida para tentar a mesma gravação.');
       focusAfter=retryButton;
     }
   }finally{
     if(sameDraft(p.body.draftId)&&mine===epoch){
       waiting=false;state();
       const active=document.activeElement;
       if(focusAfter&&(active===document.body||mount.contains(active)))focusAfter.focus();
     }
   }
 }
 function sendForm(){
   if(!draft||form.hidden||proposal||waiting||blocked)return;
   if(!committed()){say('circle-x','Aguarde a confirmação do rascunho antes de salvar a autoria.');return;}
   const formValues=values();if(!formValues)return;
   const body={draftId:draft.id,expectedDraftRevision:draft.revision,requestId:crypto.randomUUID(),form:formValues};
   if(editing)Object.assign(body,{id:editing.id,expectedRevision:editing.revision});
   proposal={body,route:editing?'author-revise':'author-create'};
   void deliver();
 }
 form.addEventListener('submit',e=>{e.preventDefault();sendForm();});
 form.addEventListener('input',e=>{if(!choices.contains(e.target))mark();});
 kind.addEventListener('change',()=>{mark();renderKind();});
 space.addEventListener('change',()=>{mark();renderKind();});
 const addOption=button('add-option','Adicionar alternativa','plus',()=>{
   if(choicesModel.length>=5)return;
   const id='opt-'+(++serial);choicesModel.push({id,label:''});mark();drawChoices(id);
 });
 objective.append(choices,addOption);
 const newButton=button('new','Nova questão autoral','plus',()=>{
   reset(true);say('circle-help','Preencha a nova questão autoral.');titleInput.focus();
 });
 const openButton=button('open','Abrir revisão','search',()=>void openChosen());
 const attachButton=button('attach','Anexar esta revisão','plus',async()=>{
   const x=selected();
   if(!draft||!x||attached(x)||attaching)return;
   if(!committed()){say('circle-x','Aguarde a confirmação do rascunho antes de anexar.');return;}
   const pos=position.valueAsNumber,draftId=draft.id;
   if(!Number.isInteger(pos)||pos<1||pos>draft.slots.length+1){say('circle-x','Informe uma posição válida no rascunho.');position.focus();return;}
   attaching=true;state();say('circle-help','Anexando a revisão escolhida…');
   let confirmed=false;
   try{
     const r=await attach({sourceKind:'authored',id:x.id,revision:x.revision},pos);
     confirmed=r?.action==='add';
     if(sameDraft(draftId))say(confirmed?'check-circle':'circle-x',confirmed?
       'Revisão '+x.revision+' anexada ao rascunho.':'Não houve confirmação do vínculo. Confira o estado do rascunho.');
   }finally{
     if(sameDraft(draftId)){
       attaching=false;state();
       const active=document.activeElement;
       if(active===document.body||active===root.querySelector('#q3-title')||mount.contains(active)){
         const retry=root.querySelector('#q3-retry');
         (confirmed||!retry||retry.hidden?pick:retry).focus();
       }
     }
   }
 });
 const cancelButton=button('cancel','Descartar edição local da autoria','x',()=>{
   reset(false);say('circle-help','Edição local descartada, sem apagar revisões gravadas.');
   newButton.focus();
 });
 pick.addEventListener('change',()=>state());
 actionRow.append(saveButton,retryButton,cancelButton);
 // Keep retry and explicit discard outside the text-input disable loop.
 form.append(heading,line('Título da questão autoral',titleInput),line('Enunciado da questão autoral',stem),
   line('Expressão matemática opcional',math),formulaHelp,line('Tipo da questão autoral',kind),objective,discourse);
 recordControls.append(newButton,openButton,attachButton);
 mount.append(title,formsHelp,status,line('Revisão autoral',pick),positionField,authorNotice,recordControls,form,actionRow);
 window.addEventListener('beforeunload',e=>{if(draft&&(dirty||proposal)){e.preventDefault();e.returnValue='';}});
 return {
   update(next){
     const changed=next?.id!==draft?.id;
     draft=next;
     if(changed){
       epoch++;attaching=false;waiting=false;items=[];reset();
       refreshControls();
       if(draft)void refresh(draft.id);
     }
     if(draft){
       position.max=String(draft.slots.length+1);
       if(changed||!position.value||Number(position.value)>draft.slots.length+1)position.value=position.max;
     }
     saveButton.hidden=form.hidden;
     state();
   }
 };
}
