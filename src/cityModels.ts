import {nodes,edges,lanePoint,road,stopProgress,junctionRadii} from './network';
import {parcels,surfaces,terrainOutline,shoreline,roadClear} from './cityLayout';
import {chamferPolygon,pointInPolygon,segmentDistance,segmentsCross,type FittedSite} from './geometry';
import {buildZhujiangScene} from './maps/zhujiangModels';
import type {CitySceneData,MapId} from './maps/types';

export type Kind='box'|'stone'|'glass'|'chamferTower'|'reuleauxTower'|'flutedTower'|'crystalPrism'|'waveRoof'|'pitchedRoof'|'treeTrunk'|'treeCrown'|'asphalt'|'asphaltDisc'|'glow'|'glowCool'|'lamp'|'beacon'|'cylinder'|'glassCylinder'|'cone'|'sphere'|'foliageWarm'|'water'|'canopy'|'arch';
export type Part={p:[number,number,number];s:[number,number,number];color:string;ry?:number;rx?:number;rz?:number;yaw?:number};
export const districtModels:Record<Kind,Part[]>={box:[],stone:[],glass:[],chamferTower:[],reuleauxTower:[],flutedTower:[],crystalPrism:[],waveRoof:[],pitchedRoof:[],treeTrunk:[],treeCrown:[],asphalt:[],asphaltDisc:[],glow:[],glowCool:[],lamp:[],beacon:[],cylinder:[],glassCylinder:[],cone:[],sphere:[],foliageWarm:[],water:[],canopy:[],arch:[]};
export const citySurfaces=surfaces.slice();
export const buildingFootprints:Array<{parcelId:number;points:{x:number;z:number}[]}>=[];
const C={stone:'#dcd8cb',light:'#eeeae0',edge:'#b8bdb2',glass:'#3a7f90',steel:'#3e5460',plinth:'#2b3c46',paving:'#8d9c92',path:'#c6baa2',gold:'#c4a46a',wood:'#a6825c'};
function add(kind:Kind,x:number,y:number,z:number,w:number,h:number,d:number,color:string,ry=0,rx=0,rz=0){districtModels[kind].push({p:[x,y,z],s:[w,h,d],color,ry,rx,rz});}
const box=(x:number,y:number,z:number,w:number,h:number,d:number,c=C.stone,ry=0)=>add('box',x,y,z,w,h,d,c,ry);
const stone=(x:number,y:number,z:number,w:number,h:number,d:number,c=C.stone,ry=0)=>add('stone',x,y,z,w,h,d,c,ry);
const glass=(x:number,y:number,z:number,w:number,h:number,d:number,c=C.glass,ry=0)=>add('glass',x,y,z,w,h,d,c,ry);
const glow=(x:number,y:number,z:number,w:number,h:number,d:number,c='#ffdba4',ry=0)=>add('glow',x,y,z,w,h,d,c,ry);
const glowCool=(x:number,y:number,z:number,w:number,h:number,d:number,c='#d7f1ff',ry=0)=>add('glowCool',x,y,z,w,h,d,c,ry);
const beacon=(x:number,y:number,z:number,r=.32,c='#ff5f6d')=>add('beacon',x,y,z,r,r,r,c);
const cylinder=(x:number,y:number,z:number,r:number,h:number,c=C.stone)=>add('cylinder',x,y,z,r,h,r,c);
function tree(x:number,z:number,size=1,variant=0){
 cylinder(x,1.4*size+.7,z,.2*size,2.8*size,'#725e4a');
 if(variant%3===0){add('cone',x,3.2*size+.7,z,1.55*size,4.2*size,1.55*size,'#437867');add('cone',x,4.5*size+.7,z,1.05*size,3*size,1.05*size,'#5d9276');}
 else if(variant%5===0){add('foliageWarm',x,3.25*size+.7,z,1.7*size,2.1*size,1.55*size,'#c8a66b');add('foliageWarm',x+.45*size,4.15*size,z-.35*size,1.15*size,1.35*size,1.15*size,'#d9be82');}
 else {add('sphere',x,3.2*size+.7,z,1.65*size,2.05*size,1.5*size,variant%2?'#769c77':'#48866c');add('sphere',x-.6*size,4.1*size,z+.4*size,1.25*size,1.4*size,1.2*size,'#8fae81');}
}
function planter(x:number,z:number,w=3,d=3){stone(x,.85,z,w,.65,d,C.edge);box(x,1.2,z,w-.4,.1,d-.4,'#435f4e');}
function bench(x:number,z:number,ry=0){stone(x,.92,z,3.5,.5,.8,C.wood,ry);box(x,1.45,z+.28,3.5,.65,.14,C.wood,ry);}
function lamp(x:number,z:number,ry=0){box(x,3.3,z,.13,5.6,.13,C.steel);box(x,6.1,z,1.2,.12,.4,C.steel,ry);add('lamp',x,6,z,1,.08,.3,'#ffe2ad',ry);}
function pergola(x:number,z:number,w=9,d=7){for(const dx of [-w/2+.4,w/2-.4])for(const dz of [-d/2+.4,d/2-.4])box(x+dx,2.5,z+dz,.22,3.8,.22,C.wood);for(let dx=-w/2;dx<=w/2;dx+=1.15)box(x+dx,4.5,z,.27,.35,d,C.wood);}
function solar(x:number,y:number,z:number,w=10,d=3){add('glass',x,y,z,w,.18,d,'#284f68',0,.14);for(let dx=-w/2;dx<=w/2;dx+=2)box(x+dx,y+.16,z,.06,.05,d,'#9eb7b7');}
function parking(x:number,z:number,spaces=5){box(x,.7,z,spaces*2.1,.08,4.7,'#4f6264');for(let i=0;i<=spaces;i++)box(x-spaces*1.05+i*2.1,.75,z,.07,.025,4.2,'#bcc5b9');}
function roofGarden(x:number,z:number,y:number,w:number,d:number){box(x,y,z,w,.25,d,'#7c956f');for(const dx of [-w/2,w/2])box(x+dx,y+.4,z,.18,.65,d+.4,C.light);for(const dz of [-d/2,d/2])box(x,y+.4,z+dz,w+.4,.65,.18,C.light);}

