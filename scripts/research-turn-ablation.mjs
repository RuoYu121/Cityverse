import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
  const {runFairnessAblation}=await server.ssrLoadModule('/src/turnFairnessAblation.ts');
  const result=runFairnessAblation((done,total)=>console.log(`Simulations: ${done}/${total}`));
  const violations=result.rows.filter(row=>row.gapViolationFrames||row.conflictFrames||row.conservationErrors||row.clearanceErrors);
  if(violations.length){
    await mkdir('.local',{recursive:true});
    await writeFile('.local/turn-ablation-violations.json',JSON.stringify(violations,null,2));
    throw new Error(`${violations.length} runs failed the simulation checks`);
  }

  const previous=JSON.parse(await readFile('docs/experiments/turn-fairness/results.json','utf8'));
  const references=previous.rows.filter(row=>row.cohort==='validation'&&row.signal==='adaptive'&&row.variant!=='original');
  for(const reference of references){
    const combination=reference.variant==='fair'?7:0;
    const row=result.rows.find(item=>item.scenario===reference.scenario&&item.seed===reference.seed&&item.interval===reference.interval&&item.combination===combination);
    for(const key of ['completed','unfinished','totalWait','p95ServedTurnNearLineWait','unservedNearLineTurns']){
      if(!row||row[key]!==reference[key])throw new Error(`Prior result did not replay: ${reference.scenario}/${reference.seed}/${combination}/${key}`);
    }
  }

  const out='docs/experiments/turn-fairness-ablation';
  await mkdir(out,{recursive:true});
  const {rows,fixtures,...summary}=result;
  await writeFile(`${out}/results.json`,JSON.stringify(result)+'\n');
  await writeFile(`${out}/summary.json`,JSON.stringify({...summary,runs:rows.length,replayedRuns:references.length},null,2)+'\n');
  const fields=Object.keys(rows[0]).filter(key=>key!=='firstViolation');
  await writeFile(`${out}/comparison.csv`,fields.join(',')+'\n'+rows.map(row=>fields.map(key=>row[key]??'').join(',')).join('\n')+'\n');
  console.log(JSON.stringify({runs:rows.length,replayedRuns:references.length,violations:0}));
}finally{
  await server.close();
}
