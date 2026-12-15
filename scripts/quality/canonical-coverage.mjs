import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {parseLcov,coverageEvidence,sourceDomain} from './coverage-report.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sorted=values=>[...values].sort();
const relative=(root,url)=>path.relative(root,fileURLToPath(url)).split(path.sep).join('/');

// Only normalize the *coverage data*: runtime imports and all product bytes
// stay unchanged. The URL query/hash are retained in the evidence manifest.
export function normalizeV8(processes,root,manifest){
  const sources=new Map(),normalized=[];
  for(const [ordinal,process] of processes.entries()){
    assert.ok(Array.isArray(process.result),'V8: result ausente');
    const result=[];
    for(const script of process.result){
      if(typeof script.url!=='string'||!script.url.startsWith('file:'))continue;
      const file=relative(root,script.url);
      const identity=manifest.get(file);
      if(!identity)continue; // tracked executable inventory only, as before
      const bytes=readFileSync(path.join(root,file));
      assert.equal(hash(bytes),identity.sha256,'V8: blob divergente '+file);
      const text=bytes.toString('utf8');
      const canonical=pathToFileURL(path.join(root,file)).href;
      assert.ok(!process['source-map-cache']?.[script.url]&&!process['source-map-cache']?.[canonical],'V8: source map requer validação própria '+file);
      assert.ok(Array.isArray(script.functions)&&script.functions.length,'V8: funções ausentes '+file);
      const top=script.functions.find(f=>f.functionName===''&&f.ranges?.[0]?.startOffset===0&&f.ranges[0].endOffset===text.length);
      assert.ok(top,'V8: extensão da fonte não confere '+file);
      for(const f of script.functions){
        assert.ok(typeof f.isBlockCoverage==='boolean'&&Array.isArray(f.ranges)&&f.ranges.length,'V8: função inválida '+file);
        const parent=f.ranges[0];
        for(const r of f.ranges){
          assert.ok(Number.isSafeInteger(r.startOffset)&&Number.isSafeInteger(r.endOffset)&&Number.isSafeInteger(r.count)&&r.count>=0&&r.startOffset>=parent.startOffset&&r.endOffset<=parent.endOffset&&r.startOffset>=0&&r.endOffset<=text.length&&r.startOffset<r.endOffset,'V8: intervalo inválido '+file);
        }
      }
      const entry=sources.get(file)??{...identity,urls:new Set(),observations:0};
      entry.urls.add(script.url);entry.observations++;sources.set(file,entry);
      // Separate occurrences into process records, so equal normalized URLs
      // are merged by the coverage tool at range level, not LCOV ordinal.
      result.push({...script,url:canonical});
    }
    for(const script of result)normalized.push({result:[script]});
  }
  assert.ok(normalized.length,'V8: nenhuma fonte rastreada');
  return {normalized,sourceEvidence:Object.fromEntries([...sources].sort(([a],[b])=>a.localeCompare(b)).map(([file,s])=>[file,{...s,urls:sorted(s.urls)}]))};
}
export function readV8(dir){
  const files=readdirSync(dir).filter(f=>/^coverage-.*\.json$/.test(f)).sort();
  assert.ok(files.length,'V8: arquivos brutos ausentes');
  return files.map(f=>JSON.parse(readFileSync(path.join(dir,f),'utf8')));
}

