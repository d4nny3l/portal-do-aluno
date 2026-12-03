import {logo,spellStatus,focusLease,focusIn} from './view.mjs';
const labels={original:'Manter ordem original',questions:'Embaralhar só as questões',alternatives:'Embaralhar só as alternativas',both:'Embaralhar questões e alternativas'};
const types={multiple_choice:'Múltipla escolha',multiple_answers:'Múltiplas respostas',discursive:'Discursiva',right_wrong:'Certo ou errado',
 true_false:'Verdadeiro ou falso',short_text:'Resposta curta',numeric:'Resposta numérica',text_production:'Produção de texto',blanks:'Lacunas',matching:'Associação',ordering:'Ordenação'};
const known={version_empty_draft:'Adicione e salve questões antes de gerar versões.',
 version_draft_changed:'O rascunho mudou. Abra a versão salva atual antes de continuar.',
 version_catalog_changed:'O acervo mudou. Carregue novamente as questões do rascunho.',
 version_unattested:'Não foi possível comprovar a procedência de uma referência ativa. Nenhuma questão foi substituída.',
 version_reference_unavailable:'Há uma referência indisponível. Nenhuma questão foi substituída.',
 version_format_unsupported:'Este rascunho contém um formato sem prévia lógica disponível.',
 version_lane_unavailable:'O acesso a um formato deste rascunho não está habilitado.',
 version_discursive_order:'Organize as questões discursivas após as demais e salve o rascunho.',
 version_duplicate_question:'Há uma questão repetida. Ajuste o rascunho antes de continuar.',
 version_option_lock_conflict:'Uma trava de alternativa não corresponde ao rascunho salvo.',
 version_slot_lock_conflict:'Uma trava de questão não corresponde ao rascunho salvo.'};
const letters=['A','B','C'];
const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const control=(text,call)=>{const n=make('button',text);n.className='qapp-secondary';n.type='button';n.addEventListener('click',call);return n;};
const pointLabel=n=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3}).format(n/1000)+' '+(n===1000?'ponto':'pontos');

