import {carPose,sameStraightMovement,type Simulation} from './simulation';
import {road} from './network';
import {runCityJunction,sumoSettings,sharedDemand} from './sumoExperiment';
export const calibrationGroups=[
 {id:'original',label:'原规则',junctionFollowing:false,exitReservation:'exclusive'},
 {id:'following',label:'仅连续通行',junctionFollowing:true,exitReservation:'exclusive'},
 {id:'reservation',label:'仅共享出口',junctionFollowing:false,exitReservation:'shared'},
 {id:'combined',label:'连续通行 + 共享出口',junctionFollowing:true,exitReservation:'shared'}
] as const;
type AuditedCar = Simulation['cars'][number];
type GapPairKind = 'same-lane'|'same-movement'|'crossing-and-lane';
export type GapPair = { distance: number; vehicleIds: [number, number]; kind: GapPairKind };

export function auditJunctionState(sim:Simulation, onCloserPair?:(pair:GapPair)=>void){
 let minGap=Infinity,conflicts=0;const crossing=sim.cars.filter(c=>c.crossing),lanes=new Map<string,typeof sim.cars>();
 const consider=(distance:number,a:AuditedCar,b:AuditedCar,kind:GapPairKind)=>{
  if(distance>=minGap)return;
  minGap=distance;
  onCloserPair?.({distance,vehicleIds:[a.id,b.id],kind});
 };
 for(const c of sim.cars)if(!c.crossing){const key=sim.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
 for(const lane of lanes.values()){lane.sort((a,b)=>a.p-b.p);for(let i=1;i<lane.length;i++)consider((lane[i].p-lane[i-1].p)*road(lane[i].path[lane[i].leg],lane[i].path[lane[i].leg+1]).length,lane[i],lane[i-1],'same-lane');}
 for(let i=0;i<crossing.length;i++){
  const a=crossing[i],p=carPose(a);
  for(let j=i+1;j<crossing.length;j++){const b=crossing[j];if(a.crossing!.node!==b.crossing!.node)continue;
   if(sameStraightMovement(a,b)){const q=carPose(b);consider(Math.hypot(p.x-q.x,p.z-q.z),a,b,'same-movement');}
   else if(sim.movementConflict(a,b))conflicts++;
  }
  for(const key of new Set([sim.key(a),a.crossing!.outKey].filter((k):k is string=>k!==null)))for(const b of lanes.get(key)??[]){const q=carPose(b);consider(Math.hypot(p.x-q.x,p.z-q.z),a,b,'crossing-and-lane');}
 }
 return {minGap:Number.isFinite(minGap)?minGap:null,conflicts};
}
export function runCalibrationCase(seed:number,interval:number,group:typeof calibrationGroups[number]){
 let minGap=Infinity,gapViolationFrames=0,conflictFrames=0,peakSameLaneCrossing=0,lastAxis=0,epoch=0;
 const entered=new Set<number>(),lastEntry=new Map<string,{time:number;epoch:number}>(),headways:number[]=[];
 const row=runCityJunction(seed,'idm-plus',{...group,interval,onStep:sim=>{
  const audit=auditJunctionState(sim);if(audit.minGap!==null)minGap=Math.min(minGap,audit.minGap);
  if(audit.minGap!==null&&audit.minGap<5-1e-5)gapViolationFrames++;if(audit.conflicts)conflictFrames++;
  if(sim.signals[12].axis!==lastAxis){lastAxis=sim.signals[12].axis;epoch++;}
  const count=new Map<string,number>();
  for(const c of sim.cars)if(c.crossing?.node===12){const key=sim.key(c);count.set(key,(count.get(key)??0)+1);
   if(!entered.has(c.id)){entered.add(c.id);const previous=lastEntry.get(key);if(previous?.epoch===epoch)headways.push(sim.time-previous.time);lastEntry.set(key,{time:sim.time,epoch});}
  }
  for(const n of count.values())peakSameLaneCrossing=Math.max(peakSameLaneCrossing,n);
 }});
 return {...row,networkVersion:sumoSettings.networkVersion,demandSeconds:sumoSettings.demandSeconds,drainSeconds:sumoSettings.drainSeconds,step:sumoSettings.step,signal:'fixed',routing:'distance',junctionMode:'parallel',group:group.id,junctionFollowing:group.junctionFollowing,exitReservation:group.exitReservation,interval,minGap:Number.isFinite(minGap)?minGap:null,gapViolationFrames,conflictFrames,peakSameLaneCrossing,meanGreenHeadway:headways.length?headways.reduce((a,b)=>a+b,0)/headways.length:null,headwaySamples:headways.length};
}
export function runCalibration(){
 const rows:Array<ReturnType<typeof runCalibrationCase>>=[];for(const interval of [2.5,1.5,1])for(const seed of sumoSettings.seeds)for(const group of calibrationGroups)rows.push(runCalibrationCase(seed,interval,group));
 const summaries=[2.5,1.5,1].flatMap(interval=>calibrationGroups.map(group=>{
  const cases=rows.filter(r=>r.interval===interval&&r.group===group.id),mean=(key:'completed'|'unfinished'|'cityLowSpeedWait'|'meanPlannedTrip')=>cases.reduce((n,r)=>n+(r[key]??0),0)/cases.length;
  return {interval,group:group.id,label:group.label,generated:sharedDemand(sumoSettings.seeds[0],interval).length,completed:mean('completed'),unfinished:mean('unfinished'),meanPlannedTrip:mean('meanPlannedTrip'),totalWait:mean('cityLowSpeedWait'),minGap:Math.min(...cases.flatMap(r=>r.minGap===null?[]:[r.minGap])),gapViolationFrames:cases.reduce((n,r)=>n+r.gapViolationFrames,0),conflictFrames:cases.reduce((n,r)=>n+r.conflictFrames,0),peakSameLaneCrossing:Math.max(...cases.map(r=>r.peakSameLaneCrossing))};
 }));
 return {schema:'junction-calibration-v1',settings:sumoSettings,networkVersion:sumoSettings.networkVersion,seeds:sumoSettings.seeds,model:'idm-plus',demandSeconds:sumoSettings.demandSeconds,drainSeconds:sumoSettings.drainSeconds,step:sumoSettings.step,intervals:[2.5,1.5,1],rows,summaries};
}
