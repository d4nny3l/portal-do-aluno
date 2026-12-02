/* PDF structure adapted from Scancat by Nipun Batra, MIT. See LICENSE-SCANCAT-MIT.txt. */
const paper = Object.freeze({ a4: [595.28,841.89], carta: [612,792] });
const encoder = new TextEncoder();
export function box(size, orientation, width, height) {
  if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0)) throw new TypeError('Dimensões inválidas.');
  let [small,large] = Object.hasOwn(paper,size) ? paper[size] : [841.89 * Math.min(width,height) / Math.max(width,height),841.89];
  return (orientation === 'paisagem' || (orientation === 'auto' && width > height)) ? [large,small] : [small,large];
}
export function pdf(pages, size='a4', orientation='auto') {
  if (!pages.length || pages.length > 30) throw new RangeError('Quantidade de páginas inválida.');
  const objs = [null,null], ids = [];
  const text = s => encoder.encode(s);
  const add = (...p) => objs.push(p);
  const len = x => x instanceof Blob ? x.size : x.byteLength;
  for (const { jpeg, width, height } of pages) {
    if (!(jpeg instanceof Blob) || jpeg.type !== 'image/jpeg' || !jpeg.size) throw new TypeError('Imagem JPEG inválida.');
    const [pw,ph] = box(size,orientation,width,height);
    const scale = Math.min(pw/width,ph/height), w = width*scale, h = height*scale;
    const im = add(text('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.size+' >>\nstream\n'),jpeg,text('\nendstream'));
    const data = text('q '+[w,0,0,h,(pw-w)/2,(ph-h)/2].map(n=>n.toFixed(3)).join(' ')+' cm /Im0 Do Q');
    const stream = add(text('<< /Length '+data.length+' >>\nstream\n'),data,text('\nendstream'));
    ids.push(add(text('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw.toFixed(3)+' '+ph.toFixed(3)+'] /Resources << /XObject << /Im0 '+im+' 0 R >> >> /Contents '+stream+' 0 R >>')));
  }
  objs[0]=[text('<< /Type /Catalog /Pages 2 0 R >>')];
  objs[1]=[text('<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(x=>x+' 0 R').join(' ')+'] >>')];
  const parts = [text('%PDF-1.4\n'),Uint8Array.of(37,226,227,207,211,10)];
  let offset=parts.reduce((n,x)=>n+len(x),0);
  const offsets=objs.map((body,i)=>{
    const start=offset, p=[text((i+1)+' 0 obj\n'),...body,text('\nendobj\n')];
    parts.push(...p);
    offset+=p.reduce((n,x)=>n+len(x),0);
    return start;
  });
  const xref='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
  parts.push(text(xref+'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF\n'));
  return new Blob(parts,{type:'application/pdf'});
}
export function baseName(s) {
  return (String(s).normalize('NFC').replace(/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g,'_').trim().replace(/\.(pdf|jpe?g|png)$/i,'').replace(/^[. ]+|[. ]+$/g,'').slice(0,100) || 'SALTA Scan');
}
export function encode(canvas,type,quality) {
  return new Promise((resolve,reject) => canvas.toBlob(blob => {
    if (blob?.type === type) resolve(blob); else reject(new Error('Formato de imagem indisponível neste navegador.'));
  },type,quality));
}
