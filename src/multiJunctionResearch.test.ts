import {describe,it,expect} from 'vitest';
import {multiDemand,multiScenarios,multiSettings,setupMultiJunction,boundaryHold,runMultiCase} from './multiJunctionResearch';
import {road,stopProgress,entryProgress} from './network';
import {Simulation,makeCrossing,type Car} from './simulation';
import {junctionDiagnostics} from './junctionDiagnostics';

describe('adjacent junction inputs and paired experiments',()=>{
 it('reuses the same seeded route choices at the higher demand level',()=>{
  const base=multiDemand('spillback',2032),high=multiDemand('spillback',2032,1);
  expect(high).toHaveLength(90);
  expect(high.map(d=>d.at)).toEqual(Array.from({length:90},(_,i)=>i));
  expect(high.slice(0,base.length).map(d=>d.path)).toEqual(base.map(d=>d.path));
  expect(high).toEqual(multiDemand('outlet',2032,1));
  expect(()=>multiDemand('turns',2032,0)).toThrow();
 });
 it('uses actual roads through the four core junctions and reproducible departures',()=>{
  for(const cfg of multiScenarios){const a=multiDemand(cfg.id,2026);expect(a).toHaveLength(60);expect(a).toEqual(multiDemand(cfg.id,2026));expect(a).not.toEqual(multiDemand(cfg.id,2027));
   for(const d of a){expect(d.path.slice(1,-1).every(n=>multiSettings.core.some(id=>id===n))).toBe(true);expect(d.path.slice(1,-1).length).toBeGreaterThanOrEqual(2);for(let i=1;i<d.path.length;i++)expect(road(d.path[i-1],d.path[i]).length).toBeGreaterThan(0);}
  }
  expect(multiDemand('outlet',2026)).toEqual(multiDemand('spillback',2026));expect(()=>multiDemand('corridor',-1)).toThrow();
 });
 it('keeps paired rule/controller inputs identical and freezes only the boundary signals',()=>{
  const a=setupMultiJunction('turns',2026,'original','fixed'),b=setupMultiJunction('turns',2026,'combined','adaptive');
  expect(a.demands).toEqual(b.demands);expect(a.sim.junctionFollowing).toBe(false);expect(b.sim.junctionFollowing).toBe(true);
  expect(a.sim.signals[12].elapsed).toBe(0);expect(a.sim.signals[13].elapsed).toBeLessThan(-1000);
 });
 it('holds the downstream outlet for exactly the specified window and then restores it',()=>{
  const {sim}=setupMultiJunction('spillback',2026,'combined','fixed');
  sim.time=29.9;expect(boundaryHold(sim,'spillback')).toBe(false);sim.time=30;expect(boundaryHold(sim,'spillback')).toBe(true);expect(sim.signals[13].axis).toBe(1);
  sim.time=149.9;expect(boundaryHold(sim,'spillback')).toBe(true);sim.time=150;expect(boundaryHold(sim,'spillback')).toBe(false);expect(sim.signals[13].axis).toBe(0);
 });
 for(const scenario of ['corridor','turns','outlet','spillback'] as const)it(`checks conservation, conflict exclusion and clearance through ${scenario}`,()=>{
  const row=runMultiCase(scenario,2026,'combined','adaptive');expect(row.generated).toBe(60);expect(row.completed+row.unfinished).toBe(60);
  expect(row.gapViolationFrames).toBe(0);expect(row.conflictFrames).toBe(0);expect(row.conservationErrors).toBe(0);expect(row.clearanceErrors).toBe(0);expect(row.firstViolation).toBe(null);
  expect(row.enteredTurningMovements).toBeGreaterThan(0);if(scenario==='spillback'){expect(row.holdSeconds).toBeCloseTo(120,8);expect(row.boundaryQueuePeak).toBeGreaterThan(0);expect(row.completedAfterRelease).toBeGreaterThan(0);expect(row.spillbackToCoreSeconds).toBeGreaterThan(0);}
 },20000);
 it('reproduces a full multi-junction run exactly',()=>{expect(runMultiCase('corridor',2027,'combined','fixed')).toEqual(runMultiCase('corridor',2027,'combined','fixed'));},20000);
});
describe('live spillback diagnostics',()=>{
 it('reports blocked queues, near-stopped crossings and clearance without mutating simulation',()=>{
  const sim=new Simulation();const a:Car={id:1,path:[11,12,13],leg:0,p:stopProgress(11,12),speed:0,wait:0,born:0,entryWait:0};
  sim.cars=[a,{...a,id:2,path:[12,13],p:entryProgress(12,13)}];
  expect(junctionDiagnostics(sim,12).blockedA).toBe(1);
  const c={...a,id:3};c.crossing=makeCrossing(c);sim.cars.push(c);sim.signals[12].clearance=.1;sim.signals[12].reason='等待路口内车辆驶离';
  const before=JSON.stringify(sim),status=junctionDiagnostics(sim,12);expect(status.inside).toBe(1);expect(status.nearStopped).toBe(1);expect(status.reservations).toBe(1);expect(status.waitingForClearance).toBe(true);expect(JSON.stringify(sim)).toBe(before);
  expect(()=>junctionDiagnostics(sim,-1)).toThrow();
 });
});
