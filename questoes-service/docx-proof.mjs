// Local synthetic engineering writer. No production route and no font bytes.
import {crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import {DOCX_PROOF_LABEL,WRITER_ROW_PAD_UM} from '../plataforma/salta-questoes/core/a4-docx-plan.mjs';
const NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main', O='http://schemas.openxmlformats.org/officeDocument/2006/relationships',
 P='http://schemas.openxmlformats.org/package/2006/relationships', CP='http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
const drawing=' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=s=>String(s).replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const tw=x=>Math.round(x*1440/25400), emu=x=>Math.round(x*36), safe=(r,m)=>{if(!r)throw Error(m);};
const relation=(id,type,target)=>'<Relationship Id="'+id+'" Type="'+O+'/'+type+'" Target="'+target+'"/>';
const rel=(...entries)=>xml+'<Relationships xmlns="'+P+'">'+entries.join('')+'</Relationships>';
const run=(s,bold=false,halfPt=18)=>'<w:r><w:rPr>'+(bold?'<w:b/>':'')+'<w:sz w:val="'+halfPt+'"/></w:rPr><w:t xml:space="preserve">'+esc(s)+'</w:t></w:r>';
const pr=(line,before=0,extras='')=>'<w:pPr>'+((extras.includes('<w:ind')||!extras)?'<w:keepLines/>':'')+
 (extras.startsWith('<w:pBdr>')?extras:'')+'<w:spacing w:before="'+before+'" w:after="0" w:line="'+line+'" w:lineRule="exact"/>'+
 (extras.startsWith('<w:pBdr>')?'':extras)+'</w:pPr>';
const p=(body,line,before=0,extras='')=>'<w:p>'+pr(line,before,extras)+body+'</w:p>';
// Only unprinted flow/section paragraph marks use minimum character metrics.
// The boxes, visible 9pt text, measured row heights and inter-row gaps are unchanged.
const control=(body='',line=1,section='')=>'<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="'+line+'" w:lineRule="exact"/>'+
 '<w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>'+section+'</w:pPr>'+body+'</w:p>';
const empty=h=>control('',Math.max(1,tw(h)));
function anchor(box,i,name,content,uri){
 return '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="0" allowOverlap="1">'+
 '<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>'+emu(box.x)+'</wp:posOffset></wp:positionH>'+
 '<wp:positionV relativeFrom="page"><wp:posOffset>'+emu(box.y)+'</wp:posOffset></wp:positionV><wp:extent cx="'+emu(box.w)+'" cy="'+emu(box.h)+'"/>'+
 '<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="'+i+'" name="'+esc(name)+'" descr="'+esc(name)+'"/>'+
 '<wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="'+uri+'">'+content+'</a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
}
function frame(box,round,id){
 const a=Math.max(500,Math.min(15000,Math.round(round*100000/Math.min(box.w,box.h))));
 const shape='<wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+emu(box.w)+'" cy="'+emu(box.h)+'"/></a:xfrm>'+
 '<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val '+a+'"/></a:avLst></a:prstGeom><a:noFill/>'+
 '<a:ln w="7920"><a:solidFill><a:srgbClr val="333333"/></a:solidFill></a:ln></wps:spPr><wps:bodyPr/></wps:wsp>';
 return anchor(box,id,'Moldura arredondada '+id,shape,'http://schemas.microsoft.com/office/word/2010/wordprocessingShape');
}
function art(b){
 const pic='<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="Card nativo sintético com NOME vazio"/><pic:cNvPicPr/></pic:nvPicPr>'+
 '<pic:blipFill><a:blip r:embed="rIdNativeHeader"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'+
 '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+emu(b.w)+'" cy="'+emu(b.h)+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>';
 return anchor(b,99,'Cabeçalho nativo sintético SALTA com NOME em branco',pic,'http://schemas.openxmlformats.org/drawingml/2006/picture');
}
function question(item,col){
 const b=item.box;
 // Word row never uses exact height: normal edits remain editable and any overflow is independently rejected.
 const cols='<w:tblGrid><w:gridCol w:w="'+tw(col)+'"/></w:tblGrid>';
 const margins='<w:tblCellMar><w:top w:w="'+tw(WRITER_ROW_PAD_UM)+'" w:type="dxa"/><w:left w:w="'+tw(2400)+'" w:type="dxa"/>'+
 '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="'+tw(2200)+'" w:type="dxa"/></w:tblCellMar>';
 const runs=item.content.map((line,i)=>{
  const next=item.content[i+1]?.y??line.y+4150;
  const content=line.runs.map(({text,weight},j)=>run((j?' ':'')+text,weight===700)).join('');
  const indent=Math.max(0,tw(line.runs[0].x-b.x-2400));
  return p((i===0?frame(b,item.round,item.number):'')+content,Math.max(185,tw(next-line.y)),0,
    '<w:ind w:left="'+indent+'"/>');
 }).join('');
 let origin=item.content.at(-1).y+1300;
 const blanks=item.responseLines.map(y=>{
   const height=Math.max(350,y-origin);origin=y;
   return p('',tw(height),0,'<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="0" w:color="555555"/><w:between w:val="single" w:sz="4" w:space="0" w:color="555555"/></w:pBdr>');
 }).join('');
 return '<w:tbl><w:tblPr><w:tblW w:w="'+tw(col)+'" w:type="dxa"/><w:tblLayout w:type="fixed"/>'+margins+'</w:tblPr>'+cols+
   '<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="'+tw(item.minRowUm)+'" w:hRule="atLeast"/></w:trPr>'+
   '<w:tc><w:tcPr><w:tcW w:w="'+tw(col)+'" w:type="dxa"/></w:tcPr>'+runs+blanks+'</w:tc></w:tr></w:tbl>';
}
function section(page,p){
 const first=page.hasHeader;
 const gap=p.columnXUm[1]-p.columnXUm[0]-p.columnWidthUm,left=p.columnXUm[0];
 return '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/>'+(first?'<w:headerReference w:type="first" r:id="rIdFirstHeader"/>':'')+
 '<w:footerReference w:type="default" r:id="rIdFooter"/>'+(first?'<w:footerReference w:type="first" r:id="rIdFooter"/>':'')+
 '<w:type w:val="nextPage"/><w:pgSz w:w="'+tw(p.widthUm)+'" w:h="'+tw(p.heightUm)+'"/>'+
 '<w:pgMar w:top="'+tw(page.top)+'" w:right="'+tw(left)+'" w:bottom="'+tw(p.heightUm-p.bodyBottomUm)+
 '" w:left="'+tw(left)+'" w:header="'+tw(2200)+'" w:footer="'+tw(3000)+'" w:gutter="0"/>'+
 '<w:cols w:num="2" w:space="'+tw(gap)+'"/>'+(first?'<w:titlePg/>':'')+'</w:sectPr>';
}
function makeDocument(proof){
 const profile=proof.profile;
 const body=proof.pages.map((page,i)=>{
   const rows=page.columns.map((items,c)=>{
     let y=page.top;
     return ((!c||!items.length)?'':control('<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:br w:type="column"/></w:r>'))+items.map((item,j)=>{
       const gap=Math.max(0,item.box.y-y);y=item.box.y+item.box.h;
       return (gap>20?empty(gap):j?empty(30):'')+question(item,profile.columnWidthUm);
     }).join('');
   }).join('');
   const sp=section(page,profile);
   return rows+(i===proof.pages.length-1?sp:control('',1,sp));
 }).join('');
 return xml+'<w:document xmlns:w="'+NS+'" xmlns:r="'+O+'"'+drawing+'><w:body>'+body+'</w:body></w:document>';
}
function zip(entries){
 const parts=[], dirs=[];let pos=0;
 for(const [path,data] of Object.entries(entries)){
   const b=Buffer.from(data), n=Buffer.from(path), sum=crc32(b), h=Buffer.alloc(30), d=Buffer.alloc(46);
   h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);
   h.writeUInt32LE(sum,14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);
   d.writeUInt32LE(0x02014b50);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(33,14);d.writeUInt32LE(sum,16);
   d.writeUInt32LE(b.length,20);d.writeUInt32LE(b.length,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(pos,42);
   parts.push(h,n,b);dirs.push(d,n);pos+=h.length+n.length+b.length;
 }
 const cd=Buffer.concat(dirs), e=Buffer.alloc(22);
 e.writeUInt32LE(0x06054b50);e.writeUInt16LE(Object.keys(entries).length,8);e.writeUInt16LE(Object.keys(entries).length,10);
 e.writeUInt32LE(cd.length,12);e.writeUInt32LE(pos,16);return Buffer.concat([...parts,cd,e]);
}
export function buildSyntheticEditableDocx(proof,{png,fragment}={}){
 safe(Object.isFrozen(proof)&&proof.schema==='salta.questoes.a4-docx-synthetic.v1'&&proof.letter==='A'&&
   typeof fragment==='string'&&createHash('sha256').update(fragment).digest('hex')===proof.headerSha256,'Cabeçalho medido alterado.');
 safe(Buffer.isBuffer(png)&&png.length>1000&&png.length<850000&&png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&
   png.readUInt32BE(12)===0x49484452,'Cabeçalho é um recorte sintético PNG.');
 const x=png.readUInt32BE(16),y=png.readUInt32BE(20), h=proof.headerBox;
 safe(x>0&&y>0&&Math.abs(x/y-h.w/h.h)<.05,'Proporção do recorte nativo mudou.');
 const types=xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+
  ['document','styles','settings','header','header','footer'].map((k,i)=>'<Override PartName="/word/'+['document','styles','settings','header-first','header','footer'][i]+'.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+(k==='document'?'document.main':k)+'+xml"/>').join('')+
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
 const begin=k=>xml+'<w:'+k+' xmlns:w="'+NS+'" xmlns:r="'+O+'"'+drawing+'>';
 const label=p(run(DOCX_PROOF_LABEL,true,16),190,0,'<w:jc w:val="center"/>');
 return zip({
   '[Content_Types].xml':types,'_rels/.rels':rel(relation('rDoc','officeDocument','word/document.xml'),
      '<Relationship Id="rCore" Type="'+P+'/metadata/core-properties" Target="docProps/core.xml"/>'),
   'docProps/core.xml':xml+'<cp:coreProperties xmlns:cp="'+CP+'" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>'+esc(DOCX_PROOF_LABEL)+'</dc:title></cp:coreProperties>',
   'word/document.xml':makeDocument(proof),
   'word/_rels/document.xml.rels':rel(relation('rIdHeader','header','header.xml'),relation('rIdFirstHeader','header','header-first.xml'),
     relation('rIdFooter','footer','footer.xml'),relation('rStyles','styles','styles.xml'),relation('rSettings','settings','settings.xml')),
   'word/styles.xml':begin('styles')+'<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Liberation Serif" w:hAnsi="Liberation Serif" w:cs="Liberation Serif"/><w:sz w:val="18"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>',
   'word/settings.xml':begin('settings')+'<w:compat><w:doNotBalanceTextColumns/></w:compat></w:settings>',
   'word/header.xml':begin('hdr')+label+'</w:hdr>',
   'word/header-first.xml':begin('hdr')+label+p(art(proof.headerBox),1)+'</w:hdr>',
   'word/_rels/header-first.xml.rels':rel(relation('rIdNativeHeader','image','media/card-header.png')),
   'word/footer.xml':begin('ftr')+p('<w:fldSimple w:instr=" PAGE ">'+run('1')+'</w:fldSimple>',210,0,'<w:jc w:val="center"/>')+'</w:ftr>',
   'word/media/card-header.png':png
 });
}