/** Four-sided facade shared by the varied business district buildings. */
function office(x:number,z:number,w:number,d:number,h:number,base=1.2,tint=C.glass){
 stone(x,base+.35,z,w+.35,.7,d+.35,C.plinth);
 glass(x,base+h/2,z,w,h,d,tint);
 for(let yy=base+2;yy<base+h;yy+=3.1){
  box(x,yy,z,w+.22,.13,d+.22,C.edge);
  for(let k=0;k<Math.floor(w/2);k++){
   const dx=-w/2+1+k*2;
   if((k+Math.round(yy))%5===0)for(const side of [-1,1])glow(x+dx,yy+1,z+side*(d/2+.04),1.15,1.45,.035,'#f3d59c');
   else if((k*2+Math.round(yy))%7===0)for(const side of [-1,1])glowCool(x+dx,yy+1,z+side*(d/2+.04),1.1,1.35,.035,'#d4effc');
  }
  for(let k=0;k<Math.floor(d/2);k++){
   const dz=-d/2+1+k*2;
   if((k+Math.round(yy))%6===0)for(const side of [-1,1])glow(x+side*(w/2+.04),yy+1,z+dz,.035,1.45,1.15,'#f3d59c');
   else if((k*3+Math.round(yy))%7===0)for(const side of [-1,1])glowCool(x+side*(w/2+.04),yy+1,z+dz,.035,1.35,1.1,'#d4effc');
  }
 }
 for(let dx=-w/2;dx<=w/2+.01;dx+=2.3)for(const side of [-1,1])box(x+dx,base+h/2,z+side*d/2,.12,h,.18,C.light);
 for(let dz=-d/2;dz<=d/2+.01;dz+=2.3)for(const side of [-1,1])box(x+side*w/2,base+h/2,z+dz,.18,h,.12,C.light);
 stone(x,base+h+.15,z,w+.5,.45,d+.5,C.light);
 stone(x,base+h+1,z,w*.34,1.5,d*.36,C.steel);
 if(h>=20){
  for(const side of [-1,1]){
   glowCool(x,base+h+.42,z+side*(d/2+.16),w*.78,.14,.05,'#c7ecff');
   glowCool(x+side*(w/2+.16),base+h+.42,z,.05,.14,d*.78,'#c7ecff');
  }
  stone(x,base+h+1.9,z,w*.2,1.1,d*.22,C.edge);
  cylinder(x,base+h+3.2,z,.09,2.5,C.steel);
  beacon(x,base+h+4.5,z,.24);
 }
 for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2])box(x+dx,base+h/2,z+dz,.3,h,.3,C.light);
}
function storefront(x:number,z:number,w:number,d:number){
 stone(x,1.0,z,w+.3,.65,d+.3,C.plinth);
 stone(x,2.3,z,w,3.5,d,C.stone);glass(x,2.2,z+d/2+.02,w-.7,2.6,.1,'#497e82');
 for(let dx=-w/2+.5;dx<w/2;dx+=2.4)box(x+dx,2.2,z+d/2+.12,.12,2.8,.2,C.light);
 stone(x,3.9,z+d/2+.6,w+.4,.23,1.4,C.gold);glow(x,3.65,z+d/2+.95,w*.55,.17,.06);
 glass(x,3.6,z+d/2+.85,w*.88,.08,1.35,'#72b6c2');
}
function curvedOffice(x:number,z:number){
 add('glassCylinder',x,16.8,z,5.2,31,6.8,'#457f8e');
 for(let y=3;y<33;y+=3.1){
  add('cylinder',x,y,z,5.35,.16,6.95,C.edge);
  for(let i=0;i<12;i++){
   const angle=i/12*Math.PI*2;
   if((i+Math.round(y))%4===0)glow(x+Math.cos(angle)*5.24,y+1,z+Math.sin(angle)*6.84,1.1,1.5,.04,'#f1d8a7',Math.PI/2-angle);
   else if((i*2+Math.round(y))%5===0)glowCool(x+Math.cos(angle)*5.24,y+1,z+Math.sin(angle)*6.84,1,1.35,.04,'#d2eefc',Math.PI/2-angle);
  }
 }
 for(let i=0;i<16;i++){const angle=i/16*Math.PI*2;box(x+Math.cos(angle)*5.25,16.8,z+Math.sin(angle)*6.85,.14,31,.14,C.light);}
 add('cylinder',x,32.6,z,5.5,.5,7.1,C.light);add('glassCylinder',x,33.8,z,3.8,2,4.8,'#6b9a9c');add('cylinder',x,35,z,4,.35,5,C.light);
 beacon(x,35.6,z,.24);
}
function business(x:number,z:number,index:number){
 if(index===5){
  // Landmark: two unequal towers joined by a double-truss skybridge with crown lighting.
  storefront(x,z+8,25,8);
  glow(x,2.2,z+12.1,21,.5,.08,'#ffdba4');
  office(x-6.7,z-2,9,12,49,4.2);office(x+6.5,z-4,8,10,38,4.2,'#568d94');
  // Recessed crown setbacks & illuminated architectural cornices
  glass(x-6.7,54.8,z-2,6.2,3.4,8.2,'#629fa8');stone(x-6.7,56.6,z-2,6.5,.4,8.5,C.light);
  glass(x+6.5,43.8,z-4,5.4,3.0,6.8,'#68a3ab');stone(x+6.5,45.4,z-4,5.7,.35,7.1,C.light);
  glass(x,24,z-3,5,3.4,5,'#669eaa');box(x,22.2,z-3,5.2,.35,5.2,C.light);box(x,25.8,z-3,5.2,.3,5.2,C.light);
  glowCool(x,24,z-.42,4.4,.18,.06,'#c8ebff');
  roofGarden(x,z+8,4.2,23,6);for(const dx of [-9,9])tree(x+dx,z+8,.65,1);
  cylinder(x-6.7,59,z-2,.16,5.2,C.steel);beacon(x-6.7,61.8,z-2,.34);
  cylinder(x+6.5,47.5,z-4,.13,4.2,C.steel);beacon(x+6.5,49.8,z-4,.28);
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
 for(const [hx,hz] of [[-3.3,-3.3],[3.3,-3.3],[-3.3,3.3],[3.3,3.3]])glow(x+5+hx,11.52,z-4+hz,.26,.12,.26,'#7ff2c2');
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
 glow(x,1.35,z-4,18,.18,14,'#ffdfa8');
 for(const dx of [-12,12])for(let dz=-11;dz<=3;dz+=3.5)cylinder(x+dx,2.3,z+dz,.16,3,C.steel);
 for(let dz=-11;dz<=3;dz+=3.5)add('arch',x,3.54,z+dz,12,6,4,C.light);
 glass(x,2.6,z+4.55,22,3.1,.12,'#4f7d83');box(x,1.1,z+8,24,.13,5,'#657b7b');
 for(const dx of [-8,0,8]){stone(x+dx,3.6,z+10,6,.25,3,C.light);for(const off of [-2.5,2.5])cylinder(x+dx+off,2.2,z+10,.12,2.9,C.steel);bench(x+dx,z+10);}
 for(const dx of [-13,13])tree(x+dx,z-12,.8,2);
}
function museum(x:number,z:number){
 add('water',x,.84,z,13.6,.2,13.6,'#388896');
 cylinder(x,1.02,z,12,.55,C.light);add('glassCylinder',x,4,z,10,6,10,'#589098');cylinder(x,7.2,z,12,.6,C.light);
 for(let i=0;i<22;i++){const angle=i/22*Math.PI*2;box(x+Math.sin(angle)*10.2,4,z+Math.cos(angle)*10.2,.23,6.1,.35,C.gold,angle);}
 cylinder(x,7.9,z,8.8,.95,C.stone);
 add('sphere',x,8.65,z,6.1,2.35,6.1,'#86c4cc');
 cylinder(x,11.1,z,.22,.9,C.gold);
 glow(x,7.25,z,20.2,.08,20.2,'#ffdfa8');
 box(x,1.05,z+12,7,.24,6,C.path);for(const dx of [-11,11]){tree(x+dx,z+11,.9,1);bench(x+dx,z+7);}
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
  const bx=x+side*6,h=side===1?16:22,bz=z-3;
  stone(bx,1.1,bz,9.4,.7,16.4,C.plinth);
  stone(bx,.8+h/2,bz,9,h,16,variant%2?'#c5bfa8':'#d2cbb7');
  for(let y=3;y<h;y+=3){
   for(const front of [-1,1]){glass(bx,y,bz+front*8.03,7.2,1.9,.1,'#3b6e78');stone(bx,y-.95,bz+front*8.7,9,.22,1.6,C.light);glass(bx,y-.3,bz+front*9.4,8.6,.7,.07,'#73aeb8');}
  }
  stone(bx,h+1.0,bz,9.5,.45,16.5,C.steel);
  roofGarden(bx,bz,h+1.3,7,13);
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

type District='landmark'|'business'|'residential'|'hospital'|'civic'|'transit'|'museum'|'industry'|'campus'|'garden'|'park';
const assigned=new Map<number,District>();
for(const [kind,x,z] of [['landmark',-22,-20],['hospital',65,-53],['civic',88,-83],['transit',24,-18],['museum',63,23],['garden',43,96]] as const){
 const candidate=parcels.filter(p=>!assigned.has(p.id)&&p.site&&Math.min(p.site.width,p.site.depth)>(kind==='landmark'?21:16)).sort((a,b)=>Math.hypot(a.center.x-x,a.center.z-z)-Math.hypot(b.center.x-x,b.center.z-z))[0];
 if(candidate)assigned.set(candidate.id,kind);
}
export const districtSites=parcels.map(p=>{
 const kind=assigned.get(p.id)??((p.area<1050||!p.site||Math.min(p.site.width,p.site.depth)<12)?'park':p.center.x>38&&p.center.z>30?'park':p.center.x<-25&&p.center.z>25?'industry':p.center.z<-25&&p.center.x>10?'campus':p.center.x<-25&&p.center.z<-50?'residential':'business');
 return {parcel:p,kind};
});
function placeDistrict(kind:District,site:FittedSite,index:number){
 const scale=Math.min(1.15,site.width/32,site.depth/32);if(scale<.35)return;
 const starts=Object.fromEntries(Object.entries(districtModels).map(([key,value])=>[key,value.length])) as Record<Kind,number>;
 if(kind==='landmark')business(0,0,5);else if(kind==='business')business(0,0,[0,1,4][index%3]);
 else if(kind==='residential')residential(0,0,index);else if(kind==='hospital')hospital(0,0);else if(kind==='civic')civic(0,0);
 else if(kind==='transit')transit(0,0);else if(kind==='museum')museum(0,0);else if(kind==='industry')industry(0,0,index%2?12:8);
 else if(kind==='campus')campus(0,0);else if(kind==='garden')garden(0,0,11);else woodland(0,0,index);
 const c=Math.cos(site.angle),s=Math.sin(site.angle),height=Math.max(.62,Math.sqrt(scale));
 for(const key of Object.keys(districtModels) as Kind[])for(let i=starts[key];i<districtModels[key].length;i++){
  const p=districtModels[key][i],x=p.p[0]*scale,z=p.p[2]*scale;
  p.p=[site.x+x*c-z*s,p.p[1]*height+.1,site.z+x*s+z*c];p.s=[p.s[0]*scale,p.s[1]*height,p.s[2]*scale];p.yaw=-site.angle;
 }
}
function line(a:{x:number;z:number},b:{x:number;z:number},width:number,height:number,y:number,color:string,kind:'box'|'glow'='box'){
 const length=Math.hypot(b.x-a.x,b.z-a.z);add(kind,(a.x+b.x)/2,y,(a.z+b.z)/2,width,height,length,color,Math.atan2(b.x-a.x,b.z-a.z));
}
function square(x:number,z:number,side:number,angle:number){const c=Math.cos(angle),s=Math.sin(angle);return[[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dz])=>({x:x+(dx*c-dz*s)*side/2,z:z+(dx*s+dz*c)*side/2}));}
function separated(a:{x:number;z:number}[],b:{x:number;z:number}[],gap=3){return !a.some(v=>pointInPolygon(v,b))&&!b.some(v=>pointInPolygon(v,a))&&a.every((v,i)=>b.every((w,j)=>segmentDistance(v,a[(i+1)%4],w,b[(j+1)%4])>gap));}
for(const {parcel:p,kind} of districtSites){
 if(p.curb.length)citySurfaces.push({points:chamferPolygon(p.curb,3.0,3),top:.48,depth:.35,color:'#b7b9a4',kind:'paving'});
 if(p.interior.length)citySurfaces.push({points:chamferPolygon(p.interior,2.4,3),top:.6,depth:.14,color:kind==='park'||kind==='garden'?'#76936e':'#91a091',kind:kind==='park'||kind==='garden'?'grass':'paving'});
 if(p.site)placeDistrict(kind,p.site,p.id);
 const occupied=p.site?[square(p.site.x,p.site.z,Math.min(1.15,p.site.width/32,p.site.depth/32)*32,p.site.angle)]:[];
 if(p.site&&Math.min(p.site.width,p.site.depth)>=11.2)buildingFootprints.push({parcelId:p.id,points:occupied[0]});
 if(p.interior.length){
  const minX=Math.min(...p.interior.map(v=>v.x)),maxX=Math.max(...p.interior.map(v=>v.x)),minZ=Math.min(...p.interior.map(v=>v.z)),maxZ=Math.max(...p.interior.map(v=>v.z)),angle=p.site?.angle??0;
  let count=0;
  if(!['park','garden'].includes(kind)&&p.area>2200)for(let x=minX+9;x<maxX-8&&count<4;x+=12)for(let z=minZ+9;z<maxZ-8&&count<4;z+=12){
   const side=14,corners=square(x,z,side,angle);
   if(corners.every(v=>pointInPolygon(v,p.interior))&&!corners.some((v,i)=>p.interior.some((w,j)=>segmentsCross(v,corners[(i+1)%4],w,p.interior[(j+1)%p.interior.length])))&&occupied.every(o=>separated(corners,o))){
    placeDistrict(kind==='industry'?'industry':kind==='campus'||kind==='hospital'||kind==='civic'?'campus':'business',{x,z,width:side,depth:side,angle,corners},p.id+count+1);occupied.push(corners);buildingFootprints.push({parcelId:p.id,points:corners});count++;
   }
  }
  for(let x=minX+4;x<maxX-2;x+=8)for(let z=minZ+4;z<maxZ-2;z+=8){const point={x,z};if((Math.round(x+z)+p.id)%3!==0||!pointInPolygon(point,p.interior)||!roadClear(point,2)||occupied.some(o=>pointInPolygon(point,o)||o.some((v,i)=>segmentDistance(point,point,v,o[(i+1)%4])<3)))continue;if(kind!=='park'&&kind!=='garden')planter(x,z,2.8,2.8);tree(x,z,.7+(p.id%3)*.08,p.id+Math.round(x));}
 }
 // Soft planting at the unused tips of larger, nonrectangular parcels.
 for(let j=0;j<p.interior.length;j++){const v=p.interior[j],point={x:p.center.x+(v.x-p.center.x)*.78,z:p.center.z+(v.z-p.center.z)*.78};if((kind==='park'||!p.site)&&roadClear(point,1.6)&&pointInPolygon(point,p.interior))tree(point.x,point.z,.8,j+p.id);}
}
for(let i=0;i<terrainOutline.length;i++){
 const a=terrainOutline[i],b=terrainOutline[(i+1)%terrainOutline.length];line(a,b,.12,.12,-1.1,'#62afad','glow');
}
export function signalHeadPosition(e:{from:number;to:number;dx:number;dz:number}){
 const p=lanePoint(e.from,e.to,stopProgress(e.from,e.to));
 return {x:p.x-e.dz*1.25-e.dx*.28,y:4.35,z:p.z+e.dx*1.25-e.dz*.28};
}
// Roads, paint, crossings and cantilever signal posts all use the same geometric graph.
for(const e of edges.filter(e=>e.from<e.to)){
 const a=nodes[e.from],b=nodes[e.to],angle=Math.atan2(e.dx,e.dz);
 add('asphalt',(a.x+b.x)/2,.13,(a.z+b.z)/2,9,.18,e.length,'#314149',angle);
 const start=junctionRadii[e.from]+1,end=e.length-junctionRadii[e.to]-1;
 for(const side of [-1,1])line({x:a.x+e.dx*start-e.dz*side*4.2,z:a.z+e.dz*start+e.dx*side*4.2},{x:a.x+e.dx*end-e.dz*side*4.2,z:a.z+e.dz*end+e.dx*side*4.2},.08,.025,.235,'#b9c5b4');
 for(let distance=start+2;distance<end-1;distance+=5)box(a.x+e.dx*distance,.235,a.z+e.dz*distance,.1,.025,2.2,'#c4bb93',angle);
 const mid={x:(a.x+b.x)/2-e.dz*6,z:(a.z+b.z)/2+e.dx*6};
 if(roadClear(mid,.3))lamp(mid.x,mid.z,angle);
}
for(const n of nodes)add('asphaltDisc',n.x,.13,n.z,junctionRadii[n.id],.18,junctionRadii[n.id],'#314149');
for(const e of edges){
 const p=lanePoint(e.from,e.to,stopProgress(e.from,e.to)),angle=Math.atan2(e.dx,e.dz),mid=lanePoint(e.from,e.to,.5);
 if(e.length-junctionRadii[e.from]-junctionRadii[e.to]>13){
  box(mid.x,.255,mid.z,.12,.025,1.7,'#c1cdc1',angle);
  for(const side of [-1,1])box(mid.x+side*.27*Math.cos(angle)+.65*e.dx,.255,mid.z-side*.27*Math.sin(angle)+.65*e.dz,.12,.025,.85,'#c1cdc1',angle-side*Math.PI/4);
 }
 box(p.x,.255,p.z,3,.035,.25,'#dbe0c9',angle);
 // Zebra bars remain outside the junction centre, oriented to the approach.
 for(let j=-1;j<=1;j++)box(p.x+e.dx*1.3-e.dz*j,.26,p.z+e.dz*1.3+e.dx*j,.5,.035,1.3,'#d4dccc',angle);
 // Sleek L-arm cantilever signal pole reaching over the lane
 const sx=p.x-e.dz*3.05,sz=p.z+e.dx*3.05,hx=p.x-e.dz*1.25,hz=p.z+e.dx*1.25;
 box(sx,2.25,sz,.16,4.5,.16,C.steel);
 box((sx+hx)/2,4.45,(sz+hz)/2,1.95,.13,.13,C.steel,angle);
 box(hx,4.35,hz,1.5,.55,.32,'#162630',angle);
}
// A promenade follows the irregular eastern shore with seawall, wooden rails, bollards & pier.
for(let i=0;i<shoreline.length-1;i+=4){
 const a=shoreline[i],b=shoreline[Math.min(i+4,shoreline.length-1)],length=Math.hypot(b.x-a.x,b.z-a.z),nx=-(b.z-a.z)/length,nz=(b.x-a.x)/length,start={x:a.x+nx*6,z:a.z+nz*6},end={x:b.x+nx*6,z:b.z+nz*6};
 line(start,end,2.9,.14,.42,'#b8b099');
 line({x:a.x+nx*2.1,z:a.z+nz*2.1},{x:b.x+nx*2.1,z:b.z+nz*2.1},.75,1.35,-.45,'#5e6e74');
 line({x:a.x+nx*2.35,z:a.z+nz*2.35},{x:b.x+nx*2.35,z:b.z+nz*2.35},.12,.1,.88,C.wood);
 const point={x:(start.x+end.x)/2+nx*3,z:(start.z+end.z)/2+nz*3};if(roadClear(point,2))tree(point.x,point.z,.85,i);
 if(i%8===0){const lp={x:(start.x+end.x)/2-nx*1.8,z:(start.z+end.z)/2-nz*1.8};if(roadClear(lp,1.5))lamp(lp.x,lp.z,Math.atan2(nx,nz));}
}
// Scenic wooden pier jutting into the eastern bay + 2 moored marina sailboats
{
 const idx=Math.floor(shoreline.length*0.48),a=shoreline[idx],b=shoreline[Math.min(idx+2,shoreline.length-1)];
 const len=Math.hypot(b.x-a.x,b.z-a.z),nx=-(b.z-a.z)/len,nz=(b.x-a.x)/len,ang=Math.atan2(nx,nz);
 const px=a.x-nx*7.5,pz=a.z-nz*7.5;
 box(px,-.45,pz,3.6,.22,16,C.wood,ang);
 box(a.x-nx*15,-.45,a.z-nz*15,6.4,.24,4.2,C.wood,ang);
 lamp(a.x-nx*15,a.z-nz*15,ang);
 for(const side of [-1,1]){
  const bx=a.x-nx*12+nz*side*5.2,bz=a.z-nz*12-nx*side*5.2;
  box(bx,-.95,bz,1.5,.5,4.2,'#edf3f7',ang+Math.PI/2);
  glass(bx,-.52,bz,1.0,.42,1.6,'#3a6c80',ang+Math.PI/2);
  cylinder(bx,1.1,bz,.045,3.2,'#d4dee6');
 }
}

const organicScene:CitySceneData={
 mapId:'organic',
 districtModels,
 citySurfaces,
 buildingFootprints,
 terrainOutline,
 underlays:[],
 cameraPresets:{
  perspective:{pos:[162,122,176],target:[4,6,4],fitBase:1.05},
  overview:{pos:[250,220,260],target:[10,0,12],fitBase:1.18},
  top:{pos:[10,355,22],target:[10,0,14],fitBase:1.18},
  closeup:{pos:[76,42,88],target:[0,6,0],fitBase:1.0},
 },
 presetLabels:{
  perspective:'默认视角',
  overview:'全岛鸟瞰',
  top:'俯视路网',
  closeup:'街区近景',
 },
 expresswayKeys:new Set(),
};

let cachedZhujiangScene:CitySceneData|null=null;
export function getCityScene(mapId:MapId):CitySceneData{
 if(mapId==='organic')return organicScene;
 if(!cachedZhujiangScene)cachedZhujiangScene=buildZhujiangScene();
 return cachedZhujiangScene;
}
