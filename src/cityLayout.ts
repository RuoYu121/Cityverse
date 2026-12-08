import {nodes,edges,outgoing,type Point} from './network';
import {polygonArea,centroid,insetPolygon,fittedSite,distanceToSegment,type FittedSite} from './geometry';
function smooth(points:Point[],closed:boolean,steps=8){const result:Point[]=[],count=closed?points.length:points.length-1;for(let i=0;i<count;i++)for(let k=0;k<steps;k++){const t=k/steps,at=(j:number)=>points[closed?(j+points.length)%points.length:Math.max(0,Math.min(points.length-1,j))],a=at(i-1),b=at(i),c=at(i+1),d=at(i+2),value=(key:'x'|'z')=>.5*(2*b[key]+(-a[key]+c[key])*t+(2*a[key]-5*b[key]+4*c[key]-d[key])*t*t+(-a[key]+3*b[key]-3*c[key]+d[key])*t*t*t);result.push({x:value('x'),z:value('z')});}if(!closed)result.push(points.at(-1)!);return result;}
const outlineControls:Point[]=[[-165,-70],[-132,-139],[-57,-152],[43,-143],[122,-119],[160,-80],[165,-22],[155,18],[147,47],[152,70],[147,96],[166,132],[117,169],[34,176],[-56,166],[-124,134],[-159,75],[-174,0]].map(([x,z])=>({x,z}));
export const terrainOutline=smooth(outlineControls,true);
export const shoreline=terrainOutline.slice(5*8,12*8+1);
export type Surface={points:Point[];top:number;depth:number;color:string;kind:'terrain'|'paving'|'grass'|'water'};
export type Parcel={id:number;nodes:number[];points:Point[];curb:Point[];interior:Point[];center:Point;area:number;site:FittedSite|null};
export function computeParcels(netNodes:readonly (Point&{id:number})[],netEdges:readonly {from:number;to:number;key:string;dx:number;dz:number}[],netOutgoing:readonly (readonly {to:number;dx:number;dz:number}[])[]):Parcel[]{
 const ordered=netOutgoing.map(list=>list.slice().sort((a,b)=>Math.atan2(a.dz,a.dx)-Math.atan2(b.dz,b.dx)).map(e=>e.to));
 const used=new Set<string>(),faces:number[][]=[];
 for(const edge of netEdges){if(used.has(edge.key))continue;const face:number[]=[];let a=edge.from,b=edge.to;
  for(let step=0;step<=netEdges.length;step++){const key=a+'-'+b;if(used.has(key))break;used.add(key);face.push(a);const neighbors=ordered[b],next=neighbors[(neighbors.indexOf(a)+neighbors.length-1)%neighbors.length];a=b;b=next;if(a===edge.from&&b===edge.to)break;}
  if(face.length>=3&&polygonArea(face.map(id=>netNodes[id]))>100)faces.push(face);
 }
 return faces.map((ids,id)=>{const points=ids.map(i=>netNodes[i]),curb=insetPolygon(points,5.2),interior=insetPolygon(points,8),center=centroid(points);return{id,nodes:ids,points,curb,interior,center,area:polygonArea(points),site:fittedSite(interior)};});
}
export const parcels:Parcel[]=computeParcels(nodes,edges,outgoing);
export const surfaces:Surface[]=[
 {points:terrainOutline,top:-.08,depth:4.3,color:'#2a4147',kind:'terrain'},
 {points:terrainOutline,top:.04,depth:.15,color:'#718270',kind:'grass'}
];
export function roadClear(point:Point,radius=1){return edges.every(e=>distanceToSegment(point,nodes[e.from],nodes[e.to])>5.1+radius);}
