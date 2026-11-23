import {stats} from './experiments';
import {multiDemand,multiScenarios,multiSettings,type MultiScenario} from './multiJunctionResearch';
import {TURN_FAIRNESS,type TurnFairnessComponents} from './simulation';
import {runFairnessCase} from './turnFairnessResearch';

export const fairnessFactors=[
  {key:'waitOrder',label:'按近线等待排序'},
  {key:'straightYield',label:'直行为转向让行'},
  {key:'greenExtension',label:'有限延长绿灯'},
] as const;
export const fairnessCombinations=[
  {id:0,label:'组合规则'},
  {id:1,label:'排序'},
  {id:2,label:'让行'},
  {id:3,label:'排序 + 让行'},
  {id:4,label:'延长绿灯'},
  {id:5,label:'排序 + 延长绿灯'},
  {id:6,label:'让行 + 延长绿灯'},
  {id:7,label:'完整转向保护'},
] as const;

const cohorts=[
  {id:'previous',label:'前轮验证组',seeds:[2029,2030,2031]},
  {id:'new',label:'新增种子组',seeds:[2032,2033,2034]},
] as const;
const demandLevels=[{interval:1.5,label:'每次 60 辆'},{interval:1,label:'每次 90 辆'}] as const;

function runCombination(scenario:MultiScenario,seed:number,interval:number,id:number){
  const components:TurnFairnessComponents={
    waitOrder:Boolean(id&1),
    straightYield:Boolean(id&2),
    greenExtension:Boolean(id&4),
  };
  const row=runFairnessCase(scenario,seed,'adaptive',{
    id:String(id),group:'combined',turnFairness:id!==0,
  },{interval,turnFairnessComponents:components});
  return {...row,combination:id,...components};
}

type Row=ReturnType<typeof runCombination>;
const mean=(values:number[])=>values.length?stats(values).mean:null;

function summarizeCombination(rows:Row[],baseline:Row[]){
  const deltas=rows.map(row=>row.completed-baseline.find(b=>b.seed===row.seed)!.completed);
  return {
    combination:rows[0].combination,
    completed:mean(rows.map(row=>row.completed))!,
    unfinished:mean(rows.map(row=>row.unfinished))!,
    totalWait:mean(rows.map(row=>row.totalWait))!,
    p95:mean(rows.flatMap(row=>row.p95ServedTurnNearLineWait??[])),
    servedTurns:rows.reduce((sum,row)=>sum+row.servedTurnMovements,0),
    unservedNearLineTurns:mean(rows.map(row=>row.unservedNearLineTurns))!,
    completionDelta:mean(deltas)!,
  };
}

function summarizeFactors(rows:Row[]){
  return fairnessFactors.map(({key})=>{
    const pairs=rows.filter(row=>row[key]).map(on=>{
      const off=rows.find(row=>row.seed===on.seed&&!row[key]&&
        fairnessFactors.every(f=>f.key===key||row[f.key]===on[f.key]))!;
      return {on,off};
    });
    const p95Deltas=pairs.flatMap(({on,off})=>
      on.p95ServedTurnNearLineWait!==null&&off.p95ServedTurnNearLineWait!==null
        ?[on.p95ServedTurnNearLineWait-off.p95ServedTurnNearLineWait]:[]);
    return {
      factor:key,pairs:pairs.length,p95Pairs:p95Deltas.length,
      completionDelta:mean(pairs.map(({on,off})=>on.completed-off.completed))!,
      totalWaitDelta:mean(pairs.map(({on,off})=>on.totalWait-off.totalWait))!,
      p95Delta:mean(p95Deltas),
      unservedDelta:mean(pairs.map(({on,off})=>on.unservedNearLineTurns-off.unservedNearLineTurns))!,
    };
  });
}

export function runFairnessAblation(onProgress?:(completed:number,total:number)=>void){
  const rows:Array<Row&{cohort:string}>=[];
  const seeds=cohorts.flatMap(cohort=>[...cohort.seeds]);
  const total=seeds.length*multiScenarios.length*demandLevels.length*fairnessCombinations.length;
  for(const cohort of cohorts)for(const scenario of multiScenarios)
    for(const {interval} of demandLevels){
      for(const seed of cohort.seeds)for(const {id} of fairnessCombinations){
        rows.push({...runCombination(scenario.id,seed,interval,id),cohort:cohort.id});
      }
      onProgress?.(rows.length,total);
    }
  const summaries=cohorts.flatMap(cohort=>multiScenarios.flatMap(scenario=>demandLevels.map(({interval})=>{
    const cases=rows.filter(row=>row.cohort===cohort.id&&row.scenario===scenario.id&&row.interval===interval);
    const baseline=cases.filter(row=>row.combination===0);
    return {
      cohort:cohort.id,scenario:scenario.id,interval,
      combinations:fairnessCombinations.map(({id})=>summarizeCombination(cases.filter(row=>row.combination===id),baseline)),
      effects:summarizeFactors(cases),
    };
  })));
  const fixtures=multiScenarios.flatMap(scenario=>demandLevels.flatMap(({interval})=>
    seeds.map(seed=>({scenario:scenario.id,interval,seed,demands:multiDemand(scenario.id,seed,interval)}))));
  return {
    schema:'turn-fairness-ablation-v1',policy:TURN_FAIRNESS,settings:{...multiSettings,seeds,signal:'adaptive'},
    cohorts,demandLevels,factors:fairnessFactors,combinations:fairnessCombinations,
    scenarios:multiScenarios.map(({id,label,hold})=>({id,label,hold})),fixtures,rows,summaries,
  };
}
