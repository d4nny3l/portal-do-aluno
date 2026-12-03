// Display contract for the engineering fixture only. It does not permit an export of a real assessment.
const EPS=1.1, MM_PER_PX=25.4/96;
const captured=new WeakSet();
export const TECH_LABEL='AMOSTRA TÉCNICA SINTÉTICA • NÃO É PROVA • NÃO É VERDANA';
const yes=(x,m)=>{if(!x)throw Error(m);};
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
const box=el=>el.getBoundingClientRect();
const around=(a,b)=>Math.abs(a-b)<=EPS;
const numberUm=px=>Math.round(px*MM_PER_PX*1000);
const local=(b,p)=>({x:numberUm(b.left-p.left),y:numberUm(b.top-p.top),w:numberUm(b.width),h:numberUm(b.height)});
const glyphSafe=/^[\u0020-\u007e\u00a0-\u00ff\u2022]+$/u;
const within=(r,parent)=>r.x>=parent.x-330&&r.y>=parent.y-330&&r.x+r.w<=parent.x+parent.w+330&&r.y+r.h<=parent.y+parent.h+330;
export const isCapturedSyntheticA4=x=>captured.has(x);

function calibrate(scope,style,cache){
 const key=[style.fontFamily,style.fontSize,style.fontWeight,style.lineHeight].join('|');
 if(cache.has(key))return cache.get(key);
 const probe=document.createElement('span'), sentinel=document.createElement('span'), words=document.createTextNode('Ábdfpç');
 probe.style.position='absolute';probe.style.visibility='hidden';probe.style.display='inline-block';probe.style.whiteSpace='nowrap';
 probe.style.fontFamily=style.fontFamily;probe.style.fontSize=style.fontSize;probe.style.fontWeight=style.fontWeight;probe.style.lineHeight=style.lineHeight;
 sentinel.style.display='inline-block';sentinel.style.width='0';sentinel.style.height='0';sentinel.style.verticalAlign='baseline';
 probe.append(words,sentinel);scope.append(probe);
 const r=document.createRange();r.selectNodeContents(words);
 const d=box(sentinel).top-r.getBoundingClientRect().top;probe.remove();
 yes(d>0&&d<20,'Linha de base sintética indeterminada.');cache.set(key,d);return d;
}
function readRuns(region,paper,scope,cache){
 const out=[],walker=document.createTreeWalker(region,NodeFilter.SHOW_TEXT);
 for(let n=walker.nextNode();n;n=walker.nextNode()){
   const s=n.data;if(!s.trim())continue;
   const style=getComputedStyle(n.parentElement), weight=Number(style.fontWeight);
   yes(style.fontSize==='12px'&&[400,700].includes(weight)&&style.fontFamily.replace(/[\"']/g,'')==='Liberation Serif'&&glyphSafe.test(s),'Fonte ou glifo fora do ensaio PDF.');
   const delta=calibrate(scope,style,cache), range=document.createRange();
   let visible=[],first=-1,last=-1,y=0;
   function flush(){
     if(first<0)return;
     const raw=s.slice(first,last+1);
     const cut=raw.trim(), from=first+raw.indexOf(cut);
     first=last=-1;if(!cut)return;
     range.setStart(n,from);range.setEnd(n,from+cut.length);
     const lines=[...range.getClientRects()].filter(x=>x.width>0);
     yes(lines.length===1,'Linha não representável sem rediagramação.');
     const r=lines[0];
     visible.push({...local(r,paper),baseline:numberUm(r.top-paper.top+delta),text:cut,weight});
   }
   for(let i=0;i<s.length;i++){
     range.setStart(n,i);range.setEnd(n,i+1);
     const b=range.getBoundingClientRect();
     if(!b.width){if(first>=0)flush();continue;}
     if(first>=0&&Math.abs(b.top-y)>0.5)flush();
     if(first<0){first=i;y=b.top;}
     last=i;
   }
   flush();out.push(...visible);
 }
 return out;
}
export function captureSyntheticA4ForPdf({root,plan,header}={}){
 yes(root?.id==='preview'&&root.dataset.fontMode==='synthetic'&&root.dataset.verified==='two-pass'&&
   Object.isFrozen(plan)&&plan.status==='synthetic_geometry_only'&&plan.physicalOutputProved===false&&plan.letter==='A',
   'A origem PDF não é a medição sintética verificada.');
 yes(Object.isFrozen(header)&&header.fragmentSha256===plan.pages[0].headerFragmentSha256&&
   typeof header.fragment==='string'&&header.fragment.length<60000,'Cabeçalho sintético não verificado.');
 const p=plan.profile, papers=[...root.querySelectorAll(':scope > .q4-paper')],cache=new Map();
 yes(papers.length===plan.pageCount&&p.widthUm===210000&&p.heightUm===297000,'Folhas divergentes da geometria A4.');
 const seen=[];
 const pages=papers.map((sheet,i)=>{
   const b=box(sheet), expected=plan.pages[i], body=plan.items.filter(x=>x.page===i+1), placements=[...sheet.querySelectorAll('.q4-item')];
   yes(around(b.width*MM_PER_PX*1000/1000,p.widthUm/1000)&&around(b.height*MM_PER_PX,p.heightUm/1000)&&
     sheet.dataset.page===expected.numberText&&placements.length===body.length&&
     !!sheet.querySelector('.q4-card-header')===(i===0),'A folha medida mudou.');
   const items=placements.map((el,j)=>{
     const a=body[j], r=local(box(el),b), e=a.boxUm;
     yes(el.dataset.slot===a.slotId&&el.closest('.q4-col')?.dataset.col===String(a.column)&&
       Math.abs(r.x-e.xUm)<360&&Math.abs(r.y-e.yUm)<360&&Math.abs(r.w-e.widthUm)<360&&Math.abs(r.h-e.heightUm)<360,
       'Caixa medida não coincide com o plano final.');
     const style=getComputedStyle(el);const round=numberUm(parseFloat(style.borderTopLeftRadius));
     yes(round>0,'Moldura arredondada ausente.');
     const regions=[...el.querySelectorAll('.q4-stimulus,.q4-stem,.q4-option')];
     const runs=regions.flatMap(f=>readRuns(f,b,sheet,cache));
     yes(runs.length>0&&runs.every(run=>within(run,r)&&run.baseline<r.y+r.h+300),'Texto medido fora da caixa.');
     const lines=[...el.querySelectorAll('.q4-stimulus,.q4-answer-line')].map(l=>{
       const x=local(box(l),b);return {x:x.x,y:x.y+x.h,w:x.w};
     });
     yes(lines.every(l=>l.x>=r.x&&l.x+l.w<=r.x+r.w+330&&l.y<=r.y+r.h+330),'Linhas medidas fora da caixa.');
     seen.push(a.slotId);
     const markers=el.querySelectorAll('.q4-marker');
     yes(markers[0]?.textContent===a.questionMarker&&a.alternatives.every((alt,k)=>markers[k+1]?.textContent===alt.marker),
       'A ordem de marcadores mudou.');
     return {slotId:a.slotId,number:a.number,column:a.column,box:r,round,runs,lines};
   });
   const f=sheet.querySelector('.q4-footer'), runs=readRuns(f,b,sheet,cache);
   yes(runs.length===1&&runs[0].text===expected.numberText&&runs[0].baseline>p.bodyBottomUm&&runs[0].baseline<p.heightUm,
     'Rodapé não é o número isolado.');
   return {number:expected.numberText,header:i===0,footer:runs[0],items};
 });
 yes(seen.length===plan.logicalSlotOrder.length&&seen.every((x,i)=>x===plan.logicalSlotOrder[i]),'Ordem final do PDF mudou.');
 const out=freeze({schema:'salta.questoes.a4-pdf-synthetic.v1',profile:p,letter:plan.letter,header:{...header},
   pageCount:plan.pageCount,logicalSlotOrder:[...seen],pages});
 captured.add(out);return out;
}

const registeredProofs=new WeakSet();
export function registerAuthenticatedSyntheticProof(context){
 yes(location.protocol==='https:'&&location.hostname==='127.0.0.1'&&context?.eligible?.()&&
  context.output?.matches('.qapp-a4-output[data-ready="two-pass"]')&&context.source?.letter==='B'&&
  context.source.kind==='technical-only'&&context.source.physicalOutputProved===false&&
  context.source.fontMode==='technical-liberation-serif-9pt-v1'&&context.plan?.kind==='technical-only'&&
  context.plan.physicalOutputProved===false,'Contexto da prova PDF integrada indisponível.');
 registeredProofs.add(context);
}
export async function captureAuthenticatedSyntheticProof(context){
 yes(registeredProofs.has(context)&&context.eligible()&&await context.authorize()&&context.eligible(),'Prévia integrada não autorizada.');
 const {output,source,plan}=context,p=plan.profile,cache=new Map(),seen=[];
 const header={fragment:source.header.fragment,fragmentSha256:source.header.sha256};
 yes(header.fragment.length<60000&&header.fragmentSha256===plan.pages[0].headerFragmentSha256,'Cabeçalho não coincide.');
 const papers=[...output.querySelectorAll(':scope > .qapp-a4-paper')],pageCount=plan.pages.length;
 yes(pageCount>0&&papers.length===pageCount&&plan.pages.every((page,i)=>page.numberText===String(i+1))&&p.widthUm===210000&&p.heightUm===297000,'Folhas divergentes da geometria A4.');
 const pages=papers.map((sheet,i)=>{
  const b=box(sheet),meta=plan.pages[i],body=plan.items.filter(x=>x.page===i+1),placements=[...sheet.querySelectorAll('.qapp-a4-block')];
  yes(!sheet.inert&&!sheet.hasAttribute('aria-hidden')&&getComputedStyle(sheet).visibility==='visible'&&
   around(b.width*MM_PER_PX,210)&&around(b.height*MM_PER_PX,297)&&sheet.dataset.page===meta.numberText&&
   !!sheet.querySelector('.qapp-a4-header')===(i===0)&&placements.length===body.length,'Folha integrada não coincide.');
  if(i===0){
   const svg=sheet.querySelector('.qapp-a4-header');
   const expected=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+
     p.widthUm/1000+' '+p.heightUm/1000+'">'+header.fragment+'</svg>','image/svg+xml').documentElement;
   yes(svg.getAttribute('viewBox')===expected.getAttribute('viewBox')&&svg.childNodes.length===expected.childNodes.length&&
    [...svg.childNodes].every((n,j)=>n.isEqualNode(expected.childNodes[j])),'Cabeçalho desenhado divergiu da fonte.');
  }
  const items=placements.map((el,j)=>{
   const a=body[j],src=source.items.find(x=>x.slotId===a.slotId),r=local(box(el),b),e=a.boxUm;
   yes(src&&el.dataset.slot===a.slotId&&el.closest('.qapp-a4-column')?.dataset.column===String(a.column)&&
    Math.abs(r.x-e.xUm)<360&&Math.abs(r.y-e.yUm)<360&&Math.abs(r.w-e.widthUm)<360&&Math.abs(r.h-e.heightUm)<360,'Espaço integrado não coincide.');
   const stem=el.querySelector(':scope > .qapp-a4-stem'),choices=[...el.querySelectorAll(':scope > .qapp-a4-choices > li')];
   const words=(marker,nodes)=>marker+' '+nodes.map(n=>n.text).join('');
   yes(stem?.textContent===words(src.marker,src.stem)&&choices.length===src.choices.length&&
    choices.every((n,k)=>n.textContent===words(src.choices[k].marker,src.choices[k].body)),'Texto ou ordem da folha mudou.');
   const runs=[stem,...choices].flatMap(n=>readRuns(n,b,sheet,cache));
   yes(runs.length>0&&runs.every(run=>within(run,r)&&run.baseline<r.y+r.h+300),'Texto medido fora da caixa.');
   const lines=[...el.querySelectorAll('.qapp-a4-rule')].map(l=>{const x=local(box(l),b);return {x:x.x,y:x.y+x.h,w:x.w};});
   yes(lines.length===src.lines&&lines.every(l=>l.x>=r.x&&l.x+l.w<=r.x+r.w+330&&l.y<=r.y+r.h+330),'Pautas medidas fora da caixa.');
   const round=numberUm(parseFloat(getComputedStyle(el).borderTopLeftRadius));yes(round>0,'Moldura arredondada ausente.');
   seen.push(a.slotId);return {slotId:a.slotId,number:a.number,column:a.column,box:r,round,runs,lines};
  });
  const runs=readRuns(sheet.querySelector('.qapp-a4-footer'),b,sheet,cache);
  yes(runs.length===1&&runs[0].text===meta.numberText&&runs[0].baseline>p.bodyBottomUm&&runs[0].baseline<p.heightUm,'Rodapé não é o número isolado.');
  return {number:meta.numberText,header:i===0,footer:runs[0],items};
 });
 yes(seen.length===plan.logicalSlotOrder.length&&seen.every((x,i)=>x===plan.logicalSlotOrder[i]),'Ordem final integrada divergiu.');
 const out=freeze({schema:'salta.questoes.a4-pdf-authenticated-synthetic.b.v1',profile:p,letter:'B',header,
  pageCount,logicalSlotOrder:[...seen],pages});
 captured.add(out);return out;
}
