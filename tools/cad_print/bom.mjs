// SPDX-License-Identifier: GPL-3.0-only
export const maxBytes=40*1024*1024

export async function listCadProjects(){
 const res=await fetch('/api/projects',{mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store'})
 if(res.status===401)throw Error('登录已失效，请重新登录。')
 if(!res.ok)throw Error('无法读取项目列表，请稍后重试。')
 const projects=await res.json()
 return projects.filter(p=>['dwg','dxf'].includes(p.source_format)).reverse()
}

// Use the existing authenticated download endpoint. Never accept a URL from the fragment.
export async function readProject(id,signal){
 if(!/^[\p{L}\p{N}_-]+$/u.test(id))throw Error('项目编号无效，请从图纸列表重新打开。')
 const res=await fetch('/api/projects/'+encodeURIComponent(id)+'/source',{
  mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',signal
 })
 if(res.status===401)throw Error('登录已失效，请重新登录后从图纸列表打开。')
 if(res.status===403||res.status===404)throw Error('原图不存在或没有访问权限，请返回图纸列表核对。')
 if(!res.ok)throw Error('项目原图读取失败，请稍后重试。')
 const header=res.headers.get('Content-Disposition')||''
 const encoded=header.match(/filename\*=utf-8''([^;]+)/i)
 const name=encoded?decodeURIComponent(encoded[1]):header.match(/filename="([^"]+)"/i)?.[1]
 if(!/\.(dwg|dxf)$/i.test(name||'')||Number(res.headers.get('Content-Length'))>maxBytes){
  await res.body?.cancel()
  throw Error('仅支持不超过 40 MB 的 DWG 或 DXF 原图。')
 }
 const blob=await res.blob()
 if(blob.size>maxBytes)throw Error('原图超过 40 MB，请拆分后再导入。')
 return new File([blob],name)
}
