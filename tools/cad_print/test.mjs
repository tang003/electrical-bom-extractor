import {strict as assert} from 'node:assert'
import {processDrawing,paperFor} from './engine.mjs'
import {sample} from './demo.mjs'
import {pdf} from './pdf.mjs'
import {listCadProjects,readProject,maxBytes} from './bom.mjs'
import {LibreDwg,Dwg_File_Type} from '@mlightcad/libredwg-web'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
const fixture=sample()
const rect=(x,y,w,h)=>({type:'LWPOLYLINE',flag:512,vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]})
fixture.entities.push(rect(-30,-30,1890,420),rect(0,0,420,297))
const a=processDrawing(fixture)
assert.deepEqual(a.pages.map(p=>p.number),[1,2,3,4])
assert.deepEqual(paperFor(a.pages[0],{paper:'A3',orientation:'portrait'}),[297,420])
const b=rect(0,0,297,210)
const lines=b.vertices.map((p,i)=>({type:'LINE',startPoint:p,endPoint:b.vertices[(i+1)%4]}))
const c=processDrawing({entities:[...lines,rect(330,0,297,210)]})
assert.equal(c.pages.length,2)
assert.equal(processDrawing({entities:lines.slice(0,2)}).warnings.length,1)
assert.throws(()=>processDrawing({entities:[]}))
assert.throws(()=>pdf([]))
const originalFetch=globalThis.fetch
try{
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,'/api/projects')
  assert.equal(options.credentials,'same-origin')
  return Response.json(['dwg','pdf','dxf'].map(source_format=>({source_format})))
 }
 assert.deepEqual((await listCadProjects()).map(p=>p.source_format),['dxf','dwg'])
 globalThis.fetch=async()=>new Response(null,{status:401})
 await assert.rejects(listCadProjects(),/登录/)
 let calls=0
 globalThis.fetch=async(url,options)=>{
  calls++
  assert.equal(url,'/api/projects/'+encodeURIComponent('proj_图纸')+'/source')
  assert.equal(options.mode,'same-origin')
  assert.equal(options.cache,'no-store')
  return new Response('example',{headers:{'Content-Disposition':"attachment; filename*=utf-8''"+encodeURIComponent('控制柜 1.DWG')}})
 }
 await assert.rejects(readProject('../other'),/编号/)
 assert.equal(calls,0)
 assert.equal((await readProject('proj_图纸')).name,'控制柜 1.DWG')
 for(const status of [401,403,404]){
  globalThis.fetch=async()=>new Response(null,{status})
  await assert.rejects(readProject('test'),/登录|权限/)
 }
 for(const [name,size] of [['drawing.pdf',50],['drawing.dxf',maxBytes+1]]){
  globalThis.fetch=async()=>new Response('example',{headers:{
   'Content-Disposition':'attachment; filename="'+name+'"','Content-Length':String(size)
  }})
  await assert.rejects(readProject('test'),/40 MB/)
 }
}finally{globalThis.fetch=originalFetch}
const pkg=dirname(createRequire(import.meta.url).resolve('@mlightcad/libredwg-web'))
const lib=await LibreDwg.create(resolve(pkg,'../wasm').replaceAll('\\','/'))
for(const file of process.argv.slice(2)){
 const dxf=/\.dxf$/i.test(file)
 const ptr=lib.dwg_read_data(readFileSync(file),dxf?Dwg_File_Type.DXF:Dwg_File_Type.DWG)
 const db=lib.convert(ptr);lib.dwg_free(ptr);db.fromDXF=dxf
 const {pages,warnings}=processDrawing(db)
 assert(pages.length>0&&pages.every(p=>p.ids.length>0))
 console.log(file, pages.length,'pages',warnings)
}
console.log('Tests passed')
