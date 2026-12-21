// Synthetic safety checks only. The two labelled-photo TODOs remain mandatory.
import test from 'node:test';
import assert from 'node:assert/strict';
for(const lab of ['salta-omr-capture-lab','salta-omr-scan-safe-02']){
 test(lab+' | tiny low-information patches cannot authorize a capture',async()=>{
  const {detectPaperCandidate}=await import('../../laboratorio/'+lab+'/candidates/edge-first-01.mjs');
  const w=288,h=406;
  for(const width of [6,12,24,36,48]){
   const pixels=new Uint8ClampedArray(w*h*4);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const value=Math.abs(x-w/2)<width/2&&Math.abs(y-h/2)<width*.707?220:48;
    const i=4*(y*w+x);
    pixels[i]=pixels[i+1]=pixels[i+2]=value;
    pixels[i+3]=255;
   }
   for(const allowFullResolution of [false,true]){
    const result=detectPaperCandidate(pixels,w,h,{allowFullResolution});
    assert.equal(result.found,false,'tiny synthetic patch '+width);
    assert.equal(result.corners,null);
   }
  }
 });
}
