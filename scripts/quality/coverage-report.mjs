import path from 'node:path';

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
