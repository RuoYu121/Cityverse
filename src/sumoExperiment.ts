import {Simulation,type FollowingModel,type Demand,type ExitReservation} from './simulation';
import {IDM} from './following';
import {nodes,road,laneAxis,NETWORK_VERSION,entryProgress} from './network';

// Four straight movements at the real central intersection. No turns or rerouting.
export const sumoPaths=[[11,12,13],[13,12,11],[7,12,17],[17,12,7]];
export const sumoSettings={networkVersion:NETWORK_VERSION,seeds:[2026,2027,2028],demandSeconds:90,drainSeconds:90,step:.1,interval:1.5,green:18,yellow:2,allRed:2,roadSpeed:10,crossingSpeed:4,...IDM};
export function sharedDemand(seed:number,interval=sumoSettings.interval):Demand[]{
 if(!Number.isFinite(interval)||interval<=0)throw Error('Demand interval must be positive and finite');
 let state=seed;const demands:Demand[]=[];
 for(let at=0;at<sumoSettings.demandSeconds;at+=interval){state=(Math.imul(1664525,state)+1013904223)>>>0;const path=sumoPaths[Math.floor(state/4294967296*sumoPaths.length)];demands.push({id:demands.length,at,start:path[0],end:path[2]});}
 return demands;
}
export function runCityJunction(seed:number,model:FollowingModel,options:{junctionFollowing?:boolean;exitReservation?:ExitReservation;interval?:number;onStep?:(sim:Simulation)=>void}={}){
 const sim=new Simulation('normal','fixed',seed,'distance');sim.followingModel=model;sim.nextSpawn=Infinity;sim.incidentOverride=false;
 sim.junctionFollowing=options.junctionFollowing??false;sim.exitReservation=options.exitReservation??'exclusive';
 // Boundary nodes stay green. Only node 12 runs the fixed 18/2/2 program.
 for(const path of sumoPaths){sim.signals[path[2]].axis=laneAxis(12,path[2]);sim.signals[path[2]].elapsed=-1e9;}
 sim.signals[12].axis=0;
 const demands=sharedDemand(seed,options.interval),total=sumoSettings.demandSeconds+sumoSettings.drainSeconds;let next=0,maxQueue=0;
 for(let i=0;i<total/sumoSettings.step;i++){
  while(next<demands.length&&demands[next].at<=sim.time+1e-8){const d=demands[next++],path=sumoPaths.find(p=>p[0]===d.start)!;sim.demands.push({...d});sim.pending.push({...d,path:[...path]});}
  sim.step(sumoSettings.step);
  options.onStep?.(sim);
  const lanes=new Map<string,number>();for(const c of sim.cars)if(!c.crossing&&c.speed<1)lanes.set(sim.key(c),(lanes.get(sim.key(c))??0)+1);
  for(const n of lanes.values())maxQueue=Math.max(maxQueue,n);
 }
 const m=sim.metrics();return {engine:'cityverse',model,seed,generated:m.generated,completed:m.completed,unfinished:m.unfinished,meanPlannedTrip:m.completed?m.trip:null,cityLowSpeedWait:m.totalWait,maxQueue};
}
export function sumoFixture(){return {settings:sumoSettings,nodes:[7,11,12,13,17].map(i=>nodes[i]),paths:sumoPaths,edges:sumoPaths.flatMap(p=>p.slice(1).map((to,i)=>{const e=road(p[i],to);return {...e,entryPosition:entryProgress(e.from,e.to)*e.length};})),demands:sumoSettings.seeds.map(seed=>({seed,demands:sharedDemand(seed)}))};}