// The Istanbul LCOV reporter emits (line, branchMap ID, location index).
// Reconcile every row, including the actual hit count; reject duplicate
// physical locations rather than counting the same measured region twice.
export function verifyBranchLocations(lcov,json,root,manifest){
  const result=new Map();
  for(const chunk of lcov.split('end_of_record')){
    const sf=/^SF:(.+)$/m.exec(chunk);
    if(!sf)continue;
    const file=path.relative(root,path.resolve(root,sf[1])).split(path.sep).join('/');
    if(!manifest.has(file))continue;
    assert.ok(!result.has(file),'LCOV: fonte duplicada '+file);
    const data=json[path.join(root,file)]??json[file];
    assert.ok(data,'Istanbul: fonte ausente '+file);
    assert.deepEqual(sorted(Object.keys(data.branchMap)),sorted(Object.keys(data.b)),'Istanbul: chaves divergentes '+file);
    const source=readFileSync(path.join(root,file),'utf8');
    assert.equal(hash(Buffer.from(source)),manifest.get(file).sha256,'Istanbul: fonte divergente '+file);
    const lines=source.split(/\r?\n/);
    const expected=new Map(),locations=new Set();
    let boundaryStarts=0;
    for(const [id,branch] of Object.entries(data.branchMap)){
      const counts=data.b[id];
      assert.ok(Array.isArray(branch.locations)&&Array.isArray(counts)&&branch.locations.length===counts.length,'Istanbul: inventário divergente '+file);
      for(const [i,loc] of branch.locations.entries()){
        // v8-to-istanbul reports a start column of -1 at a preceding
        // newline. Keep the exact emitted identity; never clamp it to zero.
        for(const [side,point] of [['start',loc.start],['end',loc.end]]){
          const boundary=side==='start'&&point.column===-1&&point.line>1;
          assert.ok(Number.isSafeInteger(point.line)&&point.line>=1&&point.line<=lines.length&&Number.isSafeInteger(point.column)&&(point.column>=0||boundary)&&point.column<=lines[point.line-1].length+1,'Istanbul: posição inválida '+file+' '+side+' '+JSON.stringify(point));
          if(boundary)boundaryStarts++;
        }
        assert.ok(loc.end.line>loc.start.line||loc.end.line===loc.start.line&&loc.end.column>=loc.start.column,'Istanbul: posição invertida '+file);
        assert.ok(Number.isSafeInteger(counts[i])&&counts[i]>=0,'Istanbul: contagem inválida '+file);
        const key=JSON.stringify([loc.start.line,loc.start.column,loc.end.line,loc.end.column]);
        assert.ok(!locations.has(key),'Istanbul: localização repetida '+file);
        locations.add(key);
        expected.set([branch.line,id,i].join(','),counts[i]);
      }
    }
    const actual=new Map();
    for(const [,line,block,branch,taken] of chunk.matchAll(/^BRDA:(\d+),([^,\r\n]+),([^,\r\n]+),(\d+|-)$/gm)){
      const key=[line,block,branch].join(',');
      assert.ok(!actual.has(key),'LCOV: ramo duplicado '+file);
      actual.set(key,taken==='-'?0:Number(taken));
    }
    assert.deepEqual(actual,expected,'LCOV: identidade/contagem de ramo divergente '+file);
    result.set(file,{branches:actual.size,locations:locations.size,boundaryStarts,inventorySha256:hash(JSON.stringify(sorted(locations)))});
  }
  return Object.fromEntries(result);
}

