import {nodes,edges,lanePoint,STOP} from './simulation';
export type Kind='box'|'glow'|'cylinder'|'cone'|'sphere';
export type Part={p:[number,number,number];s:[number,number,number];color:string;ry?:number};
export const districtModels:Record<Kind,Part[]>={box:[],glow:[],cylinder:[],cone:[],sphere:[]};
function add(kind:Kind,p:Part['p'],s:Part['s'],color:string,ry=0){districtModels[kind].push({p,s,color,ry});}
const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,ry=0)=>add('box',[x,y,z],[w,h,d],c,ry);
const glow=(x:number,y:number,z:number,w:number,h:number,d:number,c:string)=>add('glow',[x,y,z],[w,h,d],c);
function tree(x:number,z:number,size=1){add('cylinder',[x,1.25*size,z],[.28*size,2.5*size,.28*size],'#695c48');add('sphere',[x,3*size,z],[1.6*size,2*size,1.6*size],'#3d876e');add('sphere',[x-.7*size,3.3*size,z+.3],[1.2*size,1.4*size,1.2*size],'#6da486');}
function bench(x:number,z:number){box(x,.8,z,3,.25,.9,'#c19464');box(x,1.35,z+.4,3,.8,.15,'#b48656');for(const dx of [-1,1])box(x+dx,.4,z,.2,.8,.6,'#35464a');}
function lamp(x:number,z:number){box(x,2.8,z,.16,5.6,.16,'#657e83');box(x+.6,5.55,z,1.4,.15,.25,'#849a9c');glow(x+.9,5.43,z,.8,.12,.35,'#d6f5e1');}
function tower(x:number,z:number,w:number,d:number,h:number,tint:string){
 box(x,1.4,z,w+2,2.8,d+2,'#a7b8b8');box(x,h/2+2.8,z,w,h,d,tint);box(x,h+3,z,w+.5,.45,d+.5,'#abc7c9');
 for(let y=5;y<h+2;y+=3.1){box(x,y,z,w+.15,.16,d+.15,'#a6c4c9');for(let k=-w/2+.8;k<w/2;k+=1.9){if((Math.round(y+k*3)&3)===0){glow(x+k,y+1,z+d/2+.03,1.05,1.3,.06,'#b9d7ba');}else box(x+k,y+1,z+d/2+.02,1.05,1.3,.04,'#73a7b4');}for(let k=-d/2+.8;k<d/2;k+=1.9)box(x+w/2+.03,y+1,z+k,.06,1.3,1.05,'#79a9b7');}
 for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2])box(x+dx,h/2+2.8,z+dz,.3,h,.3,'#c1d1d1');
 box(x,h+4,z,w*.35,2,d*.35,'#738d96');box(x,1.8,z+d/2+1.2,w*.5,2.1,.3,'#397885');
}
// Plinth and the fixed traffic road network remain aligned to the simulation's coordinates.
box(0,-2.3,0,206,4,206,'#1a303b');box(0,-.2,0,202,.3,202,'#253c43');
for(const x of [-101,101])glow(x,-1,0,.25,.2,202,'#489f9d');for(const z of [-101,101])glow(0,-1,z,202,.2,.25,'#489f9d');
for(const p of [-80,-40,0,40,80]){box(p,.02,0,9,.12,196,'#26333b');box(0,.02,p,196,.12,9,'#26333b');for(let k=-94;k<96;k+=5){if(Math.abs(k/40-Math.round(k/40))<.16)continue;box(p,.1,k,.12,.025,2.4,'#c2bb8a');box(k,.1,p,2.4,.025,.12,'#c2bb8a');}}
for(let i=0;i<16;i++){
 const x=i%4*40-60,z=Math.floor(i/4)*40-60,district=(x>0?1:0)+(z>0?2:0);
 box(x,.3,z,31,.5,31,'#60716d');box(x,.58,z,28,.15,28,district===3?'#4c7660':'#53686a');
 for(const dx of [-15,15])for(const dz of [-15,15]){lamp(x+dx,z+dz);}
 if(district===0){
  const h=18+(i*7)%18;tower(x-6,z-5,10,12,h,'#397c92');tower(x+7,z+3,8,10,h+7,'#528b9b');
  box(x-5,.75,z+10,13,.18,6,'#a5aaa0');bench(x-7,z+11);tree(x-12,z+10,.85);tree(x+11,z-11,.9);
  if(i===5){add('cylinder',[x+7,h+14,z+3],[.15,7,.15],'#a9c4c6');glow(x+7,h+17.5,z+3,.6,.6,.6,'#f9b687');}
 }else if(district===1){
  if(i===2||i===3){
   box(x,5.5,z-3,20,10,13,'#c2ccbf');box(x,11,z-3,21,1,14,'#557985');box(x,2.4,z+6,24,4,5,'#9badac');
   for(const yy of [3,6,9])for(let dx=-8;dx<=8;dx+=3)box(x+dx,yy,z+3.55,1.8,1.4,.1,'#458398');
   box(x,1.9,z+8.6,5,2.5,.12,'#3c7180');box(x,4.7,z+8,8,.4,4,'#dce2d3');
   if(i===2){glow(x,8.4,z+3.7,1.2,4,.16,'#f09c87');glow(x,8.4,z+3.8,4,1.2,.16,'#f09c87');box(x,11.6,z-3,7,.2,7,'#718d85');box(x,11.75,z-3,4,.1,.6,'#d1dcc9');for(const dx of [-1.7,1.7])box(x+dx,11.75,z-3,.6,.1,4,'#d1dcc9');}
   else {for(const dx of [-8,-4,0,4,8])add('cylinder',[x+dx,3,z+8],[.35,5,.35],'#d7d9c7');}
  }else{
   box(x,4,z-7,24,7,9,'#b9bdac');box(x,7.7,z-7,25,.5,10,'#73969c');for(let dx=-10;dx<=10;dx+=2.5)box(x+dx,4.3,z-2.4,1.4,2.5,.1,'#4b8295');
   add('cylinder',[x,.9,z+6],[6,.5,6],'#bec4b4');add('cylinder',[x,1.2,z+6],[5,.3,5],'#4d9fbb');add('cylinder',[x,1.8,z+6],[1.4,1.2,1.4],'#b3cccd');add('cone',[x,3,z+6],[.7,2,.7],'#9bdae0');bench(x-9,z+9);bench(x+9,z+9);
  }
  tree(x-12,z+12,.85);tree(x+12,z+12,.85);
 }else if(district===2){
  box(x,4.5,z-3,23,8,17,'#9aaca9');box(x,8.65,z-3,24,.45,18,'#c3c6b8');
  for(const dz of [-8,-3,2]){box(x-3,9,z+dz,13,.4,3.2,'#2e526b');for(let dx=-9;dx<4;dx+=2)box(x+dx,9.23,z+dz,.1,.06,3.2,'#6b98a8');}
  for(const dx of [-8,-2,4]){box(x+dx,2.5,z+5.6,4,4,.15,'#526b76');for(let y=1;y<4;y+=.65)box(x+dx,y,z+5.75,3.8,.08,.1,'#81979b');}
  for(const dx of [7,10]){add('cylinder',[x+dx,10,z-7],[1.1,3,1.1],'#9caeb0');add('cylinder',[x+dx,11.6,z-7],[1.3,.25,1.3],'#546f78');}
  for(let j=0;j<3;j++){box(x-8+j*7,1.4,z+11,5.4,1.6,2.5,['#ae815c','#6b8d9a','#b99a63'][j]);for(let k=-2;k<=2;k++)box(x-8+j*7+k,1.4,z+12.3,.08,1.5,.1,'#d3bb90');}
 }else{
  box(x,.7,z,27,.2,27,'#4f7b5c');for(const dz of [-11,11])box(x,.85,z+dz,25,.1,1.6,'#bdba95');for(const dx of [-11,11])box(x+dx,.85,z,1.6,.1,25,'#bdba95');
  if(i===10||i===15){add('sphere',[x,1,z-1],[7,.35,5],'#78bcbf');add('sphere',[x,1.08,z-1],[6.4,.3,4.5],'#327e9a');box(x,1.5,z-1,2.2,.4,12,'#bd986c');for(const dx of [-1.2,1.2]){box(x+dx,2.1,z-1,.12,.12,12,'#bfc8b3');for(const dz of [-6,-3,0,3,6])box(x+dx,1.9,z-1+dz,.1,1,.1,'#c8c9ac');}}
  else{box(x,1,z,10,.6,10,'#a2afa0');for(const dx of [-4,4])for(const dz of [-4,4])box(x+dx,3,z+dz,.25,4,.25,'#b4a58a');for(let dx=-5;dx<=5;dx+=1.5)box(x+dx,5,z,.45,.4,11,'#aa8e69');}
  for(const [dx,dz] of [[-8,-8],[8,-8],[-8,8],[8,8],[-13,0],[13,0]])tree(x+dx,z+dz,.85+(i%3)*.15);
  bench(x-6,z+10);bench(x+6,z-10);
 }
}
for(const e of edges){
 const p=lanePoint(e.from,e.to,STOP),a=nodes[e.from],b=nodes[e.to],dx=(b.x-a.x)/40,dz=(b.z-a.z)/40,angle=Math.atan2(dx,dz);
 box(p.x,.13,p.z,3,.04,.25,'#d4d7c7',angle);
 // Zebra bars sit inside the intersection; visual only, no simulated pedestrians.
 for(let j=-1;j<=1;j++)box(p.x+dx*1.5-dz*j,.14,p.z+dz*1.5+dx*j,.5,.04,1.3,'#bec6bd',angle);
 const sx=p.x-dz*2.7,sz=p.z+dx*2.7;box(sx,1.8,sz,.16,3.6,.16,'#819499');box(sx,3.7,sz,.6,1.65,.45,'#172b34',angle);
}
