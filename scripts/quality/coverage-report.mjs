import path from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

// Restrict coverage to tracked executable source files; test files, fixtures,
// generated assets and vendored dependencies do not inflate the denominator.
export function sourceDomain(file) {
  if (!/\.[cm]?js$/.test(file) || /(?:^|\/)(?:tests?|__tests__|fixtures?|node_modules|vendor|dist|build)(?:\/|$)/.test(file) || /\.(?:test|integration)\.[cm]?js$/.test(file)) return null;
  for (const [prefix,domain] of [['scripts/quality/','orquestrador'],['plataforma/','portal-e-atelie'],['stats-worker/','diario-e-estatisticas'],['corretor/','corretor-e-pdf'],['laboratorio/','laboratorios-omr'],['assessments-service/','biblioteca-e-avaliacoes'],['assessments-lab/','biblioteca-e-avaliacoes'],['scripts/','ferramentas-de-regressao']]) {
    if (file.startsWith(prefix)) return domain;
  }
  return 'outros-js-rastreados';
}

// Multiple detailed LCOV records for one path can represent repeated
// instrumentation of the same file. Union only matching inventories; never
// add totals, and never guess branch identities from aggregate counters.
export function parseLcov(text, root, tracked) {
  const records = new Map(), details=new Map();
  let current = null;
  const fields = ['LF','LH','BRF','BRH'];
  const count = map => [...map.values()].filter(Boolean).length;
  const sameKeys = (a,b) => a.size===b.size&&[...a.keys()].every(k=>b.has(k));
  const union=(a,b)=>{for(const [k,v] of b)a.set(k,a.get(k)||v);};
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('SF:')) {
      if (current) throw Error('LCOV: registro sem encerramento');
      current = {file:path.relative(root,path.resolve(root,line.slice(3))).split(path.sep).join('/'),lines:new Map(),branches:new Map()};
    } else if (line === 'end_of_record') {
      if (!current) throw Error('LCOV: encerramento sem fonte');
      if (tracked.has(current.file) && sourceDomain(current.file)) {
        const {file,lines,branches}=current;
        // Some reporters omit the branch summary for a file with no branches.
        // A single missing field is not proof of an empty branch inventory.
        if(current.BRF===undefined&&current.BRH===undefined&&!branches.size){
          current.BRF=0;current.BRH=0;
        }
        if(fields.some(k=>!Number.isSafeInteger(current[k])||current[k]<0)||current.LH>current.LF||current.BRH>current.BRF)throw Error('LCOV: contagem inválida: '+file+' '+JSON.stringify(Object.fromEntries(fields.map(k=>[k,current[k]]))));
        const detailed=lines.size===current.LF&&branches.size===current.BRF&&count(lines)===current.LH&&count(branches)===current.BRH;
        if ((lines.size||branches.size)&&!detailed)throw Error('LCOV: inventário detalhado incompatível: '+file);
        if(records.has(file)){
          const previous=details.get(file);
          if(!detailed||!previous||!sameKeys(previous.lines,lines)||!sameKeys(previous.branches,branches))throw Error('LCOV: duplicado sem identidade verificável: '+file);
          union(previous.lines,lines);union(previous.branches,branches);
          records.set(file,{file,LF:lines.size,LH:count(previous.lines),BRF:branches.size,BRH:count(previous.branches)});
        }else{
          records.set(file,{file,...Object.fromEntries(fields.map(k=>[k,current[k]]))});
          if(detailed&&(lines.size||branches.size))details.set(file,{lines,branches});
        }
      }
      current = null;
    } else if (current) {
      const match = /^(LF|LH|BRF|BRH):(\d+)$/.exec(line);
      if (match) {
        if (Object.hasOwn(current,match[1])) throw Error('LCOV: campo duplicado');
        current[match[1]] = Number(match[2]);
      }else if(line.startsWith('DA:')||line.startsWith('BRDA:')){
        const row=line.slice(line.indexOf(':')+1).split(',');
        const branch=line.startsWith('BRDA:');
        const key=branch?row.slice(0,3).join(','):row[0];
        const taken=branch?row[3]:row[1];
        const map=branch?current.branches:current.lines;
        if(!/^\d+$/.test(row[0])||!(taken==='-'&&branch)&&!/^\d+$/.test(taken??'')||map.has(key))throw Error('LCOV: detalhe inválido ou duplicado: '+current.file);
        map.set(key,taken!=='-'&&Number(taken)>0);
      }
    }
  }
  if (current || !text.includes('end_of_record')) throw Error('LCOV: relatório ausente ou incompleto');
  return records;
}

export function summarizeCoverage(records) {
  const domains = {};
  for (const [file,r] of records) {
    const domain = sourceDomain(file);
    const d = domains[domain] ??= {files:0,lines:{covered:0,total:0},branches:{covered:0,total:0}};
    d.files++; d.lines.covered+=r.LH; d.lines.total+=r.LF;
    d.branches.covered+=r.BRH; d.branches.total+=r.BRF;
  }
  for (const d of Object.values(domains)) for (const k of ['lines','branches']) {
    d[k].percent = d[k].total ? Number((100*d[k].covered/d[k].total).toFixed(2)) : null;
  }
  return domains;
}

