// Q2-M: native synthetic grayscale PNG and immutable SQLite witness, no transport.
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {availableRights,shape,validId} from '../plataforma/salta-questoes/core/contract.mjs';

const digest=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hashJSON=x=>digest(JSON.stringify(canonical(x)));
const PNG=Buffer.from([137,80,78,71,13,10,26,10]);
const table=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;
 return n>>>0;
});
const crc=data=>data.reduce((n,v)=>table[(n^v)&255]^(n>>>8),0xffffffff)^0xffffffff;

function png(bytes,need){
 need(bytes instanceof Uint8Array&&bytes.length>=57&&bytes.length<=2097152,'media_png');
 const b=Buffer.from(bytes);
 need(b.subarray(0,8).equals(PNG),'media_png');
 let off=8,width,height,ended=false;
 const idat=[];
 while(off<b.length){
   need(b.length-off>=12,'media_png');
   const n=b.readUInt32BE(off),end=off+n+12;
   need(end<=b.length&&!ended,'media_png');
   const code=b.subarray(off+4,off+8).toString('ascii'),p=b.subarray(off+8,end-4);
   need((crc(b.subarray(off+4,end-4))>>>0)===b.readUInt32BE(end-4),'media_png');
   if(code==='IHDR'){
     need(off===8&&n===13,'media_png');
     width=p.readUInt32BE(0);height=p.readUInt32BE(4);
     need(width>0&&height>0&&width<=2048&&height<=2048&&width*height<=1048576&&
       p.subarray(8).equals(Buffer.from([8,0,0,0,0])),'media_png');
   }else if(code==='IDAT'){
     need(!!width&&n>0&&idat.length<128,'media_png');idat.push(p);
   }else if(code==='IEND'){
     need(n===0&&idat.length>0&&end===b.length,'media_png');ended=true;
   }else need(false,'media_png');
   off=end;
 }
 need(ended,'media_png');
 const compressed=Buffer.concat(idat), expected=height*(width+1);
 let decoded;
 try{decoded=inflateSync(compressed,{maxOutputLength:expected,info:true});}catch{need(false,'media_png');}
 need(decoded.buffer.length===expected&&decoded.engine.bytesWritten===compressed.length,'media_png');
 for(let row=0;row<height;row++)need(decoded.buffer[row*(width+1)]<=4,'media_png');
 return {sha:digest(b),png:b,width,height};
}
const refSQL=`SELECT r.namespace,r.source_id,r.source_revision,r.asset_id,r.role,
 a.print_sha,a.rights_digest,a.adapted,b.width,b.height
 FROM q2m_publications w JOIN q2m_refs r USING(question_id,epoch)
 JOIN q2m_attestations a ON a.id=r.attestation_id
 JOIN q2m_blobs b ON b.sha=a.print_sha
 LEFT JOIN q2m_revocations v ON v.attestation_id=a.id
 WHERE w.question_id=? AND w.revision=? AND w.epoch=? AND v.attestation_id IS NULL LIMIT 257`;
