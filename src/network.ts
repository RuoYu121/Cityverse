import type {MapId, NetworkDefinition} from './maps/types';
import {zhujiangDefinition} from './maps/zhujiangNetwork';

export type Point={x:number;z:number};
export const ROAD_LENGTH=40; // Reference length for dimensionless route costs.

const organicRows:number[][][]=[
 [[-97,-124],[-60,-126],[-20,-125],[22,-118],[65,-110],[104,-100],[133,-88]],
 [[-121,-81],[-87,-79],[-44,-80],[0,-80],[47,-71],[88,-60],[123,-52]],
 [[-134,-37],[-92,-36],[-47,-38],[0,-40],[43,-32],[88,-17],[134,-13]],
 [[-137,6],[-89,7],[-40,0],[0,0],[40,0],[83,11],[133,19]],
 [[-134,48],[-87,46],[-43,42],[0,40],[42,44],[85,48],[128,52]],
 [[-124,92],[-82,92],[-40,87],[0,84],[40,85],[80,89],[120,88]],
 [[-101,132],[-62,142],[-24,148],[20,146],[62,141],[104,135],[144,126]]
];

function buildOrganicDefinition(): NetworkDefinition {
  const netNodes:Array<Point&{id:number}>=[];
  const netNames=['西北入口','北部商务区','科技大道北','公共服务北','东北入口','西部商务区','商业中心','创新路口','市民广场','东部服务区','西城入口','中央西路','城市中枢','中央东路','东城入口','西部产业区','智造园区','生态大道','滨水公园','东部生态区','西南入口','产业大道南','南城入口','绿地南路','东南入口'];
  const grid:number[][]=Array.from({length:7},()=>Array(7).fill(-1));
  function node(row:number,col:number){const [x,z]=organicRows[row][col],id=netNodes.length;netNodes.push({id,x,z});grid[row][col]=id;}
  for(let r=1;r<6;r++)for(let c=1;c<6;c++)node(r,c);
  const north=['西北滨岸','北城商务西','北城商务路','北城门户','北城服务路','北城服务东','东北滨岸'];
  const south=['西南滨岸','南城产业西','南城产业路','南城门户','南城生态路','南城公园东','东南滨岸'];
  const west=['西部商务北','西部商住路','西城门户','西部产业路','西部产业南'];
  const east=['东部服务北','东部文化路','东城门户','东部生态路','东部公园南'];
  for(let r=0;r<7;r++)for(let c=0;c<7;c++)if(r===0||r===6||c===0||c===6){node(r,c);netNames.push(r===0?north[c]:r===6?south[c]:(c===0?west:east)[r-1]);}
  const pair=(a:number,b:number)=>a<b?a+'-'+b:b+'-'+a;
  const removed=new Set([[4,9],[28,2],[3,4],[5,6],[36,10],[15,16],[17,22],[23,24]].map(([a,b])=>pair(a,b)));
  const links:Array<[number,number]>=[];
  for(let r=0;r<7;r++)for(let c=0;c<7;c++)for(const [dr,dc] of [[0,1],[1,0]])if(r+dr<7&&c+dc<7){const a=grid[r][c],b=grid[r+dr][c+dc];if(!removed.has(pair(a,b)))links.push([a,b]);}
  links.push([26,1],[1,7],[7,13],[13,19],[19,41]);
  return {
    id:'organic',
    label:'经典滨海岛城',
    subtitle:'海岸丘陵 · 不规则滨海示范路网',
    headingTitle:'城市交通，一目了然',
    headingSub:'模拟交通状态，探索更高效的城市运行方式。',
    version:'organic-v1',
    halfExtent:178,
    nodes:netNodes.map(n=>({...n,name:netNames[n.id]})),
    links,
    heroNode:12,
    heroRoad:'12-13',
    incidentRoads:['12-13','13-12'],
    incidentLabel:'中央东路',
    closureCorridorRoads:['12-13','13-12','11-12','12-11','13-14','14-13'],
    warningCorridorRoads:['11-12','12-11','7-12','12-7','12-17','17-12'],
    defaultRoute:[25,48],
  };
}

export const organicDefinition=buildOrganicDefinition();
export const MAP_DEFINITIONS:Record<MapId,NetworkDefinition>={
  organic:organicDefinition,
  zhujiang:zhujiangDefinition,
};

