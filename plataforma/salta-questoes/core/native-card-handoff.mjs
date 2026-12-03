// Local synthetic Q4-C1 proof. No transport, issuance, credential, persistence, or student projection.
import {createTemplate} from '../../../corretor/v2/omr/template.mjs';
import {createCardManifest,DEFAULT_CARD_HEADER} from '../../../corretor/v2/omr/render.mjs';
import {importCardManifest} from '../../../corretor/v2/omr/manifest.mjs';
import {createEditorSnapshot} from '../../../corretor/v2/assessments/editor-snapshot.mjs';
import {createKeySet} from '../../../corretor/v2/assessments/key-set.mjs';
import {definitionFromKeySet} from '../../../corretor/v2/assessments/private-contract-adapter.mjs';
import {formatExact,POINT_SCALE} from '../../../corretor/v2/assessments/block-scoring.mjs';
import {validateDefinition} from '../../../assessments-service/definition.mjs';
import {fingerprintSyntheticCardHeader,isSyntheticCardHeaderArtifact} from './card-header-artifact.mjs';
import {mapSyntheticFinalCorrection} from './a4-layout.mjs';
import {freeze,validId} from './contract.mjs';

const need=(ok,code)=>{if(!ok)throw new TypeError(code);};
const scope='q4-c1-synthetic-draft-proof-v1', letters=['A','B','C'], equality=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const safeText=(s,max)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f]/u.test(s);
const reId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const optical={4:'A-D',5:'A-E'};
function allowedCard(c){
 need(c?.scope===scope&&validId(c.id)&&safeText(c.title,160)&&safeText(c.school,100)&&safeText(c.subject,120)&&
  safeText(c.className,120)&&c.columnCount===null&&c.showName===false&&
  [0,1,2].includes(c.scoreDecimals),'synthetic_card_witness_required');
 return c;
}
function profile(layout,correction,header){
 need(layout?.ok&&layout.status==='synthetic_geometry_only'&&layout.physicalOutputProved===false&&
  layout.approvedHeaderRevision===header.approvalId&&layout.pages?.[0]?.headerFragmentSha256===header.fragmentSha256,'final_layout_binding');
 const mapped=mapSyntheticFinalCorrection(layout,correction);
 need(mapped.items.length===layout.items.length&&mapped.items.length>0,'empty_native_map');
 return layout.items.map((r,i)=>{
   const x=mapped.items[i], axes=r.responseAlternatives;
   need(x.slotId===r.slotId&&x.position===r.number&&r.number===i+1,'printed_ordinal_binding');
   need(!r.discursive&&!r.requiresManual&&axes.length===1&&axes[0].childId===null&&
     x.responses.length===1&&x.responses[0].kind==='multiple_choice'&&!x.responses[0].requiresManual,
     'manual_or_unsupported_response');
   const options=axes[0].options,type=optical[options.length];
   need(type&&options.every((o,j)=>o.marker===String.fromCharCode(97+j)+')'),'unsupported_optical_choices');
   const answer=x.responses[0].selected?.[0];
   const local=options.findIndex(o=>o.id===answer?.id&&o.marker===answer?.marker);
   need(local>=0&&Number.isSafeInteger(r.pointsMilli)&&r.pointsMilli>0&&r.pointsMilli<=10_000_000,'native_optical_answer_or_points');
   return {number:r.number,slotId:r.slotId,questionId:r.questionId,questionRevision:r.questionRevision,sourceKind:r.sourceKind,
      pointsMilli:r.pointsMilli,type,optionId:answer.id,marker:answer.marker,bubble:String.fromCharCode(65+local)};
 });
}
const ref=r=>JSON.stringify([r.slotId,r.questionId,r.questionRevision,r.sourceKind,r.pointsMilli]);
export function createSyntheticNativeCardHandoff({loadApproved}={}){
 need(typeof loadApproved==='function','synthetic_card_witness_required');
 return Object.freeze({prepare({approvalId,header,variants,keyIds,draftId}={}){
   const c=allowedCard(loadApproved(approvalId));
   need(c.id===approvalId&&isSyntheticCardHeaderArtifact(header)&&header.includeName===c.showName&&
     validId(draftId)&&Array.isArray(variants)&&variants.length===3&&
     variants.every((v,i)=>v.layout?.letter===letters[i]&&v.correction?.letter===letters[i]),'final_layout_binding');
   need(keyIds&&letters.every(l=>reId.test(keyIds[l]))&&new Set(letters.map(l=>keyIds[l])).size===3,'native_key_ids_invalid');
   const planned=variants.map(v=>profile(v.layout,v.correction,header)), first=planned[0];
   const refs=first.map(ref).sort(), rowShape=rows=>rows.map(x=>[x.number,x.type,x.pointsMilli]);
   need(planned.every(a=>equality(a.map(ref).sort(),refs)),'different_assessment_content_or_points');
   need(planned.every(a=>equality(rowShape(a),rowShape(first))),'common_card_profile_incompatible');
   const sections=[],byPosition=[],values={};
   for(const row of first){
     let block=sections.at(-1);
     if(!block||block.type!==row.type||block.pointsMilli!==row.pointsMilli){
       const n=sections.length+1;
       block={sectionId:'optical-'+n,label:'Bloco sintético '+n,order:n-1,type:row.type,count:0,items:[],pointsMilli:row.pointsMilli};
       sections.push(block);
     }
     const item={questionId:'optical-position-'+row.number,originalOrder:row.number,number:row.number,type:row.type};
     block.items.push(item);block.count++;byPosition.push(item);
   }
   need(sections.length<=32,'native_scoring_block_limit');
   for(const block of sections){
     const amount=BigInt(block.pointsMilli)*BigInt(block.count)*10n, precision=10n**BigInt(4-c.scoreDecimals);
     need(BigInt(block.pointsMilli)*10n%precision===0n&&amount%precision===0n&&amount<=99999999n,'native_scoring_precision');
     values[block.sectionId]=formatExact(amount,POINT_SCALE,4);
     delete block.pointsMilli;
   }
   const fields={assessmentTitle:c.title,assessmentSubject:c.subject,assessmentClass:c.className,
    assessmentDate:'',assessmentKind:'Prova objetiva sintética',identityMode:'none',columnCount:'auto',
    cardMode:'full-page',embeddedWidth:'',embeddedHeight:'',type:first[0].type,count:'',sectionLabel:''};
   const actualHeader={...DEFAULT_CARD_HEADER,title:c.title,institution:c.school,subject:c.subject,className:c.className,date:'',
     teacher:'',grade:'',schoolYear:'',logo:'',secondaryLogo:'',logoWidthMm:20,secondaryLogoWidthMm:20,logoAspect:1,secondaryLogoAspect:1,showStudentCode:false,showInstructions:false,
     visible:{...DEFAULT_CARD_HEADER.visible,studentName:c.showName},customFields:[]};
   // No student identity is minted: actual native Card is explicitly non-nominal.
   const template=createTemplate(sections,{templateId:'synthetic-native-handoff',revision:1,title:c.title,schoolName:c.school,
     identityMode:fields.identityMode,showName:c.showName,columnCount:c.columnCount,metadata:{...actualHeader,kind:fields.assessmentKind,visibleFields:actualHeader.visible}});
   const headerCheck=fingerprintSyntheticCardHeader({template,header:actualHeader,includeName:c.showName});
   need(headerCheck.fragmentSha256===header.fragmentSha256,'native_card_header_mismatch');
   const manifest=createCardManifest(template,actualHeader), canonical=importCardManifest(manifest).manifest;
   need(manifest.contentHash===canonical.contentHash&&canonical.questions.every((q,i)=>q.number===i+1&&q.questionId===byPosition[i].questionId&&
     q.type===first[i].type&&q.bubbles.map(b=>b.choice).join('')===(q.type==='A-D'?'ABCD':'ABCDE')),'real_manifest_row_binding');
   const editor={version:1,sections,header:actualHeader,layoutRevision:template.revision,nextQuestionNumber:first.length+1,
      nextSectionOrder:sections.length,fields,showInstructions:false};
   const snapshot=createEditorSnapshot(editor,canonical);
   const metadata={title:c.title,subject:c.subject,className:c.className,kind:fields.assessmentKind,date:''};
   const keyset=createKeySet({draftId,manifest:canonical,metadata,sharedScoring:{values,display:'both',scoreDecimals:c.scoreDecimals}});
   for(const [i,name] of letters.entries()){
     keyset.create({keyId:keyIds[name],name});
     keyset.replaceAnswers(keyIds[name],Object.fromEntries(planned[i].map((x,j)=>[byPosition[j].questionId,x.bubble])));
   }
   const checked=validateDefinition(definitionFromKeySet(keyset.view(),snapshot));
   keyset.dispose();
   need(checked.totalUnits===String(first.reduce((n,r)=>n+BigInt(r.pointsMilli)*10n,0n)),'native_scoring_changed');
   const binding=planned.map((rows,i)=>({letter:letters[i],slotOrder:rows.map((x,j)=>({printedOrdinal:j+1,slotId:x.slotId,
      sourceQuestionId:x.questionId,sourceQuestionRevision:x.questionRevision,physicalQuestionId:byPosition[j].questionId}))}));
   return freeze({scope,status:'draft',issuable:false,privateDefinition:checked.definition,
     publicProof:{scope,status:'draft',issuable:false,manifestHash:canonical.contentHash,letters:[...letters],binding}});
 }});
}
