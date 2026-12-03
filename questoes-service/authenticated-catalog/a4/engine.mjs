import {createTemplate} from '../../../corretor/v2/omr/template.mjs';
import {createSyntheticCardHeaderReader,fingerprintSyntheticCardHeader} from '../../../plataforma/salta-questoes/core/card-header-artifact.mjs';
import {A4_LAYOUT_PROFILE,fingerprintVariantForSyntheticMeasurements,planSyntheticA4} from '../../../plataforma/salta-questoes/core/a4-layout.mjs';

// Private synthetic binding only; cannot be routed from the app by pathname passthrough.
const PROFILE='salta-a4-technical-demo-v1';
const source=()=>({id:PROFILE,scope:'card-header-synthetic-v1',includeName:true,header:{visible:{studentName:true}},
 template:createTemplate([{type:'A-D',count:1,label:'Prova técnica'}],{identityMode:'manual',showName:true,
 title:'Avaliação técnica SALTA',schoolName:'Escola de demonstração'})});
function artwork(){
 const approved=source(),fingerprint=fingerprintSyntheticCardHeader(approved);
 // This is synthetic fixture provisioning, not approval of an institutional or physical header.
 const reader=createSyntheticCardHeaderReader({loadApproved:id=>id===PROFILE?{...approved,...fingerprint}:null});
 return reader.read(PROFILE);
}
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(req,env){try{
 if(env.SALTA_A4_PRIVATE_PROFILE!==PROFILE||new URL(req.url).origin!=='https://salta-a4-private.invalid')return json({error:'a4_engine_unavailable'},503);
 const path=new URL(req.url).pathname;
 if(req.method==='GET'&&path==='/header'){
    const proof=artwork();return json({profile:A4_LAYOUT_PROFILE,header:{fragment:proof.fragment,sha256:proof.fragmentSha256}});
 }
 if(req.method!=='POST'||path!=='/layout')return json({error:'not_found'},404);
 const length=await req.text();if(length.length>88000)return json({error:'a4_capacity'},409);
 const x=JSON.parse(length),header=artwork(),variant=x.variant;
 if(x.headerSha!==header.fragmentSha256||!Array.isArray(x.measurements))return json({error:'a4_source_changed'},409);
 const plan=planSyntheticA4({variant,header,packing:'preserve',measurement:{schema:A4_LAYOUT_PROFILE.schema,columnWidthUm:A4_LAYOUT_PROFILE.columnWidthUm,
  variantSha256:fingerprintVariantForSyntheticMeasurements(variant),headerFragmentSha256:header.fragmentSha256,
  rows:x.measurements.map(({slotId,heightUm})=>({slotId,heightUm,stimuli:[]}))}});
 if(!plan.ok)return json({error:'a4_whole_item_no_fit'},409);
 return json({kind:'technical-only',physicalOutputProved:false,profile:plan.profile,pages:plan.pages,
  items:plan.items.map(x=>({slotId:x.slotId,number:x.number,page:x.page,column:x.column,boxUm:x.boxUm})),logicalSlotOrder:plan.logicalSlotOrder});
}catch{return json({error:'a4_engine_unavailable'},503);}}};
