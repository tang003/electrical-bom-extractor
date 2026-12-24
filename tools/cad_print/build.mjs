import {build} from 'esbuild'
import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {createRequire} from 'node:module'
import {dirname,resolve} from 'node:path'
const require=createRequire(import.meta.url)
const root=resolve(dirname(require.resolve('@mlightcad/libredwg-web')),'..')
async function bundle(file,format){
 const result=await build({bundle:true,platform:'browser',entryPoints:[file],external:['node:module','node:fs','node:path','node:url'],format,define:{'import.meta.url':'self.location.href','globalThis.process':'undefined'},minify:true,supported:{'template-literal':false},write:false,target:'es2022'})
 return result.outputFiles[0].text
}
const inline=s=>gzipSync(s,{level:9}).toString('base64')
const worker=await bundle('worker.mjs','iife'),app=await bundle('app.mjs','iife')
import {zipSync} from 'fflate'
const names=['README.md','COPYING','app.mjs','build.mjs','bom.mjs','demo.mjs','engine.mjs','worker.mjs','pdf.mjs','test.mjs','design.css','view.html','package.json','package-lock.json']
const sources=zipSync(Object.fromEntries(names.map(n=>[n,read(n)])),{level:9,mtime:new Date(2024,0,1)})
const html=read('view.html','utf8')
 .replace('/*CSS*/',()=>read('design.css','utf8'))
 .replace('SRC_DATA',()=>Buffer.from(sources).toString('base64'))
 .replace('WORKER_DATA',()=>worker.replace(/<\/script/gi,'<\\/script'))
 .replace('BINARY_DATA',()=>inline(read(resolve(root,'wasm/libredwg-web.wasm'))))
 .replace('/*APP*/',()=>app.replace(/<\/script/gi,'<\\/script'))
const output=process.argv.includes('--bom')?'../../frontend/cad-print.html':'index.html'
write(output,html)
console.log(output, Buffer.byteLength(html),'bytes')
