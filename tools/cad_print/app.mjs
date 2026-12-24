// SPDX-License-Identifier: GPL-3.0-only
import {sample,examples} from './demo.mjs'
import {paperFor} from './engine.mjs'
import {pdf} from './pdf.mjs'
import {listCadProjects,maxBytes,readProject} from './bom.mjs'
const $=id=>document.getElementById(id)
const paths={
 shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17h.01',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',fit:'M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 9h10v6H7z',expand:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',
 upload:'M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5',download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
 left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',land:'M2 5h20v14H2z',port:'M5 2h14v20H5z',
 reset:'M3 4v6h6M3 10a9 9 0 1 1 1 7',printer:'M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6zM17 11.5h1',
 pages:'M6 3h9l4 4v13H6zM14 3v5h5M3 7v16h12M9 12h7M9 15h5',list:'M4 5h16M4 12h16M4 19h16',close:'M6 6l12 12M6 18 18 6'
}
function icon(el,name){el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>icon(el,el.dataset.icon))
const defaults={paper:'A4',orientation:'auto',margin:7,dpi:450}
let opts={...defaults},docs=[],current=null,idCounter=0,zoom=1,stamp=0,busy=false,stop=false,worker,seq=0,pending=new Map(),starting,notifyTimer
let printUrls=[],blobWorkerURL,printCycle=0
const all=()=>docs.flatMap(d=>d.pages), selected=()=>all().filter(p=>p.checked)
function tip(msg,delay=4200){clearTimeout(notifyTimer);$('toast').textContent=msg;$('toast').hidden=false;notifyTimer=setTimeout(()=>$('toast').hidden=true,delay)}
function bytes(id){const raw=atob($(id).textContent.trim()),arr=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i);return arr}
let localMode=false,localQueue=Promise.resolve()
function rpc(args,transfer=[]){
 if(localMode){
  // Yield so the progress indicator and cancellation remain usable between pages.
  const task=localQueue.then(()=>new Promise(resolve=>setTimeout(resolve,0))).then(()=>window.cadLocalRun(args))
  localQueue=task.catch(()=>{})
  return task
 }
 const qid=++seq;
 return new Promise((ok,fail)=>{
  pending.set(qid,{ok,fail})
  try{worker.postMessage({qid,...args},transfer)}
  catch(e){pending.delete(qid);fail(e)}
 })
}
function stopWorker(error){
 if(worker){worker.onerror=worker.onmessage=worker.onmessageerror=null;worker.terminate();worker=null}
 for(const p of pending.values())p.fail(error)
 pending.clear()
}
async function startProcessor(){
 if(!globalThis.OffscreenCanvas||!globalThis.CompressionStream||!globalThis.DecompressionStream)throw Error('请使用新版 Edge 或 Chrome 打开')
 const data=bytes('binaryData')
 if(!localMode&&globalThis.Worker){
  let ready=false,timeout
  try{
   blobWorkerURL??=URL.createObjectURL(new Blob([$('workerData').textContent],{type:'text/javascript'}))
   const w=worker=new Worker(blobWorkerURL)
   w.onmessage=({data:{qid,value,error}})=>{
    const q=pending.get(qid);if(!q)return;pending.delete(qid);error?q.fail(Error(error)):q.ok(value)
   }
   w.onerror=w.onmessageerror=event=>{
    event.preventDefault()
    if(w!==worker)return
    const err=Error(ready?'后台解析器意外退出，请重新导入。将自动切换到页面内处理。':'浏览器无法启动后台解析器')
    stopWorker(err)
    if(ready){
     localMode=true;starting=null;docs=[];current=null;clearTimeout(timer);refresh();tip(err.message,9000)
    }
   }
   // Keep the original compressed bytes until the worker succeeds.
   await Promise.race([rpc({action:'init',bytes:data}),new Promise((_,fail)=>{
    timeout=setTimeout(()=>fail(Error('后台解析器启动超时')),12000)
   })])
   ready=true
   return
  }catch(e){stopWorker(e)}
  finally{clearTimeout(timeout)}
 }
 localMode=true
 try{await rpc({action:'init',bytes:data})}
 catch(e){throw Error('图纸解析器无法启动，请用新版 Edge 或 Chrome 重新打开。'+e.message)}
}
function init(){
 return starting??=startProcessor().catch(e=>{starting=null;throw e})
}

