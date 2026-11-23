import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const {runCalibration}=await server.ssrLoadModule('/src/junctionCalibration.ts');
 const result=runCalibration();
 if(result.rows.some(r=>r.group==='combined'&&(r.gapViolationFrames||r.conflictFrames)))throw Error('Combined junction rule failed its gap/conflict audit; inspect the model before publishing results.');
 const out='docs/experiments/junction-calibration';await mkdir(out,{recursive:true});
 await writeFile(`${out}/results.json`,JSON.stringify(result,null,2)+'\n');
 const fields=Object.keys(result.rows[0]);await writeFile(`${out}/comparison.csv`,fields.join(',')+'\n'+result.rows.map(row=>fields.map(k=>row[k]??'').join(',')).join('\n')+'\n');
 console.log(JSON.stringify({runs:result.rows.length,summaries:result.summaries}));
}finally{await server.close();}
