// SPDX-License-Identifier: GPL-3.0-only
import {createModule,LibreDwg,Dwg_File_Type} from '@mlightcad/libredwg-web'
import {processDrawing,paint,paperFor} from './engine.mjs'
import {pack} from './pdf.mjs'
const scenes=new Map()
let lib,queue=Promise.resolve();
async function run({action,id,bytes,kind,db,page,opts,pixels,mode}){
 if(action==='init'){
  const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  lib=LibreDwg.createByWasmInstance(await createModule({locateFile:n=>n,wasmBinary:new Uint8Array(raw),printErr:()=>{}}))
  return true
 }
 if(action==='remove'){scenes.delete(id);return true}
 if(action==='load'){
  let decodeWarning=false;
  if(!db){
   if(!bytes||bytes.byteLength<20)throw Error('文件为空或已损坏')
   if(kind==='DWG'&&String.fromCharCode(...new Uint8Array(bytes,0,4))!=='AC10')throw Error('文件头不符合 DWG 格式')
   let ptr;
   const previousWarn=console.warn;
   console.warn=(...args)=>{ if(/Open (dwg|dxf) file with error code/i.test(String(args[0])))decodeWarning=true; previousWarn(...args) };
   try{
    ptr=lib.dwg_read_data(bytes,Dwg_File_Type[kind]);
    if(!ptr)throw Error('格式无法解码');
    db=lib.convert(ptr);db.fromDXF=kind==='DXF'
   } catch {throw Error('无法读取图纸，请检查文件，或另存为 2013 版 DWG 后重试')}
   finally{console.warn=previousWarn;if(ptr)lib.dwg_free(ptr)}
  }
  const scene=processDrawing(db);
  if(decodeWarning)scene.warnings.push('解析器报告兼容性警告，请核对文字、符号和嵌入对象。');
  scenes.set(id,scene);
  return {pages:scene.pages.map(({ids,...meta})=>meta),warnings:scene.warnings}
 }
 const scene=scenes.get(id),pg=scene?.pages[page];
 if(!pg)throw Error('找不到这一页，请重新导入');
 const mm=paperFor(pg,opts),long=pixels||Math.round(Math.max(...mm)*opts.dpi/25.4);
 const canvas=new OffscreenCanvas(1,1);
 try{
  paint(canvas,scene,pg,{...opts,read:mode==='pdf'},long);
  if(mode==='pdf')return await pack(canvas,mm)
  if(mode==='print')return await canvas.convertToBlob({type:'image/png'})
  return canvas.transferToImageBitmap()
 }finally{canvas.width=1;canvas.height=1}
}
// Same bundle runs in a classic Worker or directly in the page.
if(typeof document!=='undefined')self.cadLocalRun=run
else self.onmessage=({data})=>{
 queue=queue.then(async()=>{
  try{
   const value=await run(data);
   self.postMessage({qid:data.qid,value},value instanceof ImageBitmap?[value]:value?.data?[value.data.buffer]:[])
  }catch(e){self.postMessage({qid:data.qid,error:e?.message||'图纸处理失败'})}
 })
}
