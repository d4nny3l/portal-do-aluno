// Synthetic engineering plan only. No user data or document/export route.
const need=(v,m)=>{if(!v)throw Error(m);};
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
const int=(x,min=0,max=300000)=>Number.isInteger(x)&&x>=min&&x<=max;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const forbidden=/RUBRICA_PRIVADA|RESOLUCAO_PRIVADA|CÓDIGO DO ALUNO|gabarito privado/iu;
// LibreOffice Writer 26.2 synthetic short+near-fit diagnostic: 2.07–2.08mm
// measured additional height per ordinary editable table row. Preserve it,
 // rather than shrinking the editor text, padding or the measured source row.
export const WRITER_ROW_PAD_UM=2080;
const WOM_GAP_UM=3000, WOM_TERMINATOR_UM=1000;
export const DOCX_PROOF_LABEL='AMOSTRA TÉCNICA SINTÉTICA • NÃO É PROVA • NÃO É VERDANA';

function item(row,expected,index){
 const b=row.box;
 need(row.slotId===expected.slotId&&row.number===index+1&&[1,2].includes(row.column)&&b&&
 ['x','y','w','h'].every(k=>int(b[k],1))&&int(row.round,400,3000)&&
 Math.abs(b.x-expected.boxUm.xUm)<=360&&Math.abs(b.y-expected.boxUm.yUm)<=360&&
 Math.abs(b.w-expected.boxUm.widthUm)<=360&&Math.abs(b.h-expected.boxUm.heightUm)<=360,'Caixa não corresponde à medição.');
 const lines=[];
 need(Array.isArray(row.runs)&&row.runs.length>0&&row.runs.length<=170,'Linhas sintéticas fora do limite.');
 for(const run of row.runs){
   need(typeof run.text==='string'&&run.text.trim()&&run.text.length<=500&&!forbidden.test(run.text)&&
     !/[\u0000-\u001f<>]/u.test(run.text)&&int(run.baseline,1)&&
     run.baseline>b.y&&run.baseline<=b.y+b.h+400&&[400,700].includes(run.weight)&&int(run.x,1)&&
     run.x>=b.x-330&&run.x+run.w<=b.x+b.w+330,'Trecho não representável no ensaio DOCX.');
   let line=lines.find(x=>Math.abs(x.y-run.baseline)<=350);
   if(!line){line={y:run.baseline,runs:[]};lines.push(line);}
   line.runs.push({x:run.x,text:run.text,weight:run.weight});
 }
 const question=String(row.number).padStart(2,'0')+'.';
 const markers=lines.flatMap(l=>l.runs.filter(r=>/^(?:[a-z]\)|\d{2}\.)$/u.test(r.text)));
 need(markers.length===expected.alternatives.length+1&&markers[0].text===question&&markers.every(x=>x.weight===700)&&
  expected.alternatives.every((x,j)=>x.marker===markers[j+1].text),'Marcadores editáveis não correspondem à versão.');
 need(Array.isArray(row.lines)&&row.lines.length<=6,'Linhas de resposta inválidas.');
 const underlines=row.lines.map(l=>{need(int(l.y,1)&&l.y>b.y&&l.y<=b.y+b.h+330,'Linha desenhada fora da questão.');return l.y;});
 const textLast=lines.at(-1).y;
 return {slotId:row.slotId,number:row.number,column:row.column,box:{...b},minRowUm:b.h,round:row.round,
   content:lines.map(x=>({y:x.y,runs:x.runs.sort((a,b)=>a.x-b.x)})),responseLines:underlines.filter(y=>y>textLast+1000)};
}
function writerPages(source,layout){
 const p=layout.profile, original=source.flatMap(pg=>pg.columns.flat());
 // The existing synthetic fixture has exactly one known, contiguous two-item
 // stimulus; do not infer arbitrary attachments from first-render-only markers.
 const stimuli=layout.items.flatMap(r=>r.stimulusPins.map(pin=>[r.slotId,pin]));
 need(stimuli.length===1&&stimuli[0][0]==='slot-1'&&stimuli[0][1]==='texto-comum@1'&&
   original[0]?.slotId==='slot-1'&&original[1]?.slotId==='slot-2','Estímulo fora da prova Word sintética.');
 const groups=[original.slice(0,2),...original.slice(2).map(x=>[x])];
 const pages=[];
 const add=()=>{const a={number:String(pages.length+1),hasHeader:pages.length===0,top:pages.length? p.topUm:source[0].top,columns:[[],[]]};pages.push(a);return a;};
 let page=add(),col=0,y=page.top;
 for(const group of groups){
   const h=group.reduce((sum,r)=>sum+r.minRowUm+WRITER_ROW_PAD_UM,0)+(group.length-1)*WOM_GAP_UM;
   need(h<=p.bodyBottomUm-p.topUm-WOM_TERMINATOR_UM,'Bloco não cabe inteiro em uma coluna do Writer.');
   while(y+h>p.bodyBottomUm-WOM_TERMINATOR_UM){
     if(col===0)col=1;else{need(page.columns.some(c=>c.length>0),'Página Writer vazia.');page=add();col=0;}
     y=page.top;
   }
   for(const r of group){
     const x=p.columnXUm[col],dx=x-r.box.x,dy=y-r.box.y;
     const box={x,y,w:r.box.w,h:r.minRowUm+WRITER_ROW_PAD_UM};
     page.columns[col].push({...r,column:col+1,box,content:r.content.map(l=>({
        y:l.y+dy,runs:l.runs.map(run=>({...run,x:run.x+dx}))
     })),responseLines:r.responseLines.map(n=>n+dy)});
     y+=box.h+WOM_GAP_UM;
   }
 }
 need(pages.every(x=>x.columns.some(c=>c.length>0))&&
   pages.flatMap(x=>x.columns.flat()).every((r,i)=>r.slotId===original[i].slotId&&r.number===original[i].number),
   'A paginação Writer alterou os ordinais fixos.');
 return pages;
}
export function createSyntheticEditableDocxPlan({capture,layout,headerBox}={}){
 need(capture?.schema==='salta.questoes.a4-pdf-synthetic.v1'&&layout?.status==='synthetic_geometry_only'&&
   layout.physicalOutputProved===false&&capture.letter==='A'&&layout.letter==='A'&&
   sha(capture.header?.fragmentSha256)&&typeof capture.header.fragment==='string'&&
   !/omr-fiducial|omr-answer-bubble|omr-card-border/iu.test(capture.header.fragment)&&
   capture.header.fragment.includes('card-header')&&capture.header.fragment.includes('NOME:')&&
   capture.header.fragmentSha256===layout.pages?.[0]?.headerFragmentSha256,'Origem do DOCX não é a folha sintética medida.');
 const p=layout.profile, h=headerBox;
 need(p?.widthUm===210000&&p.heightUm===297000&&int(p.columnWidthUm,1)&&Array.isArray(p.columnXUm)&&
   p.columnXUm.length===2&&h&&['x','y','w','h'].every(k=>int(h[k],1))&&h.y>=7000&&
   h.x+h.w<=p.widthUm&&h.y+h.h<layout.pages[0].columns[0].topUm,'Moldura nativa do cabeçalho sem área reservada.');
 need(capture.pageCount===layout.pageCount&&capture.pages.length===layout.pages.length&&capture.pages.length<=12&&
   capture.logicalSlotOrder.length===layout.logicalSlotOrder.length&&
   capture.logicalSlotOrder.every((x,i)=>x===layout.logicalSlotOrder[i]),'Ordem ou paginação não é a medição original.');
 let counted=0;
 const pages=capture.pages.map((page,i)=>{
   need(page.number===String(i+1)&&page.header===(i===0)&&page.footer.text===page.number,'Rodapé ou cabeçalho sintético incorreto.');
   const expected=layout.items.filter(x=>x.page===i+1);
   need(page.items.length===expected.length&&page.items.length>0,'Página sem caixas medidas.');
   const items=page.items.map((x,j)=>item(x,expected[j],counted++));
   const cols=[1,2].map(col=>items.filter(x=>x.column===col));
   const top=layout.pages[i].columns[0].topUm;
   need(top<p.bodyBottomUm&&cols.every(rows=>rows.every((v,r)=>v.box.y>=top-330&&
     v.box.y+v.box.h<=p.bodyBottomUm+330&&(!r||v.box.y>=rows[r-1].box.y+rows[r-1].box.h+2100))),'Caixas sobrepostas ou fora da coluna.');
   return {number:page.number,hasHeader:i===0,top,columns:cols};
 });
 return freeze({schema:'salta.questoes.a4-docx-synthetic.v1',profile:p,letter:capture.letter,headerBox:{...h},
     headerSha256:capture.header.fragmentSha256,sourcePageCount:pages.length,pages:writerPages(pages,layout)});
}
