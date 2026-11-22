import {nodes,edges,lanePoint,STOP} from './simulation';
import {CITY_HALF_EXTENT,ROAD_LENGTH,streetCoordinates} from './network';

export type Kind='box'|'stone'|'glass'|'glow'|'cylinder'|'glassCylinder'|'cone'|'sphere'|'water'|'canopy'|'arch';
export type Part={p:[number,number,number];s:[number,number,number];color:string;ry?:number;rx?:number;rz?:number};
export const districtModels:Record<Kind,Part[]>={box:[],stone:[],glass:[],glow:[],cylinder:[],glassCylinder:[],cone:[],sphere:[],water:[],canopy:[],arch:[]};
const C={stone:'#d4d2bf',light:'#ebe6d4',edge:'#b7bbaf',glass:'#397f8c',steel:'#4b656a',paving:'#8d9c92',path:'#c3b69b',gold:'#b79a64',wood:'#ab8963'};
function add(kind:Kind,x:number,y:number,z:number,w:number,h:number,d:number,color:string,ry=0,rx=0,rz=0){districtModels[kind].push({p:[x,y,z],s:[w,h,d],color,ry,rx,rz});}
const box=(x:number,y:number,z:number,w:number,h:number,d:number,c=C.stone,ry=0)=>add('box',x,y,z,w,h,d,c,ry);
const stone=(x:number,y:number,z:number,w:number,h:number,d:number,c=C.stone,ry=0)=>add('stone',x,y,z,w,h,d,c,ry);
const glass=(x:number,y:number,z:number,w:number,h:number,d:number,c=C.glass,ry=0)=>add('glass',x,y,z,w,h,d,c,ry);
const glow=(x:number,y:number,z:number,w:number,h:number,d:number,c='#ffdba4',ry=0)=>add('glow',x,y,z,w,h,d,c,ry);
const cylinder=(x:number,y:number,z:number,r:number,h:number,c=C.stone)=>add('cylinder',x,y,z,r,h,r,c);
function tree(x:number,z:number,size=1,variant=0){
 cylinder(x,1.4*size+.7,z,.2*size,2.8*size,'#74634f');
 if(variant%3===0){add('cone',x,3.2*size+.7,z,1.55*size,4.2*size,1.55*size,'#477968');add('cone',x,4.5*size+.7,z,1.05*size,3*size,1.05*size,'#5d9074');}
 else {add('sphere',x,3.2*size+.7,z,1.65*size,2.05*size,1.5*size,variant%2?'#7b9b78':'#4d876d');add('sphere',x-.6*size,4.1*size,z+.4*size,1.25*size,1.4*size,1.2*size,'#92aa80');}
}
function planter(x:number,z:number,w=3,d=3){stone(x,.85,z,w,.65,d,C.edge);box(x,1.2,z,w-.4,.1,d-.4,'#435f4e');}
function bench(x:number,z:number,ry=0){stone(x,.92,z,3.5,.5,.8,C.wood,ry);box(x,1.45,z+.28,3.5,.65,.14,C.wood,ry);}
function lamp(x:number,z:number,ry=0){box(x,3.3,z,.13,5.6,.13,C.steel);box(x,6.1,z,1.2,.12,.4,C.steel,ry);glow(x,6,z,1,.08,.3,'#ffe2ad',ry);}
function pergola(x:number,z:number,w=9,d=7){for(const dx of [-w/2+.4,w/2-.4])for(const dz of [-d/2+.4,d/2-.4])box(x+dx,2.5,z+dz,.22,3.8,.22,C.wood);for(let dx=-w/2;dx<=w/2;dx+=1.15)box(x+dx,4.5,z,.27,.35,d,C.wood);}
function solar(x:number,y:number,z:number,w=10,d=3){add('glass',x,y,z,w,.18,d,'#284f68',0,.14);for(let dx=-w/2;dx<=w/2;dx+=2)box(x+dx,y+.16,z,.06,.05,d,'#9eb7b7');}
function parking(x:number,z:number,spaces=5){box(x,.7,z,spaces*2.1,.08,4.7,'#4f6264');for(let i=0;i<=spaces;i++)box(x-spaces*1.05+i*2.1,.75,z,.07,.025,4.2,'#bcc5b9');}
function roofGarden(x:number,z:number,y:number,w:number,d:number){box(x,y,z,w,.25,d,'#7c956f');for(const dx of [-w/2,w/2])box(x+dx,y+.4,z,.18,.65,d+.4,C.light);for(const dz of [-d/2,d/2])box(x,y+.4,z+dz,w+.4,.65,.18,C.light);}

