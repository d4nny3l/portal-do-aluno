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
    let status='NOT_INSTRUMENTED',covered=null,total=null,executedRanges=[];
    if(identical!==1)status='AMBIGUOUS_SOURCE';
    else if(candidates.length){
      const flags=new Uint8Array(source.length);
      for(const entry of candidates)for(const range of entry.ranges){
        assert.ok(Number.isSafeInteger(range.start)&&Number.isSafeInteger(range.end)&&range.start>=0&&range.end<=source.length&&range.start<=range.end,'Invalid Chromium coverage range');
        flags.fill(1,range.start,range.end);
      }
      for(let i=0;i<flags.length;){if(!flags[i]){i++;continue;}const start=i;while(i<flags.length&&flags[i])i++;executedRanges.push({start,end:i});}
      covered=0;total=0;
      for(let i=0;i<source.length;i++)if(!/\s/.test(source[i])){total++;covered+=flags[i];}
      status=covered?'EXERCISED':'MEASURED_UNEXERCISED';
    }
    scripts.push({offsetUtf16:offset,sourceSha256:hash(source),lengthUtf16:source.length,executedRanges,status,coveredCodeUnits:covered,totalCodeUnits:total,percent:total?Number((100*covered/total).toFixed(2)):null});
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

// Union actual executed intervals across visits, never percentages. Retain
// unobserved files and scripts with null coverage; different viewport results
// remain available in the original per-visit evidence.
export function consolidateInline(documents,visits){
  const result={metric:'non-whitespace UTF-16 code units; not LCOV',files:{},measuredFiles:0,unmeasuredFiles:0,coveredCodeUnits:0,totalMeasuredCodeUnits:0};
  for(const [file,html] of Object.entries(documents)){
    const matching=visits.filter(v=>v.file===file);
    const url='http://127.0.0.1/'+file;
    const baseline=inlineEvidence(html,url,[]);
    const normalized=html.replace(/\r\n?/g,'\n');
    const entries=[];
    for(const v of matching){
      assert.equal(v.htmlSha256,baseline.htmlSha256,'Inline: documento divergente '+file);
      for(const s of v.scripts){
        const original=baseline.scripts.find(o=>o.offsetUtf16===s.offsetUtf16&&o.sourceSha256===s.sourceSha256&&o.lengthUtf16===s.lengthUtf16);
        assert.ok(original,'Inline: script divergente '+file);
        if(!['EXERCISED','MEASURED_UNEXERCISED'].includes(s.status))continue;
        const text=normalized.slice(s.offsetUtf16,s.offsetUtf16+s.lengthUtf16);
        const observed=inlineEvidence(html,url,[{url,text,sourceOffset:s.offsetUtf16,ranges:s.executedRanges}]).scripts.find(o=>o.offsetUtf16===s.offsetUtf16);
        assert.equal(observed.coveredCodeUnits,s.coveredCodeUnits,'Inline: numerador divergente '+file);
        assert.equal(observed.totalCodeUnits,s.totalCodeUnits,'Inline: denominador divergente '+file);
        entries.push({url,text,sourceOffset:s.offsetUtf16,ranges:s.executedRanges});
      }
    }
    const merged=inlineEvidence(html,url,entries);
    const measured=merged.scripts.filter(s=>s.totalCodeUnits!==null);
    const covered=measured.reduce((n,s)=>n+s.coveredCodeUnits,0),total=measured.reduce((n,s)=>n+s.totalCodeUnits,0);
    result.files[file]={htmlSha256:merged.htmlSha256,visits:matching.length,scripts:merged.scripts,status:!merged.scripts.length?'NO_INLINE_SCRIPT_IDENTIFIED':!measured.length?'NOT_INSTRUMENTED':measured.length===merged.scripts.length?'MEASURED':'PARTIAL',coveredCodeUnits:measured.length?covered:null,totalMeasuredCodeUnits:measured.length?total:null,percent:total?Number((100*covered/total).toFixed(2)):null};
    if(measured.length)result.measuredFiles++;
    else result.unmeasuredFiles++;
    result.coveredCodeUnits+=covered;result.totalMeasuredCodeUnits+=total;
  }
  return result;
}