export function versions({ui,api,scope,enabled,draft}){
 const panel=ui('versions'),form=ui('versions-panel'),status=make('p'),settings=make('div'),result=make('div');
 const load=control('Configurar prévia',e=>void run('context',e.currentTarget));status.className='qapp-status';
 status.innerHTML=logo('clock')+'<span></span>';status.setAttribute('role','status');status.setAttribute('aria-live','polite');form.append(load,status,settings,result);
 let key=null,controller=null,ready=null,computed=null,selector=null;
 const message=t=>spellStatus(status,t);
 const current=()=>{const d=draft.authorContext();return enabled()&&scope()&&d&& !document.hidden?d:null;};
 const keyOf=d=>d?JSON.stringify([scope(),d.id,d.version]):null;
 function clearResult(){controller?.abort();controller=null;computed=null;result.replaceChildren();}
 function reset(){clearResult();ready=null;selector=null;key=null;settings.replaceChildren();panel.hidden=true;message('');}
 function sync(){
  const d=current(),k=keyOf(d);
  if(k!==key)reset();
  if(!enabled()||!scope()||!draft.authorHeader()){if(key!==null||!panel.hidden)reset();return;}
  panel.hidden=false;
  key=k;load.disabled=!d;
  if(!d)message('Salve ou conclua as alterações antes de preparar versões.');
 }
 function configure(data){
  settings.replaceChildren();const head=make('h5','Configuração das versões');head.tabIndex=-1;
  const group=make('form'),seed=make('input'),seedLabel=make('label','Semente do embaralhamento');
  seed.required=true;seed.maxLength=128;seed.id='qapp-version-seed';seedLabel.htmlFor=seed.id;
  group.className='qapp-versions-controls';group.append(seedLabel,seed);
  const config={};for(const l of letters){
   const choice=make('select'),label=make('label','Estratégia da versão '+l),description=make('p','Estratégia ainda não escolhida.');
   choice.id='qapp-version-mode-'+l;description.id=choice.id+'-selected';description.className='qapp-help';label.htmlFor=choice.id;
   choice.setAttribute('aria-describedby',description.id);choice.append(new Option('Escolha a estratégia',''),...Object.entries(labels).map(([id,s])=>new Option(s,id)));
   choice.addEventListener('change',()=>{description.textContent=labels[choice.value]??'Estratégia ainda não escolhida.';});
   group.append(label,choice,description);config[l]=choice;
  }
  const fixed=[],opt=[],details=make('details'),list=make('div');
  details.append(make('summary','Travar posições e alternativas'),list);
  for(const item of data.items){
    const series=make('fieldset');series.append(make('legend','Questão '+item.position+' · '+item.title));
    const lock=make('input');lock.type='checkbox';
    const label=make('label');label.append(lock,make('span','Manter posição '+item.position));series.append(label);
    fixed.push([lock,{slotId:item.slotId,position:item.position}]);
    for(const o of item.options){
      const cb=make('input');cb.type='checkbox';cb.checked=o.fixed;cb.disabled=o.fixed;
      const option=make('label');option.append(cb,make('span','Manter alternativa '+String.fromCharCode(96+o.position)+(o.fixed?' (trava da questão)':'')));
      series.append(option);if(!o.fixed)opt.push([cb,{slotId:item.slotId,childId:null,optionId:o.id,position:o.position}]);
    }
    list.append(series);
  }
  const submit=make('button','Gerar prévias lógicas');submit.type='submit';submit.className='qapp-primary';
  group.append(details,submit);settings.append(head,group);
  group.addEventListener('input',()=>{clearResult();message('Configuração alterada. Gere novas prévias.');});
  group.addEventListener('submit',e=>{e.preventDefault();
   if(!seed.value.trim()){message('Informe a semente do embaralhamento.');seed.focus();return;}
   const missing=letters.find(l=>!config[l].value);
   if(missing){message('Informe a estratégia da versão '+missing+'.');focusIn(config[missing]);return;}
   const body={seed:seed.value,modes:Object.fromEntries(letters.map(l=>[l,config[l].value])),
    fixedSlots:fixed.filter(([n])=>n.checked).map(([,v])=>v),optionLocks:opt.filter(([n])=>n.checked).map(([,v])=>v)};
   void run('preview',submit,body);
  });
  return head;
 }
 function choose(l,trigger){
  const v=computed?.versions.find(x=>x.letter===l);if(!v)return;
  const display=result.querySelector('[data-version-display]'),h=make('h5','Prévia da versão '+v.letter),list=make('ol');
  h.tabIndex=-1;h.className='qapp-preview-anchor';
  display.replaceChildren(h,make('p',labels[v.mode]+' · '+pointLabel(computed.totalPointsMilli)),list);
  for(const item of v.items){
    const row=make('li'),line=make('p',item.title+' · '+types[item.kind]+' · '+pointLabel(item.pointsMilli));
    const meta=make('p',(item.sourceKind==='authored'?'Autoral':'Oficial')+' · revisão '+item.revision);meta.className='qapp-help';
    row.append(line,meta);
    if(item.options.length){const opts=make('ul');opts.className='qapp-versions-options';
     for(const o of item.options){
      const value=make('li');value.append(make('strong',o.marker+' '));
      for(const n of o.body)value.append(make(n.kind==='math'?'code':'span',n.text));opts.append(value);
     }row.append(opts);
    }
    list.append(row);
  }
  for(const b of selector.children)b.setAttribute('aria-pressed',String(b===trigger));
  if(document.activeElement===trigger)focusIn(h);
 }
 function showChoices(data){
  computed=data;const heading=make('h5','Escolha qual versão visualizar');heading.tabIndex=-1;
  const notice=make('p',data.layout==='incompatible_logical_layout'?'As versões têm estruturas lógicas diferentes. Não há um cartão-resposta comum comprovado.':'Manifesto físico ainda não verificado.');
  const warning=make('ul');
  for(const x of data.warnings)warning.append(make('li','Versão '+x.letter+': '+(x.code==='same_layout'?'usa uma ordem igual à de outra versão.':'não foi encontrada outra ordem com as travas e escolhas atuais.')));
  selector=make('div');selector.className='qapp-versions-letters';
  for(const l of letters){
   const b=control('Ver versão '+l,e=>choose(l,e.currentTarget));b.setAttribute('aria-pressed','false');selector.append(b);
  }
  const display=make('div');display.dataset.versionDisplay='';
  result.replaceChildren(heading,notice,...(data.warnings.length?[warning]:[]),selector,display);
  return heading;
 }
 async function run(op,trigger,body){
  const d=current(),here=scope(),k=keyOf(d);
  if(!d||k!==key||(op==='preview'&&!ready))return;
  clearResult();
  if(op==='context'){ready=null;settings.replaceChildren();}
  const ctl=controller=new AbortController(),focus=focusLease(trigger);
  message(op==='context'?'Conferindo rascunho salvo.':'Gerando prévias lógicas.');
  try{
   const data=await api('versions/'+op,{params:{...here,id:d.id,version:d.version},body,signal:ctl.signal});
   if(ctl!==controller||keyOf(current())!==k)return;
   if(data?.draftId!==d.id||data?.draftVersion!==d.version)throw Error('version_protocol');
   const heading=op==='context'?configure(ready=data):showChoices(data);
   message(op==='context'?'Escolha as estratégias e as travas.':'Prévia lógica pronta. Nenhuma versão foi salva ou emitida.');
   if(focus.owns())focusIn(heading);
  }catch(e){if(ctl===controller&&!ctl.signal.aborted)message(known[e.message]??'Não foi possível preparar a prévia. Tente novamente.');}
  finally{if(ctl===controller)controller=null;focus.close();}
 }
 return {sync,reset};
}
