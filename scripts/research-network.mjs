import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const module=await server.ssrLoadModule('/src/multiJunctionResearch.ts');
 if(process.argv.includes('--probe')){
  for(const s of module.multiScenarios)for(const group of ['original','combined'])for(const mode of ['fixed','adaptive'])console.log(JSON.stringify(module.runMultiCase(s.id,2026,group,mode)));
 }else{
  const result=module.runMultiResearch();
  const violations=result.rows.filter(r=>r.gapViolationFrames||r.conflictFrames||r.conservationErrors||r.clearanceErrors);
  if(violations.length){await mkdir('.local',{recursive:true});await writeFile('.local/multi-junction-debug.json',JSON.stringify(result,null,2));throw Error(`${violations.length} cases failed validation; inspect .local/multi-junction-debug.json before publication.`);}
  const out='docs/experiments/multi-junction';await mkdir(out,{recursive:true});await writeFile(`${out}/results.json`,JSON.stringify(result,null,2)+'\n');
  await writeFile(`${out}/summary.json`,JSON.stringify({schema:result.schema,settings:result.settings,scenarios:result.scenarios.map(({id,label})=>({id,label})),runs:result.rows.length,summaries:result.summaries},null,2)+'\n');
  const fields=Object.keys(result.rows[0]).filter(k=>k!=='firstViolation');await writeFile(`${out}/comparison.csv`,fields.join(',')+'\n'+result.rows.map(row=>fields.map(k=>row[k]??'').join(',')).join('\n')+'\n');
  console.log(JSON.stringify({runs:result.rows.length,summaries:result.summaries}));
 }
}finally{await server.close();}
