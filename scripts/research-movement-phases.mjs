import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
try {
 const {runMultiCase,multiSettings}=await server.ssrLoadModule('/src/multiJunctionResearch.ts');
 const {laneAxis}=await server.ssrLoadModule('/src/network.ts');
 const node=12,rows=[];
 const paths=[[11,12,13],[13,12,11],[11,12,7],[7,12,17],[17,12,13],[13,12,17]];
 let matrix;
 for(const caseName of ['single-junction','four-junction'])for(const seed of [2026,2027,2028])for(const controller of ['legacy','protected']){
  let state=seed;
  const demands=caseName==='single-junction'?Array.from({length:60},(_,id)=>{
   state=(Math.imul(1664525,state)+1013904223)>>>0;
   const path=paths[Math.floor(state*paths.length/4294967296)];
   return {id,at:id*1.5,start:path[0],end:path.at(-1),path};
  }):undefined;
  const {admissions,...row}=runMultiCase(caseName==='single-junction'?'corridor':'turns',seed,'original','fixed',{
   demands,captureAdmissions:true,onSetup(sim){
    if(demands)for(const path of paths){const end=path.at(-1);sim.signals[end].axis=laneAxis(node,end);sim.signals[end].elapsed=-1e9;}
    if(controller==='protected'){
     const plan=sim.configureMovementPhases(node);
     if(!matrix)matrix={node,phases:plan.phases.map(phase=>({...phase,allowed:[...phase.allowed]})),
      movements:plan.movements,conflicts:Object.fromEntries(plan.movements.map(a=>[a.key,plan.movements.filter(b=>plan.conflicts(a.key,b.key)).map(b=>b.key)]))};
    }
   },
  });
  if(row.gapViolationFrames||row.conflictFrames||row.conservationErrors||row.clearanceErrors)
   throw Error(`${caseName}/${seed}/${controller} violated the simulation constraints`);
  const passes=admissions.filter(attempt=>attempt.node===node&&attempt.reason===null);
  rows.push({...row,caseName,controller,demands,firstTenMovements:passes.slice(0,10).map(({time,movement,incoming,outgoing})=>({time,movement,incoming,outgoing})),
   protectedJunctionTurns:passes.filter(pass=>pass.movement!=='straight').length});
 }
 const out='.local/roadmap/movement-phases';
 await mkdir(out,{recursive:true});
 await writeFile(`${out}/results.json`,JSON.stringify({settings:multiSettings,matrix,rows},null,2)+'\n');
 console.log(JSON.stringify({out,runs:rows.length,rows:rows.map(({caseName,seed,controller,completed,protectedJunctionTurns,maxQueue})=>({caseName,seed,controller,completed,protectedJunctionTurns,maxQueue}))}));
}finally{await server.close();}
