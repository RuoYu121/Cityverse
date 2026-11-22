import {describe,it,expect} from 'vitest';
import {nodes,edges,names,astar,NETWORK_VERSION,CITY_HALF_EXTENT} from './network';
import {Simulation,ENTRY} from './simulation';
import {validateConfig as validateScene,type EventConfig} from './trafficEvents';
import {validateConfig as validateExperiment,runCase,experimentCsv,type ExperimentConfig} from './experiments';

describe('expanded city network',()=>{
 it('roughly doubles the footprint while preserving every original junction and road',()=>{
  expect(nodes).toHaveLength(49);expect(names).toHaveLength(49);expect(new Set(names).size).toBe(49);
  expect((CITY_HALF_EXTENT*2/206)**2).toBeGreaterThan(1.9);expect((CITY_HALF_EXTENT*2/206)**2).toBeLessThan(2.1);
  for(let id=0;id<25;id++)expect(nodes[id]).toEqual({id,x:(id%5-2)*40,z:(Math.floor(id/5)-2)*40});
  expect(edges.filter(e=>e.from<25&&e.to<25)).toHaveLength(80);
 });
 it('connects all 49 junctions with 40 metre bidirectional links',()=>{
  expect(edges).toHaveLength(168);expect(new Set(edges.map(e=>e.key)).size).toBe(edges.length);
  for(const e of edges){expect(Math.abs(nodes[e.from].x-nodes[e.to].x)+Math.abs(nodes[e.from].z-nodes[e.to].z)).toBe(40);expect(edges.some(r=>r.from===e.to&&r.to===e.from)).toBe(true);}
  for(const node of nodes)expect(astar(12,node.id).at(-1)).toBe(node.id);
 });
 it('routes across the full perimeter and avoids new-road closures',()=>{
  const path=astar(25,48);expect(path).toHaveLength(13);
  const closed=`${path[0]}-${path[1]}`,rerouted=astar(25,48,{[closed]:Infinity});expect(rerouted.at(-1)).toBe(48);expect(`${rerouted[0]}-${rerouted[1]}`).not.toBe(closed);
 });
 it('updates signals in the added ring',()=>{
  const sim=new Simulation('normal','fixed');sim.nextSpawn=Infinity;
  for(const s of sim.signals)s.elapsed=17.9;sim.step(.1);
  expect(sim.signals).toHaveLength(49);expect(sim.signals.every(s=>s.yellow===2)).toBe(true);
 });
 it('generates trips in new districts while conserving demand',()=>{
  const sim=new Simulation();for(let i=0;i<300;i++)sim.step(.1);
  expect(sim.demands.some(d=>d.start>=25)).toBe(true);expect(sim.demands.some(d=>d.end>=25)).toBe(true);
  expect(sim.demands.every(d=>d.start!==d.end&&nodes[d.start]&&nodes[d.end])).toBe(true);
  const m=sim.metrics();expect(m.generated).toBe(m.completed+m.count+m.pending);
 });
 it('allows a vehicle to complete a trip on a new outer road',()=>{
  const sim=new Simulation('normal','fixed');sim.nextSpawn=Infinity;sim.signals[26].axis=0;sim.signals[26].elapsed=-100;
  sim.cars=[{id:0,path:[25,26],leg:0,p:ENTRY,speed:0,wait:0,born:0,entryWait:0}];
  for(let i=0;i<200;i++)sim.step(.1);expect(sim.completed).toBe(1);expect(sim.cars).toHaveLength(0);
 });
 it('records the current network and rejects unsupported explicit versions',()=>{
  const scene:EventConfig={version:1,networkVersion:NETWORK_VERSION,scenario:'normal',mode:'fixed',routing:'distance',junctionMode:'parallel',seed:7,events:[]};
  expect(()=>validateScene(scene)).not.toThrow();expect(()=>validateScene({...scene,networkVersion:undefined})).not.toThrow();expect(()=>validateScene({...scene,networkVersion:'grid5-v1' as never})).toThrow();
  const config:ExperimentConfig={networkVersion:NETWORK_VERSION,scenario:'normal',seeds:[7],demandSeconds:10,drainSeconds:5};
  const row=runCase(config,7,'fixed','distance'),csv=experimentCsv({config,rows:[row]});expect(csv).toContain('network_version');expect(csv).toContain(',grid7-v1,');
  expect(()=>validateExperiment({...config,networkVersion:'other' as never})).toThrow();expect(()=>runCase({...config,networkVersion:'other' as never},7,'fixed','distance')).toThrow();
 });
});
