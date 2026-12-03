import test from 'node:test';
import assert from 'node:assert/strict';
import {createTemplate} from '../../corretor/v2/omr/template.mjs';
import {createSyntheticCardHeaderReader,fingerprintSyntheticCardHeader,isSyntheticCardHeaderArtifact} from '../salta-questoes/core/card-header-artifact.mjs';
import {createCardManifest,renderTemplateSvg} from '../../corretor/v2/omr/render.mjs';
const template=createTemplate([{type:'A-D',count:1,label:'Prévia'}],{identityMode:'manual',showName:true,title:'Prova sintética',schoolName:'Escola sintética'});
const source={template,header:{visible:{studentName:true}},includeName:true};
function artifact(s=source){
 const record={id:'header-fixture',scope:'card-header-synthetic-v1',...s,...fingerprintSyntheticCardHeader(s)};
 return createSyntheticCardHeaderReader({loadApproved:()=>record}).read('header-fixture');
}

test('retains exactly real header and optional empty native name artwork, not full Card',()=>{
 const a=artifact(), b=artifact({...source,includeName:false}), m=createCardManifest(template,source.header),svg=renderTemplateSvg(template,{manifest:m});
 assert.equal(a.fragment,svg.match(/<g class="card-header">.*?<rect class="omr-name-frame".*?<line [^>]*\/>/u)[0]);
 assert.equal(b.fragment,a.fragment.split('<rect class="omr-name-frame"')[0]);
 assert.match(a.fragment,/NOME:/);assert.doesNotMatch(a.fragment,/omr-fiducial|omr-answer-bubble|omr-card-border|<svg/);
 assert.equal(a.manifestHash,m.contentHash);assert.equal(a.boundsUm.bottomUm,Math.ceil((m.panels.name.y+m.panels.name.height)*1000+125));
 assert(isSyntheticCardHeaderArtifact(a));assert(!isSyntheticCardHeaderArtifact({...a}));
});
test('digest or source changes never grant an approved artifact',()=>{
 const a=artifact();
 for(const edit of [{sourceSha256:'0'.repeat(64)},{header:{title:'Outra prova',visible:{studentName:true}}},{scope:'live'}]){
  const r=createSyntheticCardHeaderReader({loadApproved:()=>({...a,...source,id:a.approvalId,...edit})});
  assert.throws(()=>r.read(a.approvalId),e=>['header_approval_changed','header_approval_required'].includes(e.code));
 }
 assert.throws(()=>fingerprintSyntheticCardHeader({...source,template:{...template,identity:{...template.identity,student:{name:'SYNTHETIC'}}}}),{code:'header_nominal_forbidden'});
 assert.throws(()=>fingerprintSyntheticCardHeader({...source,header:{visible:{studentName:false}}}),{code:'header_name_not_approved'});
});
test('preserves only approved tiny synthetic logo and exact native grayscale filter',()=>{
 const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8qxAAAAAASUVORK5CYII=';
 const withLogo={...source,header:{...source.header,logo,logoAspect:1}};
 const a=artifact(withLogo), m=createCardManifest(template,withLogo.header),svg=renderTemplateSvg(template,{manifest:m});
 assert.match(a.fragment,/^<defs><filter id="salta-monochrome"/);
 assert(a.fragment.includes(svg.match(/<image [^>]*\/>/)[0]));
 assert.doesNotMatch(a.fragment,/omr-fiducial|omr-answer-bubble/);
});
