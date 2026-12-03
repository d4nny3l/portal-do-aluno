import assert from 'node:assert/strict';
import {syntheticNativeExample} from '../../../plataforma/tests/salta-questoes-q4-c1-native-card.test.mjs';
import {createCardManifest} from '../../../corretor/v2/omr/render.mjs';
import {importCardManifest} from '../../../corretor/v2/omr/manifest.mjs';
import {validateDefinition} from '../../../assessments-service/definition.mjs';
import {ASSESSMENT_LIFECYCLE_VERSION} from '../../../corretor/v2/assessments/lifecycle.mjs';

const purpose='synthetic-objective-first-issue-v1';
const encoder=new TextEncoder(),bytes=x=>encoder.encode(JSON.stringify(x));
const hx=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async x=>hx(await crypto.subtle.digest('SHA-256',bytes(x)));
export function objective(counts=[4,4,4,4]){
 const fixture=syntheticNativeExample({counts}),handoff=fixture.handoff.prepare(fixture.input);
 assert.equal(handoff.issuable,false);assert.equal(handoff.status,'draft');
 const source=handoff.privateDefinition, date='2026-01-16';
 const definition=structuredClone(source);
 const {template}=importCardManifest(source.manifest);
 definition.date=date;
 definition.manifest=createCardManifest(template,{...source.manifest.header,date});
 definition.editorSnapshot.header.date=date;definition.editorSnapshot.fields.assessmentDate=date;
 const issued=validateDefinition(definition).definition;
 assert.deepEqual(issued.manifest.questions,source.manifest.questions);
 assert.deepEqual(issued.manifest.columns,source.manifest.columns);
 assert.deepEqual(issued.keys,source.keys);
 return {source,issued};
}
export async function operation({sourceId,source,issued,scope,key,actor='synthetic-teacher-a',epoch=1,grantEpoch=1,expires=Date.now()+180000}){
 const id=crypto.randomUUID(),requestId=crypto.randomUUID(),definition=validateDefinition(issued).definition;
 const command={...scope,requestId,expectedRevision:0,status:'issued',definition,lifecycleVersion:ASSESSMENT_LIFECYCLE_VERSION};
 const sourceRevision=1,sourceManifest=source.manifest.contentHash,signKey=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const claim=[purpose,actor,epoch,grantEpoch,scope,id,sourceId,sourceRevision,sourceManifest,expires,requestId,await hash(definition)];
 return {id,sourceId,sourceRevision,sourceManifest,expires,permit:hx(await crypto.subtle.sign('HMAC',signKey,bytes(claim))),command};
}