export function coverageGaps(tracked, measured) {
  const gaps = {};
  for (const file of [...tracked].sort()) {
    const domain=sourceDomain(file);
    if (!domain) continue;
    const d=gaps[domain]??={tracked:0,measured:0,unmeasured:[]};
    d.tracked++;
    if (measured.has(file)) d.measured++; else d.unmeasured.push(file);
  }
  return gaps;
}

// Diagnostic only: LCOV branch ordinals depend on the instrumented variant.
// Preserve each observation and never represent their weighted count as a
// unique source-level branch percentage. Lines can be unioned by exact path
// and line number because every input belongs to the same candidate tree.
export function diagnoseCoverage(rawByGroup,root,tracked){
  const files=new Map(),errors=[];
  const percent=(covered,total)=>total?Number((100*covered/total).toFixed(2)):null;
  for(const [group,raw] of Object.entries(rawByGroup)){
    const chunks=raw.split('end_of_record');
    if(chunks.pop().trim())errors.push({group,error:'LCOV diagnóstico: final incompleto'});
    for(const chunk of chunks){
      try{
        const sources=[...chunk.matchAll(/^SF:(.+)$/gm)];
        if(sources.length!==1)throw Error('LCOV diagnóstico: fonte ausente ou duplicada');
        const file=path.relative(root,path.resolve(root,sources[0][1].trim())).split(path.sep).join('/');
        if(!tracked.has(file)||!sourceDomain(file))continue;
        const record=parseLcov(chunk+'end_of_record\n',root,tracked).get(file);
        if(!record)throw Error('LCOV diagnóstico: fonte sem registro');
        const lineRows=[...chunk.matchAll(/^DA:(\d+),(\d+)(?:,[^\r\n]+)?$/gm)];
        const lines=new Map(lineRows.map(([,n,c])=>[Number(n),Number(c)>0]));
        if(lineRows.length!==record.LF||lines.size!==record.LF||[...lines.values()].filter(Boolean).length!==record.LH)throw Error('LCOV diagnóstico: linhas inconsistentes '+file);
        const item=files.get(file)??{lines:new Map(),observations:[],groups:new Set()};
        for(const [line,covered] of lines)item.lines.set(line,Boolean(item.lines.get(line)||covered));
        item.observations.push({group,covered:record.BRH,total:record.BRF});
        item.groups.add(group);files.set(file,item);
      }catch(error){errors.push({group,error:error.message});}
    }
  }
  const domains={},perFile={};
  for(const file of [...tracked].sort()){
    const domain=sourceDomain(file);if(!domain)continue;
    const d=domains[domain]??={tracked:0,measured:0,unmeasured:[],lines:{covered:0,total:0},branchObservations:{covered:0,total:0},branchUnique:{covered:0,total:0},ambiguousBranchFiles:[]};
    d.tracked++;
    const item=files.get(file);
    if(!item){d.unmeasured.push(file);continue;}
    d.measured++;
    const lines={covered:[...item.lines.values()].filter(Boolean).length,total:item.lines.size};
    d.lines.covered+=lines.covered;d.lines.total+=lines.total;
    const observations=item.observations.reduce((acc,o)=>({covered:acc.covered+o.covered,total:acc.total+o.total}),{covered:0,total:0});
    d.branchObservations.covered+=observations.covered;d.branchObservations.total+=observations.total;
    if(item.observations.length===1){d.branchUnique.covered+=observations.covered;d.branchUnique.total+=observations.total;}
    else d.ambiguousBranchFiles.push(file);
    perFile[file]={lines:{...lines,percent:percent(lines.covered,lines.total)},branchObservations:item.observations,groups:[...item.groups]};
  }
  for(const d of Object.values(domains)){
    for(const key of ['lines','branchObservations'])d[key].percent=percent(d[key].covered,d[key].total);
    d.branchUnique=d.ambiguousBranchFiles.length?null:{...d.branchUnique,percent:percent(d.branchUnique.covered,d.branchUnique.total)};
  }
  return {status:errors.length?'PARTIAL_INVALID_RECORDS':'DIAGNOSTIC_ONLY',domains,perFile,errors,limitations:['Inclui medições de grupos reprovados: não equivale a homologação.','Linhas são união de DA por arquivo e número na mesma árvore, apenas para fontes instrumentadas.','Observações BRF/BRH ponderadas não são cobertura de ramos únicos; ramo único fica nulo quando há registros repetidos.']};
}

// Bind each measured source to its actual tracked blob. LCOV ordinals alone
// do not establish branch identity across V8 observations.
export function sourceManifest(root, tracked, indexEntries){
  const result=new Map();
  for(const row of indexEntries.split('\0').filter(Boolean)){
    const m=/^100(?:644|755) ([a-f0-9]{40}) 0\t(.+)$/.exec(row);
    if(!m||!tracked.has(m[2])||!sourceDomain(m[2]))continue;
    const bytes=readFileSync(path.join(root,m[2]));
    const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(blob!==m[1])throw Error('Fonte diverge do índice Git: '+m[2]);
    result.set(m[2],{blob,sha256:createHash('sha256').update(bytes).digest('hex'),physicalLines:bytes.toString('utf8').split(/\r?\n/).length});
  }
  for(const file of tracked)if(sourceDomain(file)&&!result.has(file))throw Error('Fonte sem identidade de blob: '+file);
  return result;
}

