// Original schematic examples for the empty workspace. No customer drawings included.
export const examples=['电机主回路','直流控制回路','端子接线图','设备布置图']
export function sample(){
 const entities=[]
 examples.forEach((title,i)=>{
  const p=(x,y)=>({x:x+460*i,y:297-y})
  const add=(type,props)=>entities.push({type,...props})
  const line=(x,y,r,t)=>add('LINE',{startPoint:p(x,y),endPoint:p(r,t)})
  const rect=(x,y,w,h)=>add('LWPOLYLINE',{flag:512,vertices:[p(x,y),p(x+w,y),p(x+w,y+h),p(x,y+h)]})
  const circle=(x,y,r)=>add('CIRCLE',{center:p(x,y),radius:r})
  const txt=(x,y,text,textHeight=3.2,halign=1)=>add('TEXT',{startPoint:p(x,y),endPoint:p(x,y),halign,valign:2,text:String(text),textHeight,styleName:'Arial'})
  const dot=(x,y)=>add('SOLID',{corner1:p(x-1,y-1),corner2:p(x+1,y-1),corner3:p(x-1,y+1),corner4:p(x+1,y+1)})
  rect(0,0,420,297);rect(5,5,410,287);line(5,17,415,17);line(5,261,415,261)
  for(let j=0;j<10;j++){line(5+j*41,5,5+j*41,17);txt(25.5+j*41,11,j+1,3)}
  for(let x of [112,180,316,372])line(x,261,x,292)
  for(let j of [271,281])line(112,j,180,j)
  line(140,261,140,292);line(316,276,415,276)
  txt(58,273,'电气控制系统',5.8);txt(58,284,'ELECTRICAL   SYSTEM',2.7)
  ;['设计','审核','版本'].forEach((x,j)=>{txt(126,266+10*j,x,2.8);txt(160,266+j*10,['DEMO','—','A.01'][j],3)})
  txt(248,272,title,5.7);txt(248,284,'ELEC-0'+(i+1),3.5);txt(344,269,'示例图纸');txt(344,284,'共 4 页');txt(393,269,'A4');txt(393,284,'第 '+(i+1)+' 页')
  if(i===0){
   ;['L1','L2','L3','PE'].forEach((s,j)=>{let y=40+j*7;txt(20,y,s);line(27,y,393,y);line(389,y-1.7,393,y);line(389,y+1.7,393,y)})
   for(let j=0;j<4;j++){
    const x=64+96*j
    for(let k=-1;k<=1;k++){
     const u=x+k*10,top=47+k*7;dot(u,top);line(u,top,u,85)
     for(let y of [85,126]){
      circle(u,y,1.2);line(u,y+12,u-5,y+1);circle(u,y+12,1.2);line(u,y+13,u,y+41)
     }
     rect(u-2.5,150,5,11);line(u-2,160,u+2,151);line(u,167,u,213+Math.abs(k)*3);circle(u,184,1.65)
     txt(u+3,193,['U','V','W'][k+1],2.8)
    }
    for(let y of [91,132])for(let u=x-15;u<x+12;u+=4)line(u,y,u+2,y)
    txt(x-25,89,'QF'+(j+1));txt(x-25,96,[16,16,10,6][j]+' A',2.9);txt(x-25,130,'KM'+(j+1));txt(x-25,155,'FR'+(j+1));txt(x-25,184,'X'+(j+1))
    circle(x,229,16);txt(x,226,'M',7);txt(x,236,'3~',4)
    line(x+22,61,x+22,229);dot(x+22,61);line(x+16,229,x+22,229)
    txt(x,252,['送风机','排风机','循环泵','冷却泵'][j]+'    '+['5.5','5.5','2.2','1.5'][j]+' kW',3.6)
   }
  }else if(i===1){
   line(24,43,399,43);line(24,231,399,231);txt(38,35,'+24V');txt(36,240,'0V')
   for(let j=0;j<6;j++){
    const x=50+j*64;dot(x,43);dot(x,231);line(x,43,x,85);circle(x,85,1.4);line(x,104,x-8,85);circle(x,104,1.4);line(x,105,x,186);rect(x-9,186,18,15);line(x-9,201,x+9,186);line(x,201,x,231);txt(x+15,92,'SB'+j);txt(x+20,194,'KA'+j)
   }
  }else if(i===2){
   for(let j=0;j<3;j++){
    const y=47+72*j;txt(32,y-8,'X'+(j+1));rect(28,y,364,43)
    for(let k=0;k<14;k++){const x=28+k*26;line(x,y,x,y+43);txt(x+13,y+7,k+1);txt(x+13,y+21,100*(j+1)+k);txt(x+13,y+35,'KA'+(j*14+k+1))}
    line(28,y+14,392,y+14);line(28,y+28,392,y+28)
   }
  }else{
   for(let j=0;j<2;j++){
    const x=60+j*174;rect(x,33,125,211);rect(x+5,38,115,201);
    for(let k=0;k<4;k++){
     rect(x+9,50+47*k,107,7)
     for(let f=0;f<5+j;f++){let u=x+12+f*(20-3*j),y=65+47*k;rect(u,y,15,24);rect(u+2,y+4,11,6);txt(u+7.5,y+17,'Q'+(k*6+f+1),2.6)}
    }
    txt(x+62,251,'控制柜 '+(j+1))
   }
  }
 })
 return {entities}
}