function begin(task){busy=true;stop=false;$('task').textContent=task;$('status').textContent='正在准备…';$('meter').removeAttribute('value');$('cancel').disabled=false;$('progress').showModal()}
function update(msg,n,total){$('status').textContent=msg;$('meter').max=total;$('meter').value=n}
function end(){busy=false;$('progress').close()}
$('progress').oncancel=e=>{e.preventDefault();$('cancel').click()}
let downloadController
$('cancel').onclick=()=>{stop=true;downloadController?.abort();$('cancel').disabled=true;$('status').textContent='完成当前步骤后取消…'}
async function load(files,projectId=null){
 if(busy)return;
 const demo=!files&&projectId===null;
 if(demo)files=[{name:'电气控制系统 · 示例',size:0}];
 if(!files.length&&projectId===null)return;
 $('sourceError').hidden=true
 begin(projectId!==null?'正在读取项目原图':demo?'正在打开示例':'正在识别图框')
 const errors=[];let added=[];
 try{
  if(projectId!==null){
   downloadController=new AbortController()
   try{files=[await readProject(projectId,downloadController.signal)]}
   finally{downloadController=null}
   if(stop)return
   $('task').textContent='正在识别完整原图的图框'
  }
  await init()
  for(const [index,f] of Array.from(files).entries()){
   if(stop)break;
   update(f.name+'　'+(index+1)+' / '+files.length,index,files.length)
   const kind=f.name.split('.').pop().toUpperCase(),id=++idCounter
   try{
    if(!demo&&!['DXF','DWG'].includes(kind))throw Error('请选择 DWG 或 DXF')
    if(f.size>maxBytes)throw Error('超过 40 MB')
    if(docs.some(d=>d.name===f.name&&d.size===f.size&&d.time===f.lastModified))throw Error('已在列表中')
    const buf=demo?null:await f.arrayBuffer();
    const res=await rpc({action:'load',id,kind,bytes:buf,db:demo?sample():null},buf?[buf]:[]);
    if(stop){await rpc({action:'remove',id});break}
    const doc={id,projectId,name:f.name,size:f.size,time:f.lastModified,demo,warnings:res.warnings}
    if(projectId!==null)doc.warnings.unshift('已重新识别完整原图，未沿用 BOM 选页。请核对待打印的图框。')
    doc.pages=res.pages.map((p,i)=>({...p,id,i,checked:true,doc,title:demo?examples[i]:'第 '+p.number+' 页'}))
    if(!demo&&docs[0]?.demo){await rpc({action:'remove',id:docs[0].id});docs=[]}
    docs.push(doc);added.push(doc)
   }catch(e){errors.push(f.name+' · '+e.message)}
  }
  current=added[0]?.pages[0]||current
  if(added.length||!current)refresh()
  if(errors.length&&projectId!==null)throw Error(errors[0])
  if(errors.length)tip(errors.slice(0,3).join(' / '),9000)
  else if(added.some(d=>d.warnings.length))tip('已识别 '+added.reduce((n,d)=>n+d.pages.length,0)+' 张图纸。请核对预览，详见输出设置中的提示。',6500)
  else if(!demo&&!stop)tip('已识别 '+added.reduce((n,d)=>n+d.pages.length,0)+' 张图纸，请核对预览和页序。')
 }catch(e){
  if(stop)return
  if(projectId!==null){
   $('sourceError').textContent=e instanceof TypeError?'无法读取原图，请检查网络后刷新页面。':e.message
   $('sourceError').hidden=false
   if(current)tip($('sourceError').textContent,8500)
  }else tip(e.message,8000)
 }
 finally{end()}
}
function node(parent,tag,cls,txt){
 const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;parent.appendChild(e);return e
}
function check(parent,items,title){
 const c=node(parent,'input');c.type='checkbox';c.setAttribute('aria-label',title);c.items=items;
 c.onclick=e=>e.stopPropagation();c.onchange=()=>{items.forEach(p=>p.checked=c.checked);summary()};return c
}
function summary(){
 const n=selected().length,total=all().length;
 $('count').textContent=total;$('chosen').textContent=n+' / '+total+' 张';
 $('save').disabled=$('print').disabled=!n;
 $('toggle').disabled=!total;$('toggle').textContent=n===total&&total?'取消全选':'全选';
 document.querySelectorAll('#list input').forEach(c=>{
  const len=c.items.filter(p=>p.checked).length;c.indeterminate=!!len&&len<c.items.length;c.checked=len===c.items.length
 })
 const warnings=docs.flatMap(d=>d.warnings.map(w=>d.name+' · '+w));
 $('warn').hidden=!warnings.length;$('warn').textContent=warnings.join(' ')
}
let thumbs=new IntersectionObserver(entries=>{
 for(const {isIntersecting,target:c} of entries){
  if(!isIntersecting)continue;
  thumbs.unobserve(c);const p=c.pg;
  rpc({action:'paint',id:p.id,page:p.i,opts:defaults,pixels:260}).then(b=>{
   c.width=b.width;c.height=b.height;c.getContext('2d').drawImage(b,0,0);b.close()
  }).catch(()=>{})
 }
},{root:$('list'),rootMargin:'90px'})
function refresh(){
 thumbs.disconnect();$('list').replaceChildren()
 for(const doc of docs){
  const file=node($('list'),'div','file');check(file,doc.pages,'选择文件 '+doc.name)
  node(file,'span','',doc.name).title=doc.name;
  const rm=node(file,'button','icon');rm.title='移除文件';rm.setAttribute('aria-label','移除 '+doc.name);icon(node(rm,'i'),'close')
  rm.onclick=()=>{
   docs=docs.filter(d=>d!==doc);if(current?.doc===doc)current=all()[0];rpc({action:'remove',id:doc.id}).catch(()=>{});refresh()
  }
  let prev=''
  for(let pg of doc.pages){
   if(pg.group&&pg.group!==prev){
    let g=node($('list'),'div','group'),ps=doc.pages.filter(p=>p.group===pg.group);
    check(g,ps,'选择 '+pg.group);node(g,'span','',pg.group);node(g,'small','',ps.length+' 张');prev=pg.group
   }
   let el=pg.el=node($('list'),'div','page');el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label','预览 '+pg.title);
   check(el,[pg],'选择 '+pg.title);
   const c=node(el,'canvas','thumb');c.pg=pg;thumbs.observe(c);
   const title=node(el,'div','name');node(title,'b','',pg.title);pg.info=node(title,'small');
   el.onclick=()=>{show(pg);document.body.classList.remove('rail')};
   el.onkeydown=e=>{if(e.target===el&&e.key==='Enter')el.click()}
  }
 }
 summary();show(current)
}
function show(pg){
 current=pg;zoom=1;
 $('empty').hidden=!!pg;$('sheet').hidden=$('pager').hidden=!pg;$('badge').hidden=!pg?.doc.demo;
 const list=all(),ix=list.indexOf(pg)
 for(const p of list){
  p.el.classList.toggle('on',p===pg)
  let [w,h]=paperFor(p,opts);p.info.textContent=opts.paper+' · '+(w>h?'横向':'纵向')
 }
 $('prev').disabled=ix<1;$('next').disabled=ix>=list.length-1;
 $('position').textContent=(ix+1)+' / '+list.length;
 $('caption').textContent=pg?[(pg.group||pg.doc.name),pg.title].join('　·　'):'';
 $('dimensions').textContent=pg?paperFor(pg,opts).join(' × ')+' mm':'';
 if(pg){pg.el.scrollIntoView({block:'nearest'});draw()}
}
let timer
function draw(){
 if(!current)return;
 const p=current,n=++stamp,v=$('viewport'),[w,h]=paperFor(p,opts);
 const st=getComputedStyle(v),s=Math.max(.05,Math.min((v.clientWidth-parseFloat(st.paddingLeft)*2)/w,(v.clientHeight-parseFloat(st.paddingBottom)-parseFloat(st.paddingTop))/h))*zoom;
 const pw=Math.round(w*s),ph=Math.round(h*s);
 Object.assign($('sheet').style,{width:pw+'px',height:ph+'px'});
 $('percent').textContent=Math.round(zoom*100)+'%';v.classList.toggle('zoomed',zoom>1);
 v.scrollLeft=(v.scrollWidth-v.clientWidth)/2;v.scrollTop=(v.scrollHeight-v.clientHeight)/2;
 clearTimeout(timer);timer=setTimeout(async()=>{
  try{
   const b=await rpc({action:'paint',id:p.id,page:p.i,opts,pixels:Math.max(1450,Math.min(4600,Math.round(Math.max(pw,ph)*Math.max(1.6,devicePixelRatio))))})
   if(n===stamp&&current===p){
    const c=$('paper');c.width=b.width;c.height=b.height;c.getContext('2d').drawImage(b,0,0)
   }b.close()
  }catch(e){if(n===stamp)tip(e.message)}
 },45)
}
new ResizeObserver(draw).observe($('board'))
function scale(f){zoom=f?Math.max(.5,Math.min(5,zoom*f)):1;draw()}
$('plus').onclick=()=>scale(1.25);$('minus').onclick=()=>scale(.8);$('percent').onclick=$('fit').onclick=()=>scale(0)
$('focus').onclick=()=>{document.body.classList.remove('rail');document.body.classList.toggle('focus');zoom=1}
$('showList').onclick=()=>document.body.classList.toggle('rail')
$('board').onclick=()=>document.body.classList.remove('rail')
$('viewport').onwheel=e=>{if(current){e.preventDefault();scale(e.deltaY>0 ? .85 : 1/.85)}}
let drag=null
$('viewport').onpointerdown=e=>{if(zoom<=1||e.pointerType==='touch')return;let v=$('viewport');drag=[e.clientX+v.scrollLeft,e.clientY+v.scrollTop];v.setPointerCapture(e.pointerId);v.classList.add('pan')}
$('viewport').onpointermove=e=>{if(drag){$('viewport').scrollLeft=drag[0]-e.clientX;$('viewport').scrollTop=drag[1]-e.clientY}}
$('viewport').onlostpointercapture=()=>{drag=null;$('viewport').classList.remove('pan')}
$('next').onclick=()=>show(all()[all().indexOf(current)+1]);$('prev').onclick=()=>show(all()[all().indexOf(current)-1])
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||['INPUT','SELECT'].includes(e.target.tagName))return;
 if(e.key==='ArrowLeft')$('prev').click();if(e.key==='ArrowRight')$('next').click()
 if(e.key==='Escape'&&document.body.matches('.rail,.focus')){
  e.preventDefault()
  document.body.classList.remove('rail','focus')
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'){e.preventDefault();$('print').click()}
})
$('toggle').onclick=()=>{let on=selected().length!==all().length;all().forEach(p=>p.checked=on);summary()}
$('help').onclick=()=>$('guide').showModal()
$('example').onclick=()=>load()
$('open').onclick=$('choose').onclick=$('drop').onclick=()=>$('files').click()
$('files').onchange=()=>{load(Array.from($('files').files));$('files').value=''}
document.addEventListener('dragover',e=>{e.preventDefault();if(!busy&&!document.querySelector('dialog[open]'))$('dropzone').hidden=false})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('dropzone').hidden=true})
document.addEventListener('drop',e=>{e.preventDefault();$('dropzone').hidden=true;if(!document.querySelector('dialog[open]'))load([...e.dataTransfer.files])})
function settings(){
 $('margin').value=opts.margin;$('mm').textContent=opts.margin+' mm';$('size').value=opts.paper
 for(let [name,k] of [['direction','orientation'],['quality','dpi']])for(let b of $(name).children){
  b.setAttribute('aria-pressed',String(opts[k])===b.dataset.val?'true':'false')
  b.onclick=()=>{opts[k]=k==='dpi'?+b.dataset.val:b.dataset.val;settings()}
 }
 show(current)
}
$('reset').onclick=()=>{opts={...defaults};settings()}
$('size').onchange=e=>{opts.paper=e.target.value;settings()}
$('margin').oninput=e=>{opts.margin=+e.target.value;$('mm').textContent=opts.margin+' mm';draw()}
function clearPrint(){
 printCycle++;
 $('printing').replaceChildren();printUrls.forEach(u=>URL.revokeObjectURL(u));printUrls=[];$('pageStyle').textContent='';document.body.classList.remove('prepared')
}
async function output(print){
 const chosen=selected();if(!chosen.length||busy)return;
 clearPrint();begin(print?'正在准备打印页面':'正在生成 PDF')
 const result=[],sheets=[];
 try{
  for(let [i,p] of chosen.entries()){
   if(stop)return;
   update((i+1)+' / '+chosen.length+'　'+p.title,i,chosen.length)
   const value=await rpc({action:'paint',id:p.id,page:p.i,opts:print?{...opts,dpi:300}:opts,mode:print?'print':'pdf'})
   if(stop)return;
   if(print){
    const [w,h]=paperFor(p,opts),url=URL.createObjectURL(value),img=node($('printing'),'img')
    printUrls.push(url);img.src=url;img.style.page=w>h?'wide':'tall';sheets.push(img)
   }else result.push(value);
  }
  if(print){
   $('pageStyle').textContent='@page { margin:0; size:'+opts.paper+' '+(sheets[0].style.page==='wide'?'landscape':'portrait')+' } @page wide {margin:0;size:'+opts.paper+' landscape} @page tall {margin:0;size:'+opts.paper+' portrait}'
   document.body.classList.add('prepared')
   for(const im of sheets){
    if(stop)return;
    if(!im.complete)await new Promise((ok,fail)=>{im.onload=ok;im.onerror=()=>fail(Error('打印图像生成失败'))})
    if(!im.naturalWidth)throw Error('页面载入失败，请尝试导出 PDF')
   }
   if(stop)return;
   $('printSummary').textContent=chosen.length+' 页 · '+opts.paper+' · 黑白 · 300 DPI'
   end();$('ready').showModal()
  }else{
   const url=URL.createObjectURL(pdf(result)),a=node(document.body,'a');
   a.href=url;a.download=(docs.length===1?docs[0].name.replace(/\.(dwg|dxf)$/i,''):'合并图纸')+'_'+opts.paper+'_'+chosen.length+'页.pdf'
   a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
   tip('已生成 '+chosen.length+' 页 PDF，已请求浏览器下载。')
  }
 }catch(e){tip(e.message,8500)}
 finally{if(print&&!$('ready').open)clearPrint();if(busy)end()}
}
$('save').onclick=()=>output(false);$('print').onclick=()=>output(true)
$('back').onclick=()=>{$('ready').close();clearPrint()}
$('ready').oncancel=clearPrint
$('confirmPrint').onclick=()=>{$('ready').close();window.print()}
window.addEventListener('afterprint',()=>{const cycle=printCycle;setTimeout(()=>{if(cycle===printCycle)clearPrint()},1000)})
settings()
refresh()
const localPrint=location.pathname==='/cad-print/local'
const projectPrint=location.pathname==='/cad-print'
if(localPrint||projectPrint){
 const panel=window.frameElement?.closest('dialog#cad-print-panel')
 const back=$('projects')
 if(localPrint){
  back.href='/login'
  $('projectHelp').textContent='无需登录即可打印本机 DWG / DXF，文件不会上传。要使用已保存的项目，请返回登录页登录。'
 }
 if(panel||localPrint){
  const label=localPrint?'返回登录页':panel.ownerDocument.getElementById('app')?'返回工作台':'返回图纸列表'
  back.querySelector('span').textContent=label
  back.title=label
  back.setAttribute('aria-label',label)
  if(panel)back.onclick=e=>{e.preventDefault();panel.close()}
 }
}else $('projects').hidden=true

// Only the signed-in route may request projects, including via URL fragments.
if(projectPrint){
 $('addProject').hidden=false
 $('addProject').onclick=async()=>{
  const list=$('projectOptions'),status=$('projectStatus')
  list.replaceChildren()
  status.textContent='正在读取项目…'
  $('projectPicker').showModal()
  try{
   const projects=await listCadProjects()
   status.textContent=projects.length?'选择一个项目，添加完整 CAD 原图。可多次添加。':'没有可用的 CAD 项目。可直接导入本机 DWG / DXF。'
   for(const project of projects){
    const loaded=docs.some(d=>d.projectId===project.project_id)
    const name=project.source_filename||project.pdf_filename
    const button=node(list,'button','',name+(loaded?' · 已添加':''))
    button.disabled=loaded
    button.onclick=()=>{
     $('projectPicker').close()
     load([],project.project_id)
    }
   }
  }catch(error){status.textContent=error.message}
 }
 const projectId=new URLSearchParams(location.hash.slice(1)).get('project')
 if(projectId!==null)load([],projectId)
}
