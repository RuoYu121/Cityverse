import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {cpus,platform,release,totalmem} from 'node:os';
import {createServer} from 'vite';

const valueAfter=flag=>process.argv[process.argv.indexOf(flag)+1];
const label=process.argv.includes('--label')?valueAfter('--label'):'baseline';
const compare=process.argv.includes('--compare')?valueAfter('--compare'):null;
const repeats=process.argv.includes('--repeats')?Number(valueAfter('--repeats')):3;
if(!/^[\w-]+$/.test(label)||compare!==null&&!/^[\w-]+$/.test(compare)||!Number.isInteger(repeats)||repeats<1)throw Error('Invalid benchmark options');
const out='.local/roadmap/perf';
const seed=2026,step=.1,ticks=900;
const cases=['daily','peak','no-route','many-events'];
const trackedMethods=['activeEvents','canCross','planningWeights','replanCar','entryFree'];
function percentile(sorted,p){return sorted[Math.ceil(sorted.length*p)-1];}

const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
try{
 const {Simulation,edges}=await server.ssrLoadModule('/src/simulation.ts');
 function fixture(name){
   const sim=new Simulation(name==='daily'||name==='no-route'?'normal':'peak','adaptive',seed,'dynamic');
   if(name==='no-route'){
     for(const {key} of edges.filter(edge=>edge.from===0))sim.addEvent({key,type:'closure',start:0,duration:45,speed:12});
     sim.nextSpawn=Infinity;
     const demand={id:1,at:0,start:0,end:12};
     sim.pending.push({...demand,path:[]});
     sim.demands.push(demand);
   }
   if(name==='many-events')for(let index=0;index<100;index++){
     const {key}=edges[index%48];
     sim.addEvent({key,type:index%10===0?'closure':'speed',start:index%20,duration:18+index%20,speed:12+index%14});
   }
   return sim;
 }
 function run(name,countSteps,observe){
   const sim=fixture(name),times=[],counts={};
   const sha=createHash('sha256');
   if(observe)for(const key of trackedMethods){
     const original=sim[key];counts[key]=0;
     sim[key]=function(...args){counts[key]++;return original.apply(this,args);};
   }
   let peakActive=0;
   for(let i=0;i<countSteps;i++){
     const started=performance.now();
     sim.step(step);
     times.push(performance.now()-started);
     if(!observe)continue;
     peakActive=Math.max(peakActive,sim.cars.length);
     sha.update(JSON.stringify([
       sim.metrics(),sim.cars.map(car=>[car.id,car.path,car.leg,car.p,car.speed,car.crossing?.distance,car.crossing?.outKey]),
       sim.signals.map(signal=>[signal.axis,signal.elapsed,signal.yellow,signal.clearance]),
       sim.pending.map(demand=>[demand.id,demand.path]),sim.events.map(event=>[event.id,event.endedAt,event.reason]),
     ]));
   }
   if(!observe)return;
   times.sort((a,b)=>a-b);
   return {digest:sha.digest('hex'),counts,peakActive,heapUsedBytes:process.memoryUsage().heapUsed,
     msPerStep:{p50:percentile(times,.5),p95:percentile(times,.95)},metrics:sim.metrics()};
 }
 const results=[];
 for(const name of cases){
   run(name,120,false);
   const samples=Array.from({length:repeats},()=>run(name,ticks,true));
   if(samples.some(sample=>sample.digest!==samples[0].digest||JSON.stringify(sample.counts)!==JSON.stringify(samples[0].counts)))
     throw Error(`Non-deterministic benchmark input or behavior: ${name}`);
   results.push({name,samples});
 }
 if(compare){
   const prior=JSON.parse(await readFile(`${out}/${compare}.json`,'utf8'));
   if(prior.seed!==seed||prior.ticks!==ticks||prior.step!==step)throw Error('Benchmark fixture differs from reference');
   for(const {name,samples} of results)if(prior.results.find(item=>item.name===name)?.samples[0]?.digest!==samples[0].digest)
     throw Error(`Observable simulation behavior changed: ${name}`);
 }
 const record={schema:'cityverse-performance-v1',label,compare,seed,step,ticks,repeats,node:process.version,
   environment:{cpu:cpus()[0]?.model,logicalCpus:cpus().length,ram:totalmem(),platform:platform(),release:release()},results};
 await mkdir(out,{recursive:true});
 await writeFile(`${out}/${label}.json`,JSON.stringify(record,null,2)+'\n');
 console.log(JSON.stringify({file:`${out}/${label}.json`,results:results.map(({name,samples})=>({
   name,digest:samples[0].digest,counts:samples[0].counts,p95:samples.map(sample=>+sample.msPerStep.p95.toFixed(3)),
 }))}));
} finally {
 await server.close();
}
