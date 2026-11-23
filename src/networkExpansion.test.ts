import {describe,it,expect} from 'vitest';
import {nodes,edges,names,astar,NETWORK_VERSION,road,routeCost,routeDistance,entryProgress,stopProgress,junctionRadii} from './network';
import {Simulation,type Car} from './simulation';
import {parcels,terrainOutline} from './cityLayout';
import {buildingFootprints} from './cityModels';
import {polygonArea,pointInPolygon,segmentsCross,segmentDistance} from './geometry';
import {validateConfig as validateScene,type EventConfig} from './trafficEvents';
import {validateConfig as validateExperiment,runCase,experimentCsv,type ExperimentConfig} from './experiments';

describe('asymmetric city network',()=>{
 it('keeps 49 named nodes inside an asymmetric terrain outline',()=>{
  expect(nodes).toHaveLength(49);expect(new Set(names).size).toBe(49);
  for(const n of nodes)expect(pointInPolygon(n,terrainOutline)).toBe(true);
  expect(polygonArea(terrainOutline)).toBeGreaterThan(70000);
  expect(nodes.some(n=>!nodes.some(m=>m.x===-n.x&&m.z===n.z))).toBe(true);
 });
 it('connects the city with variable-length roads, a diagonal avenue and T-junctions',()=>{
  expect(edges).toHaveLength(162);expect(new Set(edges.map(e=>e.key)).size).toBe(edges.length);
  expect(new Set(edges.map(e=>Math.round(e.length))).size).toBeGreaterThan(10);
  expect(edges.some(e=>e.key==='7-13')).toBe(true);
  expect(nodes.some(n=>edges.filter(e=>e.from===n.id).length===3)).toBe(true);
  for(const e of edges){expect(edges.some(r=>r.from===e.to&&r.to===e.from)).toBe(true);expect(e.length-junctionRadii[e.from]-junctionRadii[e.to]).toBeGreaterThan(5);}
  for(const n of nodes)expect(astar(12,n.id).at(-1)).toBe(n.id);
 });
 it('has no roads crossing without an intersection node',()=>{
  const links=edges.filter(e=>e.from<e.to);
  for(let i=0;i<links.length;i++)for(let j=i+1;j<links.length;j++){const a=links[i],b=links[j];if([a.from,a.to].some(n=>n===b.from||n===b.to))continue;expect(segmentsCross(nodes[a.from],nodes[a.to],nodes[b.from],nodes[b.to])).toBe(false);}
 });
 it('builds varied polygon parcels and keeps fitted building sites clear of roads',()=>{
  expect(parcels).toHaveLength(33);expect(parcels.some(p=>p.points.length===3)).toBe(true);expect(parcels.some(p=>p.points.length>4)).toBe(true);
  expect(Math.max(...parcels.map(p=>p.area))/Math.min(...parcels.map(p=>p.area))).toBeGreaterThan(4);
  for(const p of parcels)if(p.site)for(let i=0;i<4;i++)for(const e of edges)expect(segmentDistance(p.site.corners[i],p.site.corners[(i+1)%4],nodes[e.from],nodes[e.to])).toBeGreaterThan(7.8);
  expect(buildingFootprints.length).toBeGreaterThan(20);for(const f of buildingFootprints)for(let i=0;i<4;i++)for(const e of edges)expect(segmentDistance(f.points[i],f.points[(i+1)%4],nodes[e.from],nodes[e.to])).toBeGreaterThan(7.8);
 });
 it('finds the same weighted shortest costs as an independent relaxation reference',()=>{
  const weights=Object.fromEntries(edges.map((e,i)=>[e.key,i%13===0?Infinity:1+(i%5)])),start=25,dist=nodes.map(()=>Infinity);dist[start]=0;
  for(let pass=0;pass<nodes.length-1;pass++)for(const e of edges){const w=weights[e.key];if(Number.isFinite(w))dist[e.to]=Math.min(dist[e.to],dist[e.from]+e.length/40*w);}
  for(const goal of [0,7,12,19,24,37,48]){const path=astar(start,goal,weights);expect(path.at(-1)).toBe(goal);expect(routeCost(path,weights)).toBeCloseTo(dist[goal],8);}
  expect(routeDistance([7,13])).toBeCloseTo(Math.hypot(40,40));
  const path=astar(25,48),closed=path[0]+'-'+path[1],rerouted=astar(25,48,{[closed]:Infinity});expect(rerouted.at(-1)).toBe(48);expect(rerouted[0]+'-'+rerouted[1]).not.toBe(closed);
 });
 it('updates every signal and conserves demand over the irregular city',()=>{
  const sim=new Simulation('normal','fixed');sim.nextSpawn=Infinity;for(const s of sim.signals)s.elapsed=17.9;sim.step(.1);expect(sim.signals.every(s=>s.yellow===2)).toBe(true);
  const live=new Simulation();for(let i=0;i<300;i++)live.step(.1);expect(live.demands.some(d=>d.start>=25)).toBe(true);expect(live.demands.some(d=>d.end>=25)).toBe(true);const m=live.metrics();expect(m.generated).toBe(m.completed+m.count+m.pending);
 });
 it('uses metre-based entry, stopping and travel on a diagonal link',()=>{
  const e=road(7,13),sim=new Simulation('normal','fixed');sim.nextSpawn=Infinity;for(const s of sim.signals)s.elapsed=-100;sim.signals[13].axis=1;
  const car:Car={id:0,path:[7,13],leg:0,p:entryProgress(7,13),speed:0,wait:0,born:0,entryWait:0};sim.cars=[car];
  for(let i=0;i<150;i++)sim.step(.1);expect(car.p).toBeLessThanOrEqual(stopProgress(7,13));expect(car.speed).toBeLessThan(.1);expect(car.crossing).toBeUndefined();
  sim.signals[13].axis=0;for(let i=0;i<150;i++)sim.step(.1);expect(sim.completed).toBe(1);expect(e.length).toBeGreaterThan(40);
 });
 it('records network provenance and accepts compatible grid configuration migration',()=>{
  const scene:EventConfig={version:1,networkVersion:NETWORK_VERSION,scenario:'normal',mode:'fixed',routing:'distance',junctionMode:'parallel',seed:7,events:[]};
  expect(()=>validateScene(scene)).not.toThrow();expect(()=>validateScene({...scene,networkVersion:'grid7-v1'})).not.toThrow();expect(()=>validateScene({...scene,networkVersion:'other' as never})).toThrow();
  expect(()=>validateScene({...scene,networkVersion:'grid7-v1',events:[{key:'4-9',type:'closure',start:0,duration:10,speed:12}]})).toThrow();
  const config:ExperimentConfig={networkVersion:NETWORK_VERSION,scenario:'normal',seeds:[7],demandSeconds:10,drainSeconds:5},row=runCase(config,7,'fixed','distance'),csv=experimentCsv({config,rows:[row]});expect(csv).toContain(',organic-v1,');expect(csv).toContain('0.12,');
  expect(()=>validateExperiment({...config,networkVersion:'other' as never})).toThrow();
 });
 it('reroutes at a short approach whose stop line is before the old 0.65 threshold',()=>{
  const sim=new Simulation('normal','fixed',7,'distance'),p=stopProgress(8,13),car:Car={id:0,path:[8,13,14],leg:0,p,speed:0,wait:0,born:0,entryWait:0};
  expect(p).toBeLessThan(.65);sim.addEvent({key:'13-14',type:'closure',start:0,duration:60,speed:12});
  expect(sim.replanCar(car,sim.planningWeights())).toBe(true);expect(car.path.slice(0,2)).toEqual([8,13]);expect(car.path[2]).not.toBe(14);expect(car.path.at(-1)).toBe(14);expect(car.p).toBe(p);
 });
});
