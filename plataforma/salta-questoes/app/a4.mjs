import {logo,spellStatus,focusLease,focusIn} from './view.mjs';
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
const mm=n=>n/1000+'mm',turn=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))),rect=n=>n.getBoundingClientRect();
const fontMode='technical-liberation-serif-9pt-v1';
let loaded;
async function technicalFont(){
 if(loaded)return loaded;
 loaded=(async()=>{
  if(!document.fonts)throw Error('a4_font_unavailable');
  await document.fonts.ready;
  // CSS system family lookup (the #198 same-family proof), not an unverified generic fallback.
  // If the named family is absent, monospace vs sans-serif must disagree on these probes.
  const ctx=document.createElement('canvas').getContext('2d');if(!ctx)throw Error('a4_font_unavailable');
  const probes=['WWWWiiii 0012478','Matemática: frações e equações','x ≤ 8 · a) Dois','abcdefghijklmnopqrstuv'];
  const widths=(weight,families)=>{ctx.font=weight+' 96px '+families;return probes.map(t=>ctx.measureText(t).width);};
  const match=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<.05);
  const result=[];
  for(const weight of [400,700]){
   const left=widths(weight,'"Liberation Serif", monospace'),right=widths(weight,'"Liberation Serif", sans-serif');
   const controlLeft=widths(weight,'monospace'),controlRight=widths(weight,'sans-serif');
   if(match(controlLeft,controlRight)||!match(left,right)||match(left,controlLeft)||match(right,controlRight)||left.some(x=>!Number.isFinite(x)||x<=0))
    throw Error('a4_font_unavailable');
   result.push(left);
  }
  if(match(...result))throw Error('a4_font_unavailable');
 })();
 try{await loaded;}catch{loaded=null;throw Error('a4_font_unavailable');}
}
function appendRuns(host,runs){for(const n of runs){
 const element=make(n.kind==='math'?'span':n.emphasis==='strong'?'strong':n.emphasis==='em'?'em':'span',null,n.text);host.append(element);
}}
function block(item){
 const a=make('article','qapp-a4-block');a.dataset.slot=item.slotId;
 const stem=make('p','qapp-a4-stem');stem.append(make('strong',null,item.marker),document.createTextNode(' '));appendRuns(stem,item.stem);a.append(stem);
 if(item.choices.length){const list=make('ul','qapp-a4-choices');for(const c of item.choices){
   const li=make('li');li.append(make('strong',null,c.marker),document.createTextNode(' '));appendRuns(li,c.body);list.append(li);
  }a.append(list);}
 if(item.lines){
  const lines=make('div','qapp-a4-response');lines.setAttribute('role','group');lines.setAttribute('aria-label','Espaço de resposta com '+item.lines+' linhas');
  for(let i=0;i<item.lines;i++)lines.append(make('div','qapp-a4-rule'));a.append(lines);
 }
 return a;
}
const allowed={
 svg:['xmlns','viewBox'],g:['class','data-header-field'],rect:['class','x','y','width','height','rx','ry','fill','stroke','stroke-width'],
 text:['x','y','text-anchor','font-family','font-size','font-weight','fill'],line:['x1','y1','x2','y2','stroke','stroke-width']};