/** Four-sided facade shared by the varied business district buildings. */
function office(x:number,z:number,w:number,d:number,h:number,base=1.2,tint=C.glass){
 glass(x,base+h/2,z,w,h,d,tint);
 for(let yy=base+2;yy<base+h;yy+=3.1){
  box(x,yy,z,w+.22,.13,d+.22,C.edge);
  for(let k=0;k<Math.floor(w/2);k++)if((k+Math.round(yy))%5===0){const dx=-w/2+1+k*2;for(const side of [-1,1])glow(x+dx,yy+1,z+side*(d/2+.04),1.15,1.45,.035,'#f1d8a7');}
  for(let k=0;k<Math.floor(d/2);k++)if((k+Math.round(yy))%6===0){const dz=-d/2+1+k*2;for(const side of [-1,1])glow(x+side*(w/2+.04),yy+1,z+dz,.035,1.45,1.15,'#f1d8a7');}
 }
 for(let dx=-w/2;dx<=w/2+.01;dx+=2.3)for(const side of [-1,1])box(x+dx,base+h/2,z+side*d/2,.12,h,.18,C.light);
 for(let dz=-d/2;dz<=d/2+.01;dz+=2.3)for(const side of [-1,1])box(x+side*w/2,base+h/2,z+dz,.18,h,.12,C.light);
 stone(x,base+h+.15,z,w+.5,.45,d+.5,C.light);
 stone(x,base+h+1,z,w*.34,1.5,d*.36,C.steel);
 for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2])box(x+dx,base+h/2,z+dz,.3,h,.3,C.light);
}
function storefront(x:number,z:number,w:number,d:number){
 stone(x,2.3,z,w,3.5,d,C.stone);glass(x,2.2,z+d/2+.02,w-.7,2.6,.1,'#497e82');
 for(let dx=-w/2+.5;dx<w/2;dx+=2.4)box(x+dx,2.2,z+d/2+.12,.12,2.8,.2,C.light);
 stone(x,3.9,z+d/2+.6,w+.4,.23,1.4,C.gold);glow(x,3.65,z+d/2+.95,w*.55,.17,.06);
}
function curvedOffice(x:number,z:number){
 add('glassCylinder',x,16.8,z,5.2,31,6.8,'#457f8e');
 for(let y=3;y<33;y+=3.1){
  add('cylinder',x,y,z,5.35,.16,6.95,C.edge);
  for(let i=0;i<12;i++)if((i+Math.round(y))%4===0){const angle=i/12*Math.PI*2;glow(x+Math.cos(angle)*5.24,y+1,z+Math.sin(angle)*6.84,1.1,1.5,.04,'#f1d8a7',Math.PI/2-angle);}
 }
 for(let i=0;i<16;i++){const angle=i/16*Math.PI*2;box(x+Math.cos(angle)*5.25,16.8,z+Math.sin(angle)*6.85,.14,31,.14,C.light);}
 add('cylinder',x,32.6,z,5.5,.5,7.1,C.light);add('glassCylinder',x,33.8,z,3.8,2,4.8,'#6b9a9c');add('cylinder',x,35,z,4,.35,5,C.light);
}
function business(x:number,z:number,index:number){
 if(index===5){
  // Landmark: two unequal towers joined entirely inside their own city block.
  storefront(x,z+8,25,8);office(x-6.7,z-2,9,12,49,4.2);office(x+6.5,z-4,8,10,38,4.2,'#568d94');
  glass(x,24,z-3,5,3.4,5,'#669eaa');box(x,22.2,z-3,5.2,.35,5.2,C.light);
  roofGarden(x,z+8,4.2,23,6);for(const dx of [-9,9])tree(x+dx,z+8,.65,1);
  cylinder(x-6.7,55,z-2,.16,4,C.steel);glow(x-6.7,57.1,z-2,.3,.3,.3,'#ffa575');
 }else if(index===0){
  storefront(x,z+7,24,9);office(x-4,z-3,14,14,20,4.2,'#528b8e');office(x-4,z-3,10,10,9,24.6,'#3e7682');
  roofGarden(x+9,z-1,4.3,4,12);pergola(x+8,z+8,5,5);
 }else if(index===1){
  curvedOffice(x-7,z-4);office(x+5,z-7,12,9,19,1.1,'#749b9a');storefront(x+3,z+8,17,8);
  roofGarden(x+5,z-7,20.6,10,7);box(x+4,.8,z,16,.15,4,C.path);
 }else{
  office(x-8,z-3,8,19,21,1.1,'#6c9497');office(x+3,z-9,14,7,15,1.1,'#467e8d');
  storefront(x+4,z+9,17,7);planter(x+5,z,9,6);tree(x+5,z,.95,1);bench(x+5,z+4);
 }
 for(const dx of [-12,12]){planter(x+dx,z+12,2,2);tree(x+dx,z+12,.7,index);}
}
function hospital(x:number,z:number){
 stone(x,5.9,z-4,22,10.5,12,C.light);office(x-6,z-4,7,11,12,11.2,'#6b9399');
 glass(x,6,z+2.05,20,7.5,.12,'#8daead');for(let dx=-10;dx<=10;dx+=2.5)box(x+dx,6,z+2.2,.18,8,.3,C.light);
 stone(x,2.6,z+7,25,4.1,8,C.stone);glass(x,2.4,z+11.05,20,2.6,.12);stone(x,4.7,z+11,11,.35,4,C.light);
 for(const dx of [-5,5])cylinder(x+dx,2.6,z+12,.16,3.7,C.steel);
 glow(x+6,8,z+2.4,1,3.7,.1,'#f28f79');glow(x+6,8,z+2.45,3.7,1,.1,'#f28f79');
 cylinder(x+5,11.35,z-4,4.7,.2,'#5a7d79');box(x+5,11.49,z-4,4,.05,.6,C.light);for(const dx of [-1.7,1.7])box(x+5+dx,11.49,z-4,.6,.05,3.5,C.light);
 parking(x-6,z+13,4);tree(x+12,z-11,.8,1);
}
function civic(x:number,z:number){
 for(let i=0;i<3;i++)stone(x,.75+i*.23,z+9,26-i*1.2,.25,7-i*.6,C.light);
 stone(x,5,z-2,23,8,14,C.stone);glass(x,4.8,z+5.1,20,5.7,.1,'#4e737b');
 for(let dx=-10;dx<=10;dx+=4)cylinder(x+dx,4.7,z+6,.42,6.6,C.light);
 stone(x,8.7,z-1,26,.7,18,C.light);cylinder(x,10.8,z-2,6,3.6,C.light);
 add('sphere',x,12.4,z-2,5.5,3.1,5.5,'#7fa0a0');cylinder(x,15.7,z-2,.25,1.3,C.gold);
 for(const dx of [-11,11]){planter(x+dx,z+12,3,3);tree(x+dx,z+12,.9,1);}
}
function transit(x:number,z:number){
 stone(x,.85,z,25,.55,24,C.light);
 add('canopy',x,3.5,z-4,12,6,17,'#699c9f');
 for(const dx of [-12,12])for(let dz=-11;dz<=3;dz+=3.5)cylinder(x+dx,2.3,z+dz,.16,3,C.steel);
 for(let dz=-11;dz<=3;dz+=3.5)add('arch',x,3.54,z+dz,12,6,4,C.light);
 glass(x,2.6,z+4.55,22,3.1,.12,'#4f7d83');box(x,1.1,z+8,24,.13,5,'#657b7b');
 for(const dx of [-8,0,8]){stone(x+dx,3.6,z+10,6,.25,3,C.light);for(const off of [-2.5,2.5])cylinder(x+dx+off,2.2,z+10,.12,2.9,C.steel);bench(x+dx,z+10);}
 for(const dx of [-13,13])tree(x+dx,z-12,.8,2);
}
function museum(x:number,z:number){
 cylinder(x,1,z,12,.5,C.light);add('glassCylinder',x,4,z,10,6,10,'#589098');cylinder(x,7.2,z,12,.6,C.light);
 for(let i=0;i<22;i++){const angle=i/22*Math.PI*2;box(x+Math.sin(angle)*10.2,4,z+Math.cos(angle)*10.2,.23,6.1,.35,C.gold,angle);}
 cylinder(x,8,z,8.8,1.1,C.stone);roofGarden(x,z,8.65,10,7);
 box(x,1,z+12,7,.2,6,C.path);for(const dx of [-11,11]){tree(x+dx,z+11,.9,1);bench(x+dx,z+7);}
}
function industry(x:number,z:number,index:number){
 if(index===9){
  office(x-7,z-3,9,18,16,1.1,'#5c9098');office(x+5,z-8,13,8,10,1.1,'#729d9e');
  glass(x,8,z-7,5,2.6,4,'#8bafaf');roofGarden(x+5,z-8,11.6,10,6);parking(x+5,z+8,5);tree(x-9,z+10,.8,1);
 }else{
  stone(x-1,4.3,z-3,23,7.2,17,'#aeb7ac');
  for(const dz of [-9,-3,3]){add('stone',x-1,8.15,z+dz,23,.4,5.6,'#c7cabb',0,.12);solar(x-3,8.8,z+dz,14,3.4);}
  for(const dx of [-8,-1,6]){box(x+dx,2.6,z+5.6,4.2,3.6,.15,C.steel);for(let yy=1.2;yy<4;yy+=.55)box(x+dx,yy,z+5.72,4,.06,.1,'#9caea7');stone(x+dx,.9,z+6.5,5,.5,2,C.edge);}
  for(const dx of [8,11]){cylinder(x+dx,9.5,z-7,1.05,3.6,'#a0b7b6');cylinder(x+dx,11.35,z-7,1.2,.25,C.steel);}
  for(let j=0;j<3;j++){const dx=-8+j*7;box(x+dx,1.7,z+11,5.7,2,2.8,['#a87e59','#68858e','#b29b70'][j]);for(let k=-2;k<=2;k++)box(x+dx+k,1.7,z+12.43,.06,1.8,.08,'#c0b49b');}
  if(index===12){for(const dx of [-8,-3]){cylinder(x+dx,10.1,z-7,1.7,3.8,'#c4c7b6');add('sphere',x+dx,12,z-7,1.7,.55,1.7,C.light);}}
  else stone(x-8,10,z-6,4,3,5,C.steel);
 }
 tree(x+12,z+12,.85,0);tree(x-12,z-12,.85,0);
}
function lake(x:number,z:number,index:number){
 add('water',x-1,.94,z-2,9,.14,7,'#438e99');add('cylinder',x-1,.79,z-2,9.7,.18,7.7,'#b4b69b');
 if(index===10){
  stone(x,1.6,z-2,2.8,.35,19,C.wood);for(const dx of [-1.5,1.5]){box(x+dx,2.3,z-2,.1,.1,19,C.light);for(let dz=-10;dz<=6;dz+=3)box(x+dx,1.95,z-2+dz,.08,.7,.08,C.light);}
  for(let i=0;i<4;i++)add('cylinder',x+8,.95+i*.3,z+8,4.8-i*.7,.3,3.8-i*.5,'#c0bca2');
 }else{
  add('canopy',x+5,2,z+6,5.7,4,8,'#6a9799');stone(x+5,1,z+6,12,.6,9,C.light);for(const dx of [-.5,10.5])cylinder(x+dx,1.6,z+6,.18,1.4,C.steel);
 }
 for(const [dx,dz] of [[-11,-10],[10,-11],[-11,9],[11,11]])tree(x+dx,z+dz,1,index+dx);
}
function garden(x:number,z:number,index:number){
 if(index===11){
  stone(x,1,z,22,.4,18,C.light);add('canopy',x,1.4,z-2,9,6.5,14,'#7faeaa');
  for(let dz=-8;dz<=4;dz+=3)add('arch',x,1.45,z+dz,9,6.5,4,C.light);
  for(const dx of [-5,5])for(const dz of [-5,0])tree(x+dx,z+dz,.65,1);
  box(x,.9,z+10,24,.1,2.4,C.path);bench(x-6,z+11);bench(x+6,z+11);
 }else{
  box(x-3,.85,z-2,14,.08,20,'#57887f');for(const dx of [-10,4])box(x+dx,.91,z-2,.09,.02,19,'#d2ceab');for(const dz of [-11,7])box(x-3,.91,z+dz,14,.02,.09,'#d2ceab');
  add('cylinder',x-3,.92,z-2,2.7,.02,2.7,'#a0b29a');box(x-3,.94,z-2,.09,.02,19,'#d2ceab');
  for(const dz of [-9,5]){box(x-3,2.5,z+dz,.15,3.2,.15,C.steel);box(x-3,4.1,z+dz,2,.12,.9,C.light);}
  pergola(x+9,z,6,12);for(const dz of [-10,10])tree(x+10,z+dz,1.1,1);
 }
 for(const dx of [-12,12])for(const dz of [-12,12])tree(x+dx,z+dz,.8,index);
}

