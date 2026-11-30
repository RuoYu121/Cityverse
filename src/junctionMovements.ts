import {segmentDistance} from './geometry';
import {edges,laneAxis,nodes,outgoing,type Point} from './network';
import type {Movement} from './simulation';

export const movementKey=(from:number,node:number,to?:number)=>`${from}-${node}-${to??'end'}`;
export type MovementGeometry={key:string;from:number;to:number|undefined;kind:Movement;points:readonly Point[]};
export type MovementPhase={id:string;axis:0|1;seconds:number;allowed:ReadonlySet<string>};

export function createMovementPlan(node:number,trace:(from:number,node:number,to?:number)=>Pick<MovementGeometry,'kind'|'points'>,
 timing:Readonly<{through:number;left:number}>={through:18,left:6}){
 if(!Number.isFinite(timing.through)||timing.through<2||!Number.isFinite(timing.left)||timing.left<2)
  throw Error('车流相位绿灯须至少 2 秒');
 if(!nodes[node])throw Error('Unknown junction');
 const movements:MovementGeometry[]=[];
 for(const {from} of edges.filter(edge=>edge.to===node)){
  const destinations=[undefined,...outgoing[node].map(edge=>edge.to)];
  for(const to of destinations)movements.push({key:movementKey(from,node,to),from,to,...trace(from,node,to)});
 }
 const pairs=new Map<string,Set<string>>();
 for(const movement of movements)pairs.set(movement.key,new Set([movement.key]));
 for(let i=0;i<movements.length;i++)for(let j=i+1;j<movements.length;j++){
  const a=movements[i],b=movements[j];
  const shared=a.from===b.from||a.to!==undefined&&a.to===b.to;
  const close=a.points.slice(1).some((point,index)=>b.points.slice(1).some((other,indexB)=>
   segmentDistance(a.points[index],point,b.points[indexB],other)<3.1));
  if(shared||close){pairs.get(a.key)!.add(b.key);pairs.get(b.key)!.add(a.key);}
 }
 const phases:MovementPhase[]=[];
 for(const axis of [0,1] as const)for(const left of [false,true]){
  const allowed=new Set(movements.filter(m=>laneAxis(m.from,node)===axis&&((m.kind==='left'||m.kind==='uturn')===left)).map(m=>m.key));
  if(allowed.size)phases.push({id:`${axis===0?'A':'B'}-${left?'left':'through'}`,axis,seconds:left?timing.left:timing.through,allowed});
 }
 if(!phases.length)throw Error('Junction has no movements');
 return {movements,phases,conflicts:(first:string,second:string)=>pairs.get(first)?.has(second)??true};
}
