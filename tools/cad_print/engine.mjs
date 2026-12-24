// SPDX-License-Identifier: GPL-3.0-only
// All scene coordinates are in model space; convert to paper only in paint().
const TAU=Math.PI*2,I=[1,0,0,1,0,0],origin={x:0,y:0};
const apply=(m,p)=>[m[0]*p.x+m[2]*p.y+m[4],m[1]*p.x+m[3]*p.y+m[5]];
function mul([a,b,c,d,e,f],[g,h,i,j,k,l]){
 return [a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f]
}
function transform(m,p,base,angle,sx,sy){
 const c=Math.cos(angle),s=Math.sin(angle);
 return mul(m,[c*sx,s*sx,-s*sy,c*sy,p.x-base.x*c*sx+base.y*s*sy,p.y-base.x*s*sx-base.y*c*sy])
}
const bounds=pts=>{
 let x=Infinity,y=x,r=-x,t=-x;
 for(let i=0;i<pts.length;i+=2){x=Math.min(x,pts[i]);y=Math.min(y,pts[i+1]);r=Math.max(r,pts[i]);t=Math.max(t,pts[i+1])}
 return {x,y,r,t,w:r-x,h:t-y}
}
const within=(b,x,y)=>x>=b.x&&x<=b.r&&y>=b.y&&y<=b.t;
const centerIn=(a,b)=>within(b,(a.r+a.x)/2,(a.t+a.y)/2);
const touches=(a,b)=>a.x<=b.r&&a.r>=b.x&&a.y<=b.t&&a.t>=b.y;
const area=b=>b.w*b.h;
const clean=s=>String(s||'').replace(/\\U\+([\da-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
 .replace(/\\[fFHWACcQTptqa][^;\\]*;/g,'').replace(/\\S([^;]*);/g,(_,a)=>a.replace(/[\^#]/g,'/'))
 .replace(/\\[P]|\\X|\^J|\r\n?/g,'\n').replace(/\\[LlOoKk]|[{}]/g,'').replace(/\\~/g,' ')
 .replace(/%%d/gi,'°').replace(/%%p/gi,'±').replace(/%%c/gi,'Ø').replace(/%%[uo]/gi,'').replace(/\t/g,'    ');
function arc(v,c,r,a,b,ccw=true,ry=r,tilt=0){
 if(!c||!(r>0))return;
 let span=b-a;if(ccw&&span<=0)span+=TAU;if(!ccw&&span>=0)span-=TAU;
 const n=Math.max(4,Math.min(128,Math.ceil(Math.abs(span)*14))),u=Math.cos(tilt),w=Math.sin(tilt);
 for(let i=0;i<=n;i++){const t=a+span*i/n,x=r*Math.cos(t),y=ry*Math.sin(t);v.push({x:c.x+x*u-y*w,y:c.y+x*w+y*u})}
}
function poly(pts,closed){
 const v=[];for(let i=0;i<pts.length;i++){
  let p=pts[i],q=pts[(i+1)%pts.length],k=p.bulge;
  v.push(p);if(!k||(!closed&&i+1===pts.length))continue;
  const d=(1/k-k)/4,c={x:(p.x+q.x)/2-(q.y-p.y)*d,y:(p.y+q.y)/2+(q.x-p.x)*d};
  let a=Math.atan2(p.y-c.y,p.x-c.x);arc(v,c,Math.hypot(p.x-c.x,p.y-c.y),a,a+4*Math.atan(k),k>0)
 }return v
}
function spline(e){
 const p=e.controlPoints||[],k=e.knots,d=e.degree;
 if(!p.length)return e.fitPoints||[];
 if(!k||d>9||d<1||k.length<p.length+d+1)return p;
 const out=[];
 for(let j=d;j<p.length;j++){
  if(k[j+1]<=k[j])continue;
  for(let s=0;s<6;s++){
   const u=k[j]+(k[j+1]-k[j])*s/6;
   const a=p.slice(j-d,j+1).map(({x,y},i)=>{let w=e.weights?.[j-d+i]||1;return [x*w,y*w,w]});
   for(let l=1;l<=d;l++)for(let i=d;i>=l;i--){
    const index=i+j-d,t=(u-k[index])/(k[index+d+1-l]-k[index]||1);
    for(let h=0;h<3;h++)a[i][h]=a[i-1][h]*(1-t)+a[i][h]*t
   }out.push({x:a[d][0]/a[d][2],y:a[d][1]/a[d][2]})
  }
 }out.push(p.at(-1));return out
}
// Extract a cached 24-bit DIB from an embedded OLE object. Never execute OLE.
function dib(hex){
 if(!hex||hex.length>32e6)return;
 const data=Uint8Array.from(hex.match(/../g)||[],s=>parseInt(s,16)),v=new DataView(data.buffer);
 for(let i=data.length-40;i>=0;i--){
  if(data[i]!==40||v.getUint32(i,true)!==40||v.getUint32(i+12,true)!==1572865||v.getUint32(i+16,true))continue;
  const w=v.getUint32(i+4,true),h=v.getUint32(i+8,true),stride=(w*3+3)&~3;
  if(!w||!h||w>4096||h>4096||w*h>3e6||i+40+h*stride>data.length)continue;
  const pixels=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=i+40+(h-1-y)*stride+x*3;pixels[y*w+x]=(data[a]+2*data[a+1]+data[a+2])/4}
  return {pixels,w,h}
 }
}
function flatten(db){
 const table=k=>db.tables?.[k]?.entries||[],blocks=new Map(),layers=new Map(table('LAYER').map(l=>[l.name,l]));
 for(let b of table('BLOCK_RECORD')){blocks.set(b.handle,b);blocks.set(b.name,b)}
 const model=table('BLOCK_RECORD').find(b=>/^\*model_space$/i.test(b.name));
 const ltypes=new Map(table('LTYPE').map(l=>[l.name,l.pattern?.map(a=>Math.abs(a.elementLength))]));
 const shapes=[],rects=[],lines=[],notes=[],unsupported=new Set();let count=0;
 const walk=(entities,mat,depth=0,layer='0')=>{
  if(depth>12)throw Error('块嵌套过深，请先在 CAD 中清理图纸');
  for(const e of entities||[]){
   if(++count>1600000)throw Error('图元过多，请拆分后导入');
   const name=e.layer==='0'?layer:e.layer,l=layers.get(name),type=e.type;
   if(e.isVisible===false||l?.off||l?.frozen||(l?.plotFlag===0&&!db.fromDXF)||/^defpoints$/i.test(name))continue;
   let m=mat;
   if(e.extrusionDirection?.z<-.999&&['ARC','CIRCLE','LWPOLYLINE','TEXT','INSERT','SOLID'].includes(type))m=mul(mat,[-1,0,0,1,0,0]);
   if(['INSERT','MINSERT','DIMENSION','ACAD_TABLE'].includes(type)){
    const b=blocks.get(e.name||e.blockRecordHandle);
    if(!b?.entities?.length){unsupported.add('未解析的块或标注');continue}
    const pos=e.insertionPoint||e.startPoint||origin;
    for(let row=0;row<(e.rowCount||1);row++)for(let col=0;col<(e.columnCount||1);col++){
     if(row>1000||col>1000)throw Error('阵列过大');
     const base=b.basePoint||origin,dx=col*(e.columnSpacing||0),dy=row*(e.rowSpacing||0);
     const child=transform(m,pos,{x:base.x-dx/(e.xScale||1),y:base.y-dy/(e.yScale||1)},e.rotation||0,e.xScale||1,e.yScale||1);
     walk(b.entities,child,depth+1,name)
    }
    if(e.attribs?.length)walk(e.attribs.filter(a=>a&&typeof a==="object"),m,depth+1,name);
    continue
   }
   if(type==='OLE2FRAME'){
    let img=dib(e.binaryData);
    if(img&&e.leftUpPoint&&e.rightDownPoint)shapes.push({b:bounds([...apply(m,e.leftUpPoint),...apply(m,e.rightDownPoint)]),img});
    else unsupported.add('部分嵌入对象');continue
   }
   if(['TEXT','MTEXT','ATTRIB','ATTDEF'].includes(type)){
    if(e.flags&1)continue;
    const a=e.text&&typeof e.text==='object'?e.text:e,mt=type==='MTEXT',str=clean(a.text||(!depth?e.tag:''));
    if(!str.trim()||!(a.textHeight>0))continue;
    let p=mt?a.insertionPoint:((a.halign||a.valign)&&a.endPoint&&![3,5].includes(a.halign)?a.endPoint:a.startPoint);
    if(!p)continue;
    const rot=mt&&a.direction?Math.atan2(a.direction.y,a.direction.x):(a.rotation||0);
    const tr=transform(m,p,origin,rot,1,1),sx=Math.hypot(tr[0],tr[1]),sy=Math.hypot(tr[2],tr[3]);
    const x=tr[4],y=tr[5],h=a.textHeight*sy*(mt?Math.min(4,Math.max(.25,Number(/^[{ ]*\\H([.\d]+)x;/i.exec(a.text)?.[1])||1)):1),ap=(a.attachmentPoint||1)-1;
    const text={str,x,y,h,rot:Math.atan2(tr[1],tr[0]),scale:(a.xScale||1)*sx/sy,
     align:mt?ap%3:([1,4].includes(a.halign)?1:a.halign===2?2:0),
     vert:mt?Math.floor(ap/3):a.valign===3?0:a.valign===2?1:2,
     mw:mt?(a.rectWidth||0)*sx:0,tw:mt?(a.extentsWidth||0)*sx:0,th:mt?(a.extentsHeight||0)*sy:0,
     space:a.lineSpacing||1,mt,style:a.styleName};
    shapes.push({b:bounds([x,y]),text});notes.push(text);continue
   }
   const stroke=e.lineType&& !/^by/i.test(e.lineType)?e.lineType:l?.lineType;
   const dash=ltypes.get(stroke),factor=(db.header?.LTSCALE||1)*(e.lineTypeScale||1);
   function add(v,closed=false,fill=false,width=0,frame=false){
    if(v.length<2||v.some(p=>!p))return;
    let pts=[];for(let p of v)pts.push(...apply(m,p));
    const b=bounds(pts);if(!Number.isFinite(b.w+b.h))return;
    shapes.push({pts,b,closed,fill,width:width*Math.hypot(m[0],m[1]),dash:dash?.length?dash.map(t=>t*factor):null,detail:depth>0});
    if(frame&&[4,5].includes(v.length)&&b.w>0&&b.h>0){
     let mask=0;for(let i=0;i<pts.length;i+=2){
      let u=(pts[i]-b.x)/b.w,f=(pts[i+1]-b.y)/b.h;
      if(Math.min(u,1-u)<.002&&Math.min(f,1-f)<.002)mask|=1<<(Math.round(u)+2*Math.round(f))
     }if(mask===15)rects.push(b)
    }
    if(type==='LINE'&&depth<=1&&(b.h<1e-6||b.w<1e-6))lines.push(b)
   }
   let v=[];
   switch(type){
    case 'LINE':add([e.startPoint,e.endPoint]);break;
    case 'LWPOLYLINE':case 'POLYLINE':case 'POLYLINE_2D':{
     const closed=!!(e.flag&513||e.closed||e.isClosed);
     add(poly(e.vertices||[],closed),closed,false,e.constantWidth||e.vertices?.[0]?.startWidth||0,true);break}
    case 'CIRCLE':case 'ARC':arc(v,e.center,e.radius,e.startAngle||0,e.endAngle??TAU);add(v,type==='CIRCLE');break;
    case 'ELLIPSE':{const p=e.majorAxisEndPoint,r=Math.hypot(p.x,p.y);arc(v,e.center,r,e.startAngle||0,e.endAngle??TAU,true,r*e.axisRatio,Math.atan2(p.y,p.x));add(v);break}
    case 'SOLID':case 'TRACE':case '3DFACE':add([e.corner1,e.corner2,e.corner4||e.corner3,e.corner3],true,type!=='3DFACE');break;
    case 'LEADER':add(e.vertices||[]);break;
    case 'SPLINE':add(spline(e));break;
    case 'HATCH':
     for(const path of e.boundaryPaths||[]){
      v=path.vertices?poly(path.vertices,true):[];
      for(let a of path.edges||[]){
       if(a.type===2)arc(v,a.center,a.radius,a.startAngle,a.endAngle,!!a.isCCW);
       else if(a.startPoint&&a.endPoint)v.push(a.startPoint,a.endPoint)
      }add(v,true,!!e.solidFill)
     }break;
    case 'VIEWPORT':case 'POINT':case 'SEQEND':case 'ENDBLK':case 'BLOCK':break;
    default:unsupported.add(type||'未知图元')
   }
  }
 };
 walk(model?.entities?.length?model.entities:db.entities,I);
 if(!shapes.length)throw Error('模型空间中没有可见的二维图元');
 return {shapes,rects,notes,lines,unsupported:[...unsupported]}
}


// Look for four independent LINEs as well as closed polylines and block geometry.
function lineBoxes(lines){
 const horizontals=new Map(),verticals=new Set(),out=[],k=a=>a.toFixed(4);
 for(let a of lines){
  if(a.h<1e-6&&a.w>0){
   const key=k(a.x)+','+k(a.r);
   if(!horizontals.has(key))horizontals.set(key,[]);
   horizontals.get(key).push(a)
  }else if(a.h>0)verticals.add([a.x,a.y,a.t].map(k).join(','))
 }
 for(let group of horizontals.values()){
  group.sort((a,b)=>a.y-b.y);
  for(let i=0;i<group.length;i++)for(let j=i+1;j<Math.min(i+120,group.length);j++){
   let a=group[i],t=group[j].y;
   if(t-a.y>a.w*2.5)break;
   if(t-a.y<a.w*.24)continue;
   if([a.x,a.r].every(x=>verticals.has([x,a.y,t].map(k).join(','))))out.push(bounds([a.x,a.y,a.r,t]))
  }
 }return out
}
const pageRe=/第\s*(\d+)\s*页/i,totalRe=/共\s*(\d+)\s*页/i;
function detect({shapes,rects,notes,lines}){
 const unique=new Map();
 for(let a of [...rects,...lineBoxes(lines)]){
  const ratio=Math.max(a.w/a.h,a.h/a.w);
  if(ratio>=1.07&&ratio<=4.1)unique.set([a.x,a.y,a.r,a.t].map(v=>v.toFixed(4)).join(','),a)
 }
 const candidates=[...unique.values()].sort((a,b)=>area(b)-area(a));
 // A surrounding group frame may contain several distinct sheet rectangles.
 const inner=candidates.slice(0,5000).filter(b=>Math.abs(Math.log(Math.max(b.w/b.h,b.h/b.w)/Math.SQRT2))<.075);
 const numbered=notes.filter(t=>pageRe.test(t.str)),max=area(candidates[0]||{})||0;
 let hits=[];
 for(let a of candidates.slice(0,5000)){
  if(area(a)<max*.00005)break;
  if(hits.some(b=>centerIn(a,b)&&area(a)<area(b)*1.02))continue;
  const pages=numbered.filter(n=>within(a,n.x,n.y));
  if(new Set(pages.map(p=>pageRe.exec(p.str)[1])).size>1)continue;
  if(!pages.length||pages.length>1){
   const nested=inner.filter(b=>area(b)<area(a)*.51&&area(b)>area(a)*.012&&within(a,b.x,b.y)&&within(a,b.r,b.t));
   if(nested.length>1&&nested.some(b=>area(b)>.024*area(a)&&!touches(nested[0],b)&&area(b)>.65*area(nested[0])))continue
  }
  const nearIso=Math.abs(Math.log(Math.max(a.w/a.h,a.h/a.w)/Math.SQRT2))<.065;
  if(!nearIso&&!pages.length&&area(a)<max*.004)continue;
  const txt=notes.filter(n=>within(a,n.x,n.y));
  const titles=txt.filter(n=>/图号|图名|项目编号|制图|设计|审核|比例|绘图|图纸|工程名称|drawing\s*(?:no|title)|sheet\s*\d+/i.test(n.str));
  if(!pages.length&&!titles.length&&(!nearIso||txt.length<2)&&notes.length>0&&area(a)<max*.05)continue;
  if(!pages.length&&!titles.length&&notes.length===0&&!nearIso&&area(a)<max*.05)continue;
  const id=txt.find(n=>/^(?:[左右]\s*)?[A-Z]{0,6}\d{1,6}[-_][\w.-]{2,40}$/i.test(n.str.trim())&&n.y<a.y+.23*a.h);
  const total=txt.map(n=>totalRe.exec(n.str)).find(Boolean);
  hits.push({...a,number:pages.length?+pageRe.exec(pages[0].str)[1]:null,total:total?+total[1]:null,group:id?.str.trim()||'',titled:titles.length>0})
 }
 let reliable=hits.filter(f=>f.number!==null||f.titled);
 if(reliable.length){
  let med=reliable.map(area).sort((a,b)=>a-b)[Math.floor(reliable.length/2)];
  hits=hits.filter(f=>f.number!==null||(f.titled&&area(f)>med*.03)||area(f)>med*.40&&area(f)<med*3)
 }else hits=hits.filter(f=>area(f)>=area(hits[0])*.06);
 let fallback=!hits.length;
 if(fallback){
  const a=shapes.reduce((acc,{b})=>[Math.min(acc[0],b.x),Math.min(acc[1],b.y),Math.max(acc[2],b.r),Math.max(acc[3],b.t)],[Infinity,Infinity,-Infinity,-Infinity]);
  const b=bounds(a);if(!(b.w>0&&b.h>0))throw Error('无法确定图纸范围');hits=[b]
 }
 const rows=[];
 for(let b of hits.sort((a,b)=>(b.y+b.t)-(a.y+a.t))){
  const y=(b.y+b.t)/2;let row=rows.find(q=>Math.abs(q.y-y)<.48*Math.max(q.h,b.h));
  if(!row){row={y,h:b.h,items:[]};rows.push(row)}row.items.push(b)
 }
 hits=rows.flatMap(row=>row.items.sort((a,b)=>a.x-b.x));
 if(hits.length>400)throw Error('候选图框超过 400 个，请拆分图纸后重试');
 const warnings=[];
 if(fallback)warnings.push('未找到独立图框，已按整个模型范围显示，请检查后再输出。');
 const pages=hits.map((b,j)=>{
  const list=[];
  for(let i=0;i<shapes.length;i++){
   const s=shapes[i];if(touches(s.b,b)&&(s.text||centerIn(s.b,b)||area(s.b)<area(b)*1.01))list.push(i)
  }
  return {box:b,number:b.number??j+1,group:b.group||'',ids:new Uint32Array(list)}
 });
 for(let group of new Set(hits.map(b=>b.group))){
  const g=hits.filter(b=>b.group===group),total=g[0]?.total;
  if(total&&total!==g.length)warnings.push((group||'图纸')+' 标注共 '+total+' 页，检测到 '+g.length+' 页，请核对。')
 }
 return {pages,warnings}
}
export function processDrawing(db){
 const scene=flatten(db), {pages,warnings}=detect(scene);
 if(scene.unsupported.length)warnings.push('以下内容可能未显示：'+scene.unsupported.slice(0,6).join('、'));
 return {shapes:scene.shapes,pages,warnings}
}
const norm=s=>Array.from(s).reduce((n,c)=>n+(/[^\x00-\xff]/.test(c)?1:.52),0);
function textLines(t){
 if(t.lines)return t.lines;
 let lines=t.str.split('\n'),h=t.h;
 if(t.mt&&t.mw>0&&t.th>1.65*t.h){
  const max=Math.max(1,t.mw/(h*1.3*t.scale));
  lines=lines.flatMap(line=>{
   if(norm(line)<max*1.06||!/[^\x00-\xff]/.test(line))return [line];
   let out=[],s='',length=0;
   for(let word of line.match(/[a-zA-Z0-9#._+-]+|./gu)||[]){
    const w=norm(word);if(s&&length+w>max*1.035){out.push(s);s='';length=0}
    s+=word;length+=w
   }out.push(s);return out
  })
 }
 return t.lines=lines
}
function drawText(ctx,t){
 const {x,y,rot,h,mt}=t,ls=textLines(t);
 if(!(h>0)||!Number.isFinite(h)||!ls.length)return;
 const count=ls.length,step=count>1&&t.th>h*1.6?Math.min((t.mw<3*h?1.52:1.8)*h,Math.max(1.25*h,(t.th-1.26*h)/(count-1))):h*1.61*t.space;
 const font=/仿宋/.test(t.style)?'FangSong, SimSun':/宋|标准|Standard/i.test(t.style)?'SimSun, "Songti SC"':'Arial';
 ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(h/100,-h/100);
 ctx.font='124px '+font+', "Microsoft YaHei", sans-serif';ctx.textAlign=['left','center','right'][t.align]||'left';ctx.textBaseline='alphabetic';
 const offset=(1+(count-1)*step/h)*t.vert/2;
 let factor=t.scale;
 if(mt&&t.tw>0){
  const widest=Math.max(...ls.map(l=>ctx.measureText(l).width),1);
  factor=Math.min(factor*1.07,Math.max(factor*.62,t.tw*100/h/widest))
 }
 ctx.scale(factor,1);
 for(let j=0;j<count;j++)ctx.fillText(ls[j],0,100*(.91-offset+j*step/h));
 ctx.restore()
}
export function paperFor(pg,opts){
 let [w,h]=opts.paper==='A3'?[420,297]:opts.paper==='A5'?[210,148]:[297,210];
 if(opts.orientation==='portrait'||(opts.orientation==='auto'&&pg.box.h>pg.box.w))[w,h]=[h,w];
 return [w,h]
}
export function paint(canvas,scene,pg,opts,longSide){
 const [w,h]=paperFor(pg,opts),b=pg.box,z=longSide/Math.max(w,h),margin=+opts.margin;
 canvas.width=Math.round(w*z);canvas.height=Math.round(h*z);
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:!!opts.read});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 const scale=Math.min((w-margin*2)/b.w,(h-margin*2)/b.h);
 ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(z*scale,-z*scale);ctx.translate(-(b.x+b.r)/2,-(b.y+b.t)/2);
 ctx.beginPath();ctx.rect(b.x-.35/scale,b.y-.35/scale,b.w+.7/scale,b.h+.7/scale);ctx.clip();
 ctx.strokeStyle=ctx.fillStyle='#000';ctx.lineCap=ctx.lineJoin='round';
 let prev=-1,pending=0,dashed=false;
 const flush=()=>{if(pending)ctx.stroke();ctx.beginPath();pending=0};
 for(let ix of pg.ids){
  const s=scene.shapes[ix],v=s.pts;
  if(s.text){drawText(ctx,s.text);continue}
  if(s.img){
   const {w:iw,h:ih,pixels}=s.img;
   for(let y=0;y<ih;y++)for(let x=0;x<iw;x++)if(pixels[y*iw+x]<185)
    ctx.fillRect(s.b.x+x*s.b.w/iw,s.b.t-y*s.b.h/ih,s.b.w/iw*1.2,-s.b.h/ih*1.2);
   continue
  }
  const lw=Math.max(Math.max(s.detail ? .085 : .15,.75/z)/scale,s.width||0);
  if(prev!==lw||pending>=800||s.fill||s.dash||dashed){
   flush();ctx.lineWidth=prev=lw;
   if(dashed||s.dash)ctx.setLineDash(s.dash||[]);dashed=!!s.dash
  }
  ctx.moveTo(v[0],v[1]);for(let k=2;k<v.length;k+=2)ctx.lineTo(v[k],v[k+1]);
  if(s.closed)ctx.closePath();
  if(s.fill){ctx.fill();ctx.beginPath()}else pending++
 }
 flush();return canvas
}
