// Engineering preview of synthetic test data only, never a print or export surface.
const $=sel=>document.querySelector(sel), output=$('#result'), target=$('#preview'), button=$('#simulate'), fontStatus=$('#local-font');
const make=(tag,klass,text)=>{const n=document.createElement(tag);if(klass)n.className=klass;if(text!==undefined)n.textContent=text;return n;};
const cue=make('p',null,'Role a folha para o lado para ver a segunda coluna.');cue.id='q4-scroll-cue';cue.hidden=true;
target.before(cue);
function syncScrollCue(){
 const scroll=target.dataset.verified==='two-pass'&&target.scrollWidth>target.clientWidth+1;
 cue.hidden=!scroll;
 if(scroll)target.setAttribute('aria-describedby',cue.id);else target.removeAttribute('aria-describedby');
}
if(typeof ResizeObserver==='function')new ResizeObserver(syncScrollCue).observe(target);
const mm=n=>n/1000+'mm', turn=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const attr=(o,required)=>required.every(k=>Object.hasOwn(o,k));
let inFlight=false,fx,completedSynthetic=null;
// Readback only for exact synthetic engineering proof. No export action or real-data hook.
export function readSyntheticPDFSource(){
 if(inFlight||!completedSynthetic||target.dataset.fontMode!=='synthetic'||target.dataset.verified!=='two-pass')
   throw Error('Prova PDF exige medição sintética concluída.');
 return Object.freeze({root:target,plan:completedSynthetic,header:Object.freeze({...fx.header})});
}
async function verifyVerdanas(forceMissing){
 if(forceMissing||typeof FontFace!=='function'||!document.fonts)return false;
 const faces=[
   new FontFace('LocalSALTAProof','local("Verdana"), local("Verdana Regular")',{weight:'400',style:'normal'}),
   new FontFace('LocalSALTAProof','local("Verdana Bold"), local("Verdana-Bold")',{weight:'700',style:'normal'})
 ];
 try{
   const loaded=await Promise.all(faces.map(face=>face.load()));
   if(loaded.some((face,i)=>face!==faces[i]||face.status!=='loaded'))return false;
   for(const face of loaded)document.fonts.add(face);
   await document.fonts.ready;return true;
 }catch{return false;}
}
function validFixture(j){
 return j?.schema==='salta.questoes.a4-browser-fixture.v1'&&/^[0-9a-f]{48}$/u.test(j.proof)&&
   j.letter==='A'&&j.profile?.schema==='salta.questoes.a4.synthetic.um.v1'&&
   attr(j.profile,['widthUm','heightUm','columnWidthUm'])&&j.profile.columnXUm.length===2&&
   Array.isArray(j.items)&&j.items.length>=1&&j.items.length<=24&&typeof j.forceMissingVerdana==='boolean'&&
   typeof j.header?.fragment==='string'&&/^[0-9a-f]{64}$/u.test(j.header.fragmentSha256);
}
function svgCardHeader(fragment,profile){
 const ns='http://www.w3.org/2000/svg', svg=new DOMParser().parseFromString(
   '<svg xmlns="'+ns+'" viewBox="0 0 '+profile.widthUm/1000+' '+profile.heightUm/1000+'">'+fragment+'</svg>','image/svg+xml').documentElement;
 const tags={
 svg:['xmlns','viewBox'],g:['class','data-header-field'],rect:['class','x','y','width','height','rx','ry','fill','stroke','stroke-width'],
 text:['x','y','text-anchor','font-family','font-size','font-weight','fill'],line:['x1','y1','x2','y2','stroke','stroke-width']};
 if(svg.localName!=='svg'||[...svg.children].filter(n=>n.getAttribute('class')==='card-header').length!==1||
 [svg,...svg.querySelectorAll('*')].some(n=>n.namespaceURI!==ns||!Object.hasOwn(tags,n.localName)||
   [...n.attributes].some(a=>!tags[n.localName].includes(a.name))))throw Error('Cabeçalho sintético não verificável.');
 const header=document.importNode(svg,true);header.classList.add('q4-card-header');
 header.setAttribute('role','img');header.setAttribute('aria-label','Cabeçalho sintético SALTA com campo NOME em branco');
 return header;
}
function makeItem(record){
 const item=make('article','q4-item');item.dataset.slot=record.slotId;
 for(const {ref,text} of record.stimuli){
   const el=make('aside','q4-stimulus',text);el.dataset.stimulus=ref;item.append(el);
 }
 const stem=make('p','q4-stem'),mark=make('strong','q4-marker',record.questionMarker);
 stem.append(mark,document.createTextNode(' '+record.stem));item.append(stem);
 if(record.alternatives.length){
   const list=make('ul','q4-options');
   for(const a of record.alternatives){
     const option=make('li','q4-option');
     option.append(make('strong','q4-marker',a.marker),document.createTextNode(' '+a.text));list.append(option);
   }
   item.append(list);
 }
 if(record.lines){
   const space=make('div','q4-answer');
   space.setAttribute('role','group');space.setAttribute('aria-label','Espaço de resposta com '+record.lines+' linhas');
   for(let i=0;i<record.lines;i++)space.append(make('div','q4-answer-line'));
   item.append(space);
 }
 return item;
}
function deepFreeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(deepFreeze);Object.freeze(v);}return v;}
const box=el=>el.getBoundingClientRect();
function pxToUm(px,perMm){return Math.ceil(px/perMm*1000);}
function readyMetric(host,record,perMm){
 const node=makeItem(record);host.append(node);
 return {node,row:{slotId:record.slotId,heightUm:pxToUm(box(node).height,perMm),stimuli:record.stimuli.map(r=>r.ref)}};
}
function checkedLayout(data,profile){
 const slots=fx.items.map(x=>x.slotId);
 return data?.status==='synthetic_geometry_only'&&data.physicalOutputProved===false&&data.pages?.length>=1&&
   data.profile?.widthUm===profile.widthUm&&data.profile?.heightUm===profile.heightUm&&
   data.logicalSlotOrder?.length===slots.length&&slots.every((id,i)=>data.logicalSlotOrder[i]===id);
}
function page(s,p){
 const paper=make('article','q4-paper');paper.setAttribute('aria-label','Folha '+s.numberText);paper.dataset.page=s.numberText;
 paper.style.width=mm(p.widthUm);paper.style.height=mm(p.heightUm);
 if(s.headerRevision)paper.append(svgCardHeader(fx.header.fragment,p));
 const cols=s.columns.map((c,i)=>{
   const col=make('div','q4-col');col.dataset.col=String(i+1);
   col.style.left=mm(c.xUm);col.style.top=mm(c.topUm);col.style.width=mm(c.widthUm);col.style.height=mm(c.bottomUm-c.topUm);
   paper.append(col);return col;
 });
 const foot=make('footer','q4-footer',s.numberText);foot.style.top=mm(s.footerYUm);paper.append(foot);
 return {paper,cols,foot};
}
function verifySecondPass(views,gathered,perMm){
 const slack=1; // CSS px, smaller than typical rendering height; placement itself rounds upward.
 for(const view of views){
   const paper=box(view.paper), foot=box(view.foot);
   if(foot.top<paper.top||foot.bottom>paper.bottom+slack)throw Error('Rodapé fora da folha sintética.');
   for(const col of view.cols){
     const c=box(col);let previousBottom=c.top;
     for(const item of col.children){
       const r=box(item), measured=gathered.get(item.dataset.slot);
       if(!measured||Math.abs(r.height-measured.heightUm*perMm/1000)>slack||Math.abs(r.width-c.width)>slack||
        r.top+slack<previousBottom||r.bottom>c.bottom+slack||r.left<c.left-slack||r.right>c.right+slack||
        r.bottom>foot.top||item.scrollWidth>item.clientWidth+slack||item.scrollHeight>item.clientHeight+slack)
        throw Error('Segunda medição detectou corte ou sobreposição.');
       const range=document.createRange();range.selectNodeContents(item);
       if([...range.getClientRects()].some(q=>q.right>r.right+slack||q.left<r.left-slack||q.bottom>r.bottom+slack))
         throw Error('Conteúdo da questão ultrapassou a coluna.');
       previousBottom=r.bottom;
     }
   }
 }
}
async function measure(mode){
 if(inFlight)return;
 const restoreFocus=document.activeElement===button;
 completedSynthetic=null;
 inFlight=true;button.disabled=true;target.replaceChildren();target.removeAttribute('data-verified');target.removeAttribute('data-font-mode');syncScrollCue();output.textContent='Medindo conteúdo…';
 target.classList.toggle('local-face',mode==='local-verdana');
 try{
   const p=fx.profile, stage=make('div','q4-measure');stage.setAttribute('aria-hidden','true');stage.style.width=mm(p.columnWidthUm);target.append(stage);
   await document.fonts?.ready;await turn();
   const perMm=box(stage).width/(p.columnWidthUm/1000);
   if(!Number.isFinite(perMm)||Math.abs(perMm-96/25.4)>0.02)throw Error('Escala técnica da coluna não verificável.');
   const measured=fx.items.map(r=>readyMetric(stage,r,perMm)), rows=measured.map(x=>x.row);
   const r=await fetch('/__q4/arrange',{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Proof':fx.proof},
     body:JSON.stringify({fontMode:mode,headerFragmentSha256:fx.header.fragmentSha256,rows})});
   if(!r.ok)throw Error('As medidas não foram aceitas pelo ensaio.');
   const plan=await r.json();
   if(plan.status==='warned_split_support_required')throw Error('Um grupo não cabe em uma coluna inteira. A prévia não divide nem reduz o texto.');
   if(!checkedLayout(plan,p))throw Error('A geometria da prévia não confere com a versão.');
   const views=plan.pages.map(s=>page(s,p));
   const items=new Map(fx.items.map(x=>[x.slotId,x]));
   for(const i of plan.items){
     const view=views[i.page-1], node=makeItem(items.get(i.slotId)), base=plan.pages[i.page-1].columns[i.column-1];
     node.style.top=mm(i.boxUm.yUm-base.topUm);view.cols[i.column-1].append(node);
   }
   target.replaceChildren(...views.map(v=>v.paper));await turn();
   verifySecondPass(views,new Map(rows.map(r=>[r.slotId,r])),perMm);
   if(mode==='synthetic')completedSynthetic=deepFreeze(structuredClone(plan));
   target.dataset.verified='two-pass';target.dataset.fontMode=mode;syncScrollCue();
   const sheets=plan.pageCount===1?'1 página':plan.pageCount+' páginas';
   output.textContent=mode==='synthetic'?'Medição sintética concluída: '+sheets+'. Não é Verdana nem prova de impressão.':
     'Faces locais Verdana Regular e Bold carregadas: '+sheets+'. Prévia local, sem prova de impressão.';
 }catch(e){
   target.replaceChildren();target.removeAttribute('data-font-mode');output.textContent=e?.message||'Não foi possível medir a prévia.';
 }finally{
   inFlight=false;button.disabled=false;
   if(restoreFocus&&document.activeElement===document.body)button.focus({preventScroll:true});
 }
}
button.addEventListener('click',()=>measure('synthetic'));
try{
 const r=await fetch('/__q4/fixture');if(!r.ok)throw Error('Fixture indisponível.');
 fx=await r.json();if(!validFixture(fx))throw Error('Fixture inválida.');
 const headerHash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fx.header.fragment));
 if(Array.from(new Uint8Array(headerHash),b=>b.toString(16).padStart(2,'0')).join('')!==fx.header.fragmentSha256)throw Error('Cabeçalho divergente.');
 const ok=await verifyVerdanas(fx.forceMissingVerdana);
 fontStatus.textContent=ok?'Faces locais Verdana Regular e Bold disponíveis neste navegador.':
    'Verdana Regular e Bold não puderam ser verificadas juntas. Só o ensaio com fonte de teste está disponível.';
 button.hidden=false;
 if(ok)await measure('local-verdana');
}catch{fontStatus.textContent='A prévia técnica está indisponível.';}
