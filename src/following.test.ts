import {describe,it,expect} from 'vitest';
import {IDM,idmAcceleration,integrateMotion,approachSpeed} from './following';
import {Simulation,edges,compatible,makeCrossing,entryProgress,stopProgress,type Car} from './simulation';
import {road} from './network';
import {runCase,experimentCsv,validateConfig as validateExperiment,type ExperimentConfig} from './experiments';
import {validateConfig as validateScene,type EventConfig} from './trafficEvents';

const car=(id:number,path:number[],p=entryProgress(path[0],path[1]),speed=0):Car=>({id,path,leg:0,p,speed,wait:0,born:0,entryWait:0});
function isolated(){const sim=new Simulation('normal','fixed',7,'distance');sim.followingModel='idm';sim.nextSpawn=9999;for(const s of sim.signals)s.elapsed=-100;return sim;}
function run(sim:Simulation,seconds:number){for(let i=0;i<seconds*10;i++)sim.step(.1);}

describe('IDM equations and integration',()=>{
 it('accelerates on a free road and balances at the desired speed',()=>{
  expect(idmAcceleration(0,10)).toBe(IDM.acceleration);
  expect(idmAcceleration(10,10)).toBe(0);
  expect(idmAcceleration(12,10)).toBeLessThan(0);
 });
 it('brakes more for a closer or slower leader, with a stationary equilibrium gap',()=>{
  expect(idmAcceleration(6,10,10,3)).toBeLessThan(idmAcceleration(6,10,20,3));
  expect(idmAcceleration(6,10,10,0)).toBeLessThan(idmAcceleration(6,10,10,6));
  expect(idmAcceleration(0,10,IDM.minGap,0)).toBe(0);
 });
 it('integrates free acceleration and stops within a step without reversing',()=>{
  const motion=integrateMotion(0,2,.1);expect(motion.speed).toBeCloseTo(.2);expect(motion.distance).toBeCloseTo(.01);
  expect(integrateMotion(1,-4,1)).toEqual({speed:0,distance:.125});
  expect(integrateMotion(0,-4,.1)).toEqual({speed:0,distance:0});
 });
});

