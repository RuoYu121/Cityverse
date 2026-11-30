import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
const cohorts=[
 {id:'reference',seeds:[2026,2027,2028]},
 {id:'validation',seeds:[2029,2030,2031]},
 {id:'independent',seeds:[2038,2039,2040,2041,2042,2043]},
];
const candidate={advance:'spacing',continuousAdmission:true,reservation:'shared',
 turnGuard:{remainingSlots:2,distance:2,waitSeconds:3}};
const conditions={spillbackGainFraction:.75,comparison:'candidate versus original and combined'};
const matrix=[
 {id:'legacy-only',group:'original',research:{advance:'legacy',continuousAdmission:false,reservation:'exclusive'}},
 {id:'spacing-only',group:'original',research:{advance:'spacing',continuousAdmission:false,reservation:'exclusive'}},
 {id:'spacing-with-continuous',group:'following',research:{advance:'spacing',continuousAdmission:true,reservation:'exclusive'}},
 {id:'spacing-with-shared',group:'reservation',research:{advance:'spacing',continuousAdmission:false,reservation:'shared'}},
 {id:'spacing-with-both',group:'combined',research:{advance:'spacing',continuousAdmission:true,reservation:'shared'}},
];
const comparison=[{id:'original',group:'original'},{id:'combined',group:'combined'},{id:'candidate',group:'combined',research:candidate}];
const out='.local/roadmap/junction-policy';
const safety=['gapViolationFrames','conflictFrames','conservationErrors','clearanceErrors'];
const outcomes=['completed','unfinished','totalWait','blockedQueueVehicleSeconds','enteredTurningMovements',
 'completedAfterRelease','spillbackToCoreSeconds','unservedAtEnd','clearedAt'];
const mean=(rows,field)=>{
 const values=rows.map(row=>row[field]).filter(Number.isFinite);
 return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
};

try{
 const {runMultiCase,multiScenarios,multiSettings,multiDemand}=await server.ssrLoadModule('/src/multiJunctionResearch.ts');
 const run=(scenario,seed,interval,variant)=>{
  const {admissions,...row}=runMultiCase(scenario,seed,variant.group,'adaptive',{interval,captureAdmissions:true,junctionResearch:variant.research});
  for(const field of safety)if(row[field]!==0)throw Error(`${scenario}/${seed}/${variant.id}: ${field} = ${row[field]}`);
  const counts=new Map();
  for(const attempt of admissions){
   const key=[attempt.node,attempt.movement,Math.floor(attempt.time/30)*30,attempt.reason??'admitted'].join('/');
   const previous=counts.get(key)??{count:0,vehicleSeconds:0};
   previous.count++;
   if(attempt.reason!==null)previous.vehicleSeconds+=attempt.step;
   counts.set(key,previous);
  }
  return {...row,variant:variant.id,reasonBuckets:Object.fromEntries(counts),admissions};
 };
 await mkdir(out,{recursive:true});
 await writeFile(`${out}/protocol.json`,JSON.stringify({schema:'cityverse-junction-policy-v1',settings:multiSettings,candidate,conditions,cohorts,matrix},null,2)+'\n');
 const diagnosticRows=[];
 for(const scenario of ['turns','spillback'])for(const seed of [2026,2027,2028])for(const variant of matrix){
  const {admissions,...row}=run(scenario,seed,1.5,variant);
  diagnosticRows.push({...row,...(seed===2026?{admissions}:{})});
 }
 await writeFile(`${out}/mechanism-matrix.json`,JSON.stringify(diagnosticRows)+'\n');
 console.log(JSON.stringify({stage:'mechanism-matrix',runs:diagnosticRows.length}));
 const rows=[],summaries=[],fixtures=[];
 for(const {id:scenario} of multiScenarios)for(const interval of [1.5,1])for(const cohort of cohorts){
  const cases=[];
  for(const seed of cohort.seeds){
   fixtures.push({scenario,seed,interval,departures:multiDemand(scenario,seed,interval)});
   for(const variant of comparison){
    const {admissions,...row}=run(scenario,seed,interval,variant);
    cases.push({...row,cohort:cohort.id});
   }
  }
  rows.push(...cases);
  const groups=comparison.map(variant=>{
   const selected=cases.filter(row=>row.variant===variant.id);
   return {variant:variant.id,...Object.fromEntries(outcomes.map(field=>[field,mean(selected,field)]))};
  });
  const [base,combined,trial]=groups;
  const checks=scenario==='turns'?{
   matchOriginalCompletion:trial.completed>=base.completed,
   lowerBlockedTime:trial.blockedQueueVehicleSeconds<combined.blockedQueueVehicleSeconds,
  }:scenario==='spillback'?{
   retainSpillbackGain:trial.completed>=base.completed+conditions.spillbackGainFraction*Math.max(0,combined.completed-base.completed),
  }:{};
  summaries.push({scenario,interval,cohort:cohort.id,groups,checks});
  console.log(JSON.stringify({stage:'paired-validation',scenario,interval,cohort:cohort.id,finished:rows.length}));
 }
 const independent=summaries.filter(item=>item.cohort==='independent'&&Object.keys(item.checks).length);
 const accepted=independent.every(item=>Object.values(item.checks).every(Boolean));
 const result={schema:'cityverse-junction-policy-v1',candidate,conditions,cohorts,fixtures,rows,summaries,accepted,
  decision:accepted?'candidate-eligible-for-further-review':'retain-baseline-and-investigate'};
 await writeFile(`${out}/results.json`,JSON.stringify(result)+'\n');
 await writeFile(`${out}/summary.json`,JSON.stringify({runs:rows.length,diagnosticRuns:diagnosticRows.length,accepted,decision:result.decision,summaries},null,2)+'\n');
 const fields=['scenario','seed','cohort','interval','variant',...outcomes,...safety];
 await writeFile(`${out}/comparison.csv`,fields.join(',')+'\n'+rows.map(row=>fields.map(field=>row[field]??'').join(',')).join('\n')+'\n');
 console.log(JSON.stringify({out,runs:rows.length,diagnosticRuns:diagnosticRows.length,accepted,decision:result.decision,independent}));
}finally{await server.close();}
