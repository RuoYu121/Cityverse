import {NETWORK_VERSION,road,stopProgress} from './network';
import {movement,TURN_FAIRNESS,type Simulation,type Mode,type Routing,type Metrics} from './simulation';
import {validateEventList} from './trafficEvents';
import {createReplay,type ReplaySettings} from './scenarioConfig';
import {validateDemandSchedule} from './demandSchedule';
export const groups=[{mode:'fixed',routing:'distance'},{mode:'adaptive',routing:'distance'},{mode:'fixed',routing:'dynamic'},{mode:'adaptive',routing:'dynamic'}] as const;
export const groupName=(mode:Mode,routing:Routing)=>`${mode==='fixed'?'固定':'自适应'} / ${routing==='distance'?'距离':'动态'}`;
export type ExperimentConfig=ReplaySettings & {networkVersion?:typeof NETWORK_VERSION;seeds:number[];demandSeconds:number;drainSeconds:number};
export type ExperimentRow=Metrics & {
 seed:number;mode:Mode;routing:Routing;p95Trip:number|null;maxQueue:number;
 completionRate:number|null;recoverySeconds:number|null;blockedQueueVehicleSeconds:number;unservedNearLineTurns:number;
};
export type ExperimentResult={config:ExperimentConfig;rows:ExperimentRow[]};
export function validateConfig(c:ExperimentConfig){
 if((c.turnFairness!==undefined&&typeof c.turnFairness!=='boolean')||(c.junctionFollowing!==undefined&&typeof c.junctionFollowing!=='boolean')||(c.exitReservation!==undefined&&!['exclusive','shared'].includes(c.exitReservation))||(c.networkVersion!==undefined&&c.networkVersion!==NETWORK_VERSION)||(c.followingModel!==undefined&&!['baseline','idm','idm-plus'].includes(c.followingModel))||(c.adaptiveRule!==undefined&&!['queue','capacity'].includes(c.adaptiveRule))||(c.incidentOverride!==undefined&&c.incidentOverride!==null&&typeof c.incidentOverride!=='boolean')||(c.junctionMode!==undefined&&!['parallel','exclusive'].includes(c.junctionMode))||!['normal','peak','incident'].includes(c.scenario)||!Array.isArray(c.seeds)||c.seeds.length<1||c.seeds.length>10||new Set(c.seeds).size!==c.seeds.length||c.seeds.some(s=>!Number.isInteger(s)||s<0||s>4294967295)||![c.demandSeconds,c.drainSeconds].every(n=>Number.isInteger(n)&&n>=0&&n<=600)||c.demandSeconds<1)throw new Error('实验参数无效');
 if(c.events!==undefined)validateEventList(c.events);
 if(c.demandSchedule!==undefined)validateDemandSchedule(c.demandSchedule);
}
export function runCase(config:ExperimentConfig,seed:number,mode:Mode,routing:Routing):ExperimentRow{
 validateConfig(config);const sim=createReplay(config,seed,mode,routing);sim.demandUntil=config.demandSeconds;
 const horizon=config.demandSeconds+config.drainSeconds;
 const releaseTimes=(config.events??[]).filter(event=>event.type==='closure'&&event.start<horizon).map(event=>event.start+event.duration);
 const release=releaseTimes.length?Math.max(...releaseTimes):null;
 let maxQueue=0,blockedQueueVehicleSeconds=0,recoverySeconds:number|null=null;
 for(let i=0;i<horizon*10;i++){
  sim.step(.1);
  const queues=new Map<string,number>(),queuedJunctions=new Set<number>();
  for(const car of sim.cars)if(!car.crossing&&car.speed<1){
   const key=sim.key(car);
   queues.set(key,(queues.get(key)??0)+1);
   queuedJunctions.add(car.path[car.leg+1]);
  }
  for(const n of queues.values())maxQueue=Math.max(maxQueue,n);
  if(queuedJunctions.size){
   const counts=sim.occupancy();
   for(const node of queuedJunctions){
    const [a,b]=sim.serviceDemand(node,counts).blocked;
    blockedQueueVehicleSeconds+=(a+b)*.1;
   }
  }
  if(recoverySeconds===null&&release!==null&&sim.time+1e-8>=Math.max(release,config.demandSeconds)&&!sim.cars.length&&!sim.pending.length)
   recoverySeconds=Math.max(0,sim.time-release);
 }
 const metrics=sim.metrics();
 return {seed,mode,routing,...metrics,p95Trip:percentile95(sim.completedTripTimes),maxQueue,
  completionRate:metrics.generated?metrics.completed/metrics.generated:null,recoverySeconds,
  blockedQueueVehicleSeconds,unservedNearLineTurns:countUnservedNearLineTurns(sim),
 };
}
export function countUnservedNearLineTurns(sim:Simulation){
 return sim.cars.filter(car=>{
  if(car.crossing||car.speed>=1||movement(car)==='straight')return false;
  const from=car.path[car.leg],to=car.path[car.leg+1];
  return (stopProgress(from,to)-car.p)*road(from,to).length<=TURN_FAIRNESS.distance+1e-8;
 }).length;
}
export function percentile95(values:number[]){if(!values.length)return null;const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.ceil(sorted.length*.95)-1];}
export function stats(values:number[]){const n=values.length;if(!n)return {mean:0,sd:0};const mean=values.reduce((a,b)=>a+b,0)/n;return {mean,sd:n>1?Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(n-1)):0};}
export function pairedExperimentReport({config,rows}:ExperimentResult){
 const baselines=new Map(rows.filter(row=>row.mode==='fixed'&&row.routing==='distance').map(row=>[row.seed,row]));
 const differences=rows.flatMap(row=>{
  const base=baselines.get(row.seed);
  if(!base)return [];
  return [{seed:row.seed,mode:row.mode,routing:row.routing,completed:row.completed-base.completed,
   unfinished:row.unfinished-base.unfinished,totalWait:row.totalWait-base.totalWait,
   blockedQueueVehicleSeconds:row.blockedQueueVehicleSeconds-base.blockedQueueVehicleSeconds,
   unservedNearLineTurns:row.unservedNearLineTurns-base.unservedNearLineTurns,
   p95Trip:row.p95Trip===null||base.p95Trip===null?null:row.p95Trip-base.p95Trip,
   recoverySeconds:row.recoverySeconds===null||base.recoverySeconds===null?null:row.recoverySeconds-base.recoverySeconds,
  }];
 });
 return {schema:'cityverse-paired-experiment-v1',networkVersion:NETWORK_VERSION,config,rows,pairs:differences,groups:groups.map(group=>{
  const pairs=differences.filter(row=>row.mode===group.mode&&row.routing===group.routing);
  const worst=pairs.reduce<typeof pairs[number]|null>((current,row)=>!current||row.totalWait>current.totalWait?row:current,null);
  return {...group,n:pairs.length,completed:pairs.length?stats(pairs.map(row=>row.completed)):null,
   totalWait:pairs.length?stats(pairs.map(row=>row.totalWait)):null,worst};
 })};
}
export function summaries(rows:ExperimentRow[]){return groups.map(g=>{const group=rows.filter(r=>r.mode===g.mode&&r.routing===g.routing);return {...g,n:group.length,wait:stats(group.map(r=>r.wait)),completed:stats(group.map(r=>r.completed)),unfinished:stats(group.map(r=>r.unfinished)),totalWait:stats(group.map(r=>r.totalWait)),p95:stats(group.flatMap(r=>r.p95Trip===null?[]:[r.p95Trip])),p95Count:group.filter(r=>r.p95Trip!==null).length,maxQueue:stats(group.map(r=>r.maxQueue)),reroutes:stats(group.map(r=>r.reroutes)),pairedDelta:stats(group.map(r=>r.totalWait-(rows.find(b=>b.seed===r.seed&&b.mode==='fixed'&&b.routing==='distance')?.totalWait??r.totalWait)))};});}
export function experimentCsv(result:ExperimentResult){const {config,rows}=result;const events=JSON.stringify(config.events??[]).replace(/"/g,'""');return 'schema,following_model,adaptive_rule,network_version,events_json,incident_override,scenario,junction_mode,seed,signal,routing,demand_seconds,drain_seconds,time,generated,completed,active,pending,unfinished,mean_completed_wait_s,total_wait_vehicle_s,mean_completed_trip_s,p95_completed_trip_s,max_road_queue_vehicles,reroutes,junction_following,exit_reservation,turn_fairness,fairness_policy_version\n'+rows.map(r=>['0.12',config.followingModel??'baseline',config.adaptiveRule??'queue',NETWORK_VERSION,`"${events}"`,config.incidentOverride===null||config.incidentOverride===undefined?'default':String(config.incidentOverride),config.scenario,config.junctionMode??'parallel',r.seed,r.mode,r.routing,config.demandSeconds,config.drainSeconds,r.time,r.generated,r.completed,r.count,r.pending,r.unfinished,r.wait,r.totalWait,r.trip,r.p95Trip??'',r.maxQueue,r.reroutes,config.junctionFollowing??false,config.exitReservation??'exclusive',config.turnFairness??false,config.turnFairness?TURN_FAIRNESS.version:''].join(',')).join('\n');}
