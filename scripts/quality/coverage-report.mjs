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

export function parseLcov(text, root, tracked) {
  const records = new Map();
  let current = null;
  const fields = ['LF','LH','BRF','BRH'];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('SF:')) {
      if (current) throw Error('LCOV: registro sem encerramento');
      current = {file:path.relative(root,path.resolve(root,line.slice(3))).split(path.sep).join('/')};
    } else if (line === 'end_of_record') {
      if (!current) throw Error('LCOV: encerramento sem fonte');
      if (tracked.has(current.file) && sourceDomain(current.file)) {
        if (records.has(current.file) || fields.some(k=>!Number.isSafeInteger(current[k])||current[k]<0) || current.LH>current.LF || current.BRH>current.BRF) throw Error('LCOV: contagem inválida ou duplicada: '+current.file);
        records.set(current.file,current);
      }
      current = null;
    } else if (current) {
      const match = /^(LF|LH|BRF|BRH):(\d+)$/.exec(line);
      if (match) {
        if (Object.hasOwn(current,match[1])) throw Error('LCOV: campo duplicado');
        current[match[1]] = Number(match[2]);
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