// Every record is independently validated. Lines are identified by source
// blob and line number. Branch observations remain separate, not deduplicated
// by the local BRDA ordinal. The strict parser/gate is deliberately unchanged.
export function coverageEvidence(rawByGroup,root,tracked,manifest){
  const base=diagnoseCoverage(rawByGroup,root,tracked);
  const invalid=new Set(),details=new Map(),errors=[...base.errors];
  for(const [group,raw] of Object.entries(rawByGroup)){
    const records=raw.split('end_of_record');records.pop();
    for(const [ordinal,chunk] of records.entries()){
      const sf=/^SF:(.+)$/m.exec(chunk);if(!sf)continue;
      const file=path.relative(root,path.resolve(root,sf[1].trim())).split(path.sep).join('/');
      if(!tracked.has(file)||!sourceDomain(file))continue;
      try{
        const identity=manifest.get(file);if(!identity)throw Error('Fonte não identificada');
        const rec=parseLcov(chunk+'end_of_record\n',root,tracked).get(file);
        const da=[...chunk.matchAll(/^DA:(\d+),(\d+)(?:,[^\r\n]+)?$/gm)];
        const br=[...chunk.matchAll(/^BRDA:(\d+),([^,\r\n]+),([^,\r\n]+),(\d+|-)$/gm)];
        if(!rec||da.length!==rec.LF||br.length!==rec.BRF||new Set(da.map(r=>r[1])).size!==da.length||da.some(r=>Number(r[1])<1||Number(r[1])>identity.physicalLines)||br.some(r=>Number(r[1])<1||Number(r[1])>identity.physicalLines))throw Error('Inventário fora da fonte identificada');
        const item=details.get(file)??{lines:new Map(),branches:[]};
        for(const [,line,hits] of da){const n=Number(line);item.lines.set(n,Boolean(item.lines.get(n)||Number(hits)>0));}
        item.branches.push({group,ordinal,covered:rec.BRH,total:rec.BRF,inventorySha256:createHash('sha256').update(JSON.stringify(br.map(r=>r.slice(1,4)))).digest('hex')});
        details.set(file,item);
      }catch(e){invalid.add(file);errors.push({file,group,ordinal,error:e.message});}
    }
  }
  const perFile={},domains={};
  const pct=(covered,total)=>total?Number((100*covered/total).toFixed(2)):null;
  for(const [file,identity] of manifest){
    const domain=sourceDomain(file);
    const d=domains[domain]??={tracked:0,exercised:0,measuredUnexercised:0,unmeasured:0,invalid:0,lines:{covered:0,total:0},branchObservations:{covered:0,total:0},branchUnique:{covered:0,total:0},ambiguous:[]};
    d.tracked++;
    const item=details.get(file);
    if(invalid.has(file)){d.invalid++;perFile[file]={...identity,status:'INVALID_RECORD'};continue;}
    if(!item){d.unmeasured++;perFile[file]={...identity,status:'NOT_INSTRUMENTED'};continue;}
    const lines={covered:[...item.lines.values()].filter(Boolean).length,total:item.lines.size};
    const state=lines.covered?'EXERCISED':'MEASURED_UNEXERCISED';
    d[lines.covered?'exercised':'measuredUnexercised']++;
    d.lines.covered+=lines.covered;d.lines.total+=lines.total;
    for(const b of item.branches){d.branchObservations.covered+=b.covered;d.branchObservations.total+=b.total;}
    if(item.branches.length===1){d.branchUnique.covered+=item.branches[0].covered;d.branchUnique.total+=item.branches[0].total;}
    else d.ambiguous.push(file);
    perFile[file]={...identity,status:state,lines:{...lines,percent:pct(lines.covered,lines.total)},branchObservations:item.branches,branchIdentity:item.branches.length===1?'SINGLE_OBSERVATION':'AMBIGUOUS'};
  }
  for(const d of Object.values(domains)){
    for(const key of ['lines','branchObservations'])d[key].percent=pct(d[key].covered,d[key].total);
    d.branchUnique=d.ambiguous.length||d.invalid?null:{...d.branchUnique,percent:pct(d.branchUnique.covered,d.branchUnique.total)};
  }
  return {status:errors.length?'INVALID_RECORDS':Object.values(domains).some(d=>d.ambiguous.length)?'LINES_VALID_BRANCH_IDENTITY_PENDING':'OBSERVATIONS_VALID',domains,perFile,errors,limitations:['Apenas fontes JS rastreadas e linhas observadas; sem inventar denominadores de arquivos não instrumentados.','Ramos repetidos têm identidade não comprovada; percentuais observacionais não certificam cobertura única.','Inclui grupos reprovados, não é aprovação funcional.']};
}