function artwork(fragment,p){
 const ns='http://www.w3.org/2000/svg';
 const svg=new DOMParser().parseFromString('<svg xmlns="'+ns+'" viewBox="0 0 '+p.widthUm/1000+' '+p.heightUm/1000+'">'+fragment+'</svg>','image/svg+xml').documentElement;
 if(svg.localName!=='svg'||[...svg.children].filter(n=>n.getAttribute('class')==='card-header').length!==1||
 ![...svg.querySelectorAll('text')].some(n=>n.textContent==='NOME:')||
 [svg,...svg.querySelectorAll('*')].some(n=>n.namespaceURI!==ns||!Object.hasOwn(allowed,n.localName)||
 [...n.attributes].some(a=>!allowed[n.localName].includes(a.name)||/url\s*\(/iu.test(a.value))))throw Error('a4_header_changed');
 const n=document.importNode(svg,true);n.classList.add('qapp-a4-header');n.setAttribute('role','img');n.setAttribute('aria-label','Cabeçalho técnico SALTA com campo NOME em branco');
 return n;
}
function page(meta,p,header){
 const n=make('article','qapp-a4-paper');n.inert=true;n.setAttribute('aria-hidden','true');n.dataset.page=meta.numberText;n.setAttribute('aria-label','Folha '+meta.numberText);n.style.width=mm(p.widthUm);n.style.height=mm(p.heightUm);
 const mark=make('p','qapp-a4-watermark','Prova técnica — fonte de ensaio; não imprimir');n.append(mark);
 if(meta.headerRevision){
  if(meta.headerFragmentSha256!==header.sha256)throw Error('a4_header_changed');
  n.append(artwork(header.fragment,p));
 }
 const columns=meta.columns.map((c,i)=>{
  const col=make('div','qapp-a4-column');col.dataset.column=String(i+1);
  Object.assign(col.style,{left:mm(c.xUm),top:mm(c.topUm),width:mm(c.widthUm),height:mm(c.bottomUm-c.topUm)});n.append(col);return col;
 });
 const foot=make('footer','qapp-a4-footer',meta.numberText);foot.style.top=mm(meta.footerYUm);n.append(foot);
 return {n,mark,columns,foot};
}
function sameGeometry(views,source,rows,perMm){
 const height=new Map(rows.map(x=>[x.slotId,x.heightUm*perMm/1000])),slack=1;
 const order=views.flatMap(v=>v.columns.flatMap(col=>[...col.children].map(n=>n.dataset.slot)));
 if(order.length!==source.items.length||!order.every((id,i)=>id===source.items[i].slotId))throw Error('a4_source_changed');
 for(const v of views){
  const paper=rect(v.n),foot=rect(v.foot),water=rect(v.mark);
  if(foot.bottom>paper.bottom+slack||water.top<paper.top||water.bottom>=foot.top)throw Error('a4_clipped');
  for(const col of v.columns){
   const c=rect(col);let y=c.top;
   if(c.bottom>=foot.top||c.top<water.bottom)throw Error('a4_clipped');
   for(const n of col.children){
    const b=rect(n),r=document.createRange();r.selectNodeContents(n);
    if(Math.abs(b.height-height.get(n.dataset.slot))>slack||Math.abs(b.width-c.width)>slack||
     b.top<y-slack||b.bottom>c.bottom+slack||b.left<c.left-slack||b.right>c.right+slack||
     n.scrollWidth>n.clientWidth+slack||n.scrollHeight>n.clientHeight+slack||
     [...r.getClientRects()].some(t=>t.right>b.right+slack||t.left<b.left-slack||t.bottom>b.bottom+slack))throw Error('a4_clipped');
    y=b.bottom;
   }
  }
 }
}
const errors={a4_font_unavailable:'Fonte de ensaio indisponível. A prévia não foi montada.',
 a4_format_unsupported:'A prévia só mede múltipla escolha e discursivas com linhas. Nenhuma questão foi omitida.',
 a4_whole_item_no_fit:'Uma questão não cabe inteira na coluna. A prévia não reduziu nem dividiu o conteúdo.',
 a4_recipe_unavailable:'A configuração exata não está disponível para prévia.',
 a4_source_changed:'A configuração mudou. Abra a prévia técnica novamente.',
 a4_clipped:'A segunda medição encontrou corte ou sobreposição. A prévia não foi exibida.'};
export function technicalPreview({api,scope,proofObserver}={}){
 const root=make('section','qapp-a4');root.hidden=true;
 const h=make('h3',null,'Prévia A4 técnica');h.tabIndex=-1;h.id='qapp-a4-heading';root.setAttribute('aria-labelledby',h.id);
 const status=make('p','qapp-status');status.setAttribute('role','status');status.innerHTML=logo('clock')+'<span></span>';
 const cue=make('p','qapp-help','Role a folha para o lado para ver a segunda coluna.');cue.id='qapp-a4-scroll-cue';cue.hidden=true;
 const output=make('div','qapp-a4-output');output.tabIndex=0;output.setAttribute('role','region');output.setAttribute('aria-label','Folhas técnicas A4 na tela');
 root.append(h,status,cue,output);
 let ctl=null,proofGeneration=0;
 const say=text=>spellStatus(status,text);
 function cueNow(){
  cue.hidden=!output.dataset.ready||output.scrollWidth<=output.clientWidth+1;
  if(cue.hidden)output.removeAttribute('aria-describedby');else output.setAttribute('aria-describedby',cue.id);
 }
 if(typeof ResizeObserver==='function')new ResizeObserver(cueNow).observe(output);
 function reset(){
  proofGeneration++;proofObserver?.(null);
  ctl?.abort();ctl=null;root.hidden=true;delete root.dataset.state;output.replaceChildren();output.removeAttribute('data-ready');cueNow();say('');
 }
 async function open(id,letter,trigger){
  reset();const here=scope();if(!here)return;const own=ctl=new AbortController(),focus=focusLease(trigger);
  const live=()=>ctl===own&&scope()===here&&!document.hidden;
  root.hidden=false;root.dataset.state='measuring';h.textContent='Prévia A4 técnica · versão '+letter;say('Conferindo configuração e medindo folhas.');
  try{
   const params={...here,id,letter};
   const source=await api('a4/source',{params,signal:own.signal});
   if(!live())return;
   if(source.kind!=='technical-only'||source.physicalOutputProved!==false||source.fontMode!==fontMode||source.recipeId!==id||
     source.letter!==letter||source.profile?.widthUm!==210000||source.profile?.heightUm!==297000)throw Error('a4_source_changed');
   const headerHash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source.header.fragment));
   if([...new Uint8Array(headerHash)].map(b=>b.toString(16).padStart(2,'0')).join('')!==source.header.sha256)throw Error('a4_header_changed');
   await technicalFont();if(!live())return;
   const stage=make('div','qapp-a4-measure');stage.setAttribute('aria-hidden','true');stage.style.width=mm(source.profile.columnWidthUm);output.append(stage);
   for(const x of source.items)stage.append(block(x));await turn();if(!live())return;
   const perMm=rect(stage).width/(source.profile.columnWidthUm/1000);
   if(Math.abs(perMm-96/25.4)>.02)throw Error('a4_clipped');
   const measurements=[...stage.children].map(n=>({slotId:n.dataset.slot,heightUm:Math.ceil(rect(n).height/perMm*1000)}));
   const plan=await api('a4/arrange',{params,signal:own.signal,body:{measurements,ticket:source.ticket,fontMode}});
   if(!live())return;
   if(plan.kind!=='technical-only'||plan.physicalOutputProved!==false||
     plan.profile.widthUm!==source.profile.widthUm||plan.profile.heightUm!==source.profile.heightUm||
     plan.items.length!==source.items.length||!plan.logicalSlotOrder.every((id,i)=>id===source.items[i]?.slotId))throw Error('a4_source_changed');
   const cards=plan.pages.map(meta=>page(meta,plan.profile,source.header));
   const items=new Map(source.items.map(x=>[x.slotId,x]));
   for(const place of plan.items){
    const n=block(items.get(place.slotId)),column=plan.pages[place.page-1].columns[place.column-1];
    n.style.top=mm(place.boxUm.yUm-column.topUm);cards[place.page-1].columns[place.column-1].append(n);
   }
   output.replaceChildren(...cards.map(x=>x.n));await turn();if(!live())return;
   sameGeometry(cards,source,measurements,perMm);
   for(const v of cards){v.n.inert=false;v.n.removeAttribute('aria-hidden');}
   output.dataset.ready='two-pass';root.dataset.state='ready';cueNow();
   say(cards.length+' '+(cards.length===1?'folha medida':'folhas medidas')+'. Não é prova de impressão.');
   if(proofObserver&&letter==='B'){
    const generation=proofGeneration;
    const eligible=()=>proofGeneration===generation&&scope()===here&&!document.hidden&&root.isConnected&&!root.hidden&&
     root.dataset.state==='ready'&&output.dataset.ready==='two-pass';
    proofObserver({output,source,plan,eligible,async authorize(){
     if(!eligible())return false;
     // Exact same authenticated arrangement request; no attempt to use stale visible content.
     const current=await api('a4/arrange',{params,body:{measurements,ticket:source.ticket,fontMode}});
     return eligible()&&JSON.stringify(current)===JSON.stringify(plan);
    }});
   }
   if(focus.owns())focusIn(h);
  }catch(e){if(live()){output.replaceChildren();output.removeAttribute('data-ready');cueNow();root.dataset.state='rejected';say(errors[e.message]??'Não foi possível montar a prévia técnica.');}}
  finally{if(ctl===own)ctl=null;focus.close();}
 }
 return {root,open,reset};
}
