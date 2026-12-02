import { detectDocument, outputSize, rotate, warp } from './geometry.mjs';
export const frame = [[0,0],[1,0],[1,1],[0,1]];
const clamp = (n, lo, hi) => Math.min(hi,Math.max(lo,n));
export function validCorners(c) {
  if (!Array.isArray(c) || c.length !== 4 || c.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>!Number.isFinite(x)||x<0||x>1))) return false;
  const turns = c.map(([x,y],i)=>{
    const [u,v]=c[(i+1)%4], [s,t]=c[(i+2)%4];
    return (u-x)*(t-v)-(v-y)*(s-u);
  });
  return turns.every(n=>n>.002);
}
export function inspect({data,width:w,height:h}) {
  const luma=(x,y)=>{const i=(y*w+x)*4;return (data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)/255;};
  const q=detectDocument(data,w,h);
  const corners=q?.corners?.map(([x,y])=>[x/(w-1), y/(h-1)]) || null;
  const usable=validCorners(corners);
  const minX=usable?Math.floor(.2*w+.65*Math.min(...corners.map(p=>p[0]))*w):Math.floor(w*.2);
  const maxX=usable?Math.ceil(.15*w+.65*Math.max(...corners.map(p=>p[0]))*w):Math.ceil(w*.8);
  const minY=Math.floor(h*.2), maxY=Math.ceil(h*.8);
  const pixels=[]; let detail=0;
  for(let y=Math.max(minY,2);y<Math.min(h-2,maxY);y+=2) for(let x=Math.max(minX,2);x<Math.min(w-2,maxX);x+=2){
    const z=luma(x,y);pixels.push(z);
    detail+=Math.abs(4*z-luma(x-1,y)-luma(x+1,y)-luma(x,y-1)-luma(x,y+1));
  }
  pixels.sort((a,b)=>a-b);
  const at=p=>pixels[Math.floor((pixels.length-1)*p)]||0;
  return { corners:usable?corners:null, confidence:usable?(q.support||0):0, brightness:at(.66), shadow:at(.85)-at(.35), sharpness:detail/Math.max(1,pixels.length) };
}
export function decide(metrics, lastCorners, stable, { minimum = .7 }={}) {
  if (!metrics.corners) return { stability:0, hint:'Enquadre os quatro cantos do documento.' };
  const movement=lastCorners ? Math.max(...metrics.corners.flatMap((p,i)=>p.map((n,j)=>Math.abs(n-lastCorners[i][j])))) : 1;
  const stability=movement<.022?stable+1:1;
  if (metrics.brightness<.34) return { stability:0,hint:'Aproxime-se de uma fonte de luz.' };
  if (metrics.sharpness<.013) return { stability:0,hint:'A imagem parece desfocada. Ajuste a distância.' };
  if (metrics.shadow>.39) return { stability:0,hint:'Há sombras fortes sobre o documento.' };
  if (metrics.confidence<minimum) return { stability:0,hint:'Ajuste o enquadramento ou use a captura manual.' };
  return {stability,hint:stability<5?'Mantenha a câmera estável.':'Documento enquadrado.' };
}
function illumination(data,w,h) {
  // Coarse upper luminance quantile. Work array stays bounded regardless of image dimensions.
  const cols=12, rows=12, values=new Float32Array(cols*rows);
  for(let y=0;y<rows;y++) for(let x=0;x<cols;x++){
    const hist=new Uint16Array(32);
    const x0=Math.floor(x*w/cols),x1=Math.max(x0+1,Math.floor((x+1)*w/cols));
    const y0=Math.floor(y*h/rows),y1=Math.max(y0+1,Math.floor((y+1)*h/rows));
    const step=Math.max(1,Math.floor(Math.max(x1-x0,y1-y0)/24));
    let count=0;
    for(let j=y0;j<Math.min(y1,h);j+=step)for(let i=x0;i<Math.min(x1,w);i+=step){
      const z=(j*w+i)*4;
      hist[Math.min(31,Math.floor((data[z]*.2126+data[z+1]*.7152+data[z+2]*.0722)/8))]++;count++;
    }
    let seen=0,k=0;for(;k<31;k++){seen+=hist[k];if(seen>=count*.82)break;}
    values[y*cols+x]=k*8+4;
  }
  return (x,y)=>{
    const u=clamp((x+.5)*cols/w-.5,0,cols-1),v=clamp((y+.5)*rows/h-.5,0,rows-1);
    const i=Math.floor(u),j=Math.floor(v),e=Math.min(i+1,cols-1),f=Math.min(j+1,rows-1);
    return (1-(v-j))*(values[j*cols+i]*(1-(u-i))+values[j*cols+e]*(u-i))+
           (v-j)*(values[f*cols+i]*(1-(u-i))+values[f*cols+e]*(u-i));
  };
}
export function render({data,width,height},{corners=null,filter='original',rotation=0,brightness=0,contrast=0,maxSide=2200}={}) {
  if(corners && !validCorners(corners))throw new Error('Ajuste os cantos para formar um quadrilátero.');
  const points=corners?corners.map(([x,y])=>[x*(width-1),y*(height-1)]):[[0,0],[width-1,0],[width-1,height-1],[0,height-1]];
  const res = corners||Math.max(width,height)>maxSide ? outputSize(points,maxSide,1) : {w:width,h:height};
  const source = (!corners&&res.w===width&&res.h===height)?new Uint8ClampedArray(data):warp(data,width,height,points,res.w,res.h);
  const {w,h}=res;
  if (filter!=='original' || brightness || contrast) {
    const pixels=source.slice(), local=filter==='original'?null:illumination(pixels,w,h);
    const a=1+clamp(Number(contrast)||0,-1,1)*.45, d=clamp(Number(brightness)||0,-1,1)*48;
    const lum=i=>pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4,L=lum(i), bg=local?local(x,y):255;
      const span=Math.max(pixels[i],pixels[i+1],pixels[i+2])-Math.min(pixels[i],pixels[i+1],pixels[i+2]);
      const colorProtection=1-clamp(span/72,0,.82);
      const lamp=local?clamp((237-bg)*.45,-7,44)*colorProtection:0;
      const neighbors=(x&&x<w-1&&y&&y<h-1)?(lum(i-4)+lum(i+4)+lum(i-w*4)+lum(i+w*4))/4:L;
      const edge=L-neighbors;
      const detail=local?(Math.abs(edge)>6?clamp(edge*.14,-9,9):edge*-.12):0;
      const shift=lamp*clamp(L/100,.16,1)+detail;
      const mono=(L+shift-128)*a+128+d;
      for(let k=0;k<3;k++)source[i+k]=filter==='bw'?(mono>clamp(bg+lamp-29,105,215)?255:0):filter==='gray'?mono:(pixels[i+k]+shift-128)*a+128+d;
    }
  }
  return rotation ? rotate(source,w,h,rotation) : {data:source,w,h};
}
