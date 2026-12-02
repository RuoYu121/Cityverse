import {describe,expect,it} from 'vitest';
import {Simulation} from './simulation';
import {describeTraffic,NARRATOR_INTERVAL} from './roadNarrator';
import {applySimScene,DEMO_SCENES,openLabSection} from './demoScenePresets';
import {useCity} from './store';

const run=(seconds:number)=>{const sim=new Simulation('normal','adaptive',2026);for(let t=0;t<seconds*10;t++)sim.step(.1);return sim;};

describe('CV-27 traffic narration',()=>{
  it('produces template lines from live metrics without touching the kernel',()=>{
    const sim=run(120);
    const lines=describeTraffic(sim);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toContain('城市时间');
    expect(lines[0]).toContain('在途');
  });
  it('keeps the interval constant and the output deterministic for a frozen state',()=>{
    const sim=run(150);
    expect(NARRATOR_INTERVAL).toBe(30);
    expect(describeTraffic(sim)).toEqual(describeTraffic(sim));
  });
  it('reports backpressure once it engages',()=>{
    const sim=run(3600);
    expect(sim.backpressureHolds).toBeGreaterThan(0);
    expect(describeTraffic(sim).some(line=>line.includes('背压'))).toBe(true);
  },120000);
});

describe('CV-28 demo scenes',()=>{
  it('lists three simulation scenes and two lab shortcuts',()=>{
    expect(DEMO_SCENES.filter(s=>s.kind==='sim').length).toBe(4);
    expect(DEMO_SCENES.filter(s=>s.kind==='lab').map(s=>s.target)).toEqual(['details#corridor-pilot','details#corridor-forecast']);
  });
  it('daily scene resets to adaptive + tidal demand and keeps running',()=>{
    const note=applySimScene('daily');
    const {sim,running,rate}=useCity.getState();
    expect(note).toContain('日常运行');
    expect(sim.scenario).toBe('normal');
    expect(sim.mode).toBe('adaptive');
    expect(sim.tidalDemand).toBe(true);
    expect(running).toBe(true);
    expect(rate).toBe(1);
  });
  it('peak scene switches scenario to peak',()=>{
    applySimScene('peak');
    expect(useCity.getState().sim.scenario).toBe('peak');
    expect(useCity.getState().sim.tidalDemand).toBe(false);
  });
  it('closure scene injects a 4-minute closure on 12-13',()=>{
    applySimScene('closure');
    const sim=useCity.getState().sim;
    expect(sim.events.some(e=>e.key==='12-13'&&e.type==='closure'&&e.duration===240)).toBe(true);
  });
  it('incident scene enables the override',()=>{
    applySimScene('incident');
    expect(useCity.getState().sim.incidentOverride).toBe(true);
  });
  it('openLabSection only flips the store flag outside a browser',()=>{
    openLabSection('details#corridor-pilot');
    expect(useCity.getState().labOpen).toBe(true);
  });
});
