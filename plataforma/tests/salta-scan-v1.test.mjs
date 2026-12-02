import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { box,pdf,baseName } from '../salta-scan/export.mjs';
import { inspect, decide, render, frame,validCorners } from '../salta-scan/image-core.mjs';
function sample(w,h,fn) {
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set([...fn(x,y),255],(y*w+x)*4);
  return {data,width:w,height:h};
}
const pixel=(im,x,y)=>Array.from(im.data.subarray((y*im.w+x)*4,(y*im.w+x)*4+3));
test('original remains untouched, including faint color and small ink',()=>{
  const src=sample(240,240,(x,y)=>x===9&&y===12?[110,121,170]:x===17&&y===11?[30,28,38]:[200,200,200]);
  const out=render(src);assert.deepEqual(out.data,src.data);assert.notEqual(out.data,src.data);
  assert.deepEqual(pixel(out,9,12),[110,121,170]);assert.deepEqual(pixel(out,17,11),[30,28,38]);
});
test('color filter lifts shadow without clipping blue stamp or whitening ink',()=>{
  const src=sample(240,240,(x,y)=>y>95&&y<105&&x>45&&x<60?[94,79,106]:y===94&&x>40&&x<100?[20,20,20]:x<120?[120,118,116]:[228,224,220]);
  const out=render(src,{filter:'color'});
  const paper=pixel(out,30,115),stamp=pixel(out,50,100),ink=pixel(out,48,94);
  assert.ok(paper[0]>140&&paper[0]<205);assert.ok(Math.max(...stamp)<170&&stamp[2]>stamp[0]&&stamp[0]>stamp[1]);
  assert.ok(Math.max(...ink)<40);assert.deepEqual(pixel({data:src.data,w:240},50,100),[94,79,106]);
});
test('grayscale and b&w remain explicit choices; perspective and orientation preserve output bounds',()=>{
  const src=sample(240,160,(x,y)=>x<80?[25,50,60]:[215,220,240]);
  const crop=[[.10,.07],[.82,.01],[.94,.95],[.08,.85]];
  assert.ok(validCorners(crop));assert.ok(validCorners(frame));
  assert.equal(validCorners([crop[0],crop[2],crop[1],crop[3]]),false);
  assert.throws(()=>render(src,{corners:[[0,0],[1,0],[2,1],[0,1]]}));
  const r=render(src,{corners:crop,filter:'gray',rotation:1,maxSide:192});
  assert.ok(r.h>r.w);assert.ok(Math.max(r.w,r.h)<=192);
  const p=pixel(r,20,20);assert.equal(p[0],p[1]);assert.equal(p[1],p[2]);
  const bw=render(src,{filter:'bw'});assert.ok([0,255].includes(pixel(bw,20,20)[0]));
});
test('detector rejects empty sheetless input; capture policy rejects darkness, blur, shadow and low confidence',()=>{
  const blank=sample(210,270,()=>[125,125,125]);assert.equal(inspect(blank).corners,null);
  const q={corners:frame,confidence:.82,brightness:.7,shadow:.07,sharpness:.1};
  assert.equal(decide(q,frame,4).stability,5);
  for(const invalid of [{confidence:.48},{brightness:.25},{shadow:.55},{sharpness:.005}])assert.equal(decide({...q,...invalid},frame,10).stability,0);
  assert.equal(decide(q,[[.1,0],[1,0],[1,1],[0,1]],8).stability,1);
});
test('PDF ordered page boxes and byte offsets have no name or Exif metadata',async()=>{
  const make=seq=>new Blob([Uint8Array.from([255,216,seq,255,217])],{type:'image/jpeg'});
  const p=pdf([{jpeg:make(23),width:623,height:310},{jpeg:make(77),width:301,height:606}],'a4');
  const bytes=new Uint8Array(await p.arrayBuffer()), txt=new TextDecoder('latin1').decode(bytes);
  assert.match(txt,/\/Count 2/);assert.match(txt,/\/MediaBox \[0 0 841\.890 595\.280\]/);
  assert.match(txt,/\/MediaBox \[0 0 595\.280 841\.890\]/);
  assert.ok(txt.indexOf('/Width 623')<txt.indexOf('/Width 301'));
  assert.doesNotMatch(txt,/\/Info|\/Title|\/CreationDate/);
  const start=Number(txt.match(/startxref\n(\d+)/)[1]);assert.equal(txt.slice(start,start+4),'xref');
  const starts=txt.slice(start).split('\n').slice(3,11);
  for(const [i,l] of starts.entries())assert.equal(txt.slice(Number(l.slice(0,10)),Number(l.slice(0,10))+7),(i+1)+' 0 obj');
  assert.deepEqual(box('carta','paisagem',110,500),[792,612]);
  assert.deepEqual(box('original','auto',400,200),[841.89,420.945]);
});
test('filename is local and scanner loads no outbound routes, persistence, or third-party scripts',async()=>{
  assert.equal(baseName('../a:/b?.pdf'),'_a__b_');assert.equal(baseName('...'),'SALTA Scan');
  const paths=['index.html','scan.mjs','image-worker.mjs','channel.mjs'];
  const src=await Promise.all(paths.map(path=>readFile(new URL('../salta-scan/'+path,import.meta.url),'utf8')));
  assert.match(src[0],/connect-src 'none'/);
  assert.doesNotMatch(src.join('\n'),/localStorage|sessionStorage|indexedDB|sendBeacon|new WebSocket|new XMLHttpRequest|https:\/\//);
  assert.match(src[3],/'noopener,noreferrer'/);assert.match(src[3],/history\.replaceState/);
});
test('detects all four stable synthetic document corners and qualifies the automatic shutter',()=>{
  const p=sample(320,440,(x,y)=>{
    const sheet=x>=35&&x<285&&y>=35&&y<405;
    if(sheet&&x>=51&&x<=266&&(x-51)%23<11&&y>=65&&y<=363&&(y-65)%18<4)return [55,51,60];
    return sheet?[248,246,239]:[50,48,57];
  });
  const result=inspect(p);
  const corners=[[35/319,35/439],[285/319,35/439],[285/319,405/439],[35/319,405/439]];
  assert.ok(result.confidence>=.7);
  result.corners.forEach((point,i)=>assert.ok(Math.hypot(point[0]-corners[i][0],point[1]-corners[i][1])<.019));
  assert.equal(decide(result,result.corners,4).stability,5);
});
