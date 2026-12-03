// Internal additive local mixed-layout adapter. Caller must first prove the draft owner/scope.
import {createHash} from 'node:crypto';
import {validateQuestion} from '../plataforma/salta-questoes/core/contract.mjs';
import {RepositoryError} from './repository.mjs';

const need=(ok,code='mixed_layout_integrity',status=503)=>{if(!ok)throw new RepositoryError(code,status);};
const sha=data=>createHash('sha256').update(data).digest('hex');

export function createMixedLayout(db,{enabled=false}={}){
 const exists=()=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='q3m_managed'").get();
 if(enabled)need(exists(),'mixed_migration_required');
 const cutover=draftId=>exists()?db.prepare('SELECT first_revision AS revision FROM q3m_managed WHERE draft_id=?').get(draftId)?.revision:null;
 const mapRow=row=>({
   slotId:row.slot_id,sourceKind:row.source_kind, id:row.source_kind==='authored'?row.authored_id:row.question_id,
   revision:row.source_kind==='authored'?row.authored_revision:row.question_revision,
   pointsMilli:row.points_milli,
   ...(row.source_kind==='official'?{publicationEpoch:row.publication_epoch}:{})
 });
 return Object.freeze({
   guard(draftId){
     if(!enabled)need(!cutover(draftId),'mixed_mode_required',409);
   },
   load(draftId,revision,legacy){
     const start=cutover(draftId);
     if(!start||revision<start)return legacy;
     need(enabled,'mixed_mode_required',409);
     const layout=db.prepare('SELECT row_count AS n FROM q3m_layouts WHERE draft_id=? AND version=?').get(draftId,revision);
     const rows=db.prepare(`SELECT m.*,o.question_id,o.question_revision,o.publication_epoch,o.points_milli AS native_points
       FROM q3m_slots m LEFT JOIN q3_slots o ON o.draft_id=m.draft_id AND o.version=m.version AND o.slot_id=m.official_slot_id
       WHERE m.draft_id=? AND m.version=? ORDER BY m.position`).all(draftId,revision);
     need(layout&&layout.n===rows.length&&rows.every((r,i)=>r.position===i+1));
     const official=rows.filter(r=>r.source_kind==='official');
     need(official.length===legacy.length&&official.every((o,i)=>o.slot_id===legacy[i].slotId&&o.points_milli===o.native_points&&o.question_id));
     return rows.map(mapRow);
   },
   persist(draftId,revision,slots){
     const hasPrivate=slots.some(x=>x.sourceKind==='authored');
     if(!enabled){need(!hasPrivate&&!cutover(draftId),'mixed_mode_required',409);return;}
     const start=cutover(draftId);
     if(!start&&!hasPrivate)return;
     if(!start)db.prepare('INSERT INTO q3m_managed VALUES(?,?)').run(draftId,revision);
     db.prepare('INSERT INTO q3m_layouts VALUES(?,?,?)').run(draftId,revision,slots.length);
     const put=db.prepare('INSERT INTO q3m_slots VALUES(?,?,?,?,?,?,?,?,?)');
     slots.forEach((x,i)=>{
       const local=x.sourceKind==='authored';
       put.run(draftId,revision,i+1,x.slotId,local?'authored':'official',
         local?null:x.slotId,local?x.id:null,local?x.revision:null,x.pointsMilli);
     });
   },
   authorizedLocalRef(draftId,id,revision){
     need(enabled,'mixed_mode_required',409);
     const stored=db.prepare(`SELECT h.body,h.body_sha FROM q3c_authored_revisions h JOIN q3c_author_receipts r
        ON r.draft_id=h.draft_id AND r.item_id=h.item_id AND r.revision=h.revision
       WHERE h.draft_id=? AND h.item_id=? AND h.revision=?`).get(draftId,id,revision);
     need(stored,'mixed_author_ref_absent',404);
     need(sha(stored.body)===stored.body_sha,'mixed_authored_integrity');
     let q;
     try{q=validateQuestion(JSON.parse(stored.body));}catch{throw new RepositoryError('mixed_authored_integrity',503);}
     need(q.id===id&&q.revision===revision&&q.assessmentId===draftId&&q.scope==='assessment'&&q.state==='draft',
       'mixed_authored_integrity');
     return q;
   }
 });
}
