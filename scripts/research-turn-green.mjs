import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
  const {runTurnGreenResearch}=await server.ssrLoadModule('/src/turnGreenResearch.ts');
  const result=runTurnGreenResearch((done,total)=>console.log(`Simulations: ${done}/${total}`));
  const violations=result.rows.filter(row=>row.gapViolationFrames||row.conflictFrames||row.conservationErrors||row.clearanceErrors);
  if(violations.length){
    await mkdir('.local',{recursive:true});
    await writeFile('.local/turn-green-violations.json',JSON.stringify(violations,null,2));
    throw new Error(`${violations.length} runs failed simulation checks`);
  }
  const previous=JSON.parse(await readFile('docs/experiments/turn-fairness-ablation/results.json','utf8'));
  const references=result.rows.filter(row=>row.cohort==='previous'&&row.variant!=='guarded');
  for(const row of references){
    const combination=row.variant==='bounded'?7:3;
    const old=previous.rows.find(item=>item.scenario===row.scenario&&item.seed===row.seed&&item.interval===row.interval&&item.combination===combination);
    if(!old||['completed','unfinished','totalWait','p95ServedTurnNearLineWait','unservedNearLineTurns'].some(key=>old[key]!==row[key])){
      throw new Error(`Prior result did not replay: ${row.scenario}/${row.seed}/${row.interval}/${combination}`);
    }
  }
  const output='docs/experiments/turn-green-constraint';
  await mkdir(output,{recursive:true});
  const {rows,fixtures,...summary}=result;
  await writeFile(`${output}/results.json`,JSON.stringify(result)+'\n');
  await writeFile(`${output}/summary.json`,JSON.stringify({...summary,runs:rows.length,replayedRuns:references.length},null,2)+'\n');
  const columns=Object.keys(rows[0]).filter(key=>key!=='firstViolation');
  await writeFile(`${output}/comparison.csv`,columns.join(',')+'\n'+rows.map(row=>columns.map(key=>row[key]??'').join(',')).join('\n')+'\n');
  console.log(JSON.stringify({runs:rows.length,replayedRuns:references.length,vetoes:rows.reduce((n,row)=>n+row.extensionVetoes,0),violations:0}));
}finally{
  await server.close();
}
