import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const dir=process.env.SALTA_Q4_DOCX_PROOFS;
const script=String.raw`
import zipfile, xml.etree.ElementTree as E, re, sys, json, hashlib
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 paths=z.namelist()
 allowed=['[Content_Types].xml','_rels/.rels','docProps/core.xml','word/document.xml','word/_rels/document.xml.rels','word/styles.xml','word/settings.xml','word/header.xml','word/header-first.xml','word/_rels/header-first.xml.rels','word/footer.xml','word/media/card-header.png']
 assert sorted(paths)==sorted(allowed)
 s={p:E.fromstring(z.read(p)) for p in paths if not p.endswith('.png')}
 for p,r in s.items():
  raw=z.read(p).decode()
  assert not any(k in raw for k in ('RUBRICA_PRIVADA','RESOLUCAO_PRIVADA','CÓDIGO DO ALUNO','externalLink','TargetMode="External"','fontTable','documentProtection'))
 w='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
 n={'w':w,'a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
 A=lambda k:'{'+w+'}'+k
 d=s['word/document.xml']
 sections=d.findall('.//w:sectPr',n); assert len(sections)>=2
 for i,section in enumerate(sections):
  dims=section.find('w:pgSz',n);cols=section.find('w:cols',n)
  assert dims.attrib[A('w')]=='11906' and dims.attrib[A('h')]=='16838'
  assert cols.attrib.get(A('num'))=='2'
  assert len([h for h in section.findall('w:headerReference',n) if h.attrib.get(A('type'))=='first'])==(i==0)
 rows=d.findall('.//w:tbl',n)
 assert len(rows)==20
 markers=[]
 for i,row in enumerate(rows):
  assert row.find('.//w:cantSplit',n) is not None
  assert row.find('.//w:trHeight',n).attrib[A('hRule')]=='atLeast'
  assert row.find('.//a:prstGeom',n).attrib.get('prst')=='roundRect'
  ps=row.findall('.//w:tc/w:p',n)
  mark=str(i+1).zfill(2)+'.'
  qp=[p for p in ps if p.findall('.//w:t',n) and p.findall('.//w:t',n)[0].text==mark]
  assert len(qp)==1 and qp[0].find('.//w:b',n) is not None and len(qp[0].findall('.//w:t',n))>1
  markers.append(mark)
  if i<19:
   opts=[p for p in ps if any(re.fullmatch('[abc]\)',x.text or '') for x in p.findall('.//w:t',n))]
   assert len(opts)==3 and all(p.find('.//w:b',n) is not None and len(p.findall('.//w:t',n))>=2 for p in opts)
  else:
   assert len(row.findall('.//w:pBdr',n))==5
 assert len(d.findall('.//w:br[@w:type="column"]',n))>=1
 assert len(d.findall('.//w:drawing',n))==20
 assert len(s['word/header-first.xml'].findall('.//w:drawing',n))==1
 assert len(s['word/header.xml'].findall('.//w:drawing',n))==0
 for p in ('word/header.xml','word/header-first.xml'):
  texts=[x.text for x in s[p].findall('.//w:t',n)]
  assert len(texts)==1 and 'NÃO É VERDANA' in texts[0] and 'AMOSTRA TÉCNICA' in texts[0]
 assert s['word/footer.xml'].find('.//w:fldSimple',n).attrib[A('instr')].strip()=='PAGE'
 assert [t.text for t in s['word/footer.xml'].findall('.//w:t',n)]==['1']
 assert b'Liberation Serif' in z.read('word/styles.xml')
 print(json.dumps({'sections':len(sections),'markers':markers,'header':hashlib.sha256(z.read('word/media/card-header.png')).hexdigest()}))
`;
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(','))test(engine+' DOCX is standards-shaped OPC, native editable content and no private parts',()=>{
 assert(dir,'Use o diretório sintético do ensaio.');
 const file=join(dir,engine+'-amostra-sintetica.docx'), proof=JSON.parse(readFileSync(join(dir,engine+'-internal.json'),'utf8'));
 assert.equal(proof.hash,createHash('sha256').update(readFileSync(file)).digest('hex'));
 const checked=JSON.parse(execFileSync('python3',['-c',script,file],{encoding:'utf8'}));
 assert.equal(checked.header,proof.headerHash);assert.equal(checked.sections,proof.proof.pages.length);
 assert.deepEqual(checked.markers,Array.from({length:20},(_,i)=>String(i+1).padStart(2,'0')+'.'));
});
