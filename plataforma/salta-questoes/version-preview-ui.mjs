// Scoped logical preview for the synthetic loopback fixture. No issued or physical views.
export function mountLogicalVersions({root,element,withIcon,request}){
 const mount=root.querySelector('#q3-versions');
 if(!mount)return null;
 const LETTERS=['A','B','C'];
 const MODES=[['','Escolha a estratégia'],['original','Manter ordem'],['questions','Embaralhar questões'],
   ['alternatives','Embaralhar alternativas'],['both','Embaralhar questões e alternativas']];
 const make=(tag,id,text)=>{
   const n=element(tag,text);
   if(id)n.id='q3-version-'+id;
   return n;
 };
 const label=(text,control)=>{
   const box=element('div');box.className='q3-field';
   const l=element('label',text);l.htmlFor=control.id;box.append(l,control);return box;
 };
 const head=make('h3','title','Prévia lógica das versões');
 mount.setAttribute('aria-labelledby',head.id);
 const hint=element('p','Compare a ordem das mesmas questões. Esta prévia não gera prova nem escolhe uma versão para aplicar.');
 hint.className='q2-meta';
 const status=make('p','status');status.className='q2-state';
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.setAttribute('aria-atomic','true');
 const say=(icon,text)=>withIcon(status,icon,text);
 const form=make('form','form');form.setAttribute('aria-label','Configurar simulação de versões');form.noValidate=true;
 const seed=make('input','seed');seed.type='text';seed.maxLength=128;
 seed.placeholder='Ex.: Lista de álgebra · 1';
 const modes=element('div');modes.className='q3-version-modes';
 const strategy=new Map(), captions=new Map();
 for(const letter of LETTERS){
   const s=make('select','mode-'+letter);
   for(const [value,title] of MODES){const o=element('option',title);o.value=value;s.append(o);}
   const caption=make('p','mode-caption-'+letter);caption.className='q3-version-choice-text q2-meta';caption.hidden=true;
   s.setAttribute('aria-describedby',caption.id);
   const block=label('Estratégia da versão '+letter,s);block.append(caption);
   strategy.set(letter,s);captions.set(letter,caption);modes.append(block);
 }
 const simulate=make('button','simulate');simulate.type='submit';simulate.className='button-primary';
 withIcon(simulate,'list-checks','Simular versões');
 const formActions=element('div');formActions.className='q2-actions';formActions.append(simulate);
 form.append(label('Semente da simulação',seed),modes,formActions);
 const mark=make('p','gate');mark.className='q2-state';mark.hidden=true;
 const revision=make('p','revision');revision.className='q2-meta';revision.hidden=true;
 const navigation=make('nav','navigation');navigation.className='q2-actions';navigation.hidden=true;
 navigation.setAttribute('aria-label','Escolher versão para ver');
 const letters=new Map();
 for(const l of LETTERS){
   const btn=make('button','choose-'+l);btn.type='button';btn.className='secondary';
   btn.setAttribute('aria-pressed','false');withIcon(btn,'list-checks','Ver versão '+l);
   btn.addEventListener('click',()=>void select(l));
   letters.set(l,btn);navigation.append(btn);
 }
 const surface=make('section','result');surface.className='q3-version-result';surface.hidden=true;
 const versionTitle=make('h4','result-title');versionTitle.tabIndex=-1;
 surface.setAttribute('aria-labelledby',versionTitle.id);
 const note=make('p','notice');note.className='q2-state';note.hidden=true;
 const list=make('ol','items');list.setAttribute('aria-label','Ordem lógica da versão selecionada');
 surface.append(versionTitle,note,list);
 mount.append(head,hint,status,form,mark,revision,navigation,surface);
 let draft=null,ready=false,plan=null,waiting=false,serial=0,letterSerial=0;
 const format=v=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3,useGrouping:false}).format(v/1000);
 const points=v=>format(v)+' '+(v===1000?'ponto':'pontos');
 const sourceKind=s=>s.sourceKind==='authored'?'Autoral':'Oficial';
 const same=(a,b)=>a?.id===b?.id&&a?.revision===b?.revision;
 const snapshotKey=r=>r.sourceKind+'|'+r.id+'|'+r.revision;
 function controls(){
   mount.hidden=!draft;
   simulate.disabled=!ready||waiting||!draft?.slots.length;
   for(const b of letters.values())b.disabled=!ready||!plan;
 }
 function clearView(){
   letterSerial++;surface.hidden=true;
   list.replaceChildren();note.hidden=true;note.replaceChildren();
   for(const b of letters.values())b.setAttribute('aria-pressed','false');
 }
 function invalidate(message){
   const had=!!plan||waiting||!surface.hidden;
   serial++;waiting=false;plan=null;navigation.hidden=true;mark.hidden=true;revision.hidden=true;
   clearView();controls();
   if(had&&message)say('circle-help',message);
 }
 const configChange=()=>{
   invalidate('Configuração alterada. Simule novamente para ver as versões.');
 };
 seed.addEventListener('input',configChange);
 for(const [letter,s] of strategy)s.addEventListener('change',()=>{
   const caption=captions.get(letter);
   caption.hidden=!s.value;
   caption.textContent=s.value?'Selecionado: '+s.selectedOptions[0].textContent:'';
   configChange();
 });
 // An uncommitted authored form edit cannot update any pinned content. Clear a
 // visible view so no one interprets it as already showing the new edit.
 const authorPanel=root.querySelector('#q3-author');
 authorPanel?.addEventListener('input',e=>{
   if(e.target.closest('form'))invalidate('Há edição autoral local. A prévia foi fechada; a revisão já anexada não mudou.');
 });
 function setGate(spec){
   if(spec.status==='incompatible_logical_layout'){
     withIcon(mark,'circle-x','Impedimento lógico: formatos diferentes por posição. O manifesto físico não foi verificado.');
   }else{
     withIcon(mark,'circle-help','Manifesto físico ainda não verificado. Esta é apenas uma ordem lógica.');
   }
   mark.hidden=false;
 }
 const errors={
   version_draft_changed:'O rascunho ou uma publicação mudou. Retome o estado salvo e simule de novo.',
   catalog_changed:'A publicação mudou. Retome o rascunho e simule de novo.',
   version_empty_draft:'Inclua uma questão no rascunho antes de simular.',
   version_snapshot_blocked:'A seleção ou a ordem atual impede a simulação. Revise dependências e mantenha discursivas depois das demais.',
   version_stimulus_not_contiguous:'As questões que compartilham um estímulo precisam ficar juntas no rascunho.',
   version_mixed_group:'Há um grupo incompatível de questões discursivas e não discursivas.',
   version_input_invalid:'Confira a semente e a estratégia de cada versão.'
 };
 // A request may disable a button or hide its old result, causing a normal
 // body fallback. That is not permission to interrupt a later focus move.
 function focusWhile(trigger,{disabled=false,hideResult=false}={}){
   const origin=document.activeElement,body=document.body;
   const owned=origin===trigger||origin===body||mount.contains(origin);
   const mayFallBack=origin===body||disabled&&origin===trigger||hideResult&&surface.contains(origin);
   let moved=false;
   const onFocus=e=>{if(e.target!==origin&&e.target!==trigger&&e.target!==body)moved=true;};
   const onPointer=e=>{if(e.target!==origin&&!trigger.contains(e.target))moved=true;};
   const onWindowBlur=()=>{moved=true;};
   document.addEventListener('focusin',onFocus);
   document.addEventListener('pointerdown',onPointer,true);
   window.addEventListener('blur',onWindowBlur);
   return {
     apply(target){
       const now=document.activeElement;
       if(owned&&!moved&&(now===trigger||now===origin&&now!==body||now===body&&mayFallBack))target.focus();
     },
     stop(){
       document.removeEventListener('focusin',onFocus);
       document.removeEventListener('pointerdown',onPointer,true);
       window.removeEventListener('blur',onWindowBlur);
     }
   };
 }
 async function run(e){
   e.preventDefault();if(!ready||waiting||!draft)return;
   const modes=Object.fromEntries(LETTERS.map(l=>[l,strategy.get(l).value]));
   if(!seed.value.trim()||LETTERS.some(l=>!modes[l])){
     say('circle-x','Informe a semente e escolha a estratégia de cada versão.');
     if(!seed.value.trim())seed.focus();else strategy.get(LETTERS.find(l=>!modes[l])).focus();
     return;
   }
   const focus=focusWhile(e.submitter??simulate,{disabled:true});
   invalidate();
   const parent=draft, mine=serial;
   waiting=true;controls();say('circle-help','Simulando a revisão confirmada…');
   try{
     const result=await request('version-preview',{id:parent.id,expectedRevision:parent.revision,seed:seed.value,modes});
     if(mine!==serial||!ready||!same(parent,draft))return;
     if(result.schema!=='salta.questoes.version-preview.v1'||result.assessedDraft!==parent.id||result.draftRevision!==parent.revision||
       result.variantCount!==3||Object.hasOwn(result,'correction')||result.versions?.map(x=>x.letter).join(',')!=='A,B,C'||
       result.versions.some(x=>x.mode!==modes[x.letter]||x.items.length!==parent.slots.length)||
       result.q4?.sharedPhysicalManifestProved!==false||
       !['exact_manifest_unverified','incompatible_logical_layout'].includes(result.q4?.status))
       throw new Error('version_draft_changed');
     plan=result;setGate(result.q4);clearView();navigation.hidden=false;
     revision.textContent='Rascunho · revisão '+result.draftRevision+' · '+points(result.totalPointsMilli);
     revision.hidden=false;
     say('check-circle','Simulação pronta. Escolha A, B ou C para ver a ordem.');
     controls();focus.apply(letters.get('A')); // focus is not selection
   }catch(err){
     if(mine!==serial)return;
     say('circle-x',errors[err.message]??'Não foi possível simular as versões. Tente novamente.');
   }finally{focus.stop();if(mine===serial){waiting=false;controls();}}
 }
 form.addEventListener('submit',run);
 function verifyPins(fresh,current,v){
   const pins=new Set(fresh.slots.filter(x=>x.available).map(snapshotKey));
   if(!same(fresh,current)||fresh.slots.length!==v.items.length||!v.items.every(item=>pins.has(snapshotKey(item))))
     throw new Error('version_draft_changed');
 }
 function showRows(v,titles){
   list.replaceChildren();
   for(const item of v.items){
     const row=element('li');
     row.append(element('strong',titles.get(snapshotKey(item))||(sourceKind(item)==='Autoral'?'Questão autoral':'Questão oficial')));
     const meta=element('p',[sourceKind(item),'revisão '+item.revision,points(item.pointsMilli)].join(' · '));
     meta.className='q2-meta';row.append(meta);
     const types=item.responses.flatMap(x=>x.options.map(o=>o.marker+' '+o.id));
     if(types.length){
       const order=element('p','Ordem dos identificadores de alternativa: '+types.join(' · '));
       order.className='q2-meta';row.append(order);
     }
     if(item.discursive||item.requiresManual){
       const manual=element('p');manual.className='q2-state';
       withIcon(manual,'circle-help',item.discursive?'Discursiva · correção manual':'Questão de correção manual');
       row.append(manual);
     }
     list.append(row);
   }
 }
 async function select(letter){
   if(!plan||!ready||!draft)return;
   const focus=focusWhile(letters.get(letter),{hideResult:true});
   clearView();
   const p=plan, v=p.versions.find(x=>x.letter===letter), current=draft, mine=letterSerial;
   say('circle-help','Conferindo as referências antes de abrir a versão '+letter+'…');
   try{
     const fresh=await request('draft-read',{id:current.id});
     if(plan!==p||mine!==letterSerial||!ready)return;
     verifyPins(fresh,current,v);
     const titles=new Map(await Promise.all(v.items.map(async item=>{
       const value=await request(item.sourceKind==='authored'?'author-read':'detail',
         item.sourceKind==='authored'?{draftId:current.id,id:item.id,revision:item.revision,summary:true}:{id:item.id});
       if(value.id!==item.id||value.revision!==item.revision)throw new Error('version_draft_changed');
       return [snapshotKey(item),value.title];
     })));
     if(plan!==p||mine!==letterSerial||!ready||!same(current,draft))return;
     const end=await request('draft-read',{id:current.id});
     if(plan!==p||mine!==letterSerial||!ready||!same(current,draft))return;
     verifyPins(end,current,v);
     showRows(v,titles);versionTitle.textContent='Versão '+letter+' · ordem lógica';
     letters.get(letter).setAttribute('aria-pressed','true');
     surface.hidden=false;focus.apply(versionTitle);
     const warning=p.warnings.find(x=>x.letter===letter);
     if(warning){
       note.hidden=false;
       withIcon(note,'circle-help',warning.code==='same_layout'?'Esta versão tem a mesma ordem de outra.':
         'Não encontramos uma variação adicional nesta simulação. Nenhuma questão foi substituída.');
     }
     say('check-circle','Versão '+letter+' aberta para conferência.');
   }catch(e){
     if(plan!==p||mine!==letterSerial)return;
     invalidate();say('circle-x',errors[e.message]??errors.version_draft_changed);
     focus.apply(simulate);
   }finally{focus.stop();}
 }
 return {
   update(next,committed){
     const hadDraft=!!draft, changed=!same(next,draft), lost=ready&&!committed;
     draft=next;ready=!!draft&&!!committed;
     if(changed||lost){
       invalidate(lost?'A prévia foi fechada porque há alterações no rascunho.':
         'A revisão do rascunho mudou. Simule de novo.');
     }
     controls();
     if(draft&&!hadDraft&&!plan)say('circle-help',draft.slots.length?
       'Defina como simular A, B e C a partir deste rascunho.':'Inclua uma questão no rascunho antes de simular.');
   }
 };
}
