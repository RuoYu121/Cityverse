import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
try {
  const {runMultiCase,multiDemand,multiSettings,multiScenarios}=await server.ssrLoadModule('/src/multiJunctionResearch.ts');
  const {calibrationGroups}=await server.ssrLoadModule('/src/junctionCalibration.ts');
  const referencePath='docs/experiments/multi-junction/results.json';
  const reference=JSON.parse(await readFile(referencePath,'utf8'));
  const scenarios=multiScenarios.filter(scenario=>scenario.id==='turns'||scenario.id==='spillback');
  const cohorts=[
    {id:'reference',seeds:[2026,2027,2028]},
    {id:'validation',seeds:[2029,2030,2031]},
  ];
  const signal='adaptive';
  const rows=[],fixtures=[],summaries=[];
  const replayFields=['generated','completed','unfinished','totalWait','blockedQueueVehicleSeconds','enteredTurningMovements'];
  const checkFields=['gapViolationFrames','conflictFrames','conservationErrors','clearanceErrors'];
  let historicalMatches=0;
  for(const {id:scenario} of scenarios)for(const cohort of cohorts){
    for(const seed of cohort.seeds)fixtures.push({scenario,seed,departures:multiDemand(scenario,seed)});
    for(const {id:group} of calibrationGroups){
      const cases=cohort.seeds.map(seed=>({cohort:cohort.id,...runMultiCase(scenario,seed,group,signal)}));
      for(const row of cases){
        const key=[row.scenario,row.seed,row.group,row.signal].join('/');
        for(const field of checkFields)if(row[field]!==0)throw Error(`${key}: ${field} = ${row[field]}`);
        const prior=reference.rows.find(old=>[old.scenario,old.seed,old.group,old.signal].join('/')===key);
        if(prior){
          for(const field of replayFields)if(!Number.isFinite(prior[field])||Math.abs(prior[field]-row[field])>1e-8)
            throw Error(`${key}: historical ${field} = ${prior[field]}, replay = ${row[field]}`);
          historicalMatches++;
        }
      }
      rows.push(...cases);
      const mean=field=>cases.reduce((total,row)=>total+row[field],0)/cases.length;
      summaries.push({scenario,cohort:cohort.id,group,completed:mean('completed'),unfinished:mean('unfinished'),
        totalWait:mean('totalWait'),blockedQueueVehicleSeconds:mean('blockedQueueVehicleSeconds')});
    }
  }
  if(rows.length!==48||historicalMatches!==12)throw Error(`Expected 48 runs and 12 historical matches, got ${rows.length} and ${historicalMatches}`);
  const out='.local/roadmap/baseline';
  const manifest={schema:'cityverse-junction-baseline-v1',settings:{...multiSettings,seeds:cohorts.flatMap(cohort=>cohort.seeds),signal},
    scenarios,cohorts,variants:calibrationGroups,referencePath,replayFields,checkFields,historicalMatches};
  const fields=Object.keys(rows[0]).filter(key=>key!=='firstViolation');
  await mkdir(out,{recursive:true});
  await writeFile(`${out}/results.json`,JSON.stringify({...manifest,fixtures,rows,summaries},null,2)+'\n');
  await writeFile(`${out}/summary.json`,JSON.stringify({...manifest,runs:rows.length,summaries},null,2)+'\n');
  await writeFile(`${out}/comparison.csv`,fields.join(',')+'\n'+rows.map(row=>fields.map(key=>row[key]??'').join(',')).join('\n')+'\n');
  console.log(JSON.stringify({out,runs:rows.length,historicalMatches,checkFields}));
} finally {
  await server.close();
}