describe('IDM with city safety constraints',()=>{
 it('waits at red, then starts and completes the trip after green',()=>{
  const sim=isolated();sim.signals[1].axis=1;sim.cars=[car(1,[0,1],.65,5)];
  run(sim,6);expect(sim.cars).toHaveLength(1);expect(sim.cars[0].p).toBeLessThanOrEqual(stopProgress(0,1));expect(sim.cars[0].speed).toBeLessThan(.15);expect(sim.cars[0].crossing).toBeUndefined();
  sim.signals[1].axis=0;run(sim,5);expect(sim.completed).toBe(1);
 });
 it('holds behind a blocked exit and resumes after the exit is released',()=>{
  const sim=isolated();sim.signals[1].axis=0;sim.signals[2].axis=1;
  const head=car(1,[0,1,2],.7,3);sim.cars=[head,car(2,[1,2],entryProgress(1,2))];
  // Keep the exit physically blocked while testing the approach to the junction.
  for(let i=0;i<60;i++){const blocker=sim.cars.find(c=>c.id===2)!;blocker.p=entryProgress(1,2);blocker.speed=0;sim.step(.1);expect(head.crossing).toBeUndefined();expect(head.p).toBeLessThanOrEqual(stopProgress(0,1));}
  sim.cars=sim.cars.filter(c=>c.id!==2);run(sim,10);expect(head.leg).toBe(1);
 });
 it('honors a speed event and never moves backwards',()=>{
  const sim=isolated();sim.signals[1].axis=0;sim.cars=[car(1,[0,1],entryProgress(0,1),6)];
  sim.addEvent({key:'0-1',type:'speed',start:0,duration:10,speed:9});
  for(let i=0;i<30;i++){const c=sim.cars[0],p=c.p;sim.step(.1);expect(c.p).toBeGreaterThanOrEqual(p);expect(c.speed).toBeLessThanOrEqual(2.5+1e-8);}
 });
 for(const model of ['baseline','idm','idm-plus'] as const)it(`preserves gaps, junction compatibility and demand under peak events (${model})`,()=>{
  const sim=new Simulation('peak');sim.followingModel=model;
  sim.addEvent({key:'12-13',type:'closure',start:10,duration:15,speed:12});
  sim.addEvent({key:'7-12',type:'speed',start:5,duration:30,speed:9});
  for(let i=0;i<900;i++){
   sim.step(.1);const m=sim.metrics();expect(m.generated).toBe(m.completed+m.count+m.pending);
   for(const c of sim.cars){expect(Number.isFinite(c.speed)).toBe(true);expect(c.speed).toBeGreaterThanOrEqual(0);}
   const lanes=new Map<string,Car[]>();for(const c of sim.cars)if(!c.crossing){const key=sim.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
   for(const e of edges){const lane=lanes.get(e.key);if(!lane)continue;lane.sort((a,b)=>a.p-b.p);for(let j=1;j<lane.length;j++)expect((lane[j].p-lane[j-1].p)*e.length).toBeGreaterThanOrEqual(5-1e-6);}
   const crossing=sim.cars.filter(c=>c.crossing);for(let a=0;a<crossing.length;a++)for(let b=a+1;b<crossing.length;b++)if(crossing[a].crossing!.node===crossing[b].crossing!.node)expect(compatible(crossing[a],crossing[b])).toBe(true);
  }
  expect(sim.completed).toBeGreaterThan(0);
 },20000);
 it('generates identical demand in both models',()=>{
  const a=new Simulation('peak'),b=new Simulation('peak');b.followingModel='baseline';run(a,30);run(b,30);expect(a.demands).toEqual(b.demands);
 });
});

describe('IDM junction preview',()=>{
 it('anticipates the crossing speed with a comfortable braking horizon',()=>{
  expect(approachSpeed(10,30,4)).toBe(10);
  expect(approachSpeed(10,5,4)).toBe(6);
  expect(approachSpeed(10,0,4)).toBe(4);
  expect(approachSpeed(1.8,20,4)).toBe(1.8);
 });
 it('slows earlier on a green approach than the original IDM and still clears it',()=>{
  const base=isolated(),preview=isolated();preview.followingModel='idm-plus';
  for(const sim of [base,preview]){sim.signals[1].axis=0;sim.cars=[car(1,[0,1],stopProgress(0,1)-8/road(0,1).length,6)];}
  run(base,.5);run(preview,.5);expect(preview.cars[0].speed).toBeLessThan(base.cars[0].speed);
  run(preview,15);expect(preview.completed).toBe(1);
 });
 it('keeps sensing the same-lane leader after it enters the junction',()=>{
  const base=isolated(),preview=isolated();preview.followingModel='idm-plus';
  for(const sim of [base,preview]){
   sim.signals[1].axis=0;const leader=car(1,[0,1,2],stopProgress(0,1));leader.crossing=makeCrossing(leader);leader.crossing.distance=1;
   sim.cars=[leader,car(2,[0,1,2],stopProgress(0,1)-5/road(0,1).length,3)];sim.step(.1);
  }
  expect(preview.cars[1].speed).toBeLessThan(base.cars[1].speed);
  const leader=preview.cars[0],follower=preview.cars[1];expect((stopProgress(0,1)-follower.p)*road(0,1).length+leader.crossing!.distance).toBeGreaterThanOrEqual(5);
 });
 it('preserves upgraded model provenance and deterministic experiments',()=>{
  const cfg:ExperimentConfig={scenario:'normal',seeds:[7],demandSeconds:15,drainSeconds:10,followingModel:'idm-plus'};
  const row=runCase(cfg,7,'fixed','distance');expect(row).toEqual(runCase(cfg,7,'fixed','distance'));
  expect(experimentCsv({config:cfg,rows:[row]})).toContain(',idm-plus,');
  expect(()=>validateScene({version:1,scenario:'normal',mode:'fixed',routing:'distance',junctionMode:'parallel',seed:7,followingModel:'idm-plus',events:[]})).not.toThrow();
 });
});

describe('model provenance in reproducible configurations',()=>{
 const config:ExperimentConfig={scenario:'normal',seeds:[7],demandSeconds:20,drainSeconds:10};
 it('keeps old experiment configurations on the original model',()=>{
  expect(runCase(config,7,'adaptive','distance')).toEqual(runCase({...config,followingModel:'baseline'},7,'adaptive','distance'));
 });
 it('runs IDM deterministically and records its model in CSV',()=>{
  const cfg={...config,followingModel:'idm' as const},row=runCase(cfg,7,'adaptive','distance');
  expect(row).toEqual(runCase(cfg,7,'adaptive','distance'));
  expect(experimentCsv({config:cfg,rows:[row]})).toContain('0.11,idm,');
  expect(experimentCsv({config:cfg,rows:[row]})).toContain('following_model');
 });
 it('rejects unknown model names in scenes and experiments',()=>{
  const scene:EventConfig={version:1,scenario:'normal',mode:'adaptive',routing:'dynamic',junctionMode:'parallel',seed:7,followingModel:'idm',events:[]};
  expect(()=>validateScene(scene)).not.toThrow();
  expect(()=>validateScene({...scene,followingModel:'other'} as unknown as EventConfig)).toThrow();
  expect(()=>validateExperiment({...config,followingModel:'other'} as unknown as ExperimentConfig)).toThrow();
 });
});
