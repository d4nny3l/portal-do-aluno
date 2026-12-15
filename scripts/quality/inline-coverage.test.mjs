import test from 'node:test';
import assert from 'node:assert/strict';
import {inlineEvidence,usedRanges,scriptOffset} from './inline-coverage.mjs';
test('DEC64-A associa intervalos de navegador à fonte HTML exata sem duplicar cobertura',()=>{
  const code='let a=1; let b=2;',url='http://127.0.0.1:1234/a.html',html='<html><script>'+code+'</script><script>let z=0;</script></html>';
  const result=inlineEvidence(html,url,[{url,text:code,ranges:[{start:0,end:8},{start:4,end:8}]}]);
  assert.equal(result.scripts[0].status,'EXERCISED');
  assert.equal(result.scripts[0].coveredCodeUnits,7);
  assert.equal(result.scripts[0].totalCodeUnits,14);
  assert.equal(result.scripts[1].status,'NOT_INSTRUMENTED');
  assert.equal(result.scripts[1].percent,null);
});
test('DEC64-A não atribui cobertura a fonte duplicada ou URL divergente',()=>{
  const code='let x=1;',url='http://127.0.0.1:1234/a.html';
  const html='<script>'+code+'</script><script>'+code+'</script>';
  assert.ok(inlineEvidence(html,url,[{url,text:code,ranges:[{start:0,end:code.length}]}]).scripts.every(s=>s.status==='AMBIGUOUS_SOURCE'));
  assert.equal(inlineEvidence('<script>'+code+'</script>',url,[{url:url+'x',text:code,ranges:[]}]).scripts[0].status,'NOT_INSTRUMENTED');
  assert.throws(()=>inlineEvidence('<script>'+code+'</script>',url,[{url,text:code,ranges:[{start:0,end:999}]}]),/Invalid Chromium/);
});

test('DEC64-A V8 coverage preserves nested unexecuted blocks',()=>{
  const ranges=usedRanges([{ranges:[{startOffset:0,endOffset:10,count:1},{startOffset:2,endOffset:8,count:0},{startOffset:4,endOffset:5,count:1}]}],10);
  assert.deepEqual(ranges,[{start:0,end:2},{start:4,end:5},{start:8,end:10}]);
});
test('DEC64-A script offsets use normalized HTML and prevent incorrect source attribution',()=>{
  const code='let a=1;',url='http://127.0.0.1:1234/a.html',html='<html>\r\n<script>'+code+'</script></html>';
  const offset=scriptOffset(html,1,8);
  assert.equal(inlineEvidence(html,url,[{url,text:code,sourceOffset:offset,ranges:[{start:0,end:code.length}]}]).scripts[0].status,'EXERCISED');
  assert.equal(inlineEvidence(html,url,[{url,text:code,sourceOffset:offset+1,ranges:[{start:0,end:code.length}]}]).scripts[0].status,'NOT_INSTRUMENTED');
});
