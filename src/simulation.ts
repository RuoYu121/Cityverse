import {activeEvent,validateEvent,replayableEvent,SCENARIO_EVENT_LIMIT,SCENARIO_EVENT_LIMIT_MESSAGE,type EventSpec,type EventRecord} from './trafficEvents';
import {astar,nodes,edges,road,roadMovementAt,lanePoint,laneAxis,laneGeometry,entryProgress,stopProgress,routeCost,activeIncidentRoads,activeMapId} from './network';
import {pressureRequest,type PressureDecision,type PressureMovement} from './pressurePolicy';
import {segmentDistance} from './geometry';
import {IDM,idmAcceleration,integrateMotion,approachSpeed,type FollowingModel} from './following';
import {SimulationIndexes} from './simulationIndexes';
import {validateDemandSchedule,type DemandSchedule} from './demandSchedule';
import {clockHourAt,tidalDemandMultiplier} from './dayCycle';
import {createMovementPlan,movementKey} from './junctionMovements';
export type {FollowingModel} from './following';
export {astar,nodes,edges,names,lanePoint,laneAxis,entryProgress,stopProgress,gapProgress,routeDistance} from './network';
export type Scenario = 'normal' | 'peak' | 'incident';
export type Mode = 'fixed' | 'adaptive';
export type AdaptiveRule = 'queue' | 'capacity';
export type Routing = 'distance' | 'dynamic' | 'pure-distance' | 'travel-time';
export type JunctionMode = 'exclusive' | 'parallel';
export type ExitReservation = 'exclusive' | 'shared';
export type JunctionResearchSettings=Readonly<{
  advance:'legacy'|'spacing';continuousAdmission:boolean;reservation:ExitReservation;
  turnGuard?:Readonly<{remainingSlots:number;distance:number;waitSeconds:number}>;
}>;
export type FollowingResearchSettings=Readonly<{headway?:number;comfortableBrake?:number;crossingSpeed?:number;approachCrossingGap?:boolean}>;
export const JUNCTION_GAP=IDM.length+IDM.minGap+.1;
// CV-25: cap the total in-flight load (cars + pending). Procedural spawning pauses when reached,
// so interactive runs with demandUntil=Infinity converge near the network bandwidth instead of
// gridlocking. Does not affect scheduled demand (finite by construction) or bounded experiments.
export const DEMAND_BACKPRESSURE=Object.freeze({version:'in-flight-v1',inFlight:240,retrySeconds:1,tripWindow:3600});
export const TURN_FAIRNESS=Object.freeze({version:'near-line-v1',distance:1,wait:4,greenExtension:4});
export type TurnFairnessComponents = Readonly<{
  waitOrder: boolean;
  straightYield: boolean;
  greenExtension: boolean;
  opposingWaitLimit?: number;
}>;
export type Movement=ReturnType<typeof roadMovementAt>;
export type ExitBlockReason='exit-closed'|'exit-reserved'|'exit-entrance'|'exit-full';
export type AdmissionReason=ExitBlockReason|'red'|'yellow'|'all-red'|'conflict'|'yield'|'metered';
export type AdmissionAttempt={
  time:number;step:number;node:number;vehicleId:number;movement:Movement;incoming:string;outgoing:string|null;
  axis:0|1;phase:'green'|'yellow'|'all-red';reason:AdmissionReason|null;outletVehicles:number;outletReservations:number;
};
export function movement(c:Car):Movement {return roadMovementAt(c.path[c.leg],c.path[c.leg+1],c.path[c.leg+2]);}
export function sameStraightMovement(a:Car,b:Car){return movement(a)==='straight'&&movement(b)==='straight'&&a.path[a.leg]===b.path[b.leg]&&a.path[a.leg+1]===b.path[b.leg+1]&&a.path[a.leg+2]===b.path[b.leg+2];}
const compatibilityCache=new Map<string,boolean>();
export function compatible(a:Car,b:Car):boolean {
 if(a.path[a.leg+1]!==b.path[b.leg+1]||movement(a)!=='straight'||movement(b)!=='straight')return false;
 const ar=road(a.path[a.leg],a.path[a.leg+1]),br=road(b.path[b.leg],b.path[b.leg+1]);if(ar.dx*br.dx+ar.dz*br.dz>-.99)return false;
 const key=[a.path.slice(a.leg,a.leg+3).join('-'),b.path.slice(b.leg,b.leg+3).join('-')].sort().join('/');const cached=compatibilityCache.get(key);if(cached!==undefined)return cached;
 const ca=makeCrossing(a),cb=makeCrossing(b),pa=Array.from({length:13},(_,i)=>bezier(ca.points,i/12)),pb=Array.from({length:13},(_,i)=>bezier(cb.points,i/12));
 let safe=true;for(let i=0;i<12&&safe;i++)for(let j=0;j<12;j++)if(segmentDistance(pa[i],pa[i+1],pb[j],pb[j+1])<3.1){safe=false;break;}
 if(compatibilityCache.size>10000)compatibilityCache.clear();compatibilityCache.set(key,safe);return safe;
}
export type Reroute = {time:number;carId:number;before:number[];after:number[];savedCost:number;cause:'closure'|'improvement';oldCost:number|null;newCost:number};
export function clearSimulationCaches(){
  compatibilityCache.clear();
  crossingTemplates.clear();
}
const EPS = 1e-8, ACCEL = 2.5, BRAKE = 4, CROSS_SPEED = 4;
type Point = Readonly<{x:number;z:number}>;
export type Crossing = {node:number;outKey:string|null;distance:number;length:number;points:readonly Point[];samples:readonly number[]};
export type Car = {id:number;path:number[];leg:number;p:number;speed:number;wait:number;born:number;entryWait:number;junctionWait?:number;approachWait?:number;lastRouteCheck?:number;lastReroute?:number;crossing?:Crossing;fixedPath?:true};
export type Demand = {id:number;at:number;start:number;end:number};
type Pending = Demand & {path:number[];fixedPath?:true};
export type Signal = {axis:0|1;elapsed:number;yellow:number;clearance:number;reason:string;turnHoldUntil?:number;turnHoldVetoed?:true;movementPhase?:string};
export type Metrics = {time:number;count:number;speed:number;congestion:number;wait:number;completed:number;trip:number;pending:number;generated:number;totalWait:number;entryWait:number;unfinished:number;reroutes:number};
function bezier(points:readonly Point[],t:number){const [a,b,c,d]=points,u=1-t;return {x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,z:u*u*u*a.z+3*u*u*t*b.z+3*u*t*t*c.z+t*t*t*d.z};}
const crossingTemplates=new Map<string,Omit<Crossing,'distance'>>();
export function makeCrossing(car:Car):Crossing {
  const from=car.path[car.leg],node=car.path[car.leg+1],next=car.path[car.leg+2];
  const key=`${from}-${node}-${next??''}`,cached=crossingTemplates.get(key);
  if(cached)return {...cached,distance:0};
  const a=lanePoint(from,node,stopProgress(from,node)),d=next===undefined?lanePoint(from,node,1):lanePoint(node,next,entryProgress(node,next));
  const incoming=road(from,node),outgoing=next===undefined?incoming:road(node,next);
  const points=[a,{x:a.x+incoming.dx*5,z:a.z+incoming.dz*5},{x:d.x-outgoing.dx*5,z:d.z-outgoing.dz*5},d];
  const samples=[0];let prev=a;for(let i=1;i<=32;i++){const p=bezier(points,i/32);samples.push(samples[i-1]+Math.hypot(p.x-prev.x,p.z-prev.z));prev=p;}
  const template={node,outKey:next===undefined?null:`${node}-${next}`,length:samples[32],
    points:Object.freeze(points.map(point=>Object.freeze(point))),samples:Object.freeze(samples)};
  crossingTemplates.set(key,template);
  return {...template,distance:0};
}
export function carPose(car:Car){
  const c=car.crossing;
  if(!c){const a=nodes[car.path[car.leg]],b=nodes[car.path[car.leg+1]];return {...lanePoint(a.id,b.id,car.p),angle:Math.atan2(b.x-a.x,b.z-a.z)};}
  const distance=Math.min(c.length,Math.max(0,c.distance));let i=1;while(i<32&&c.samples[i]<distance)i++;
  const t=(i-1+(distance-c.samples[i-1])/(c.samples[i]-c.samples[i-1]))/32;
  const p=bezier(c.points,t),[a,b,d,e]=c.points,u=1-t;
  const dx=3*u*u*(b.x-a.x)+6*u*t*(d.x-b.x)+3*t*t*(e.x-d.x),dz=3*u*u*(b.z-a.z)+6*u*t*(d.z-b.z)+3*t*t*(e.z-d.z);
  return {...p,angle:Math.atan2(dx,dz)};
}
export class Simulation {
  followingModel:FollowingModel='idm';
  followingResearch?:FollowingResearchSettings;
  adaptiveRule:AdaptiveRule='capacity';
  junctionFollowing=false;exitReservation:ExitReservation='exclusive';
  turnFairness=false;
  // An offline experiment may isolate components of the live policy.
  turnFairnessComponents?:TurnFairnessComponents;
  observeAdmission?:(attempt:AdmissionAttempt)=>void;
  private junctionAdvance?:JunctionResearchSettings['advance'];
  private junctionTurnGuard?:JunctionResearchSettings['turnGuard'];
  private eventsByRoad=new Map<string,EventRecord[]>();
  private roadEventState=new Map<string,{time:number;closed:boolean;speed:number}>();
  private pilotRoadSpeeds?:ReadonlyMap<string,number>;
  private researchEntryHold?: {outgoing:string; until:number};
  private pressureReview?:{nodes:Set<number>;mode:PressureDecision['mode'];report:(decision:PressureDecision)=>void};
  private unreachableDepartures=new WeakMap<Pending,string>();
  private unreachableReroutes=new WeakMap<Car,{topology:string;path:number[];leg:number}>();
  private stepIndexes?:SimulationIndexes;
  private scheduledDemand?:DemandSchedule;
  private nextScheduledDeparture=0;
  private movementPlans=new Map<number,{plan:ReturnType<typeof createMovementPlan>;phase:number}>();
  routing:Routing; junctionMode:JunctionMode='parallel'; reroutes=0; rerouteLog:Reroute[]=[]; incidentOverride:boolean|null=null; events:EventRecord[]=[]; private eventId=0; initialSeed:number;
  cars:Car[]=[];pending:Pending[]=[];demands:Demand[]=[];
  manualCarIds=new Set<number>();
  signals:Signal[]=nodes.map((_,i)=>({axis:(i%2) as 0|1,elapsed:0,yellow:0,clearance:0,reason:'初始相位'}));
  completedTripTimes:number[]=[];
  time=0;completed=0;completedWait=0;completedEntryWait=0;tripTotal=0;nextSpawn=0;serial=0;seed:number;history:Metrics[]=[];lastSample=-1;demandUntil=Infinity;
  tidalDemand=false;backpressureHolds=0;inFlightCap:number=activeMapId==='zhujiang'?460:DEMAND_BACKPRESSURE.inFlight;
  constructor(public scenario:Scenario='normal',public mode:Mode='adaptive',seed=2026,routing:Routing='dynamic'){this.seed=seed;this.initialSeed=seed;this.routing=routing;}
  setDemandSchedule(schedule:DemandSchedule){
    if(this.time!==0||this.demands.length)throw Error('请从时间零点加载出行计划');
    this.scheduledDemand=validateDemandSchedule(schedule);
    this.nextScheduledDeparture=0;
  }
  snapshotDemandSchedule(){return this.scheduledDemand?validateDemandSchedule(this.scheduledDemand):undefined;}
  configureMovementPhases(node:number,timing?:Parameters<typeof createMovementPlan>[2]){
    if(this.time!==0)throw Error('请从时间零点启用转向相位');
    const plan=createMovementPlan(node,(from,at,to)=>{
      const car={id:-1,path:to===undefined?[from,at]:[from,at,to],leg:0,p:0,speed:0,wait:0,born:0,entryWait:0};
      const crossing=makeCrossing(car);
      return {kind:movement(car),points:Array.from({length:17},(_,i)=>bezier(crossing.points,i/16))};
    },timing);
    this.movementPlans.set(node,{plan,phase:0});
    this.setMovementPhase(node,0);
    return plan;
  }
  private setMovementPhase(node:number,phase:number){
    const controller=this.movementPlans.get(node)!;
    controller.phase=phase;
    const next=controller.plan.phases[phase],signal=this.signals[node];
    signal.axis=next.axis;
    signal.movementPhase=next.id;
    signal.reason=`车流相位 ${next.id}`;
    signal.elapsed=0;
  }
  movementConflict(a:Car,b:Car){
    const node=a.path[a.leg+1],controller=this.movementPlans.get(node);
    return controller?controller.plan.conflicts(movementKey(a.path[a.leg],node,a.path[a.leg+2]),
      movementKey(b.path[b.leg],b.path[b.leg+1],b.path[b.leg+2])):!compatible(a,b);
  }
  configureJunctionResearch(settings:JunctionResearchSettings){
    if(settings.advance==='legacy'&&(settings.continuousAdmission||settings.reservation==='shared'))
      throw new Error('Continuous admission and shared reservations require spacing-aware junction advancement.');
    if(settings.turnGuard&&(!settings.continuousAdmission||settings.reservation!=='shared'||
      !Number.isInteger(settings.turnGuard.remainingSlots)||settings.turnGuard.remainingSlots<0||
      !Number.isFinite(settings.turnGuard.distance)||settings.turnGuard.distance<=0||
      !Number.isFinite(settings.turnGuard.waitSeconds)||settings.turnGuard.waitSeconds<=0))
      throw new Error('Turn guard requires continuous admission, shared reservations and valid thresholds.');
    this.junctionAdvance=settings.advance;
    this.junctionTurnGuard=settings.turnGuard;
    this.junctionFollowing=settings.continuousAdmission;
    this.exitReservation=settings.reservation;
  }
  random(){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return this.seed/4294967296;}
  key(c:Car){return `${c.path[c.leg]}-${c.path[c.leg+1]}`;}
  incident(key:string){return (this.incidentOverride??(this.scenario==='incident'))&&(key===activeIncidentRoads[0]||key===activeIncidentRoads[1]);}
  addEvent(spec:EventSpec){
    validateEvent(spec);
    if(this.events.filter(replayableEvent).length>=SCENARIO_EVENT_LIMIT)throw Error(SCENARIO_EVENT_LIMIT_MESSAGE);
    const record:EventRecord={...spec,id:this.eventId++};
    this.events.push(record);
    const roadEvents=this.eventsByRoad.get(spec.key);
    if(roadEvents)roadEvents.push(record);else this.eventsByRoad.set(spec.key,[record]);
    this.roadEventState.delete(spec.key);
    return record;
  }
  endEvent(id:number){
    const event=this.events.find(e=>e.id===id);
    if(!event||event.endedAt!==undefined||this.time>=event.start+event.duration)return false;
    event.endedAt=this.time;event.reason='manual';
    this.roadEventState.delete(event.key);
    return true;
  }
  activeEvents(key?:string){return (key?this.eventsByRoad.get(key)??[]:this.events).filter(event=>activeEvent(event,this.time));}
  private roadEvents(key:string){
    if(!this.eventsByRoad.has(key))return undefined;
    const previous=this.roadEventState.get(key);
    if(previous?.time===this.time)return previous;
    const state={time:this.time,closed:false,speed:10};
    for(const event of this.activeEvents(key)){
      if(event.type==='closure')state.closed=true;else state.speed=Math.min(state.speed,event.speed/3.6);
    }
    this.roadEventState.set(key,state);
    return state;
  }
  configurePilotRoads(speeds:ReadonlyMap<string,number>){
    if(this.time!==0||this.cars.length||this.demands.length)throw Error('请从时间零点载入走廊路网');
    this.pilotRoadSpeeds=new Map(speeds);
  }
  configurePressureReview(nodes:readonly number[],mode:PressureDecision['mode'],report:(decision:PressureDecision)=>void){
    if(this.time!==0)throw Error('请从时间零点载入压力评分');
    if(nodes.some(node=>!this.signals[node]))throw Error('压力评分路口不存在');
    this.pressureReview={nodes:new Set(nodes),mode,report};
  }
  roadClosed(key:string){return (this.pilotRoadSpeeds!==undefined&&!this.pilotRoadSpeeds.has(key))||(this.roadEvents(key)?.closed??false);}
  roadSpeed(key:string){return Math.min(this.roadEvents(key)?.speed??10,this.incident(key)?1.8:10,this.pilotRoadSpeeds?.get(key)??10);}
  planningWeights(dynamic=this.routing==='dynamic'){
    if(this.routing==='pure-distance')return Object.fromEntries(edges.map(edge=>[edge.key,this.roadClosed(edge.key)?Infinity:1]));
    if(this.routing==='travel-time'){
      const queues=new Map<string,number>();
      for(const car of this.cars)if(!car.crossing&&car.speed<1){
        const key=this.key(car);queues.set(key,(queues.get(key)??0)+1);
      }
      const nominalGreen=this.mode==='fixed'?18:12;
      return Object.fromEntries(edges.map(edge=>{
        if(this.roadClosed(edge.key))return [edge.key,Infinity];
        const signal=this.signals[edge.to],sameAxis=signal.axis===laneAxis(edge.from,edge.to);
        const wait=signal.yellow>0?signal.yellow+2+(sameAxis?nominalGreen+4:0):
          signal.clearance>0?signal.clearance+(sameAxis?nominalGreen+4:0):
          sameAxis?0:Math.max(0,nominalGreen-signal.elapsed)+4;
        const freeFlow=edge.length/10,estimated=edge.length/this.roadSpeed(edge.key)+wait+1.8*(queues.get(edge.key)??0);
        return [edge.key,Math.max(1,estimated/freeFlow)];
      }));
    }
    const counts=dynamic?this.occupancy():{};
    return Object.fromEntries(edges.map(e=>[e.key,this.roadClosed(e.key)?Infinity:1+(counts[e.key]??0)*.5+(this.incident(e.key)?12:this.roadSpeed(e.key)<10?Math.max(0,10/this.roadSpeed(e.key)-1):0)]));
  }
  occupancy(){const counts:Record<string,number>={};for(const c of this.cars){const key=c.crossing?.outKey??this.key(c);counts[key]=(counts[key]??0)+1;}return counts;}
  weights(){return this.planningWeights(true);}
  replanCar(c:Car,weights:Record<string,number>,topology?:string){
    if(c.fixedPath)return false;
    const from=c.path[c.leg],to=c.path[c.leg+1],approach=Math.max(entryProgress(from,to),stopProgress(from,to)-8/road(from,to).length);
    const upcoming=c.path[c.leg+2],forced=upcoming!==undefined&&this.roadClosed(`${to}-${upcoming}`);
    if((this.routing!=='dynamic'&&this.routing!=='travel-time'&&!forced)||c.crossing||c.p<approach||(!forced&&(this.time-(c.lastRouteCheck??-Infinity)<3||this.time-(c.lastReroute??-Infinity)<12)))return false;
    c.lastRouteCheck=this.time;
    if(forced&&topology!==undefined){
      const failure=this.unreachableReroutes.get(c);
      if(failure?.topology===topology&&failure.path===c.path&&failure.leg===c.leg)return false;
    }
    const old=c.path.slice(c.leg+1),goal=c.path[c.path.length-1];if(old.length<2)return false;
    // Exclude visited nodes so a reroute cannot introduce a U-turn or route cycle.
    const blocked=new Set(c.path.slice(0,c.leg+1)),allowed={...weights};
    for(const e of edges)if(blocked.has(e.to))allowed[e.key]=Infinity;
    const next=astar(old[0],goal,allowed);
    if(next.length<2){
      if(forced&&topology!==undefined)this.unreachableReroutes.set(c,{topology,path:c.path,leg:c.leg});
      return false;
    }
    this.unreachableReroutes.delete(c);
    const oldCost=routeCost(old,weights),newCost=routeCost(next,weights),saved=oldCost-newCost;
    if(!forced&&(saved<2||saved/oldCost<.2))return false;
    c.path=[...c.path.slice(0,c.leg+1),...next];c.lastReroute=this.time;this.reroutes++;
    this.rerouteLog.unshift({time:this.time,carId:c.id,before:old,after:next,savedCost:Number.isFinite(saved)?saved:0,cause:forced?'closure':'improvement',oldCost:Number.isFinite(oldCost)?oldCost:null,newCost});this.rerouteLog.length=Math.min(20,this.rerouteLog.length);return true;
  }
  private approaching(node:number){return this.stepIndexes?.approaching(node)??this.cars.filter(car=>!car.crossing&&car.path[car.leg+1]===node);}
  private laneVehicles(key:string){return this.stepIndexes?.onLane(key)??this.cars.filter(car=>!car.crossing&&this.key(car)===key);}
  private reservationsFor(key:string){return this.stepIndexes?.reserved(key)??this.cars.filter(car=>car.crossing?.outKey===key);}
  private junctionOccupants(node:number){return this.stepIndexes?.atJunction(node)??this.cars.filter(car=>car.crossing?.node===node);}
  queues(id:number){const q=[0,0];for(const c of this.approaching(id))if(c.speed<1)q[laneAxis(c.path[c.leg],id)]++;return q;}
  occupied(node:number){return this.junctionOccupants(node).length>0;}
  serviceDemand(id:number,counts=this.occupancy()){
    const {queue,score,blocked}=this.evaluateDemand(id,counts);
    return {queue,score,blocked};
  }
  private evaluateDemand(id:number,counts:Record<string,number>,pressure?:PressureMovement[]){
    const queue=[0,0],score=[0,0],blocked=[0,0],oldestServiceableWait=[0,0],lanes=new Map<string,Car[]>();
    for(const c of this.approaching(id)){const key=this.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
    for(const lane of lanes.values()){
      const head=lane.reduce((a,b)=>a.p>b.p?a:b),axis=laneAxis(head.path[head.leg],id);
      const n=lane.filter(c=>c.speed<1).length;queue[axis]+=n;if(!n)continue;
      const next=head.path[head.leg+2],out=next===undefined?null:`${id}-${next}`;
      const capacity=out===null?1:laneGeometry(out).capacity;
      const available=!(out&&(this.roadClosed(out)||!this.exitAvailable(head)||(counts[out]??0)>=capacity));
      pressure?.push({axis,upstreamQueue:n,upstreamCapacity:laneGeometry(this.key(head)).capacity,
        downstreamQueue:out===null?0:counts[out]??0,downstreamCapacity:capacity,available});
      if(!available){blocked[axis]+=n;continue;}
      score[axis]+=n*(out?Math.max(0,1-(counts[out]??0)/capacity):1);
      if(head.speed<1)oldestServiceableWait[axis]=Math.max(oldestServiceableWait[axis],head.approachWait??0);
    }
    return {queue,score,blocked,oldestServiceableWait};
  }
  entryFree(key:string){
    const {entry,gap}=laneGeometry(key);
    return this.reservationsFor(key).length===0&&!this.laneVehicles(key).some(car=>car.p<entry+gap-EPS);
  }
  exitAvailable(c:Car){return this.exitBlockReason(c)===null;}
  exitBlockReason(c:Car):ExitBlockReason|null{
    const from=c.path[c.leg+1],to=c.path[c.leg+2];
    if(to===undefined)return null;
    const key=`${from}-${to}`;
    if(this.roadClosed(key))return 'exit-closed';
    const {entry,gap,capacity}=laneGeometry(key);
    const reservations=this.reservationsFor(key),lane=this.laneVehicles(key);
    if(this.exitReservation==='exclusive'){
      if(reservations.length)return 'exit-reserved';
      return lane.some(other=>other.p<entry+gap-EPS)?'exit-entrance':null;
    }
    if(reservations.some(other=>other!==c&&!sameStraightMovement(c,other)))return 'exit-reserved';
    if(lane.some(other=>other.p<entry+gap-EPS))return 'exit-entrance';
    return lane.length+reservations.length-(reservations.includes(c)?1:0)>=capacity?'exit-full':null;
  }
  allowedOccupant(c:Car,other:Car){
    if(compatible(c,other))return true;
    if(!this.junctionFollowing||!sameStraightMovement(c,other))return false;
    const a=carPose(c),b=carPose(other);
    return Math.hypot(a.x-b.x,a.z-b.z)>=JUNCTION_GAP-EPS;
  }
  private phaseAllows(c:Car){
    const from=c.path[c.leg],node=c.path[c.leg+1],controller=this.movementPlans.get(node);
    return controller?controller.plan.phases[controller.phase].allowed.has(movementKey(from,node,c.path[c.leg+2])):
      laneAxis(from,node)===this.signals[node].axis;
  }
  turnPriority(node:number){
    const s=this.signals[node];if(!this.turnFairness||!s||s.yellow||s.clearance)return undefined;
    const heads=new Map<number,Car>();
    for(const c of this.approaching(node)){const from=c.path[c.leg],head=heads.get(from);if(!head||c.p>head.p||(c.p===head.p&&c.id<head.id))heads.set(from,c);}
    const eligible=[...heads.values()].filter(c=>{
      const from=c.path[c.leg],to=c.path[c.leg+1],distance=(stopProgress(from,to)-c.p)*road(from,to).length;
      if(distance>TURN_FAIRNESS.distance+EPS||(c.approachWait??0)<TURN_FAIRNESS.wait-EPS||movement(c)==='straight'||!this.phaseAllows(c))return false;
      const next=c.path[c.leg+2];if(next===undefined)return true;
      const key=`${node}-${next}`;if(this.roadClosed(key))return false;
      const {entry,gap,capacity}=laneGeometry(key);
      const lane=this.laneVehicles(key),reserved=this.reservationsFor(key).length;
      return lane.every(other=>other.p>=entry+gap-EPS)&&lane.length+reserved<capacity;
    });
    return eligible.sort((a,b)=>(b.approachWait??0)-(a.approachWait??0)||a.id-b.id)[0];
  }
  yieldsToTurn(c:Car){
    if(!this.turnFairness||this.turnFairnessComponents?.straightYield===false||movement(c)!=='straight')return false;
    const turn=this.turnPriority(c.path[c.leg+1]);if(!turn||turn===c)return false;
    const difference=(turn.approachWait??0)-(c.approachWait??0);
    return difference>EPS||(Math.abs(difference)<=EPS&&turn.id<c.id);
  }
  canCross(c:Car){return this.admissionReason(c)===null;}
  holdResearchEntry(outgoing:string,until:number){this.researchEntryHold={outgoing,until};}
  admissionReason(c:Car):AdmissionReason|null{
    const node=c.path[c.leg+1],s=this.signals[node];
    if(s.yellow)return 'yellow';
    if(s.clearance)return 'all-red';
    if(!this.phaseAllows(c))return 'red';
    const controller=this.movementPlans.get(node);
    const key=controller?movementKey(c.path[c.leg],node,c.path[c.leg+2]):undefined;
    const occupants=this.junctionOccupants(node);
    if(occupants.some(other=>other!==c&&(this.junctionMode!=='parallel'||(controller?
      controller.plan.conflicts(key!,movementKey(other.path[other.leg],node,other.path[other.leg+2])):!this.allowedOccupant(c,other)))))
      return 'conflict';
    const block=this.exitBlockReason(c)??(this.guardAdditionalReservation(c)||this.yieldsToTurn(c)?'yield':null);
    if(block)return block;
    const hold=this.researchEntryHold;
    return hold&&this.time<hold.until-EPS&&hold.outgoing===`${node}-${c.path[c.leg+2]}`?'metered':null;
  }
  private guardAdditionalReservation(c:Car){
    const guard=this.junctionTurnGuard,next=c.path[c.leg+2];
    if(!guard||next===undefined||movement(c)!=='straight')return false;
    const from=c.path[c.leg],node=c.path[c.leg+1],outgoing=`${node}-${next}`;
    const reservations=this.reservationsFor(outgoing);
    if(!reservations.length||laneGeometry(outgoing).capacity-this.laneVehicles(outgoing).length-reservations.length>guard.remainingSlots)return false;
    const headByLane=new Map<number,Car>();
    for(const car of this.approaching(node)){
      const origin=car.path[car.leg],head=headByLane.get(origin);
      if(origin!==from&&(!head||car.p>head.p||car.p===head.p&&car.id<head.id))headByLane.set(origin,car);
    }
    return [...headByLane].some(([origin,head])=>this.phaseAllows(head)&&
      movement(head)!=='straight'&&head.speed<1&&(head.junctionWait??0)+EPS>=guard.waitSeconds&&
      (stopProgress(origin,node)-head.p)*road(origin,node).length<=guard.distance+EPS&&this.exitAvailable(head));
  }
  admissionAttempt(c:Car,step:number,reason=this.admissionReason(c)):AdmissionAttempt{
    const node=c.path[c.leg+1],next=c.path[c.leg+2],signal=this.signals[node];
    const outgoing=next===undefined?null:`${node}-${next}`;
    return {time:this.time,step,node,vehicleId:c.id,movement:movement(c),incoming:this.key(c),outgoing,
      axis:signal.axis,phase:signal.yellow?'yellow':signal.clearance?'all-red':'green',reason,
      outletVehicles:outgoing===null?0:this.laneVehicles(outgoing).length,
      outletReservations:outgoing===null?0:this.reservationsFor(outgoing).length,
    };
  }
  private signalsStep(dt:number){
    const counts=this.occupancy();
    for(let i=0;i<this.signals.length;i++){
      const s=this.signals[i],controller=this.movementPlans.get(i);
      if(s.yellow>0){s.yellow=Math.max(0,s.yellow-dt);if(s.yellow<EPS){s.yellow=0;s.clearance=2;}continue;}
      if(s.clearance>0){s.clearance=Math.max(0,s.clearance-dt);if(s.clearance<EPS){if(this.occupied(i)){s.clearance=dt;s.reason='等待路口内车辆驶离';}else{s.clearance=0;
        if(controller)this.setMovementPhase(i,(controller.phase+1)%controller.plan.phases.length);
        else{s.axis=s.axis===0?1:0;s.elapsed=0;}
        delete s.turnHoldUntil;delete s.turnHoldVetoed;
      }}continue;}
      if(controller){
        s.elapsed+=dt;
        const phase=controller.plan.phases[controller.phase];
        if(s.elapsed>=phase.seconds-EPS){s.yellow=2;s.reason=`车流相位 ${phase.id} 结束`;}
        continue;
      }
      s.elapsed+=dt;
      const review=this.mode==='adaptive'&&this.pressureReview?.nodes.has(i)?this.pressureReview:undefined;
      const movementPressure:PressureMovement[]|undefined=review&&s.elapsed>=8-EPS?[]:undefined;
      const demand=this.evaluateDemand(i,counts,movementPressure),q=demand.queue;
      const current=s.axis,other=1-current,capacityMode=this.adaptiveRule==='capacity';
      let why='';
      if(this.mode==='fixed'){if(s.elapsed>=18-EPS)why='固定时长结束';}
      else if(s.elapsed>=30-EPS)why='达到最长绿灯，轮换服务';
      else if(s.elapsed>=8-EPS){
        if(capacityMode){
          if(demand.score[current]===0&&demand.score[other]>0)why=q[current]>0?'当前队列出口受阻，对向可放行':'当前无有效排队，对向可放行';
          else if(demand.score[other]>demand.score[current]+1)why='对向可服务队列更高';
          else if(s.elapsed>=14-EPS&&q[current]===0&&demand.score[other]>0)why='当前方向无排队';
        }else if(q[other]>q[current]+1||(s.elapsed>=14-EPS&&q[current]===0&&q[other]>0))why='对向队列优先';
      }
      if(why&&this.turnFairness&&this.turnFairnessComponents?.greenExtension!==false&&this.mode==='adaptive'&&s.elapsed<30-EPS&&this.turnPriority(i)){
        const waitLimit=this.turnFairnessComponents?.opposingWaitLimit;
        const hasBudget=s.turnHoldUntil===undefined||s.elapsed<s.turnHoldUntil-EPS;
        if(hasBudget&&waitLimit!==undefined&&demand.oldestServiceableWait[other]>=waitLimit-EPS){
          s.turnHoldVetoed=true;
          delete s.turnHoldUntil;
          why+='（对向队首等待已达延长阈值）';
        }else{
          s.turnHoldUntil??=Math.min(30,s.elapsed+TURN_FAIRNESS.greenExtension);
          if(s.elapsed<s.turnHoldUntil-EPS)why='';
        }
      }
      if(review&&movementPressure){
        const request=pressureRequest(current,movementPressure),originalWouldSwitch=Boolean(why);
        if(review.mode==='active'&&request&&s.elapsed<30-EPS)why=request.requested===current?'':'试验压力评分请求切相';
        review.report({node:i,time:this.time,mode:review.mode,current,requested:request?.requested??null,
          scores:request?.scores??null,originalWouldSwitch,switched:Boolean(why)});
      }
      if(why){s.yellow=2;const axisName=current===0?'A 组':'B 组';s.reason=`${axisName}绿灯 ${s.elapsed.toFixed(1)} 秒；A/B 组队列 ${q[0]}/${q[1]}${this.mode==='adaptive'&&capacityMode?`，可服务评分 ${demand.score[0].toFixed(1)}/${demand.score[1].toFixed(1)}`:''}：${why}`;}
    }
  }
  private crossingsStep(dt:number){
    if(this.junctionAdvance==='spacing'||(this.junctionAdvance===undefined&&(this.junctionFollowing||this.exitReservation==='shared')))
      return this.followingCrossingsStep(dt);
    const done=new Set<number>(),advanced=new Set<number>();
    const crossingSpeed=this.followingResearch?.crossingSpeed??CROSS_SPEED;
    for(const c of this.cars){const cross=c.crossing;if(!cross)continue;
      advanced.add(c.id);
      const target=cross.outKey?Math.min(crossingSpeed,this.roadSpeed(cross.outKey)):crossingSpeed;
      c.speed=Math.max(0,c.speed+Math.max(-BRAKE*dt,Math.min(ACCEL*dt,target-c.speed)));
      if(c.speed<1)c.wait+=dt;
      cross.distance=Math.min(cross.length,cross.distance+c.speed*dt);
      if(cross.distance>=cross.length-EPS){
        this.finishCrossing(c,done);
      }
    }
    this.cars=this.cars.filter(c=>!done.has(c.id));
    return advanced;
  }
  private followingCrossingsStep(dt:number){
    const done=new Set<number>(),advanced=new Set<number>();
    const crossingSpeed=this.followingResearch?.crossingSpeed??CROSS_SPEED;
    const crossing=this.cars.filter(c=>c.crossing).sort((a,b)=>b.crossing!.distance-a.crossing!.distance||a.id-b.id);
    for(const c of crossing){
      const cross=c.crossing!;advanced.add(c.id);let limit=cross.length,leaderSpeed=crossingSpeed;
      const leaders:Array<{position:number;speed:number;car:Car}>=[];
      for(const other of this.cars){
        if(other===c||done.has(other.id))continue;
        if(other.crossing&&sameStraightMovement(c,other)&&other.crossing.distance>cross.distance)leaders.push({position:other.crossing.distance,speed:other.speed,car:other});
        else if(!other.crossing&&cross.outKey&&this.key(other)===cross.outKey){const from=other.path[other.leg],to=other.path[other.leg+1];leaders.push({position:cross.length+(other.p-entryProgress(from,to))*road(from,to).length,speed:other.speed,car:other});}
      }
      for(const ahead of leaders)if(ahead.position-JUNCTION_GAP<limit){limit=ahead.position-JUNCTION_GAP;leaderSpeed=ahead.speed;}
      const available=Math.max(0,limit-cross.distance),roadLimit=cross.outKey?this.roadSpeed(cross.outKey):crossingSpeed;
      const target=Math.min(crossingSpeed,roadLimit,limit<cross.length?Math.sqrt(leaderSpeed**2+2*BRAKE*available):Infinity);
      const speed=Math.max(0,c.speed+Math.max(-BRAKE*dt,Math.min(ACCEL*dt,target-c.speed))),old=cross.distance;
      let distance=old+Math.min(speed*dt,available);
      // Straight movements can bend slightly in the organic layout. Also check
      // centre distance so an arc-length gap alone cannot permit an overlap.
      const clear=(at:number)=>{cross.distance=at;const p=carPose(c);return leaders.every(a=>{const q=carPose(a.car);return Math.hypot(p.x-q.x,p.z-q.z)>=5-EPS;});};
      if(!clear(distance)){let lo=old,hi=distance;for(let i=0;i<16;i++){const mid=(lo+hi)/2;if(clear(mid))lo=mid;else hi=mid;}distance=lo;}
      cross.distance=distance;c.speed=distance-old+EPS<speed*dt?(distance-old)/dt:speed;
      if(c.speed<1)c.wait+=dt;
      if(cross.distance>=cross.length-EPS){
        this.finishCrossing(c,done);
      }
    }
    this.cars=this.cars.filter(c=>!done.has(c.id));return advanced;
  }
  private finishCrossing(car:Car,done:Set<number>){
    if(car.crossing!.outKey){
      car.leg++;
      car.p=entryProgress(car.path[car.leg],car.path[car.leg+1]);
      car.crossing=undefined;
      car.junctionWait=0;
      if(this.turnFairness)car.approachWait=0;
      this.stepIndexes?.relocate(car);
      return;
    }
    done.add(car.id);
    this.stepIndexes?.remove(car);
    this.completed++;
    this.completedWait+=car.wait+car.entryWait;
    this.completedEntryWait+=car.entryWait;
    this.tripTotal+=this.time-car.born;
    this.completedTripTimes.push(this.time-car.born);
    // CV-25: rolling window so trip-time memory stays bounded during indefinite interactive runs.
    if(this.completedTripTimes.length>DEMAND_BACKPRESSURE.tripWindow)this.completedTripTimes.shift();
  }
  private arrivals(topology:string){
    if(this.scheduledDemand){
      const list=this.scheduledDemand.departures;
      while(this.nextScheduledDeparture<list.length){
        const {path,...demand}=list[this.nextScheduledDeparture];
        if(demand.at>this.time+EPS||demand.at>=this.demandUntil-EPS)break;
        this.nextScheduledDeparture++;
        this.demands.push(demand);
        const pending:Pending=path?{...demand,path:[...path],fixedPath:true}:
          {...demand,path:astar(demand.start,demand.end,this.planningWeights())};
        if(!pending.path.length)this.unreachableDepartures.set(pending,topology);
        this.pending.push(pending);
      }
    }else while(this.nextSpawn<=this.time+EPS&&this.nextSpawn<this.demandUntil-EPS){
      // CV-25 backpressure: hold procedural spawning while the network is near capacity, so the
      // in-flight population converges instead of piling up pending departures indefinitely.
      if(this.cars.length+this.pending.length>=this.inFlightCap){
        this.nextSpawn=this.time+DEMAND_BACKPRESSURE.retrySeconds;this.backpressureHolds++;break;
      }
      const baseInterval=activeMapId==='zhujiang'?(this.scenario==='normal'?.26:.12):(this.scenario==='normal'?.75:.28);
      const interval=baseInterval/(this.tidalDemand?tidalDemandMultiplier(clockHourAt(this.time)):1);
      const start=Math.floor(this.random()*nodes.length);let end=Math.floor(this.random()*(nodes.length-1));if(end>=start)end++;
      const demand={id:this.demands.length,at:this.nextSpawn,start,end};this.demands.push(demand);
      const pending={...demand,path:astar(start,end,this.planningWeights())};
      if(!pending.path.length)this.unreachableDepartures.set(pending,topology);
      this.pending.push(pending);this.nextSpawn+=interval;
    }
    const retained:Pending[]=[],blocked=new Set<string>();
    for(const d of this.pending){
      if(!d.fixedPath&&(d.path.length<2||this.roadClosed(`${d.path[0]}-${d.path[1]}`))&&this.unreachableDepartures.get(d)!==topology){
        d.path=astar(d.start,d.end,this.planningWeights());
        if(!d.path.length)this.unreachableDepartures.set(d,topology);else this.unreachableDepartures.delete(d);
      }
      const key=`${d.path[0]}-${d.path[1]}`;
      const maxCars=activeMapId==='zhujiang'?520:300;
      // FIFO per departure lane; outgoing reservations also prevent spawning into a crossing vehicle.
      if(this.cars.length>=maxCars||d.path.length<2||blocked.has(key)||(d.fixedPath&&this.roadClosed(key))||!this.entryFree(key)){retained.push(d);blocked.add(key);continue;}
      const car:Car={id:d.id,path:d.path,leg:0,p:entryProgress(d.path[0],d.path[1]),speed:0,wait:0,born:d.at,entryWait:Math.max(0,this.time-d.at),
        ...(d.fixedPath?{fixedPath:true as const}:{})};
      this.cars.push(car);
      this.stepIndexes?.add(car);
      this.serial++;
    }
    this.pending=retained;
  }
  spawnManualCar(start:number,end:number):number|null{
    if(!Number.isInteger(start)||!Number.isInteger(end)||start===end||start<0||end<0||start>=nodes.length||end>=nodes.length)return null;
    const path=astar(start,end,this.planningWeights());
    if(path.length<2)return null;
    const demand:Demand={id:this.demands.length,at:this.time,start,end};
    this.demands.push(demand);
    this.manualCarIds.add(demand.id);
    const key=`${path[0]}-${path[1]}`;
    const maxCars=activeMapId==='zhujiang'?520:300;
    if(this.cars.length<maxCars&&!this.roadClosed(key)&&this.entryFree(key)){
      const car:Car={id:demand.id,path,leg:0,p:entryProgress(path[0],path[1]),speed:0,wait:0,born:demand.at,entryWait:0};
      this.cars.push(car);
      this.serial++;
    }else{
      this.pending.push({...demand,path});
    }
    return demand.id;
  }
  step(dt:number){
    if(!Number.isFinite(dt)||dt<=0||dt>.1)throw new Error('Use a finite fixed step of at most 0.1 seconds');
    this.stepIndexes=new SimulationIndexes(this.cars);
    try{this.advanceStep(dt);}finally{this.stepIndexes=undefined;}
  }
  private advanceStep(dt:number){
    const research=this.followingResearch,crossingSpeed=research?.crossingSpeed??CROSS_SPEED;
    const idm=research?{...IDM,headway:research.headway??IDM.headway,comfortableBrake:research.comfortableBrake??IDM.comfortableBrake}:IDM;
    this.time+=dt;for(const event of this.events)if(!event.baseline&&activeEvent(event,this.time)){const m=this.metrics();event.baseline={speed:m.speed,count:m.count,wait:m.totalWait};}for(const event of this.events)if(event.endedAt===undefined&&this.time+EPS>=event.start+event.duration){event.endedAt=event.start+event.duration;event.reason='expired';}this.signalsStep(dt);const advanced=this.crossingsStep(dt);
    const topology=[...this.eventsByRoad.keys()].filter(key=>this.roadClosed(key)).join('/');
    const admittedBefore=new Set(this.cars.map(c=>c.id));this.arrivals(topology);
    for(const c of this.cars)if(!admittedBefore.has(c.id))advanced.add(c.id);
    if(this.cars.length){
      const routeWeights=this.planningWeights();
      for(const c of this.cars)this.replanCar(c,routeWeights,topology);
    }
    const lanes=new Map<string,Car[]>();for(const c of this.cars){if(c.crossing)continue;const key=this.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
    const requests:Car[]=[];
    // Crossing cars have already advanced; freeze their state for all approach lanes.
    const crossingLeaders=this.cars.filter(c=>c.crossing).map(c=>({from:c.path[c.leg],to:c.path[c.leg+1],distance:c.crossing!.distance,speed:c.speed,position:carPose(c)}));
    for(const [key,lane] of lanes){lane.sort((a,b)=>b.p-a.p||a.id-b.id);let front=Infinity,leader:{p:number;speed:number}|undefined;
      const e=road(lane[0].path[lane[0].leg],lane[0].path[lane[0].leg+1]),{stop,gap}=laneGeometry(key);
      for(const c of lane){
        // Read the leader at the beginning of the step, independent of update order.
        const previous={p:c.p,speed:c.speed};
        if(advanced.has(c.id)){front=c.p;leader=previous;continue;}
        let limit=Math.min(stop,front-gap);
        if(this.junctionFollowing||research?.approachCrossingGap)for(const ahead of crossingLeaders)if(ahead.from===e.from&&ahead.to===e.to){
          limit=Math.min(limit,stop+(ahead.distance-JUNCTION_GAP)/e.length);
          const line=lanePoint(e.from,e.to,stop),dx=ahead.position.x-line.x,dz=ahead.position.z-line.z,lateral=dx*e.dz-dz*e.dx;
          if(Math.abs(lateral)<JUNCTION_GAP)limit=Math.min(limit,stop+(dx*e.dx+dz*e.dz-Math.sqrt(JUNCTION_GAP**2-lateral**2))/e.length);
        }
        const distance=Math.max(0,(limit-c.p)*e.length);
        const crossingAllowed=limit===stop&&this.canCross(c),exitSpeed=crossingAllowed?Math.min(crossingSpeed,this.roadSpeed(key)):0;
        const target=Math.min(this.roadSpeed(key),Math.max(0,Math.sqrt(exitSpeed*exitSpeed+2*BRAKE*distance)-BRAKE*dt));
        const old=c.p;
        if(this.followingModel!=='baseline'){
          const preview=this.followingModel==='idm-plus';
          let leaderGap=leader?(leader.p-c.p)*e.length-IDM.length:Infinity,leaderSpeed=leader?.speed??0;
          if(preview&&!leader)for(const ahead of crossingLeaders)if(ahead.from===e.from&&ahead.to===e.to){
            const gap=(stop-c.p)*e.length+ahead.distance-IDM.length;
            if(gap<leaderGap){leaderGap=gap;leaderSpeed=ahead.speed;}
          }
          const desiredSpeed=preview?approachSpeed(this.roadSpeed(key),(stop-c.p)*e.length,crossingSpeed,idm.comfortableBrake):this.roadSpeed(key);
          let acceleration=idmAcceleration(c.speed,desiredSpeed,leaderGap,leaderSpeed,idm);
          // Stop progress denotes a vehicle centre; offset the virtual obstacle
          // so its equilibrium matches the stop line. Green removes it.
          if(!this.canCross(c))acceleration=Math.min(acceleration,idmAcceleration(c.speed,desiredSpeed,(stop-c.p)*e.length+IDM.minGap,0,idm));
          const motion=integrateMotion(c.speed,Math.max(-IDM.emergencyBrake,Math.min(IDM.acceleration,acceleration)),dt);
          // Keep the existing discrete safety envelope for signals and junctions.
          const travel=Math.max(0,Math.min(motion.distance,distance,target*dt));
          c.p=old+travel/e.length;c.speed=travel+EPS<motion.distance?travel/dt:motion.speed;
        }else{
          const speed=Math.max(0,c.speed+Math.max(-BRAKE*dt,Math.min(ACCEL*dt,target-c.speed)));
          c.p=Math.max(old,Math.min(limit,old+speed*dt/e.length));c.speed=(c.p-old)*e.length/dt;
        }
        if(c.speed<1){c.wait+=dt;if(this.turnFairness&&(stop-c.p)*e.length<=TURN_FAIRNESS.distance+EPS)c.approachWait=(c.approachWait??0)+dt;}
        front=c.p;leader=previous;if(c.p>=stop-EPS){c.junctionWait=(c.junctionWait??0)+dt;requests.push(c);}
      }
    }
    // The legacy rule ranks stop-line wait; opt-in fairness first ranks near-line wait.
    const orderByApproachWait=this.turnFairness&&this.turnFairnessComponents?.waitOrder!==false;
    requests.sort((a,b)=>(orderByApproachWait?(b.approachWait??0)-(a.approachWait??0):0)||(b.junctionWait??0)-(a.junctionWait??0)||a.id-b.id);
    for(const c of requests){
      const reason=this.admissionReason(c);
      this.observeAdmission?.(this.admissionAttempt(c,dt,reason));
      if(reason===null){c.crossing=makeCrossing(c);c.speed=Math.min(c.speed,crossingSpeed);this.stepIndexes?.relocate(c);}
    }
    if(Math.floor(this.time)>this.lastSample){this.lastSample=Math.floor(this.time);this.history.push(this.metrics());if(this.history.length>120)this.history.shift();}
  }
  metrics():Metrics {
    const n=this.cars.length,pendingWait=this.pending.reduce((s,d)=>s+this.time-d.at,0);
    return {time:this.time,count:n,speed:n?this.cars.reduce((s,c)=>s+c.speed,0)/n*3.6:0,congestion:n?this.cars.filter(c=>c.speed<1).length/n*100:0,
      wait:this.completed?this.completedWait/this.completed:0,completed:this.completed,trip:this.completed?this.tripTotal/this.completed:0,
      pending:this.pending.length,generated:this.demands.length,totalWait:this.completedWait+pendingWait+this.cars.reduce((s,c)=>s+c.wait+c.entryWait,0),
      entryWait:this.completed?this.completedEntryWait/this.completed:0,unfinished:n+this.pending.length,reroutes:this.reroutes};
  }
}
export function compare(scenario:Scenario,seconds=180){return (['fixed','adaptive'] as Mode[]).map(mode=>{const sim=new Simulation(scenario,mode,2026);sim.demandUntil=seconds;for(let t=0;t<seconds*10;t++)sim.step(.1);return {mode,...sim.metrics()};});}
