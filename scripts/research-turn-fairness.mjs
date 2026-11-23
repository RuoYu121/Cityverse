import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const {runFairnessResearch}=await server.ssrLoadModule('/src/turnFairnessResearch.ts'),result=runFairnessResearch();
 const violations=result.rows.filter(r=>r.gapViolationFrames||r.conflictFrames||r.conservationErrors||r.clearanceErrors);
 if(violations.length){await mkdir('.local',{recursive:true});await writeFile('.local/fairness-debug.json',JSON.stringify(result,null,2));throw Error('Fairness validation failed; inspect .local/fairness-debug.json before publishing.');}
 const historical=JSON.parse(await readFile('docs/experiments/multi-junction/results.json','utf8'));
 for(const old of historical.rows){const current=result.rows.find(r=>r.cohort==='reference'&&r.variant===old.group&&r.scenario===old.scenario&&r.seed===old.seed&&r.signal===old.signal);if(!current||['completed','unfinished','totalWait'].some(k=>Math.abs(current[k]-old[k])>1e-6))throw Error('Disabled policy did not replay historical results.');}
 const out='docs/experiments/turn-fairness';await mkdir(out,{recursive:true});await writeFile(`${out}/results.json`,JSON.stringify(result,null,2)+'\n');
 const fields=Object.keys(result.rows[0]).filter(k=>k!=='firstViolation');await writeFile(`${out}/comparison.csv`,fields.join(',')+'\n'+result.rows.map(r=>fields.map(k=>r[k]??'').join(',')).join('\n')+'\n');
 const summary={schema:result.schema,policy:result.policy,settings:result.settings,cohorts:result.cohorts,variants:result.variants,scenarios:result.scenarios.map(({id,label})=>({id,label})),runs:result.rows.length,summaries:result.summaries};await writeFile(`${out}/summary.json`,JSON.stringify(summary,null,2)+'\n');
 console.log(JSON.stringify({runs:result.rows.length,historicalReplay:true,summaries:result.summaries.filter(s=>s.signal==='adaptive').map(s=>({cohort:s.cohort,scenario:s.scenario,variant:s.variant,completed:s.completed,unfinished:s.unfinished,totalWait:s.totalWait,p95:s.meanRunTurnP95,unserved:s.unservedNearLineTurns}))}));
}finally{await server.close();}
