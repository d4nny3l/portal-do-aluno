import {prepareQuestArchives} from './quest-archives.mjs';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync, copyFileSync} from 'node:fs';
import {parseLcov, summarizeCoverage, coverageGaps, diagnoseCoverage, sourceManifest, coverageEvidence} from './coverage-report.mjs';
import {tmpdir} from 'node:os';
import {canonicalReport,readV8,functionCoverageMatrix} from './canonical-coverage.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const quest='banco-de-questoes';
const prefixes = [
  [quest, ['questoes-service/authenticated-catalog/']],
  ['orquestrador', ['scripts/quality/']],
  ['portal-e-atelie', ['plataforma/tests/']],
  ['diario-e-estatisticas', ['stats-worker/tests/']],
  ['corretor-e-pdf', ['corretor/v2/tests/', 'corretor/v2/scan-safe/tests/']],
  ['laboratorios-omr', ['laboratorio/salta-omr-capture-lab/tests/', 'laboratorio/salta-omr-scan-safe-02/']],
  ['biblioteca-e-avaliacoes', ['assessments-service/tests/', 'assessments-lab/tests/']],
  ['ferramentas-de-regressao', ['scripts/']]
];
const runtime = 'integracoes-d1';
const historical = 'guard-historico-de-avaliacoes';
const evidenceRefs = {
  scan: '7309f448a48d5e522232080b613b157d3caa1503',
  pilot: '7080d2de0b5a01bbe417b71732221a869e7a4d42'
};
const labels = ['tests','pass','fail','cancelled','skipped','todo'];
const isTestFile = file => /(?:\.test\.[cm]?js|\.integration\.mjs)$/.test(file);
const existingOmrTodo = 'folha muito pequena/distante — aprimorar com fotos reais rotuladas sem fabricar bolhas';

export function assertRegressionsRetained(deletedPaths) {
  const deleted = deletedPaths.filter(isTestFile);
  if (deleted.length) throw Error('Arquivos de regressão removidos: '+deleted.join(', '));
}

export function classify(paths) {
  const groups = new Map([...prefixes.map(([name])=>name),runtime,historical].map(name=>[name,[]]));
  const unknown = [];
  for (const file of [...new Set(paths)].sort()) {
    if (!isTestFile(file)) continue;
    const row = prefixes.find(([,start])=>start.some(prefix=>file.startsWith(prefix)));
    if (!row) { unknown.push(file); continue; }
    const group = file==='assessments-service/tests/build.test.mjs' ? historical
      : file==='scripts/quality/diario-source.test.mjs' ? 'diario-e-estatisticas'
      : file.endsWith('.integration.mjs') ? runtime : row[0];
    groups.get(group).push(file);
  }
  if (unknown.length) throw Error('Testes sem grupo revisado: '+unknown.join(', '));
  return groups;
}

