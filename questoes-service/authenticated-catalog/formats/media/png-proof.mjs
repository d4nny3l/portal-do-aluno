const signature=[137,80,78,71,13,10,26,10], cap=131072;
export const pngLimit=cap;
const reject=()=>{throw Error('synthetic_png_proof_failed');};
const crcTable=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0;
});
export async function byteDigest(b){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export async function inspectPng(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<57||bytes.length>cap||!signature.every((n,i)=>bytes[i]===n))reject();
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let i=8,w,h,end=false;const chunks=[];
 for(;i<bytes.length;){
   if(end||i+12>bytes.length)reject();
   const size=dv.getUint32(i),e=i+12+size;
   if(e>bytes.length)reject();
   const typ=String.fromCharCode(...bytes.subarray(i+4,i+8)),part=bytes.subarray(i+8,e-4);
   let crc=0xffffffff;for(const v of bytes.subarray(i+4,e-4))crc=crcTable[(crc^v)&255]^(crc>>>8);
   if(((crc^0xffffffff)>>>0)!==dv.getUint32(e-4))reject();
   if(typ==='IHDR'){
     if(i!==8||size!==13)reject();
     w=dv.getUint32(i+8);h=dv.getUint32(i+12);
     if(w<1||w>256||h<1||h>256||![8,0,0,0,0].every((v,n)=>part[8+n]===v))reject();
   }else if(typ==='IDAT'){
     if(!w||!size||chunks.length>=16)reject();chunks.push(part);
   }else if(typ==='IEND'){
     if(size||!chunks.length||e!==bytes.length)reject();end=true;
   }else reject();
   i=e;
 }
 if(!end)reject();
 const raw=new Uint8Array((w+1)*h);
 const r=new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 let cursor=0;
 try{
   for(;;){
     const {value,done}=await r.read();if(done)break;
     if(cursor+value.length>raw.length){await r.cancel();reject();}
     raw.set(value,cursor);cursor+=value.length;
   }
 }finally{r.releaseLock();}
 if(cursor!==raw.length)reject();
 for(let y=0;y<h;y++)if(raw[y*(w+1)]!==0)reject(); // intentionally narrow filter-0 fixture profile
 return {sha:await byteDigest(bytes),width:w,height:h,bytes:bytes.length,raw};
}
export async function proveDerivative(source,print){
 const [s,p]=await Promise.all([inspectPng(source),inspectPng(print)]);
 if(s.sha===p.sha||s.width!==p.width*2||s.height!==p.height*2)reject();
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
   const a=(2*y)*(s.width+1)+2*x+1,b=a+s.width+1;
   if(p.raw[y*(p.width+1)+x+1]!==Math.floor((s.raw[a]+s.raw[a+1]+s.raw[b]+s.raw[b+1])/4))reject();
 }
 return {source:s,print:p};
}
