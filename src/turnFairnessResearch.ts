import {TURN_FAIRNESS,movement,type Simulation,type Mode,type TurnFairnessComponents} from './simulation';
import {road,stopProgress} from './network';
import {multiSettings,multiScenarios,multiDemand,runMultiCase,type MultiScenario} from './multiJunctionResearch';
import {percentile95,stats} from './experiments';

export const fairCohorts=[{id:'reference',label:'原对照种子',seeds:[2026,2027,2028]},{id:'validation',label:'新增验证种子',seeds:[2029,2030,2031]}] as const;
export const fairVariants=[{id:'original',label:'原规则',group:'original',turnFairness:false},{id:'combined',label:'组合规则',group:'combined',turnFairness:false},{id:'fair',label:'组合 + 转向保护',group:'combined',turnFairness:true}] as const;
export function runFairnessCase(
 scenario:MultiScenario,seed:number,mode:Mode,
 variant:{id:string;group:'original'|'combined';turnFairness:boolean},
 options:{interval?:number;turnFairnessComponents?:TurnFairnessComponents}={},
){
 const ages=new Map<string,number>(),served=new Set<string>(),turnWaits:number[]=[],straightWaits:number[]=[];let lastSim:Simulation|undefined,protectedTime=0,extensionVetoes=0;
 const row=runMultiCase(scenario,seed,variant.group,mode,{...options,turnFairness:variant.turnFairness,onStep:sim=>{
  lastSim=sim;
  for(const c of sim.cars){const from=c.path[c.leg],to=c.path[c.leg+1],key=`${c.id}-${c.leg}`;if(!multiSettings.core.some(n=>n===to))continue;
   if(!c.crossing&&c.speed<1&&(stopProgress(from,to)-c.p)*road(from,to).length<=TURN_FAIRNESS.distance+1e-8)ages.set(key,(ages.get(key)??0)+multiSettings.step);
   if(c.crossing&&!served.has(key)){served.add(key);(movement(c)==='straight'?straightWaits:turnWaits).push(ages.get(key)??0);}
  }
  if(variant.turnFairness&&mode==='adaptive')for(const id of multiSettings.core){
   const s=sim.signals[id];
   if(s.turnHoldVetoed&&s.yellow===2)extensionVetoes++;
   if(s.turnHoldUntil!==undefined&&s.elapsed<s.turnHoldUntil-1e-8&&sim.turnPriority(id))protectedTime+=multiSettings.step;
  }
 }});
 const unserved=lastSim!.cars.filter(c=>!c.crossing&&multiSettings.core.some(n=>n===c.path[c.leg+1])&&movement(c)!=='straight').map(c=>ages.get(`${c.id}-${c.leg}`)??0).filter(t=>t>0);
 return {...row,variant:variant.id,turnFairness:variant.turnFairness,policyVersion:TURN_FAIRNESS.version,servedTurnMovements:turnWaits.length,meanServedTurnNearLineWait:turnWaits.length?stats(turnWaits).mean:null,p95ServedTurnNearLineWait:percentile95(turnWaits),maxServedTurnNearLineWait:turnWaits.length?Math.max(...turnWaits):null,servedStraightMovements:straightWaits.length,meanServedStraightNearLineWait:straightWaits.length?stats(straightWaits).mean:null,unservedNearLineTurns:unserved.length,maxUnservedTurnNearLineWait:unserved.length?Math.max(...unserved):null,protectionActiveJunctionSeconds:protectedTime,extensionVetoes,p95ServedStraightNearLineWait:percentile95(straightWaits)};
}
export function runFairnessResearch(){
 const rows:Array<ReturnType<typeof runFairnessCase>&{cohort:string}>=[];
 for(const cohort of fairCohorts)for(const scenario of multiScenarios)for(const seed of cohort.seeds)for(const variant of fairVariants)for(const mode of ['fixed','adaptive'] as const)rows.push({...runFairnessCase(scenario.id,seed,mode,variant),cohort:cohort.id});
 const summaries=fairCohorts.flatMap(cohort=>multiScenarios.flatMap(scenario=>fairVariants.flatMap(variant=>(['fixed','adaptive'] as const).map(signal=>{
  const cases=rows.filter(r=>r.cohort===cohort.id&&r.scenario===scenario.id&&r.variant===variant.id&&r.signal===signal);
  const mean=(key:'completed'|'unfinished'|'totalWait'|'unservedNearLineTurns'|'protectionActiveJunctionSeconds')=>stats(cases.map(r=>r[key])).mean;
  const values=cases.flatMap(r=>r.p95ServedTurnNearLineWait===null?[]:[r.p95ServedTurnNearLineWait]);
  const delta=cases.map(r=>{const b=rows.find(b=>b.cohort===cohort.id&&b.scenario===r.scenario&&b.seed===r.seed&&b.signal===r.signal&&b.variant==='combined')!;return r.completed-b.completed;});
  return {cohort:cohort.id,scenario:scenario.id,label:scenario.label,variant:variant.id,rule:variant.label,signal,completed:mean('completed'),unfinished:mean('unfinished'),totalWait:mean('totalWait'),meanRunTurnP95:values.length?stats(values).mean:null,p95RunCount:values.length,servedTurnMovements:cases.reduce((n,r)=>n+r.servedTurnMovements,0),unservedNearLineTurns:mean('unservedNearLineTurns'),maxUnservedTurnNearLineWait:Math.max(0,...cases.flatMap(r=>r.maxUnservedTurnNearLineWait===null?[]:[r.maxUnservedTurnNearLineWait])),deltaCompletedVersusCombined:stats(delta).mean,deltaCompletedSd:stats(delta).sd,protectionActiveJunctionSeconds:mean('protectionActiveJunctionSeconds'),gapViolationFrames:cases.reduce((n,r)=>n+r.gapViolationFrames,0),conflictFrames:cases.reduce((n,r)=>n+r.conflictFrames,0),conservationErrors:cases.reduce((n,r)=>n+r.conservationErrors,0),clearanceErrors:cases.reduce((n,r)=>n+r.clearanceErrors,0)};
 }))));
 const seeds=fairCohorts.flatMap(c=>[...c.seeds]);
 return {schema:'turn-fairness-v1',policy:TURN_FAIRNESS,settings:{...multiSettings,seeds},cohorts:fairCohorts,variants:fairVariants,scenarios:multiScenarios,fixtures:multiScenarios.flatMap(s=>seeds.map(seed=>({scenario:s.id,seed,demands:multiDemand(s.id,seed)}))),rows,summaries};
}
