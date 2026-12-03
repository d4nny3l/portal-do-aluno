// Bundled only by the explicitly opted-in HTTPS loopback ESBuild plugin.
import {registerAuthenticatedSyntheticProof,captureAuthenticatedSyntheticProof} from '../../../plataforma/salta-questoes/core/a4-pdf-plan.mjs';
import {renderSyntheticA4PdfProof} from '../../../plataforma/salta-questoes/a4-pdf-proof.mjs';

let current=null;
export function observeFixtureA4(context){
 current=null;
 if(!context)return;
 registerAuthenticatedSyntheticProof(context);
 current=context;
}
Object.defineProperty(window,'saltaFixtureReadTechnicalPdf',{async value(){
 const context=current;
 if(!context)throw Error('No committed B measurement.');
 const capture=await captureAuthenticatedSyntheticProof(context);
 if(current!==context||!context.eligible())throw Error('Measurement expired.');
 const bytes=await renderSyntheticA4PdfProof(capture);
 if(current!==context||!context.eligible()||!await context.authorize()||current!==context||!context.eligible())
  throw Error('Measurement expired.');
 const {source}=context;
 const manifest={recipeId:source.recipeId,draftVersion:source.draftVersion,letter:capture.letter,
  header:capture.header.fragmentSha256,order:capture.logicalSlotOrder,
  measurement:capture.pages.map(p=>({number:p.number,header:p.header,footer:p.footer,items:p.items.map(x=>({
   slotId:x.slotId,column:x.column,number:x.number,box:x.box,round:x.round,lines:x.lines,
   markers:x.runs.filter(r=>/^(?:[0-9]{2}\.|[a-z]\))$/u.test(r.text))
  }))}))};
 return {bytes:[...bytes],manifest};
}});
