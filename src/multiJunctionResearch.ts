import {Simulation,carPose,movement,type AdmissionAttempt,type FollowingResearchSettings,type FollowingModel,type JunctionResearchSettings,type Mode,type TurnFairnessComponents} from './simulation';
import {NETWORK_VERSION,road,laneAxis,entryProgress,stopProgress} from './network';
import {auditJunctionState,calibrationGroups} from './junctionCalibration';
import {countUnservedNearLineTurns,percentile95} from './experiments';

export const multiSettings={networkVersion:NETWORK_VERSION,core:[6,7,11,12],seeds:[2026,2027,2028],demandSeconds:90,drainSeconds:180,step:.1,interval:1.5,model:'idm-plus',routing:'distance',adaptiveRule:'capacity'} as const;
const corridor=[[10,11,12,13],[13,12,11,10],[1,6,11,16],[16,11,6,1],[2,7,12,17],[17,12,7,2]];
const mixed=[[10,11,6,7,8],[8,7,6,11,16],[1,6,11,12,13],[13,12,11,6,1],[2,7,12,11,10],[17,12,7,6,1],[16,11,12,7,2],[2,7,6,11,16],[10,11,12,17],[17,12,11,10]];
const outlet=[...mixed,[10,11,12,13],[1,6,11,12,13],[2,7,12,13],[16,11,12,13],[8,7,12,13],[10,11,12,13],[1,6,11,12,13],[2,7,12,13],[16,11,12,13],[8,7,12,13]];
export const multiScenarios=[
 {id:'corridor',label:'相邻路口走廊',paths:corridor,hold:null},
 {id:'turns',label:'混合转向',paths:mixed,hold:null},
 {id:'outlet',label:'集中出口参照',paths:outlet,hold:null},
 {id:'spillback',label:'下游回堵与恢复',paths:outlet,hold:{node:13,start:30,end:150}}
] as const;
export type MultiScenario=typeof multiScenarios[number]['id'];
export type MultiGroup=typeof calibrationGroups[number]['id'];
export const multiGroups=calibrationGroups.filter(g=>g.id==='original'||g.id==='combined');
export function multiDemand(scenario:MultiScenario,seed:number,interval:number=multiSettings.interval){
 const cfg=multiScenarios.find(s=>s.id===scenario);if(!cfg)throw Error('Unknown multi-junction scenario');
 if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('Invalid demand seed');
 if(!Number.isFinite(interval)||interval<multiSettings.step)throw Error('Invalid demand interval');
 let state=seed;const demands:Array<{id:number;at:number;start:number;end:number;path:number[]}>=[];
 for(let i=0;i*interval<multiSettings.demandSeconds;i++){
  state=(Math.imul(1664525,state)+1013904223)>>>0;const path=[...cfg.paths[Math.floor(state/4294967296*cfg.paths.length)]];
  demands.push({id:i,at:i*interval,start:path[0],end:path.at(-1)!,path});
 }
 return demands;
}
export function setupMultiJunction(scenario:MultiScenario,seed:number,group:MultiGroup,mode:Mode,interval:number=multiSettings.interval){
 const cfg=multiScenarios.find(s=>s.id===scenario);if(!cfg)throw Error('Unknown multi-junction scenario');
 const rule=calibrationGroups.find(g=>g.id===group);if(!rule)throw Error('Unknown multi-junction rule');
 const sim=new Simulation('normal',mode,seed,'distance');sim.nextSpawn=Infinity;sim.incidentOverride=false;sim.followingModel='idm-plus';sim.junctionFollowing=rule.junctionFollowing;sim.exitReservation=rule.exitReservation;
 for(const path of cfg.paths){for(let i=1;i<path.length;i++)road(path[i-1],path[i]);const end=path.at(-1)!,from=path.at(-2)!;sim.signals[end].axis=laneAxis(from,end);sim.signals[end].elapsed=-1e9;}
 return {sim,cfg,demands:multiDemand(scenario,seed,interval)};
}
export function boundaryHold(sim:Simulation,scenario:MultiScenario){
 const cfg=multiScenarios.find(s=>s.id===scenario)!;if(!cfg.hold)return false;
 const active=sim.time>=cfg.hold.start-1e-8&&sim.time<cfg.hold.end-1e-8,s=sim.signals[cfg.hold.node];
 s.axis=active?1:0;s.elapsed=-1e9;s.yellow=0;s.clearance=0;return active;
}
export function runMultiCase(scenario:MultiScenario,seed:number,group:MultiGroup,mode:Mode,options:{
 turnFairness?:boolean;
 turnFairnessComponents?:TurnFairnessComponents;
 interval?:number;
 captureAdmissions?:boolean;
 junctionResearch?:JunctionResearchSettings;
 followingResearch?:FollowingResearchSettings;
 followingModel?:FollowingModel;
 onSetup?:(sim:Simulation)=>void;
 demands?:ReturnType<typeof multiDemand>;
 onStep?:(sim:Simulation)=>void;
}={}){
 const interval=options.interval??multiSettings.interval;
 const {sim,cfg,demands:generated}=setupMultiJunction(scenario,seed,group,mode,interval);
 const demands=options.demands??generated;
 sim.turnFairness=options.turnFairness??false;
 sim.turnFairnessComponents=options.turnFairnessComponents;
 if(options.junctionResearch)sim.configureJunctionResearch(options.junctionResearch);
 if(options.followingModel)sim.followingModel=options.followingModel;
 sim.followingResearch=options.followingResearch;
 options.onSetup?.(sim);
 const admissions=options.captureAdmissions?[] as AdmissionAttempt[]:undefined;
 if(admissions)sim.observeAdmission=attempt=>admissions.push(attempt);
 let next=0,minGap=Infinity,gapViolationFrames=0,conflictFrames=0,conservationErrors=0,clearanceErrors=0,maxQueue=0,extendedAllRed=0,stoppedInside=0,blockedQueue=0,holdSeconds=0,enteredTurns=0,enteredStraights=0,boundaryQueuePeak=0,spillbackToCoreSeconds=0,completedAtRelease:number|null=null;
 let noMovement=0,longestNoMovement=0,clearedAt:number|null=null,firstViolation:null|{time:number;minGap:number|null;conflicts:number}=null;
 const seen=new Set<string>();
 for(let i=0;i<(multiSettings.demandSeconds+multiSettings.drainSeconds)/multiSettings.step;i++){
  while(next<demands.length&&demands[next].at<=sim.time+1e-8){const d=demands[next++];sim.demands.push({id:d.id,at:d.at,start:d.start,end:d.end});sim.pending.push({...d,path:[...d.path]});}
  const holding=boundaryHold(sim,scenario);if(holding)holdSeconds+=multiSettings.step;
  if(cfg.hold&&sim.time>=cfg.hold.end-1e-8&&completedAtRelease===null)completedAtRelease=sim.completed;
  const before=multiSettings.core.map(id=>({id,axis:sim.signals[id].axis,occupied:sim.occupied(id)}));
  for(const {id,occupied} of before)if(occupied&&sim.signals[id].clearance>0&&sim.signals[id].clearance<=multiSettings.step+1e-8)extendedAllRed+=multiSettings.step;
  const poses=new Map(sim.cars.map(c=>[c.id,carPose(c)])),completed=sim.completed;
  sim.step(multiSettings.step);options.onStep?.(sim);const m=sim.metrics(),audit=auditJunctionState(sim);
  if(audit.minGap!==null)minGap=Math.min(minGap,audit.minGap);
  if(audit.minGap!==null&&audit.minGap<5-1e-5)gapViolationFrames++;if(audit.conflicts)conflictFrames++;
  if(!firstViolation&&((audit.minGap!==null&&audit.minGap<5-1e-5)||audit.conflicts))firstViolation={time:sim.time,...audit};
  if(m.generated!==m.completed+m.count+m.pending)conservationErrors++;
  for(const s of before)if(s.occupied&&sim.signals[s.id].axis!==s.axis)clearanceErrors++;
  const lanes=new Map<string,number>();let moved=sim.completed!==completed;
  for(const c of sim.cars){const p=carPose(c),old=poses.get(c.id);if(!old||Math.hypot(p.x-old.x,p.z-old.z)>1e-5)moved=true;
   if(c.crossing){if(multiSettings.core.some(id=>id===c.crossing!.node)){if(c.speed<.1)stoppedInside+=multiSettings.step;const key=`${c.id}-${c.leg}`;if(!seen.has(key)){seen.add(key);if(movement(c)==='straight')enteredStraights++;else enteredTurns++;}}}
   else if(c.speed<1)lanes.set(sim.key(c),(lanes.get(sim.key(c))??0)+1);
  }
  for(const n of lanes.values())maxQueue=Math.max(maxQueue,n);
  if(holding&&cfg.hold){
   boundaryQueuePeak=Math.max(boundaryQueuePeak,sim.cars.filter(c=>!c.crossing&&c.path[c.leg+1]===cfg.hold!.node&&c.speed<1).length);
   const entry=sim.cars.filter(c=>!c.crossing&&sim.key(c)==='12-13').length+sim.cars.filter(c=>c.crossing?.outKey==='12-13').length;
   const e=road(12,13),capacity=Math.floor((stopProgress(12,13)-entryProgress(12,13))*e.length/5)+1;
   if(entry>=capacity&&sim.cars.some(c=>!c.crossing&&c.path[c.leg+1]===12&&c.path[c.leg+2]===13&&c.speed<1&&!sim.exitAvailable(c)))spillbackToCoreSeconds+=multiSettings.step;
  }
  for(const id of multiSettings.core)blockedQueue+=sim.serviceDemand(id).blocked.reduce((a,b)=>a+b,0)*multiSettings.step;
  noMovement=m.unfinished>0&&!moved?noMovement+multiSettings.step:0;longestNoMovement=Math.max(longestNoMovement,noMovement);
  if(next===demands.length&&m.unfinished===0&&clearedAt===null)clearedAt=sim.time;
 }
 const m=sim.metrics();
 return {scenario,seed,group,signal:mode,networkVersion:NETWORK_VERSION,followingModel:sim.followingModel,junctionFollowing:sim.junctionFollowing,exitReservation:sim.exitReservation,routing:sim.routing,adaptiveRule:sim.adaptiveRule,demandSeconds:multiSettings.demandSeconds,drainSeconds:multiSettings.drainSeconds,step:multiSettings.step,interval,generated:m.generated,completed:m.completed,active:m.count,pending:m.pending,unfinished:m.unfinished,meanCompletedTrip:m.completed?m.trip:null,p95CompletedTrip:percentile95(sim.completedTripTimes),totalWait:m.totalWait,clearedAt,maxQueue,minGap:Number.isFinite(minGap)?minGap:null,gapViolationFrames,conflictFrames,conservationErrors,clearanceErrors,extendedAllRedJunctionSeconds:extendedAllRed,stoppedInsideVehicleSeconds:stoppedInside,blockedQueueVehicleSeconds:blockedQueue,holdSeconds,boundaryQueuePeak,spillbackToCoreSeconds,completedAfterRelease:completedAtRelease===null?null:sim.completed-completedAtRelease,enteredTurningMovements:enteredTurns,enteredStraightMovements:enteredStraights,longestNoMovementSeconds:longestNoMovement,firstViolation,...(admissions?{admissions,unservedAtEnd:countUnservedNearLineTurns(sim)}:{}),...(options.junctionResearch?{junctionResearch:options.junctionResearch}:{})};
}
export function runMultiResearch(){
 const rows:Array<ReturnType<typeof runMultiCase>>=[];
 for(const scenario of multiScenarios)for(const seed of multiSettings.seeds)for(const group of multiGroups)for(const mode of ['fixed','adaptive'] as const)rows.push(runMultiCase(scenario.id,seed,group.id,mode));
 const summaries=multiScenarios.flatMap(scenario=>multiGroups.flatMap(group=>(['fixed','adaptive'] as const).map(signal=>{
  const cases=rows.filter(r=>r.scenario===scenario.id&&r.group===group.id&&r.signal===signal),mean=(key:'completed'|'unfinished'|'totalWait'|'stoppedInsideVehicleSeconds'|'blockedQueueVehicleSeconds'|'extendedAllRedJunctionSeconds'|'spillbackToCoreSeconds')=>cases.reduce((n,r)=>n+r[key],0)/cases.length;
  return {scenario:scenario.id,label:scenario.label,group:group.id,rule:group.label,signal,completed:mean('completed'),unfinished:mean('unfinished'),totalWait:mean('totalWait'),blockedQueueVehicleSeconds:mean('blockedQueueVehicleSeconds'),stoppedInsideVehicleSeconds:mean('stoppedInsideVehicleSeconds'),extendedAllRedJunctionSeconds:mean('extendedAllRedJunctionSeconds'),minGap:Math.min(...cases.flatMap(r=>r.minGap===null?[]:[r.minGap])),gapViolationFrames:cases.reduce((n,r)=>n+r.gapViolationFrames,0),conflictFrames:cases.reduce((n,r)=>n+r.conflictFrames,0),conservationErrors:cases.reduce((n,r)=>n+r.conservationErrors,0),clearanceErrors:cases.reduce((n,r)=>n+r.clearanceErrors,0),clearedRuns:cases.filter(r=>r.clearedAt!==null).length,longestNoMovementSeconds:Math.max(...cases.map(r=>r.longestNoMovementSeconds)),boundaryQueuePeak:Math.max(...cases.map(r=>r.boundaryQueuePeak)),spillbackToCoreSeconds:mean('spillbackToCoreSeconds'),completedAfterRelease:scenario.hold?cases.reduce((n,r)=>n+(r.completedAfterRelease??0),0)/cases.length:null};
 })));
 return {schema:'multi-junction-v1',settings:multiSettings,scenarios:multiScenarios,fixtures:multiScenarios.flatMap(s=>multiSettings.seeds.map(seed=>({scenario:s.id,seed,demands:multiDemand(s.id,seed)}))),rows,summaries};
}
