import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const hash=s=>createHash('sha256').update(s).digest('hex');

// Coverage from Chromium is executed character ranges, NOT LCOV line or
// branch coverage. Exact script text and document URL identify each source.
export function inlineEvidence(html,documentUrl,entries){
  // The HTML parser normalizes CRLF to LF before constructing script sources.
  const htmlSha256=hash(html);
  html=html.replace(/\r\n?/g,'\n');
  const scripts=[];
  for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    const attrs=m[1],source=m[2];
    if(/\bsrc\s*=/i.test(attrs)||!source.trim())continue;
    const type=/\btype\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase();
    if(type&&!['module','text/javascript','application/javascript'].includes(type))continue;
    const offset=m.index+m[0].indexOf('>')+1;
    const candidates=entries.filter(e=>e.url===documentUrl&&e.text===source&&(e.sourceOffset===undefined||e.sourceOffset===offset));
    const identical=html.split(source).length-1;
    let status='NOT_INSTRUMENTED',covered=null,total=null;
    if(identical!==1)status='AMBIGUOUS_SOURCE';
    else if(candidates.length){
      const flags=new Uint8Array(source.length);
      for(const entry of candidates)for(const range of entry.ranges){
        assert.ok(Number.isSafeInteger(range.start)&&Number.isSafeInteger(range.end)&&range.start>=0&&range.end<=source.length&&range.start<=range.end,'Invalid Chromium coverage range');
        flags.fill(1,range.start,range.end);
      }
      covered=0;total=0;
      for(let i=0;i<source.length;i++)if(!/\s/.test(source[i])){total++;covered+=flags[i];}
      status=covered?'EXERCISED':'MEASURED_UNEXERCISED';
    }
    scripts.push({offsetUtf16:offset,sourceSha256:hash(source),status,coveredCodeUnits:covered,totalCodeUnits:total,percent:total?Number((100*covered/total).toFixed(2)):null});
  }
  return {documentUrl,htmlSha256,metric:'non-whitespace UTF-16 code units in inline scripts; not LCOV lines/branches',scripts};
}

// CDP V8 ranges nest; a more specific zero-count block must override an
// enclosing executed function. Return disjoint used intervals only.
export function usedRanges(functions,length){
  assert.ok(Number.isSafeInteger(length)&&length>=0);
  const flat=functions.flatMap(f=>f.ranges);
  const flags=new Uint8Array(length);
  for(const r of flat.sort((a,b)=>(b.endOffset-b.startOffset)-(a.endOffset-a.startOffset)||a.startOffset-b.startOffset||b.count-a.count)){
    assert.ok(Number.isSafeInteger(r.startOffset)&&Number.isSafeInteger(r.endOffset)&&Number.isSafeInteger(r.count)&&r.count>=0&&r.startOffset>=0&&r.startOffset<=r.endOffset&&r.endOffset<=length,'Invalid V8 range');
    flags.fill(r.count>0?1:0,r.startOffset,r.endOffset);
  }
  const result=[];
  for(let i=0;i<length;){if(!flags[i]){i++;continue;}const start=i;while(i<length&&flags[i])i++;result.push({start,end:i});}
  return result;
}

export function scriptOffset(html,line,column){
  html=html.replace(/\r\n?/g,'\n');
  const lines=html.split('\n');
  assert.ok(Number.isSafeInteger(line)&&line>=0&&line<lines.length&&Number.isSafeInteger(column)&&column>=0&&column<=lines[line].length,'Invalid inline source position');
  let offset=column;
  for(let i=0;i<line;i++)offset+=lines[i].length+1;
  return offset;
}
