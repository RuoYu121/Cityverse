import {describe,it,expect} from 'vitest';
import {Simulation,STOP,makeCrossing,carPose,type Car} from './simulation';
import {runCase,validateConfig,stats,summaries,experimentCsv,groups} from './experiments';
const fixture=():Car=>({id:1,path:[11,12,13,14],leg:0,p:STOP,speed:0,wait:0,born:0,entryWait:0});
describe('dynamic rerouting',()=>{
 it('reroutes around a penalized road while preserving position and destination',()=>{const s=new Simulation('incident'),c=fixture(),pose=carPose(c);expect(s.replanCar(c,s.weights())).toBe(true);expect(c.path.slice(0,2)).toEqual([11,12]);expect(c.path[2]).not.toBe(13);expect(c.path.at(-1)).toBe(14);expect(new Set(c.path).size).toBe(c.path.length);expect(carPose(c)).toEqual(pose);expect(s.reroutes).toBe(1);});
 it('respects successful-reroute cooldown and improvement threshold',()=>{const s=new Simulation('incident'),c=fixture();s.replanCar(c,s.weights());const penalty=Object.fromEntries(c.path.slice(2).map((id,i)=>[`${c.path[i+1]}-${id}`,50]));s.time=5;expect(s.replanCar(c,penalty)).toBe(false);s.time=13;expect(s.replanCar(c,penalty)).toBe(true);const another=fixture();expect(s.replanCar(another,{})).toBe(false);});
 it('never changes an in-flight crossing reservation or distance-priority car',()=>{const s=new Simulation('incident'),c=fixture();c.crossing=makeCrossing(c);const before=JSON.stringify(c);expect(s.replanCar(c,s.weights())).toBe(false);expect(JSON.stringify(c)).toBe(before);c.crossing=undefined;s.routing='distance';expect(s.replanCar(c,s.weights())).toBe(false);});
 it('supports injecting and clearing the same incident',()=>{const s=new Simulation();expect(s.incident('12-13')).toBe(false);s.incidentOverride=true;expect(s.incident('13-12')).toBe(true);s.incidentOverride=false;expect(s.incident('12-13')).toBe(false);});
});
describe('reproducible experiment statistics',()=>{
 const config={scenario:'normal' as const,seeds:[7,8],demandSeconds:10,drainSeconds:5};
 it('validates bounded settings and distinct seeds',()=>{expect(()=>validateConfig(config)).not.toThrow();expect(()=>validateConfig({...config,seeds:[7,7]})).toThrow();expect(()=>validateConfig({...config,demandSeconds:Infinity})).toThrow();});
 it('computes sample standard deviation and paired differences',()=>{expect(stats([1,3])).toEqual({mean:2,sd:Math.sqrt(2)});expect(stats([5]).sd).toBe(0);});
 it('conserves equal demand in all four groups, stops arrivals and repeats exactly',()=>{const rows=config.seeds.flatMap(seed=>groups.map(g=>runCase(config,seed,g.mode,g.routing)));expect(new Set(rows.map(r=>r.generated)).size).toBe(1);expect(rows[0].generated).toBe(14);for(const r of rows){expect(r.generated).toBe(r.completed+r.count+r.pending);expect(r.time).toBeCloseTo(15);if(r.routing==='distance')expect(r.reroutes).toBe(0);}expect(rows[0]).toEqual(runCase(config,7,'fixed','distance'));const sum=summaries(rows);expect(sum.every(s=>s.n===2)).toBe(true);expect(sum[0].pairedDelta.mean).toBe(0);const csv=experimentCsv({config,rows});expect(csv.split('\n')).toHaveLength(9);expect(csv).toContain('total_wait_vehicle_s');});
});
