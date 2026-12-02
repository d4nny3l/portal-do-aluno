import {importCardManifest} from '../corretor/v2/omr/manifest.mjs';
import {renderTemplateSvg} from '../corretor/v2/omr/render.mjs';
import {validateScoreDisplay} from '../corretor/v2/assessments/score-format.mjs';
import {validateEditorSnapshot,SNAPSHOT_DEFINITION_SCHEMA} from '../corretor/v2/assessments/editor-snapshot.mjs';

const fail = message => { throw new TypeError(message); };
export const opaqueId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(value);
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function exact(value, fields) {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join('|') !== [...fields].sort().join('|')) fail('Campos fora do contrato.');
}
function text(value, max) {
 if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f]/u.test(value)) fail('Texto inválido.');
 return value;
}
export const MULTI_KEY_SCHEMA='salta-assessment-definition-v4';
export const MULTI_KEY_CAPABILITY='salta-multi-key-library-v1';
export const MAX_MULTI_KEY_BYTES=900_000; // below the existing 1 MB HTTP budget, including scope/receipt fields
function positiveRevision(value){if(!Number.isSafeInteger(value)||value<1)fail('Revisão acadêmica inválida.');}
function validateMultiKey(input){
 exact(input,['schemaVersion','title','subject','kind','date','manifest','editorSnapshot','sharedScoring','keys']);
 if(new TextEncoder().encode(JSON.stringify(input)).length>MAX_MULTI_KEY_BYTES)fail('O conjunto excede o orçamento de armazenamento.');
 exact(input.sharedScoring,['blocks','display','revision']);positiveRevision(input.sharedScoring.revision);
 exact(input.sharedScoring.display,['score','scoreDecimals']);if(![0,1,2].includes(input.sharedScoring.display.scoreDecimals))fail('Precisão inválida.');
 if(!Array.isArray(input.keys)||!input.keys.length)fail('Cadastre ao menos um gabarito completo.');
 const ids=new Set(),totals=[];
 const shape=blocks=>JSON.stringify(blocks.map(b=>[b.blockId,b.label,b.questionIds]));
 // Validate shared physical/editor state once. Per-key validation stays linear
 // in answers/points; do not clone/reparse the same large manifest for each key.
 validateSingleDefinition({schemaVersion:SNAPSHOT_DEFINITION_SCHEMA,title:input.title,subject:input.subject,kind:input.kind,date:input.date,manifest:input.manifest,editorSnapshot:input.editorSnapshot,blocks:input.sharedScoring.blocks,answers:input.keys[0]?.answers,display:input.sharedScoring.display},null,true);
 const {template}=importCardManifest(input.manifest);
 for(const key of input.keys){
  exact(key,['keyId','name','keyRevision','answers','scoringMode','customScoring']);
  if(!uuid(key.keyId)||key.keyId!==key.keyId.toLowerCase()||ids.has(key.keyId))fail('ID de gabarito inválido ou repetido.');
  ids.add(key.keyId);text(key.name,160);if(key.name!==key.name.trim())fail('Nome não canônico.');if(/[\u0000-\u001f\u007f]/u.test(key.name))fail('Nome inválido.');positiveRevision(key.keyRevision);
  if(JSON.stringify(key.answers?.map(a=>a.questionId))!==JSON.stringify(input.manifest.questions.map(q=>q.questionId)))fail('Ordem do gabarito incompatível.');
  if(!['shared','custom'].includes(key.scoringMode))fail('Modo de pontuação inválido.');
  if(key.scoringMode==='shared'&&key.customScoring!==null)fail('Pontuação compartilhada não recebe valores próprios.');
  const scoring=key.scoringMode==='shared'?input.sharedScoring:key.customScoring;
  if(key.scoringMode==='custom'){exact(scoring,['blocks','display','revision']);positiveRevision(scoring.revision);if(scoring.revision!==key.keyRevision)fail('Revisão efetiva da pontuação divergente.');exact(scoring.display,['score','scoreDecimals']);if(![0,1,2].includes(scoring.display.scoreDecimals))fail('Precisão inválida.');}
  // Reuse the full v3 geometry, identity/PII, snapshot, point and answer validators.
  // Projections are transient validation inputs; only the single v4 bundle is stored.
  const checked=validateSingleDefinition({schemaVersion:SNAPSHOT_DEFINITION_SCHEMA,title:input.title,subject:input.subject,kind:input.kind,date:input.date,manifest:input.manifest,editorSnapshot:input.editorSnapshot,blocks:scoring.blocks,answers:key.answers,display:scoring.display},template,true);
  if(shape(scoring.blocks)!==shape(input.sharedScoring.blocks))fail('Estrutura de blocos divergente entre gabaritos.');
  totals.push(checked.totalUnits);
 }
 return {definition:structuredClone(input),totalUnits:totals.every(n=>n===totals[0])?totals[0]:null,scoreScale:10000};
}
export function validateDefinition(input) {
 if(input?.schemaVersion===MULTI_KEY_SCHEMA)return validateMultiKey(input);
 return validateSingleDefinition(input);
}
function validateSingleDefinition(input,physical=null,validationOnly=false){
 const withEditor=input?.schemaVersion===SNAPSHOT_DEFINITION_SCHEMA;
 exact(input, ['schemaVersion','title','subject','kind','date','manifest','blocks','answers','display',...(withEditor?['editorSnapshot']:[])]);
 if (!withEditor && input.schemaVersion !== 'salta-assessment-definition-v2') fail('Versão de definição inválida.');
 if(withEditor&&new TextEncoder().encode(JSON.stringify(input)).length>1_000_000)fail('A avaliação excede o limite.');
 text(input.title,160); text(input.subject,120); text(input.kind,80);
 if (input.date !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(input.date+'T12:00:00Z')) || new Date(input.date+'T12:00:00Z').toISOString().slice(0,10) !== input.date)) fail('Data inválida.');
 const template=physical??importCardManifest(input.manifest).template;
 if(!physical){
 if (!['full-page','embedded'].includes(template.mode) ||
     (template.mode==='embedded' && input.manifest.schemaVersion!=='salta-layout-manifest-v2') ||
     template.questions.some(q => !['A-D','A-E','C-E'].includes(q.type))) fail('Modelo objetivo não suportado.');
 if (input.manifest.identityCode?.student && Object.values(input.manifest.identityCode.student).some(Boolean)) fail('Não cadastrar dados nominais no modelo reutilizável.');
 for (const logo of input.manifest.panels?.header?.logos||[]) if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo.href)) fail('Use logotipo incorporado, sem referência externa.');
 }
 validateScoreDisplay(input.display);
 if (!Array.isArray(input.blocks) || !input.blocks.length || input.blocks.length > 32 || input.blocks.length > template.questions.length) fail('Blocos inválidos.');
 const questions = new Map(template.questions.map(q => [q.questionId,q])), seen = new Set(), blockIds = new Set();
 let totalUnits = 0;
 for (const block of input.blocks) {
  exact(block,['blockId','label','valueUnits','questionIds']);
  if (typeof block.blockId!=='string' || !block.blockId || block.blockId.length>80 || blockIds.has(block.blockId)) fail('ID de bloco inválido ou repetido.');
  blockIds.add(block.blockId); text(block.label,64);
  // Same decimal precision and positive-value bounds as the Executor PR #63.
  // Decimal integer strings cross JSON without BigInt serialization/rounding.
  if (typeof block.valueUnits!=='string' || !/^[1-9][0-9]{0,7}$/.test(block.valueUnits)) fail('Valor de bloco inválido.');
  if (!Array.isArray(block.questionIds) || !block.questionIds.length) fail('Bloco sem questões.');
  for (const id of block.questionIds) { if (!questions.has(id) || questions.get(id).sectionId!==block.blockId || seen.has(id)) fail('Questão ausente, alheia ou repetida nos blocos.'); seen.add(id); }
  totalUnits += Number(block.valueUnits);
 }
 if (seen.size !== questions.size || !Number.isSafeInteger(totalUnits) || totalUnits>100_000_000) fail('Revise os blocos e o total de até 10.000 pontos.');
 if (!Array.isArray(input.answers) || input.answers.length !== questions.size) fail('Gabarito incompleto.');
 const keyed = new Set();
 for (const answer of input.answers) {
  exact(answer,['questionId','correct']); const q = questions.get(answer.questionId);
  if (!q || keyed.has(q.questionId) || !q.choices.includes(answer.correct)) fail('Gabarito incompatível com o manifesto.');
  keyed.add(q.questionId);
 }
 if(withEditor&&!physical)validateEditorSnapshot(input.editorSnapshot,{manifest:input.manifest,template,definition:input});
 return {...(validationOnly?{}:{definition:structuredClone(input)}), totalUnits:String(totalUnits), scoreScale:10000};
}
export function printArtifact(record) {
 const {template} = importCardManifest(record.definition.manifest);
 const svg=renderTemplateSvg(template,{manifest:record.definition.manifest});
 // Explicit projection: no definition, key, score, digest of answers or editor JSON.
 return {schemaVersion:'salta-assessment-print-binding-v1', assessmentId:record.id, revision:record.revision,
  manifestHash:record.manifestHash,
  // Nonvisual provenance survives saving the SVG itself. It is not an optical ID.
  svg:svg.replace('<svg ',`<svg data-assessment-id="${record.id}" data-assessment-revision="${record.revision}" `)};
}
