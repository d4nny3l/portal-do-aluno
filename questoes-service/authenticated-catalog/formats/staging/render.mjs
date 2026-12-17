const names=Object.freeze({
 multiple_choice:'Múltipla escolha',discursive:'Discursiva',right_wrong:'Certo ou errado',true_false:'Verdadeiro ou falso',
 short_text:'Resposta curta',numeric:'Numérica',text_production:'Produção de texto',multiple_answers:'Múltiplas respostas',
 ordering:'Ordenação',blanks:'Lacunas',matching:'Associação',structured_question:'Questão estruturada'
});
const id=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u;
const wrapperNames={text_interpretation:'Interpretação de texto',items:'Subitens',shared_stimulus:'Estímulo compartilhado'};
export function kindLabel(kind){return Object.hasOwn(names,kind)?names[kind]:null;}
function create(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function check(ok){if(!ok)throw Error('invalid_public_projection');}
const plain=(x,max=2000)=>typeof x==='string'&&x.length>=1&&x.length<=max;
const record=(x)=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys,extra=[])=>record(x)&&keys.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>keys.includes(k)||extra.includes(k));
function typed(parent,nodes){
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=20);
 for(const n of nodes){
   const syntax=n?.kind==='math';
   check(syntax?exact(n,['kind','syntax','value'])&&n.syntax==='plain'&&plain(n.value,160):exact(n,['kind','value'])&&n.kind==='text'&&plain(n.value));
   parent.append(create('p',n.value,syntax?'stage-math':undefined));
 }
}
function section(parent,title,{heading='h4',kind=null}={}){
 const box=create('section',undefined,'format-card');if(kind)box.dataset.kind=kind;
 box.append(create(heading,title));parent.append(box);return box;
}
function list(parent,items,{legacy=false,ordered=false,lettered=false}={}){
 check(Array.isArray(items)&&items.length>=2&&items.length<=32);
 const out=create(ordered?'ol':'ul',undefined,'format-list');if(legacy||lettered)out.type='a';
 const seen=new Set();
 for(const item of items){
   check(exact(item,['id',legacy?'content':'body'])&&typeof item.id==='string'&&id.test(item.id)&&!seen.has(item.id));seen.add(item.id);
   const li=create('li');typed(li,item[legacy?'content':'body']);li.append(create('small','ID: '+item.id,'stage-helper'));out.append(li);
 }
 parent.append(out);
}
function space(parent,s){
 const names={lines:'Linhas',box:'Caixa',open:'Aberto'};
 check(exact(s,['kind','amount'])&&Object.hasOwn(names,s.kind)&&(s.kind==='open'?s.amount===null:Number.isSafeInteger(s.amount)&&s.amount>=1&&s.amount<=100));
 parent.append(create('p','Espaço de resposta: '+names[s.kind]+(s.amount===null?'':' · '+s.amount)));
}
function printable(parent,kind,p,{heading='h4',legacy=null}={}){
 const label=kindLabel(kind);check(label&&kind!=='structured_question');
 const out=section(parent,label,{heading});
 if(legacy!==null){
   if(kind==='multiple_choice'){check([4,5].includes(legacy.length));list(out,legacy,{legacy:true,ordered:true});}
   else check(kind==='discursive'&&Array.isArray(legacy)&&legacy.length===0);
   return;
 }
 if(kind==='right_wrong'||kind==='true_false'){
   const neutral=kind==='right_wrong'?['Certo','Errado']:['Verdadeiro','Falso'];
   check(exact(p,['labels'])&&Array.isArray(p.labels)&&p.labels.length===2&&neutral.every((v,i)=>p.labels[i]===v));
   const descriptions=create('ul',undefined,'format-list');for(const s of neutral)descriptions.append(create('li',s));out.append(descriptions);
 }else if(kind==='numeric'){
   check(exact(p,[],['unit'])&&(!Object.hasOwn(p,'unit')||plain(p.unit,80)));
   if(p.unit)out.append(create('p','Unidade: '+p.unit));
 }else if(kind==='text_production'||kind==='discursive'){
   check(exact(p,['space']));space(out,p.space);
 }else if(kind==='multiple_choice'||kind==='multiple_answers'||kind==='ordering'){
   check(exact(p,['options']));list(out,p.options,{ordered:true,lettered:kind!=='ordering'});
 }else if(kind==='matching'){
   check(exact(p,['left','right']));
   const sides=create('div',undefined,'format-pairs');out.append(sides);
   list(section(sides,'Lista da esquerda',{heading:'h5'}),p.left,{ordered:true});
   list(section(sides,'Lista da direita',{heading:'h5'}),p.right,{ordered:true});
 }else if(kind==='blanks'){
   check(exact(p,['fields'])&&Array.isArray(p.fields)&&p.fields.length>=1&&p.fields.length<=24);
   const fields=create('ol',undefined,'format-list'),ids=new Set();
   for(const fld of p.fields){
     check(exact(fld,['id','label'])&&typeof fld.id==='string'&&id.test(fld.id)&&plain(fld.label,240)&&!ids.has(fld.id));ids.add(fld.id);
     const li=create('li',fld.label);li.append(create('p','ID: '+fld.id,'stage-helper'));fields.append(li);
   }
   out.append(fields);
 }else check(kind==='short_text'&&exact(p,[]));
}
function context(out,p,opts={}){
 if(Object.hasOwn(p,'interpretation'))typed(section(out,'Interpretação de texto',opts),p.interpretation);
 if(Object.hasOwn(p,'stimulus')){
   const ref=p.stimulus;check(exact(ref,['id','revision','body'])&&typeof ref.id==='string'&&id.test(ref.id)&&Number.isSafeInteger(ref.revision)&&ref.revision>0);
   const n=section(out,'Estímulo compartilhado',{...opts,kind:'stimulus'});
   n.append(create('p',ref.id+' · revisão '+ref.revision,'stage-helper'));typed(n,ref.body);
 }
}
const response=(parent,v,options)=>{check(exact(v,['kind','presentation']));printable(parent,v.kind,v.presentation,options);};
export function documentFor(item){
 const out=create('article',undefined,'format-document');
 out.append(create('h3',item.title),create('p',item.id+' · revisão '+item.revision,'stage-helper'));
 typed(out,item.stem);
 if(item.kind!=='structured_question'){
   printable(out,item.kind,item.presentation,{legacy:Array.isArray(item.choices)?item.choices:null});
   return out;
 }
 const p=item.presentation, group=p?.form==='ordered_items';
 check((group||p?.form==='root_response')&&exact(p,['form','wrappers',group?'items':'response'],['interpretation','stimulus']));
 check(Array.isArray(p.wrappers)&&p.wrappers.length>=1&&p.wrappers.length<=3&&new Set(p.wrappers).size===p.wrappers.length);
 for(const k of p.wrappers){check(Object.hasOwn(wrapperNames,k));out.append(create('span',wrapperNames[k],'format-tag'));}
 context(out,p);
 if(!group){response(out,p.response);return out;}
 check(Array.isArray(p.items)&&p.items.length>=1&&p.items.length<=32);
 const ids=new Set();
 for(const [i,x] of p.items.entries()){
   check(exact(x,['id','stem','response'],['interpretation','stimulus'])&&typeof x.id==='string'&&id.test(x.id)&&!ids.has(x.id));ids.add(x.id);
   const block=section(out,'Subitem '+(i+1));
   block.append(create('p','ID: '+x.id,'stage-helper'));typed(block,x.stem);context(block,x,{heading:'h5'});response(block,x.response,{heading:'h5'});
 }
 return out;
}
