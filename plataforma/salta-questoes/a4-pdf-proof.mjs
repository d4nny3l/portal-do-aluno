import {getPdfRuntime} from '../../corretor/v2/omr/pdf-download.mjs';
import {isCapturedSyntheticA4,TECH_LABEL} from './core/a4-pdf-plan.mjs';

const u=n=>n/1000;
const yes=(x,m)=>{if(!x)throw Error(m);};
async function sha(source){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function approvedHeader({fragment},p){
 const doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+u(p.widthUm)+' '+u(p.heightUm)+'" width="'+u(p.widthUm)+'" height="'+u(p.heightUm)+'">'+fragment+'</svg>','image/svg+xml');
 const svg=doc.documentElement,ns='http://www.w3.org/2000/svg';
 const attrs={svg:['xmlns','viewBox','width','height'],g:['class','data-header-field'],
 rect:['class','x','y','width','height','rx','ry','fill','stroke','stroke-width'],
 text:['x','y','text-anchor','font-family','font-size','font-weight','fill'],line:['x1','y1','x2','y2','stroke','stroke-width']};
 yes(!doc.querySelector('parsererror')&&svg.localName==='svg'&&[svg,...svg.querySelectorAll('*')].every(n=>
   n.namespaceURI===ns&&Object.hasOwn(attrs,n.localName)&&[...n.attributes].every(a=>attrs[n.localName].includes(a.name))),
   'Cabeçalho SVG fora da prova técnica.');
 yes([...svg.children].filter(n=>n.getAttribute('class')==='card-header').length===1&&
   !svg.querySelector('.omr-fiducial,.omr-card-border,.omr-answer-bubble'),'Cabeçalho não é o recorte nativo.');
 return document.importNode(svg,true);
}
function font(doc,weight){doc.setFont('times',weight===700?'bold':'normal');doc.setFontSize(9);}
function paintRun(doc,run){
 font(doc,run.weight);
 const expected=u(run.w),actual=doc.getTextWidth(run.text);
 // Gate real metrics on every line run, not a font-name or CSS fallback claim.
 // Cap the deviation to keep adjacent bold and regular boxes distinct.
 yes(expected>0&&actual>0&&Math.abs(expected-actual)<=Math.max(.32,Math.min(.9,expected*.035)),
   'Métrica PDF de teste divergente: '+run.text.slice(0,45)+' ('+expected.toFixed(2)+' mm vs '+actual.toFixed(2)+' mm).');
 doc.text(run.text,u(run.x),u(run.baseline),{baseline:'alphabetic'});
}
export async function renderSyntheticA4PdfProof(capture){
 yes(isCapturedSyntheticA4(capture),'Fonte PDF não foi capturada da medição sintética.');
 const p=capture.profile;
 yes(await sha(capture.header.fragment)===capture.header.fragmentSha256,'Cabeçalho sintético mudou.');
 const PDF=await getPdfRuntime(), size=[u(p.widthUm),u(p.heightUm)];
 const doc=new PDF({unit:'mm',format:size,orientation:'portrait',putOnlyUsedFonts:true,compress:true,precision:5});
 doc.setProperties({title:TECH_LABEL,subject:'SALTA Q4-B1, engenharia isolada sem Verdana',creator:'SALTA testes sintéticos'});
 for(const [i,page] of capture.pages.entries()){
   if(i)doc.addPage(size,'portrait');
   if(page.header)await doc.svg(approvedHeader(capture.header,p),{x:0,y:0,width:size[0],height:size[1]});
   doc.setFont('helvetica','bold');doc.setTextColor(0);doc.setFontSize(8);
   doc.text(TECH_LABEL,size[0]/2,5.4,{align:'center',baseline:'alphabetic'});
   doc.setDrawColor(51);doc.setLineWidth(.22);
   for(const item of page.items){
     const b=item.box;
     doc.roundedRect(u(b.x),u(b.y),u(b.w),u(b.h),u(item.round),u(item.round),'S');
     doc.setLineWidth(.15);
     for(const ln of item.lines)doc.line(u(ln.x),u(ln.y),u(ln.x+ln.w),u(ln.y));
     doc.setLineWidth(.22);
     for(const r of item.runs)paintRun(doc,r);
   }
   paintRun(doc,page.footer);
 }
 const bytes=new Uint8Array(doc.output('arraybuffer'));
 yes(new TextDecoder().decode(bytes.subarray(0,5))==='%PDF-','Bytes não contêm PDF.');
 return bytes; // Caller is a test harness; no download/action/button is exposed.
}