function residential(x:number,z:number,variant:number){
 for(const side of [-1,1]){
  const bx=x+side*6,h=side===1?16:21,bz=z-3;
  stone(bx,.8+h/2,bz,9,h,16,variant%2?'#c4c5b0':'#cdd0bd');
  for(let y=3;y<h;y+=3){
   for(const front of [-1,1]){glass(bx,y,bz+front*8.03,7,1.8,.08,'#5c8e92');stone(bx,y-.95,bz+front*8.7,9,.22,1.6,C.light);box(bx,y-.3,bz+front*9.4,8.6,.7,.09,C.steel);}
  }
  roofGarden(bx,bz,h+1,7,13);
 }
 box(x,.85,z+10,23,.1,6,C.path);planter(x,z+10,5,3);tree(x,z+10,.9,1);bench(x-8,z+11);bench(x+8,z+11);
}
function campus(x:number,z:number){
 stone(x-8,4.8,z-2,7,8,22,C.light);stone(x+4,4.8,z-9,17,8,8,C.stone);
 for(const y of [3,6]){glass(x-4.45,y,z-2,.1,1.5,19);glass(x+4,y,z-4.95,15,1.5,.1);}
 solar(x+3,9.2,z-9,12,4);box(x+3,.85,z+5,16,.12,14,C.path);pergola(x+5,z+5,9,7);
 planter(x+11,z+11,3,3);tree(x+11,z+11,.9,1);tree(x-12,z+11,.9,2);bench(x+3,z+11);
}
function woodland(x:number,z:number,variant:number){
 box(x,.8,z,28,.12,28,'#6f906f');box(x,.9,z,3,.12,28,C.path);box(x,.9,z,28,.12,3,C.path);
 for(const dx of [-9,-5,6,10])for(const dz of [-9,8])tree(x+dx,z+dz,.8+(Math.abs(dx+dz+variant)%3)*.12,variant+dx);
 if(variant%2)pergola(x+7,z,8,5);else{planter(x,z,4,4);tree(x,z,1,1);}
 bench(x-6,z+2);bench(x+5,z-2);
}