export type Road={from:number;to:number;key:string;length:number;dx:number;dz:number};
export type LaneGeometry=Readonly<{entry:number;stop:number;gap:number;capacity:number}>;

export let NETWORK_VERSION='organic-v1';
export let CITY_HALF_EXTENT=178;
export let activeMapId:MapId='organic';
export let activeHeroNode=12;
export let activeHeroRoad='12-13';
export let activeIncidentRoads:[string,string]=['12-13','13-12'];
export let activeIncidentLabel='中央东路';
export let activeClosureCorridorRoads:string[]=['12-13','13-12','11-12','12-11','13-14','14-13'];
export let activeWarningCorridorRoads:string[]=['11-12','12-11','7-12','12-7','12-17','17-12'];
export let activeDefaultRoute:[number,number]=[25,48];
export let activeExpresswayKeys=new Set<string>();

export const nodes:Array<Point&{id:number}>=[];
export const names:string[]=[];
export const edges:Road[]=[];
export const outgoing:Road[][]=[];
export const junctionRadii:number[]=[];

const roadMap=new Map<string,Road>();
const laneGeometryByKey=new Map<string,LaneGeometry>();

export function getNetworkMeta(mapId:MapId=activeMapId):NetworkDefinition{
  return MAP_DEFINITIONS[mapId];
}

export function setActiveNetwork(mapId:MapId){
  const def=MAP_DEFINITIONS[mapId];
  activeMapId=def.id;
  NETWORK_VERSION=def.version;
  CITY_HALF_EXTENT=def.halfExtent;
  activeHeroNode=def.heroNode;
  activeHeroRoad=def.heroRoad;
  activeIncidentRoads=[def.incidentRoads[0],def.incidentRoads[1]];
  activeIncidentLabel=def.incidentLabel;
  activeClosureCorridorRoads=[...(def.closureCorridorRoads??[def.heroRoad])];
  activeWarningCorridorRoads=[...(def.warningCorridorRoads??[])];
  activeDefaultRoute=[def.defaultRoute[0],def.defaultRoute[1]];
  activeExpresswayKeys=new Set(def.expresswayLinks??[]);

  nodes.splice(0,nodes.length,...def.nodes.map(n=>({id:n.id,x:n.x,z:n.z})));
  names.splice(0,names.length,...def.nodes.map(n=>n.name));

  const builtEdges:Road[]=def.links.flatMap(([a,b])=>[[a,b],[b,a]].map(([from,to])=>{
    const dx=nodes[to].x-nodes[from].x,dz=nodes[to].z-nodes[from].z,length=Math.hypot(dx,dz);
    return {from,to,key:from+'-'+to,length,dx:dx/length,dz:dz/length};
  }));
  edges.splice(0,edges.length,...builtEdges);

  roadMap.clear();
  for(const e of edges)roadMap.set(e.key,e);

  const builtOutgoing:Road[][]=nodes.map(n=>edges.filter(e=>e.from===n.id));
  outgoing.splice(0,outgoing.length,...builtOutgoing);

  const builtRadii=outgoing.map(list=>{
    if(list.length<2)return 6;
    let angle=Math.PI;
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)angle=Math.min(angle,Math.acos(Math.max(-1,Math.min(1,list[i].dx*list[j].dx+list[i].dz*list[j].dz))));
    return Math.min(12,Math.max(6,4.7/Math.tan(angle/2)));
  });
  junctionRadii.splice(0,junctionRadii.length,...builtRadii);

  laneGeometryByKey.clear();
  for(const edge of edges){
    const entry=junctionRadii[edge.from]/edge.length,stop=1-junctionRadii[edge.to]/edge.length,gap=5/edge.length;
    laneGeometryByKey.set(edge.key,Object.freeze({entry,stop,gap,capacity:Math.floor((stop-entry)/gap)+1}));
  }
}

// Initialize default organic-v1 network immediately so module load & Vitest stay deterministic.
setActiveNetwork('organic');

