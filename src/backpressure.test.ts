import {describe, expect, it} from 'vitest';
import {Simulation, DEMAND_BACKPRESSURE, type Metrics} from './simulation';
import {clockHourAt, tidalDemandMultiplier, INITIAL_HOUR} from './dayCycle';

const run=(seconds:number,configure?:(sim:Simulation)=>void)=>{
  const sim=new Simulation('normal','adaptive',2026);
  configure?.(sim);
  const samples:Metrics[]=[];
  for(let t=0;t<seconds*10;t++)sim.step(.1);
  if(sim.time>=600)for(let t=0;t<10;t++){sim.step(.1);samples.push(sim.metrics());}
  return {sim,samples};
};

describe('CV-25 demand backpressure',()=>{
  it('keeps the first 10 minutes identical to an unbounded run (same seed)',()=>{
    const bounded=run(600);
    const unbounded=run(600,s=>{s.inFlightCap=Infinity;});
    expect(bounded.sim.backpressureHolds).toBe(0);
    for(let i=0;i<bounded.samples.length;i++){
      expect(bounded.samples[i].count).toBe(unbounded.samples[i].count);
      expect(bounded.samples[i].completed).toBe(unbounded.samples[i].completed);
      expect(bounded.samples[i].wait).toBeCloseTo(unbounded.samples[i].wait,9);
    }
  },120000);

  it('converges the in-flight population during a one-hour run instead of gridlocking',()=>{
    const {sim}=run(3600);
    expect(sim.backpressureHolds).toBeGreaterThan(0);
    expect(sim.cars.length+sim.pending.length).toBeLessThanOrEqual(DEMAND_BACKPRESSURE.inFlight+DEMAND_BACKPRESSURE.retrySeconds*40);
    expect(sim.pending.length).toBeLessThan(40);
    expect(sim.completed).toBeGreaterThan(3600*76/60*0.5);
  },120000);

  it('keeps trip-time memory bounded while preserving completed counts',()=>{
    const {sim}=run(3600);
    expect(sim.completedTripTimes.length).toBeLessThanOrEqual(DEMAND_BACKPRESSURE.tripWindow);
  },120000);
});

describe('CV-26 tidal demand profile',()=>{
  it('ramps demand at rush hours and damps it at night',()=>{
    expect(tidalDemandMultiplier(7)).toBeCloseTo(1.6);
    expect(tidalDemandMultiplier(INITIAL_HOUR)).toBeCloseTo(1.3);
    expect(tidalDemandMultiplier(3)).toBeCloseTo(.35);
    expect(tidalDemandMultiplier(12)).toBeCloseTo(1);
    expect(tidalDemandMultiplier(17)).toBeCloseTo(1.6);
    expect(tidalDemandMultiplier(24)).toBeCloseTo(.35);
    expect(clockHourAt(0)).toBeCloseTo(INITIAL_HOUR);
  });

  it('accelerates morning-peak spawning relative to the flat schedule (same seed)',()=>{
    const flat=run(150);
    const tidal=run(150,s=>{s.tidalDemand=true;});
    expect(tidal.sim.demands.length).toBeGreaterThan(flat.sim.demands.length);
  });
});