// Expanded 7 x 7 junction graph: 6 x 6 blocks at the original 40 m spacing.
const span=CITY_HALF_EXTENT*2,roadReach=CITY_HALF_EXTENT-5;
stone(0,-2.2,0,span,4.4,span,'#243a40');stone(0,-.35,0,span-2,.55,span-2,'#52635e');
box(0,.01,0,span-6,.12,span-6,'#6e7d72');
for(const side of [-1,1]){glow(side*(CITY_HALF_EXTENT-.9),-1.2,0,.12,.11,span-8,'#69bbaa');glow(0,-1.2,side*(CITY_HALF_EXTENT-.9),span-8,.11,.12,'#69bbaa');}
for(const axis of streetCoordinates){
 box(axis,.12,0,9,.14,roadReach*2,'#34474b');box(0,.12,axis,roadReach*2,.14,9,'#34474b');
 for(const side of [-1,1]){box(axis+side*4.2,.205,0,.07,.025,roadReach*2-2,'#a7b6ae');box(0,.205,axis+side*4.2,roadReach*2-2,.025,.07,'#a7b6ae');}
 for(let k=-roadReach+4;k<roadReach-2;k+=4.5){if(Math.abs(k/ROAD_LENGTH-Math.round(k/ROAD_LENGTH))<.16)continue;box(axis,.21,k,.1,.02,2.2,'#c4bb93');box(k,.21,axis,2.2,.02,.1,'#c4bb93');}
}
const blocksAcross=streetCoordinates.length-1;
for(let i=0;i<blocksAcross*blocksAcross;i++){
 const x=streetCoordinates[i%blocksAcross]+ROAD_LENGTH/2,z=streetCoordinates[Math.floor(i/blocksAcross)]+ROAD_LENGTH/2,district=(x>0?1:0)+(z>0?2:0),core=Math.abs(x)<80&&Math.abs(z)<80,oldIndex=(x+60)/40+(z+60)/40*4,corner=Math.abs(x)===100&&Math.abs(z)===100;
 stone(x,.4,z,31,.55,31,C.edge);box(x,.7,z,29.8,.08,29.8,district===3?'#718f73':C.paving);
 for(const off of [-14.7,14.7]){box(x+off,.78,z,.12,.03,29.5,C.light);box(x,.78,z+off,29.5,.03,.12,C.light);}
 if(!core){
  if(corner)woodland(x,z,i);
  else if(district===0){if(i%3===0)business(x,z,0);else residential(x,z,i);}
  else if(district===1)campus(x,z);
  else if(district===2)industry(x,z,i%2?12:8);
  else if(i%2)woodland(x,z,i);else lake(x,z,15);
 }
 else if(district===0)business(x,z,oldIndex);
 else if(district===1){if(oldIndex===2)hospital(x,z);else if(oldIndex===3)civic(x,z);else if(oldIndex===6)transit(x,z);else museum(x,z);}
 else if(district===2)industry(x,z,oldIndex);
 else{
  for(const dz of [-12,12])box(x,.8,z+dz,27,.1,1.5,C.path);
  for(const dx of [-12,12])box(x+dx,.8,z,1.5,.1,27,C.path);
  if(oldIndex===10||oldIndex===15)lake(x,z,oldIndex);else garden(x,z,oldIndex);
 }
 for(const [dx,dz] of [[-14,-11],[14,11]])lamp(x+dx,z+dz);
}
// Finished outer promenade; no extra simulated roads.
for(const side of [-1,1]){
 const promenade=CITY_HALF_EXTENT-12;
 box(side*promenade,.3,0,9,.3,span-13,'#8b9c8b');box(0,.3,side*promenade,span-13,.3,9,'#8b9c8b');
 for(let pos=-promenade+2;pos<=promenade-2;pos+=11){if(Math.abs(pos/ROAD_LENGTH-Math.round(pos/ROAD_LENGTH))<.16)continue;tree(side*promenade,pos,.85,Math.round(pos));tree(pos,side*promenade,.85,Math.round(pos+1));}
}
for(const e of edges){
 const p=lanePoint(e.from,e.to,STOP),a=nodes[e.from],b=nodes[e.to],dx=(b.x-a.x)/40,dz=(b.z-a.z)/40,angle=Math.atan2(dx,dz);
 const mid=lanePoint(e.from,e.to,.5);
 box(mid.x,.235,mid.z,.12,.025,1.7,'#c1cdc1',angle);
 for(const side of [-1,1])box(mid.x+side*.27*Math.cos(angle)+.65*dx,.235,mid.z-side*.27*Math.sin(angle)+.65*dz,.12,.025,.85,'#c1cdc1',angle-side*Math.PI/4);
 box(p.x,.235,p.z,3,.035,.25,'#dbe0c9',angle);
 for(let j=-1;j<=1;j++)box(p.x+dx*1.5-dz*j,.24,p.z+dz*1.5+dx*j,.5,.035,1.3,'#d4dccc',angle);
 const sx=p.x-dz*2.7,sz=p.z+dx*2.7;box(sx,1.8,sz,.16,3.6,.16,C.steel);box(sx,3.7,sz,.6,1.65,.45,'#1b3038',angle);
}