export const organicNetworkSnapshot = Object.freeze({
  version: NETWORK_VERSION,
  nodes: nodes.map(n => ({...n})),
  names: [...names],
  edges: edges.map(e => ({...e})),
  edgeMap: new Map(edges.map(e => [e.key, {...e}])),
  laneGeometry: new Map(edges.map(e => [e.key, laneGeometryByKey.get(e.key)!])),
});

export function withOrganicNetwork<T>(fn: () => T): T {
  if (activeMapId === 'organic') return fn();
  const prev = activeMapId;
  setActiveNetwork('organic');
  try {
    return fn();
  } finally {
    setActiveNetwork(prev);
  }
}

export function road(from:number,to:number){const e=roadMap.get(from+'-'+to);if(!e)throw new Error('不存在的道路 '+from+'-'+to);return e;}
export function roadMovementAt(from:number,node:number,to?:number){
 if(to===undefined)return 'straight';
 const incoming=road(from,node),out=road(node,to);
 const angle=Math.atan2(incoming.dx*out.dz-incoming.dz*out.dx,incoming.dx*out.dx+incoming.dz*out.dz);
 return Math.abs(angle)<Math.PI/15?'straight':Math.abs(angle)>Math.PI*5/6?'uturn':angle>0?'right':'left';
}
export const laneAxis=(from:number,to:number):0|1=>Math.abs(nodes[to].x-nodes[from].x)>=Math.abs(nodes[to].z-nodes[from].z)?0:1;
export function laneGeometry(key:string){
 const lane=laneGeometryByKey.get(key);
 if(!lane)throw Error('不存在的道路 '+key);
 return lane;
}
export const entryProgress=(from:number,to:number)=>laneGeometry(from+'-'+to).entry;
export const stopProgress=(from:number,to:number)=>laneGeometry(from+'-'+to).stop;
export const gapProgress=(from:number,to:number)=>laneGeometry(from+'-'+to).gap;
export function lanePoint(from:number,to:number,p:number):Point{const a=nodes[from],e=road(from,to);return{x:a.x+e.dx*e.length*p-e.dz*1.8,z:a.z+e.dz*e.length*p+e.dx*1.8};}
export function routeDistance(path:number[]){return path.slice(1).reduce((sum,to,i)=>sum+road(path[i],to).length,0);}
export function routeCost(path:number[],weights:Record<string,number>={}){return path.slice(1).reduce((sum,to,i)=>{const e=road(path[i],to),w=weights[e.key]??1;return sum+(Number.isFinite(w)?e.length/ROAD_LENGTH*Math.max(1,w):Infinity);},0);}
export type SearchAlgorithm='astar'|'dijkstra';
export type SearchResult={algorithm:SearchAlgorithm;path:number[];cost:number;expanded:number;relaxed:number};
export function searchRoute(start:number,end:number,weights:Record<string,number>={},algorithm:SearchAlgorithm='astar'):SearchResult{
 const result:SearchResult={algorithm,path:[],cost:Infinity,expanded:0,relaxed:0};
 if(!nodes[start]||!nodes[end])return result;
 const open=new Set([start]),closed=new Set<number>(),g=new Map([[start,0]]),previous=new Map<number,number>();
 const h=(i:number)=>algorithm==='astar'?Math.hypot(nodes[i].x-nodes[end].x,nodes[i].z-nodes[end].z)/ROAD_LENGTH:0;
 while(open.size){
  const u=[...open].sort((a,b)=>g.get(a)!+h(a)-g.get(b)!-h(b))[0];
  result.expanded++;
  if(u===end){const path=[u];while(previous.has(path[0]))path.unshift(previous.get(path[0])!);return {...result,path,cost:g.get(u)!};}
  open.delete(u);closed.add(u);
  for(const e of outgoing[u]){const w=weights[e.key]??1;if(!Number.isFinite(w)||closed.has(e.to))continue;const value=g.get(u)!+e.length/ROAD_LENGTH*Math.max(1,w);if(value<(g.get(e.to)??Infinity)){g.set(e.to,value);previous.set(e.to,u);open.add(e.to);result.relaxed++;}}
 }return result;
}
export const astar=(start:number,end:number,weights:Record<string,number>={})=>searchRoute(start,end,weights,'astar').path;
export const dijkstra=(start:number,end:number,weights:Record<string,number>={})=>searchRoute(start,end,weights,'dijkstra').path;
