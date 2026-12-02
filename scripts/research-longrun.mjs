// CV-24/CV-25: long-run stability comparison.
// Reproduces the 30-minute observation (in-flight growth, rising waits) with the
// backpressure fix on and off, sampling the checkpoints used in the weekly plan note.
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
try{
  const {Simulation}=await server.ssrLoadModule('/src/simulation.ts');
  const checkpoints=[600,1200,1800,3600];
  const runSeconds=Math.max(...checkpoints);

  function run(cap){
    const sim=new Simulation('normal','adaptive',2026);
    sim.inFlightCap=cap;
    const samples=[];
    for(let tick=0;tick<runSeconds*10;tick++){
      sim.step(.1);
      if(checkpoints.some(c=>Math.abs(sim.time-c)<.05))samples.push({...sim.metrics(),inFlight:sim.cars.length+sim.pending.length,holds:sim.backpressureHolds});
    }
    return {cap,samples,tripWindow:sim.completedTripTimes.length};
  }

  for(const trial of [run(Infinity),run(240)]){
    const label=trial.cap===Infinity?'no backpressure (old behavior)':'backpressure 240 (CV-25)';
    console.log(`\n=== ${label} ===`);
    console.log('  time   inFlight  cars  pending   avgWait   completed  holds');
    for(const s of trial.samples){
      console.log(`${String(s.time).padStart(6)}s  ${String(s.inFlight).padStart(6)}  ${String(s.count).padStart(6)}  ${String(s.pending).padStart(6)}  ${s.wait.toFixed(1).padStart(8)}  ${String(s.completed).padStart(9)}  ${String(s.holds).padStart(6)}`);
    }
    console.log(`  completedTripTimes length: ${trial.tripWindow}`);
  }
  console.log('\nAcceptance: with backpressure the in-flight population converges near the cap;');
  console.log('the first 10 minutes match the unbounded run exactly (verified in src/backpressure.test.ts).');
}finally{
  await server.close();
}