export function report(result, group) {
  const counts = {};
  for (const label of labels) {
    const hits = [...(result.stdout??'').matchAll(new RegExp('^# '+label+' ([0-9]+)\\s*$','gm'))];
    if (hits.length!==1) return {ok:false,counts:null,allowed:false};
    counts[label]=Number(hits[0][1]);
  }
  const directives = [...result.stdout.matchAll(/^[ \t]*(?:not )?ok \d+ - (.*?) # (TODO|SKIP)(?:[ \t].*)?$/gmi)];
  const allowed = counts.skipped===0 && directives.length===counts.todo
    && (counts.todo===0 || (group==='laboratorios-omr' && counts.todo<=2
        && directives.every(([,title,type])=>type==='TODO' && title===existingOmrTodo)));
  return {counts,allowed,ok:!result.error&&!result.signal&&result.status===0
    &&counts.pass>0&&counts.fail===0&&counts.cancelled===0&&allowed
    &&counts.tests===counts.pass+counts.skipped+counts.todo};
}

function git(args) {
  return execFileSync('git',args,{cwd:root,encoding:'utf8'});
}

function main(args) {
  const [profile='integrada',...rest]=args;
  if (rest.length||!['integrada','base','inventario','historico'].includes(profile)) {
    throw Error('Uso: node scripts/quality/run.mjs [integrada|base|inventario|historico]');
  }
  const tracked=new Set(git(['ls-files','-z']).split('\0').filter(Boolean));
  const groups=classify([...tracked]);
  const omitted=new Set(profile==='historico'?[...groups.keys()].filter(name=>name!==historical)
    :[historical,...(profile==='base'?[runtime,quest]:[])]);
  for (const [name,files] of groups) {
    if (!files.length) throw Error('Grupo sem arquivos no índice Git: '+name);
    console.log(name+': '+files.length+' arquivo(s)'+(omitted.has(name)&&profile!=='inventario'?' [fora deste perfil]':''));
    if (profile==='inventario') for (const file of files) console.log('  '+file);
  }
  if (profile==='inventario') return;
  const base = process.env.SALTA_QUALITY_BASE;
  if (base) {
    if (!/^[a-f0-9]{40}$/.test(base)) throw Error('SALTA_QUALITY_BASE exige SHA Git completo.');
    git(['merge-base','--is-ancestor',base,'HEAD']);
    assertRegressionsRetained(git(['diff','--cached','--no-renames','--diff-filter=D','--name-only','-z',base])
      .split('\0').filter(Boolean));
    console.log('Arquivos de regressão preservados em relação à base '+base);
  }
  if (process.versions.node.split('.')[0]!=='24') throw Error('Use Node.js 24, como os workflows da SALTA.');
  if (git(['rev-parse','--is-shallow-repository']).trim()!=='false') {
    throw Error('Os testes de linhagem requerem o histórico completo do Git.');
  }
  const refs=profile==='base'?[evidenceRefs.scan] : profile==='historico'?[evidenceRefs.pilot]
    : Object.values(evidenceRefs);
  for (const commit of refs) {
    try { git(['cat-file','-e',commit+'^{commit}']); }
    catch { throw Error('Referência histórica ausente. Execute git fetch --no-tags origin '+commit+' e tente novamente.'); }
  }
  const wrangler=path.join(root,'assessments-lab/node_modules/wrangler/bin/wrangler.js');
  const home=mkdtempSync(path.join(tmpdir(),'salta-quality-'));
  const env={
    PATH:process.env.PATH??'/usr/bin:/bin',TMPDIR:home,HOME:home,
    XDG_CONFIG_HOME:home,XDG_CACHE_HOME:home,TZ:'UTC',LANG:'C',CI:'true',
    SALTA_C8_CLI:process.env.SALTA_C8_CLI??'',
    WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false',SALTA_WRANGLER_PATH:wrangler
  };
  const total=Object.fromEntries(labels.map(label=>[label,0]));
  const failures=[];
  const measure=profile==='integrada';
  const output=process.env.SALTA_QUALITY_OUT;
  if(measure&&output)mkdirSync(output,{recursive:true});
  const manifest=measure?sourceManifest(root,tracked,git(['ls-files','--stage','-z'])):null;
  const coverageByGroup={};
  const filesByGroup={};
  const rawByGroup={};
  const measured=new Set();
  const canonicalByGroup={},rawProcesses=[],canonicalEvidenceByGroup={};
  const cli=process.env.SALTA_C8_CLI;
  if(measure&&!cli)throw Error('SALTA_C8_CLI obrigatório para cobertura canônica');
  const archives=[];
  try {
    for (const [name,files] of groups) {
      if (omitted.has(name)) continue;
      if (name===runtime&&!existsSync(wrangler)) {
        failures.push(name);
        console.error('BLOQUEADO '+name+': execute npm ci --prefix assessments-lab --ignore-scripts --no-audit --no-fund.');
        continue;
      }
      if (name===runtime) {
        const build=spawnSync(process.execPath,['assessments-lab/build.mjs'],{
          cwd:root,env,stdio:'inherit',timeout:120_000
        });
        if (build.error || build.status!==0) {
          failures.push(name);
          console.error('BLOQUEADO '+name+': falha ao preparar os arquivos do laboratório.',build.error?.message??'');
          continue;
        }
      }
      const groupEnv=name===quest?{...env,...prepareQuestArchives(home,archives)}:env;
      const coverageFile=path.join(home,name+'.info');
      const v8dir=path.join(home,name+'-v8');
      if(measure)mkdirSync(v8dir,{recursive:true});
      const coverageArgs=measure?['--experimental-test-coverage','--test-reporter-destination=stdout','--test-reporter=lcov','--test-reporter-destination='+coverageFile]:[];
      const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...coverageArgs,'--test-concurrency=1',
        '--test-timeout=120000',...files],{cwd:root,env:measure?{...groupEnv,NODE_V8_COVERAGE:v8dir}:groupEnv,encoding:'utf8',
        maxBuffer:20*1024*1024,timeout:(name===runtime||name===quest)?600_000:180_000});
      const {ok,counts,allowed}=report(result,name);
      if (counts) for (const label of labels) total[label]+=counts[label];
      console.log((ok?'PASSOU ':'FALHOU ')+name+': '+(counts?JSON.stringify(counts):'execução incompleta'));
      if (counts?.skipped||counts?.todo) {
        for (const line of result.stdout.split('\n')) if (/^\s*(?:not )?ok .*# (?:TODO|SKIP)/i.test(line)) console.log(line.trim());
      }
      if (counts && !allowed) console.error("Omissão de testes não aprovada em "+name);
      if(measure&&existsSync(coverageFile)){
        rawByGroup[name]=readFileSync(coverageFile,'utf8');
        if(output)copyFileSync(coverageFile,path.join(output,name+'.info'));
      }
      if (measure) {
        try {
          const processes=readV8(v8dir);
          const c=canonicalReport({processes,root,manifest,tracked,nativeLcov:rawByGroup[name],work:path.join(home,name+'-canonical'),cli});
          const records=c.records;
          canonicalByGroup[name]=c.lcov;
          canonicalEvidenceByGroup[name]={functionalStatus:ok?'PASS':'FAIL',sources:c.sourceEvidence};
          rawProcesses.push(...processes);
          coverageByGroup[name]=summarizeCoverage(records);
          filesByGroup[name]=Object.fromEntries(records);
          for (const file of records.keys()) measured.add(file);
          if(output){writeFileSync(path.join(output,name+'.canonical.info'),c.lcov);writeFileSync(path.join(output,name+'.source-evidence.json'),JSON.stringify(c.sourceEvidence));writeFileSync(path.join(output,name+'.istanbul.json'),JSON.stringify(c.istanbul));}
          console.log('LCOV CANONICO '+name+': '+JSON.stringify(coverageByGroup[name]));
        } catch(error) {
          failures.push(name+':cobertura');
          console.error('FALHOU medição de cobertura '+name+': '+error.message);
        }
      }
      if (!ok) {
        failures.push(name);
        if (result.error) console.error(result.error.message);
        if (result.signal) console.error('Sinal: '+result.signal);
        process.stdout.write(result.stdout||'');
        process.stderr.write(result.stderr||'');
      }
    }
  } finally {
    if(measure&&rawProcesses.length){
      try{
        const c=canonicalReport({processes:rawProcesses,root,manifest,tracked,nativeLcov:Object.values(rawByGroup).join('\n'),work:path.join(home,'combined-canonical'),cli});
        const matrix=functionCoverageMatrix(c.istanbul,root,manifest);
        canonicalEvidenceByGroup.combined={evidence:c.evidence,sources:c.sourceEvidence,functionDomains:matrix.domains};
        if(output)writeFileSync(path.join(output,'combined.function-matrix.json'),JSON.stringify(matrix));
        if(output){writeFileSync(path.join(output,'combined.canonical.info'),c.lcov);writeFileSync(path.join(output,'combined.istanbul.json'),JSON.stringify(c.istanbul));writeFileSync(path.join(output,'combined.v8-normalized.json'),JSON.stringify(c.normalized));}
      }catch(error){failures.push('cobertura:consolidacao-canonica');console.error('FALHOU consolidação canônica '+error.message);}
    }
    for (const dir of archives) git(['worktree','remove','--force',dir]);
    rmSync(home,{recursive:true,force:true});
  }
  console.log('SALTA Quality | '+profile+' | '+git(['rev-parse','HEAD']).trim()+' | Node '+process.version);
  console.log(JSON.stringify({total,failures,omitted:[...omitted]}));
  if (measure) {
    console.log('COBERTURA NODE: LCOV nativo preservado; LCOV canônico c8 consolida ranges V8 antes de emitir ordinais. Métricas distintas; não somar denominadores entre grupos.');
    const evidence=coverageEvidence(rawByGroup,root,tracked,manifest);
    if(evidence.errors.length)failures.push('cobertura:identidade-de-fontes');
    const coverageReport={candidate:git(['rev-parse','HEAD']).trim(),tree:git(['rev-parse','HEAD^{tree}']).trim(),node:process.version,coverageStatus:failures.length?'PARCIAL':'EXECUCAO_CONCLUIDA',total,failures,omitted:[...omitted],coverageByGroup,filesByGroup,diagnosticCoverage:diagnoseCoverage(rawByGroup,root,tracked),sourceCoverage:evidence,canonicalCoverage:canonicalEvidenceByGroup,coverageGaps:coverageGaps(tracked,measured),outsideNodeInstrumentation:[...tracked].filter(f=>/\.(?:html|tsx?|css)$/.test(f)).sort(),limitations:['LCOV Node não mede diretamente código inline HTML, estilos, navegador ou workerd em processo separado.','Arquivos JS sem medição não são contabilizados como cobertos.','Não somar denominadores entre grupos.']};
    if(output)writeFileSync(path.join(output,'coverage-report.json'),JSON.stringify(coverageReport,null,2)+'\n');
    console.log(JSON.stringify(coverageReport));
  }
  if (failures.length) process.exitCode=1;
}

if (process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {main(process.argv.slice(2));}
  catch(error) {console.error(error.message);process.exitCode=1;}
}