const countSQL='SELECT ref_count FROM q2m_publications WHERE question_id=? AND revision=? AND epoch=?';
export const mediaReadSQL=Object.freeze([refSQL,countSQL]);
const refKey=({namespace,source_id,source_revision,asset_id})=>JSON.stringify([namespace,source_id,source_revision,asset_id]);
function imageIds(node,out=new Set()){
 if(node&&typeof node==='object'){
   if(node.kind==='image')out.add(node.assetId);
   else for(const v of Object.values(node))imageIds(v,out);
 }
 return out;
}
function binding(q,stimuli,visibleAssets){
 const keys=new Set(visibleAssets.map(a=>a.id));
 return [['question',q],...stimuli.map(s=>['stimulus',s])].flatMap(([namespace,r])=>r.assets.map(a=>({
   namespace,source_id:r.id,source_revision:r.revision,asset_id:a.id,
   role:(namespace==='stimulus'?imageIds(r.body).has(a.id):keys.has(a.id))?'visible':'reserved',
   print_sha:a.sha256,rights_digest:hashJSON(a.rights),adapted:Number(a.adapted)
 })));
}
export function createMediaWitness(db,need){
 const write=(s,...a)=>db.prepare(s).run(...a);
 const find=(s,...a)=>db.prepare(s).get(...a);
 function assertReady(ref){
   // The current Q0 asset declaration has no immutable original/attestation ID.
   // Match historical candidates too: revoking one must never switch the
   // presumed original to another candidate with the same derivative.
   const hits=db.prepare(`SELECT a.id,v.attestation_id AS revoked
     FROM q2m_attestations a LEFT JOIN q2m_revocations v ON v.attestation_id=a.id
     WHERE a.print_sha=? AND a.rights_digest=? AND a.adapted=? LIMIT 2`)
     .all(ref.print_sha,ref.rights_digest,ref.adapted);
   need(hits.length<=1,'media_provenance_ambiguous',409);
   need(hits.length===1&&hits[0].revoked===null,'assets_not_verified',409);
   return hits[0].id;
 }
 return Object.freeze({
   prepare(input){
     shape(input,['requestId','asset','sourceBytes','printBytes','evidenceDigest'],[],'media');
     const {asset,evidenceDigest}=input;
     shape(asset,['id','sha256','rights','print','adapted'],[],'media.asset');
     shape(asset.rights,['status','license','evidence','attribution','reproduction','adaptation'],[],'media.rights');
     need(validId(asset.id)&&hex(asset.sha256)&&hex(evidenceDigest)&&asset.print==='grayscale'&&typeof asset.adapted==='boolean'&&
       typeof asset.rights.adaptation==='boolean'&&asset.rights.reproduction===true&&availableRights(asset)&&
       ['license','evidence','attribution'].every(k=>typeof asset.rights[k]==='string'&&asset.rights[k].trim().length>0&&asset.rights[k].length<=1500),'media_rights');
     const source=png(input.sourceBytes,need),print=png(input.printBytes,need);
     need(print.sha===asset.sha256&&(asset.adapted||source.sha===print.sha),'media_hash');
     const rightsDigest=hashJSON(asset.rights), adapted=Number(asset.adapted);
     const id=hashJSON([source.sha,print.sha,rightsDigest,evidenceDigest,adapted]);
     return {id,source,print,rightsDigest,evidenceDigest,adapted};
   },
   save(a){
     need(!find('SELECT 1 FROM q2m_revocations WHERE attestation_id=?',a.id),'media_revoked',409);
     for(const b of [a.source,a.print])if(!find('SELECT 1 FROM q2m_blobs WHERE sha=?',b.sha))
       write('INSERT INTO q2m_blobs VALUES(?,?,?,?)',b.sha,b.png,b.width,b.height);
     if(!find('SELECT 1 FROM q2m_attestations WHERE id=?',a.id))
       write('INSERT INTO q2m_attestations VALUES(?,?,?,?,?,?)',a.id,a.source.sha,a.print.sha,a.rightsDigest,a.evidenceDigest,a.adapted);
   },
   bind(q,stimuli,visibleAssets,epoch){
     const refs=binding(q,stimuli,visibleAssets);
     need(refs.length<=256,'media_capacity',409);
     if(!refs.length)return;
     const found=refs.map(assertReady);
     for(const id of new Set(found)){
       const linked=find(`SELECT count(*) AS n FROM (SELECT DISTINCT p.question_id FROM q2m_refs r
         JOIN q1_publications p ON p.question_id=r.question_id AND p.epoch=r.epoch AND p.state='active'
         WHERE r.attestation_id=? AND p.question_id<>? LIMIT 256)`,id,q.id);
       need(linked.n<256,'media_capacity',409);
     }
     write('INSERT INTO q2m_publications VALUES(?,?,?,?)',q.id,q.revision,epoch,refs.length);
     refs.forEach((r,i)=>write('INSERT INTO q2m_refs VALUES(?,?,?,?,?,?,?,?)',
       q.id,epoch,r.namespace,r.source_id,r.source_revision,r.asset_id,found[i],r.role));
   },
   read(p,q,stimuli,defaultAssets,allowedAssets){
     const expected=binding(q,stimuli,defaultAssets);
     if(!expected.length)return [];
     if(expected.length>256)return null;
     const witness=find(countSQL,p.id,p.revision,p.epoch);
     if(witness?.ref_count!==expected.length)return null;
     const rows=db.prepare(refSQL).all(p.id,p.revision,p.epoch);
     if(rows.length!==expected.length)return null;
     const map=new Map(rows.map(r=>[refKey(r),r]));
     const out=[], allowed=new Set(allowedAssets.map(a=>a.id));
     for(const r of expected){
       const row=map.get(refKey(r));
       if(!row||['role','print_sha','rights_digest','adapted'].some(k=>row[k]!==r[k]))return null;
       if(r.namespace==='stimulus'?r.role==='visible':allowed.has(r.asset_id))out.push({
         sourceKind:r.namespace,sourceId:r.source_id,sourceRevision:r.source_revision,
         assetId:r.asset_id,sha256:row.print_sha,role:r.role,print:{format:'png',color:'grayscale',width:row.width,height:row.height}
       });
     }
     return out;
   },
   revoke(id){
     need(hex(id)&&find('SELECT 1 FROM q2m_attestations WHERE id=?',id),'media_attestation_absent',404);
     need(!find('SELECT 1 FROM q2m_revocations WHERE attestation_id=?',id),'media_revoked',409);
     const heads=db.prepare(`SELECT DISTINCT p.question_id,p.revision,p.epoch FROM q2m_refs r
       JOIN q1_publications p ON p.question_id=r.question_id AND p.epoch=r.epoch AND p.state='active'
       WHERE r.attestation_id=? LIMIT 257`).all(id);
     need(heads.length<=256,'media_capacity',409);
     write('INSERT INTO q2m_revocations VALUES(?)',id);
     return heads.length;
   }
 });
}
