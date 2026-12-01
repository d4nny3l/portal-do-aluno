// Catalog metadata only. No detail fetch, storage or answer rendering.
export const CATALOG_PROJECTION_VERSION='salta-catalog-projection-v1';
export const assessmentLabel=row=>[
 row?.title,row?.subject??row?.definition?.subject,
 row?.className??row?.definition?.manifest?.header?.className
].map(value=>typeof value==='string'?value.trim():'').filter(Boolean).join(' - ');
// Capability v1 explicitly transmits empty fields; older servers supply the
// authenticated title only (never infer the human-readable class from its ID).
export function projectCatalogRows(rows,{version,scope}={}){
 if(!Array.isArray(rows)||!scope)throw new TypeError('Catálogo privado inválido.');
 return rows.map(row=>{
  if(!row||!['institutionId','classId','periodId'].every(k=>row[k]===scope[k])||
    !Number.isSafeInteger(row.revision)||row.revision<1||typeof row.title!=='string'||
    (version===CATALOG_PROJECTION_VERSION&&['subject','className'].some(k=>typeof row[k]!=='string')))
   throw new TypeError('Projeção incompatível com o catálogo autorizado.');
  return {id:row.id,institutionId:row.institutionId,classId:row.classId,periodId:row.periodId,revision:row.revision,state:row.state,
   title:row.title,subject:typeof row.subject==='string'?row.subject:'',className:typeof row.className==='string'?row.className:'',totalUnits:row.totalUnits,scoreScale:row.scoreScale};
 });
}
export function mergeCatalogRows(previous,page){
 const byId=new Map(previous.map(row=>[row.id,row]));
 for(const row of page)byId.set(row.id,row);
 return [...byId.values()];
}
