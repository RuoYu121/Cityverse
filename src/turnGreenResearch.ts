import {multiDemand,multiScenarios,multiSettings,type MultiScenario} from './multiJunctionResearch';
import {TURN_FAIRNESS} from './simulation';
import {runFairnessCase} from './turnFairnessResearch';

const opposingWaitLimit=12;
const scenarios=multiScenarios.filter(scenario=>scenario.id==='turns'||scenario.id==='spillback');
const cohorts=[
  {id:'previous',label:'前轮种子 2032–2034',seeds:[2032,2033,2034]},
  {id:'new',label:'新增种子 2035–2037',seeds:[2035,2036,2037]},
] as const;
const intervals=[1.5,1] as const;
const variants=[
  {id:'no-extension',label:'关闭延长',greenExtension:false},
  {id:'bounded',label:'原有限延长',greenExtension:true},
  {id:'guarded',label:'带对向等待约束',greenExtension:true,opposingWaitLimit},
] as const;

function runCase(scenario:MultiScenario,seed:number,interval:number,variant:typeof variants[number]){
  const row=runFairnessCase(scenario,seed,'adaptive',{
    id:variant.id,group:'combined',turnFairness:true,
  },{
    interval,
    turnFairnessComponents:{
      waitOrder:true,straightYield:true,greenExtension:variant.greenExtension,
      opposingWaitLimit:'opposingWaitLimit' in variant?variant.opposingWaitLimit:undefined,
    },
  });
  return {...row,opposingWaitLimit:'opposingWaitLimit' in variant?variant.opposingWaitLimit:null};
}

const mean=(values:number[])=>values.length?values.reduce((total,value)=>total+value,0)/values.length:null;

export function runTurnGreenResearch(onProgress?:(done:number,total:number)=>void){
  const rows:Array<ReturnType<typeof runCase>&{cohort:string}>=[];
  const seeds=cohorts.flatMap(cohort=>[...cohort.seeds]);
  const total=seeds.length*scenarios.length*intervals.length*variants.length;
  const summaries=[];
  for(const cohort of cohorts)for(const scenario of scenarios)for(const interval of intervals){
    const cases=cohort.seeds.flatMap(seed=>variants.map(variant=>({
      ...runCase(scenario.id,seed,interval,variant),cohort:cohort.id,
    })));
    rows.push(...cases);
    onProgress?.(rows.length,total);
    const baseline=cases.filter(row=>row.variant==='bounded');
    const outcomes=variants.map(variant=>{
      const runs=cases.filter(row=>row.variant===variant.id);
      return {
        variant:variant.id,label:variant.label,
        completed:mean(runs.map(row=>row.completed))!,
        unfinished:mean(runs.map(row=>row.unfinished))!,
        completionDelta:mean(runs.map(row=>row.completed-baseline.find(base=>base.seed===row.seed)!.completed))!,
        turnP95:mean(runs.flatMap(row=>row.p95ServedTurnNearLineWait??[])),
        straightP95:mean(runs.flatMap(row=>row.p95ServedStraightNearLineWait??[])),
        unservedTurns:mean(runs.map(row=>row.unservedNearLineTurns))!,
        totalWait:mean(runs.map(row=>row.totalWait))!,
        spillbackSeconds:mean(runs.map(row=>row.spillbackToCoreSeconds))!,
        vetoes:runs.reduce((total,row)=>total+row.extensionVetoes,0),
      };
    });
    summaries.push({cohort:cohort.id,scenario:scenario.id,interval,outcomes});
  }
  const fixtures=scenarios.flatMap(scenario=>intervals.flatMap(interval=>
    seeds.map(seed=>({scenario:scenario.id,interval,seed,departures:multiDemand(scenario.id,seed,interval)}))));
  return {
    schema:'turn-green-constraint-v1',policy:{...TURN_FAIRNESS,opposingWaitLimit},
    settings:{...multiSettings,seeds,signal:'adaptive',waitOrder:true,straightYield:true},
    cohorts,intervals,variants,scenarios:scenarios.map(({id,label,hold})=>({id,label,hold})),fixtures,rows,summaries,
  };
}
