// SPDX-License-Identifier: GPL-3.0-only
// A page stores one losslessly deflated, bit-packed DeviceGray image.
// The width is padded to a byte boundary on each row as required by PDF.
export async function pack(canvas,mm){
 const w=canvas.width,h=canvas.height,stride=Math.ceil(w/8),bytes=new Uint8Array(stride*h);
 const ctx=canvas.getContext('2d');
 let ink=0;
 for(let sy=0;sy<h;sy+=192){
  let rows=Math.min(192,h-sy),data=ctx.getImageData(0,sy,w,rows).data,i=0;
  for(let y=sy;y<sy+rows;y++)for(let x=0;x<w;x++,i+=4){
   if(data[i]>172)bytes[y*stride+(x>>3)]|=128>>(x&7);else ink++
  }
 }
 if(ink<10)throw Error('发现空白页，请检查预览');
 const z=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
 return {w,h,mm,data:new Uint8Array(await new Response(z).arrayBuffer())}
}
export function pdf(pages){
 if(!pages.length)throw Error('请先选择图纸');
 const chunks=[],offsets=[0],enc=new TextEncoder();let pos=0;
 const write=s=>{let data=typeof s==='string'?enc.encode(s):s;chunks.push(data);pos+=data.length};
 const obj=(id,body)=>{offsets[id]=pos;write(id+' 0 obj\n'+body+'\nendobj\n')};
 write('%PDF-1.4\n%âãÏÓ\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>3+i*3+' 0 R').join(' ')+'] >>');
 pages.forEach(({w,h,mm,data},i)=>{
  const [a,b]=mm.map(m=>(m*72/25.4).toFixed(3)),n=3+i*3;
  const stream='q '+a+' 0 0 '+b+' 0 0 cm /Pic Do Q\n';
  obj(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+a+' '+b+'] /Resources << /XObject << /Pic '+(n+2)+' 0 R >> >> /Contents '+(n+1)+' 0 R >>');
  obj(n+1,'<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  offsets[n+2]=pos;
  write((n+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode /Length '+data.byteLength+' >>\nstream\n');
  write(data);write('\nendstream\nendobj\n')
 });
 const xref=pos;write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 offsets.slice(1).forEach(offset=>write(String(offset).padStart(10,'0')+' 00000 n \n'));
 write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'})
}
