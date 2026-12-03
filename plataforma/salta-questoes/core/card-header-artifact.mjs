// Node-only Q4-A1 trusted synthetic artwork adapter. Never print or accept an uploaded SVG.
import {createHash} from 'node:crypto';
import {createCardManifest,renderTemplateSvg} from '../../../corretor/v2/omr/render.mjs';
import {validateLayoutManifest} from '../../../corretor/v2/omr/layout.mjs';
import {freeze,validId,plain} from './contract.mjs';

export class CardHeaderArtifactError extends Error {
 constructor(code){super(code);this.name='CardHeaderArtifactError';this.code=code;}
}
const need=(v,code='header_artifact_invalid')=>{if(!v)throw new CardHeaderArtifactError(code);};
const sha=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const trusted=new WeakSet();
const MAX_SVG=3*1024*1024, MAX_LOGO=512*1024;
const NONE='card-header-synthetic-v1';
const gray='<defs><filter id="salta-monochrome" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter></defs>';
const sectionTags=new Set(['g','rect','text','line','image']);
const attrOf={
 g:new Set(['class','data-header-field']),
 rect:new Set(['class','x','y','width','height','rx','ry','fill','stroke','stroke-width']),
 text:new Set(['x','y','text-anchor','font-family','font-size','font-weight','fill']),
 line:new Set(['x1','y1','x2','y2','stroke','stroke-width']),
 image:new Set(['href','x','y','width','height','preserveAspectRatio','filter'])
};
const safePng=href=>{
 if(typeof href!=='string'||!href.startsWith('data:image/png;base64,'))return false;
 const b=href.slice(22);
 if(b.length>Math.ceil(MAX_LOGO/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/.test(b)))return false;
 const bytes=Buffer.from(b,'base64');
 return bytes.length>=8&&bytes.length<=MAX_LOGO&&bytes.toString('base64')===b&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
};
const token=(str,tag)=>{
 let at=0;const out={};const re=/\s+([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"<>]*)"/gy;
 while(at<str.length){
   re.lastIndex=at;const m=re.exec(str);need(m&&!Object.hasOwn(out,m[1]),'header_renderer_structure');
   out[m[1]]=m[2];
   at=re.lastIndex;
 }
 if(tag)need(Object.keys(out).every(k=>attrOf[tag].has(k)),'header_renderer_structure');
 return out;
};
// The production Card renderer emits escaped text and double-quoted attributes.
// This parser is only for that bounded generated subset, never general XML.
function scanned(svg){
 need(typeof svg==='string'&&Buffer.byteLength(svg)<=MAX_SVG&&svg.startsWith('<svg '),'header_renderer_structure');
 const re=/<(\/?)([A-Za-z][A-Za-z0-9:_-]*)([^<>]*?)(\/?)>/g,stack=[],roots=[];
 let last=0,match;
 while((match=re.exec(svg))){
   const gap=svg.slice(last,match.index);
   need(!gap.includes('<')&&(stack.at(-1)?.tag==='text'||gap.trim()===''),'header_renderer_structure');
   const [,close,tag,raw,short]=match;
   last=re.lastIndex;
   if(close){
     const n=stack.pop();need(n?.tag===tag&&!raw&&!short,'header_renderer_structure');
     n.end=last;n.closeStart=match.index;
   }else{
     const n={tag,raw,start:match.index,openEnd:last,children:[]};
     if(stack.length)stack.at(-1).children.push(n);else roots.push(n);
     if(short){n.end=last;n.closeStart=last;}else stack.push(n);
   }
 }
 need(!stack.length&&roots.length===1&&roots[0].tag==='svg'&&svg.slice(last).trim()==='','header_renderer_structure');
 const attributes=token(roots[0].raw);
 need(attributes['data-artwork-version']==='salta-card-artwork-v2'&&attributes.viewBox==='0 0 210 297','header_renderer_structure');
 return roots[0].children;
}
const rectMatches=(a,f)=>['x','y','width','height'].every(k=>Number(a[k])===f[k])&&a.rx==='1'&&a.ry==='1';
const nodeBytes=(svg,n)=>svg.slice(n.start,n.end);
function inside(svg,n){
 need(sectionTags.has(n.tag),'header_renderer_structure');
 const a=token(n.raw,n.tag);
 if(n.tag==='image')need(safePng(a.href)&&a.filter==='url(#salta-monochrome)','header_logo_unapproved');
 if(n.tag==='g')need(a.class==='card-header'||Object.hasOwn(a,'data-header-field'),'header_renderer_structure');
 for(const child of n.children)inside(svg,child);
 return a;
}
const boxUm=(f)=>{
 need(f&&['x','y','width','height'].every(k=>Number.isFinite(f[k])&&f[k]>=0)&&f.width>0&&f.height>0,'header_geometry_invalid');
 // Keep raw SVG coordinates intact; round occupied bounds outward for packing.
 const leftUm=Math.floor(f.x*1000-125),topUm=Math.floor(f.y*1000-125);
 const rightUm=Math.ceil((f.x+f.width)*1000+125),bottomUm=Math.ceil((f.y+f.height)*1000+125);
 need(leftUm>=0&&topUm>=0&&rightUm<=210000&&bottomUm<=297000,'header_geometry_invalid');
 return {leftUm,topUm,rightUm,bottomUm};
};
function capture({template,header=null,includeName=false}={}){
 need(template?.layoutVersion==='v2'&&template?.mode==='full-page'&&template?.widthMm===210&&template?.heightMm===297,'header_requires_modern_a4');
 // Refuse identity data before invoking any Card renderer.
 need(template.identity&&template.identity.student==null&&typeof includeName==='boolean','header_nominal_forbidden');
 const manifest=createCardManifest(template,header);
 need(manifest.schemaVersion==='salta-layout-manifest-v2'&&manifest.identityCode?.student==null&&
   validateLayoutManifest(manifest).valid,'header_renderer_invalid');
 const hp=manifest.panels.header,f=hp?.frame;
 need(hp&&f&&(!includeName||manifest.panels.name),'header_name_not_approved');
 need(hp.logos.every(l=>safePng(l.href)),'header_logo_unapproved');
 const svg=renderTemplateSvg(template,{header,manifest}),
   direct=scanned(svg), starts=direct.filter(n=>n.tag==='g'&&token(n.raw).class==='card-header');
 need(starts.length===1,'header_renderer_structure');
 const target=starts[0],at=direct.indexOf(target),boxes=[boxUm(f)];
 inside(svg,target);
 need(target.children[0]?.tag==='rect','header_renderer_structure');
 const geometry=token(target.children[0].raw,'rect');
 need(geometry.class==='omr-header-frame'&&rectMatches(geometry,f),'header_geometry_invalid');
 let kept=nodeBytes(svg,target);
 if(hp.logos.length){
   const defs=direct.filter(n=>n.tag==='defs'&&nodeBytes(svg,n)===gray);
   need(defs.length===1,'header_renderer_structure');
   kept=nodeBytes(svg,defs[0])+kept;
 }
 if(includeName){
   const n=manifest.panels.name,[frame,label,line]=direct.slice(at+1,at+4);
   need(frame?.tag==='rect'&&label?.tag==='text'&&line?.tag==='line','header_renderer_structure');
   const a=inside(svg,frame), b=inside(svg,label), c=inside(svg,line);
   need(a.class==='omr-name-frame'&&rectMatches(a,n)&&svg.slice(label.openEnd,label.closeStart)==='NOME:'&&
     Number(b.x)===n.x+3&&Number(b.y)===n.y+7&&Number(c.x1)===n.x+18&&Number(c.y1)===n.y+8&&
     Number(c.x2)===n.x+n.width-3&&Number(c.y2)===n.y+8,'header_geometry_invalid');
   kept+=nodeBytes(svg,frame)+nodeBytes(svg,label)+nodeBytes(svg,line);
   boxes.push(boxUm(n));
 }
 const bounds={
   leftUm:Math.min(...boxes.map(x=>x.leftUm)),topUm:Math.min(...boxes.map(x=>x.topUm)),
   rightUm:Math.max(...boxes.map(x=>x.rightUm)),bottomUm:Math.max(...boxes.map(x=>x.bottomUm))
 };
 return {kept,bounds,includeName,manifestHash:manifest.contentHash,sourceSha256:sha(svg),fragmentSha256:sha(kept)};
}
// Candidate evidence for a human/test fixture to vet; this is not approval.
export function fingerprintSyntheticCardHeader(source){
 const {manifestHash,sourceSha256,fragmentSha256,includeName}=capture(source);
 return freeze({manifestHash,sourceSha256,fragmentSha256,includeName});
}
export function createSyntheticCardHeaderReader({loadApproved}={}){
 need(typeof loadApproved==='function','header_approval_required');
 return Object.freeze({
  read(approvalId){
    need(validId(approvalId),'header_approval_required');
    const record=loadApproved(approvalId);
    need(plain(record)&&record.scope===NONE&&record.id===approvalId&&
      hex(record.sourceSha256)&&hex(record.fragmentSha256)&&typeof record.includeName==='boolean','header_approval_required');
    const found=capture({template:record.template,header:record.header,includeName:record.includeName});
    need(found.sourceSha256===record.sourceSha256&&found.fragmentSha256===record.fragmentSha256&&
      found.manifestHash===record.manifestHash,'header_approval_changed');
    const output=freeze({
      schema:'salta.questoes.header-artifact.v1',scope:NONE,approvalId,
      artworkVersion:'salta-card-artwork-v2',manifestHash:found.manifestHash,sourceSha256:found.sourceSha256,
      fragmentSha256:found.fragmentSha256,includeName:found.includeName,boundsUm:found.bounds,
      geometryOnly:true,fragment:found.kept
    });
    trusted.add(output);return output;
  }
 });
}
export const isSyntheticCardHeaderArtifact=x=>x!==null&&typeof x==='object'&&trusted.has(x);