export function canonicalReport({processes,root,manifest,tracked,nativeLcov,work,cli}){
  const normalized=normalizeV8(processes,root,manifest);
  const native=coverageEvidence({native:nativeLcov},root,tracked,manifest);
  assert.deepEqual(native.errors,[],'LCOV nativo: registros inválidos');
  const nativeFiles=Object.entries(native.perFile).filter(([,v])=>v.status==='EXERCISED'||v.status==='MEASURED_UNEXERCISED').map(([f])=>f);
  assert.ok(nativeFiles.length,'LCOV nativo: fontes ausentes');
  for(const file of nativeFiles)assert.ok(Object.hasOwn(normalized.sourceEvidence,file),'V8: fonte LCOV sem evidência '+file);
  const rawDir=path.join(work,'normalized'),reportDir=path.join(work,'report');
  mkdirSync(rawDir,{recursive:true});mkdirSync(reportDir,{recursive:true});
  // One file per normalized script avoids versioned duplicates inside a
  // single process record. c8 merges V8 ranges before converting to LCOV.
  for(const [i,p] of normalized.normalized.entries())writeFileSync(path.join(rawDir,'coverage-'+i+'.json'),JSON.stringify(p));
  const config=path.join(work,'c8-config.json');
  writeFileSync(config,JSON.stringify({all:false,include:['**/*'],exclude:[],extension:['.js','.mjs','.cjs'],excludeNodeModules:false,excludeAfterRemap:false}));
  const run=spawnSync(process.execPath,[cli,'report','--config',config,'--temp-directory',rawDir,'--reports-dir',reportDir,'--reporter=lcovonly','--reporter=json'],{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,env:{PATH:process.env.PATH,HOME:work,TZ:'UTC',LANG:'C'}});
  assert.equal(run.status,0,'c8: '+(run.error?.message??run.stderr??'')+' '+run.stdout);
  const lcov=readFileSync(path.join(reportDir,'lcov.info'),'utf8');
  const records=parseLcov(lcov,root,tracked);
  assert.deepEqual(sorted(records.keys()),sorted(Object.keys(normalized.sourceEvidence)),'LCOV canônico: fontes omitidas ou extras');
  const evidence=coverageEvidence({canonical:lcov},root,tracked,manifest);
  assert.deepEqual(evidence.errors,[],'LCOV canônico: registros inválidos');
  assert.equal(evidence.status,'OBSERVATIONS_VALID','LCOV canônico: identidade ambígua');
  const json=JSON.parse(readFileSync(path.join(reportDir,'coverage-final.json'),'utf8'));
  // Validate the concrete Istanbul location inventory, not just totals.
  for(const [file,r] of records){
    const data=json[path.join(root,file)]??json[file];
    assert.ok(data,'Istanbul: fonte ausente '+file);
    const ids=Object.keys(data.branchMap);
    assert.deepEqual(sorted(ids),sorted(Object.keys(data.b)),'Istanbul: ramos sem localização '+file);
    let total=0,covered=0;
    for(const id of ids){
      const locations=data.branchMap[id].locations,counts=data.b[id];
      assert.ok(Array.isArray(locations)&&Array.isArray(counts)&&locations.length===counts.length,'Istanbul: localização divergente '+file);
      for(const [i,loc] of locations.entries()){
        assert.ok(Number.isSafeInteger(loc.start.line)&&loc.start.line>=1&&loc.start.line<=manifest.get(file).physicalLines&&Number.isSafeInteger(counts[i])&&counts[i]>=0,'Istanbul: ramo inválido '+file);
        total++;covered+=Number(counts[i]>0);
      }
    }
    assert.equal(r.BRF,total,'LCOV: denominador de ramos divergente '+file);
    assert.equal(r.BRH,covered,'LCOV: numerador de ramos divergente '+file);
  }
  const branchIdentity=verifyBranchLocations(lcov,json,root,manifest);
  assert.deepEqual(sorted(Object.keys(branchIdentity)),sorted(records.keys()),'LCOV: identidade incompleta');
  for(const [file,identity] of Object.entries(branchIdentity))normalized.sourceEvidence[file].branchIdentity=identity;
  return {lcov,records,evidence,sourceEvidence:normalized.sourceEvidence,istanbul:json,normalized:normalized.normalized};
}

export function functionCoverageMatrix(istanbul,root,manifest){
  const files={},domains={};
  for(const [file,identity] of manifest){
    const data=istanbul[path.join(root,file)]??istanbul[file];
    const domain=sourceDomain(file);
    const d=domains[domain]??={measuredFiles:0,unmeasuredFiles:0,covered:0,total:0};
    if(!data){d.unmeasuredFiles++;files[file]={...identity,status:'NOT_INSTRUMENTED',functions:null};continue;}
    assert.deepEqual(Object.keys(data.fnMap).sort(),Object.keys(data.f).sort(),'Istanbul: funções sem identidade '+file);
    const functions=Object.entries(data.fnMap).map(([id,fn])=>{
      const hits=data.f[id];
      assert.ok(Number.isSafeInteger(hits)&&hits>=0&&fn.loc?.start?.line>=1&&fn.loc?.end?.line<=identity.physicalLines,'Istanbul: função inválida '+file);
      return {id,name:fn.name,location:fn.loc,hits,status:hits>0?'EXERCISED':'MEASURED_UNEXERCISED'};
    });
    const covered=functions.filter(f=>f.hits>0).length;
    d.measuredFiles++;d.covered+=covered;d.total+=functions.length;
    files[file]={...identity,status:'MEASURED',covered,total:functions.length,functions};
  }
  return {metric:'Istanbul function inventory; measured sources only',domains,files};
}
