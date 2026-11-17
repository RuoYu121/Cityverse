import {describe,it,expect} from 'vitest';
import {astar,Simulation,compare,edges,ENTRY,STOP,GAP,carPose,makeCrossing,type Car} from './simulation';
const car=(id:number,path:number[],p=STOP):Car=>({id,path,leg:0,p,speed:0,wait:0,born:0,entryWait:0});
function isolated(){const s=new Simulation();s.nextSpawn=9999;return s;}
function run(s:Simulation,seconds:number){for(let i=0;i<Math.round(seconds*10);i++)s.step(.1);}
describe('A* routes',()=>{
 it('finds shortest paths and the zero-length route',()=>{expect(astar(0,24)).toHaveLength(9);expect(astar(12,12)).toEqual([12]);});
 it('avoids congestion and returns no path for disconnected roads',()=>{expect(astar(12,13,{'12-13':20})).toHaveLength(4);expect(astar(0,24,Object.fromEntries(edges.map(e=>[e.key,Infinity])))).toEqual([]);});
});
describe('junction safety and continuous motion',()=>{
 it('stops before red and proceeds only after green',()=>{const s=isolated();s.cars=[car(1,[0,1],.7)];s.cars[0].speed=5;s.signals[1].axis=1;run(s,4);expect(s.cars[0].p).toBeLessThanOrEqual(STOP);expect(s.cars[0].speed).toBeLessThan(.1);expect(s.cars[0].crossing).toBeUndefined();s.signals[1].axis=0;run(s,1);expect(s.cars[0].crossing).toBeDefined();});
 it('preserves following gap during queue formation',()=>{const s=isolated();s.signals[1].axis=1;s.cars=[car(1,[0,1]),car(2,[0,1],.65)];s.cars[1].speed=6;for(let i=0;i<40;i++){s.step(.1);expect(s.cars[0].p-s.cars[1].p).toBeGreaterThanOrEqual(GAP-1e-8);}});
 it('accelerates gradually from rest',()=>{const s=isolated();s.cars=[car(1,[0,1],ENTRY)];s.step(.1);expect(s.cars[0].speed).toBeGreaterThan(0);expect(s.cars[0].speed).toBeLessThanOrEqual(.251);});
 it('grants only one crossing even to two opposing green movements',()=>{const s=isolated();s.signals[1].axis=0;s.cars=[car(1,[0,1,6]),car(2,[2,1,0])];s.step(.1);expect(s.cars.filter(c=>c.crossing?.node===1)).toHaveLength(1);expect(s.cars.find(c=>!c.crossing)!.p).toBe(STOP);});
 it('holds at the stop line if the outgoing road is blocked',()=>{const s=isolated();s.signals[1].axis=0;s.cars=[car(1,[0,1,2]),car(2,[1,2],ENTRY)];s.step(.1);expect(s.cars[0].crossing).toBeUndefined();expect(s.cars[0].p).toBe(STOP);});
 it('reserves the downstream entrance throughout a crossing',()=>{const s=isolated();const c=car(1,[0,1,2]);c.crossing=makeCrossing(c);s.cars=[c];expect(s.entryFree('1-2')).toBe(false);expect(s.entryFree('2-1')).toBe(true);});
 it('has continuous positions and tangent headings at both ends of a turn',()=>{const c=car(1,[0,1,6]);const start=carPose(c);c.crossing=makeCrossing(c);const a=carPose(c);expect(a.x).toBeCloseTo(start.x);expect(a.z).toBeCloseTo(start.z);expect(a.angle).toBeCloseTo(start.angle);c.crossing.distance=c.crossing.length;const b=carPose(c);c.crossing=undefined;c.leg=1;c.p=ENTRY;const end=carPose(c);expect(b.x).toBeCloseTo(end.x);expect(b.z).toBeCloseTo(end.z);expect(b.angle).toBeCloseTo(end.angle);});
 it('uses yellow then all-red and waits for the junction to clear',()=>{const s=isolated();s.signals[1]={axis:0,elapsed:30,yellow:0,clearance:0,reason:''};s.step(.1);expect(s.signals[1].yellow).toBe(2);run(s,2);expect(s.signals[1].clearance).toBe(2);expect(s.signals[1].axis).toBe(0);const c=car(1,[0,1,2]);c.crossing=makeCrossing(c);s.cars=[c];run(s,2);expect(s.signals[1].axis).toBe(0);s.cars=[];run(s,.2);expect(s.signals[1].axis).toBe(1);});
});
describe('demand and accounting',()=>{
 it('retains blocked demand, then admits it with entry waiting recorded',()=>{const s=isolated();s.pending=[{id:20,at:0,start:0,end:1,path:[0,1]}];const c=car(1,[5,0,1]);c.crossing=makeCrossing(c);s.cars=[c];s.step(.1);expect(s.pending).toHaveLength(1);s.cars=[];s.step(.1);expect(s.pending).toHaveLength(0);expect(s.cars[0].entryWait).toBeCloseTo(.2);expect(s.metrics().totalWait).toBeCloseTo(.2);});
 it('counts total waiting of pending, active, and completed vehicles',()=>{const s=isolated();s.time=10;s.pending=[{id:2,at:4,start:0,end:1,path:[0,1]}];s.cars=[{...car(1,[0,1]),entryWait:2,wait:3}];s.completedWait=7;expect(s.metrics().totalWait).toBe(18);});
 it('maintains demand conservation, lane gaps, and exclusive junction occupancy under load',()=>{const s=new Simulation('peak');for(let i=0;i<900;i++){s.step(.1);const m=s.metrics();expect(m.generated).toBe(m.completed+m.count+m.pending);expect(s.serial).toBe(m.completed+m.count);const occupied=s.cars.filter(c=>c.crossing).map(c=>c.crossing!.node);expect(new Set(occupied).size).toBe(occupied.length);for(const e of edges){const lane=s.cars.filter(c=>!c.crossing&&s.key(c)===e.key).sort((a,b)=>a.p-b.p);for(let j=1;j<lane.length;j++)expect(lane[j].p-lane[j-1].p).toBeGreaterThanOrEqual(GAP-1e-8);}}expect(s.completed).toBeGreaterThan(0);expect(s.pending.length).toBeGreaterThan(0);});
 it('generates identical demand across strategies and reproduces experiments',()=>{const a=new Simulation('peak','fixed',7),b=new Simulation('peak','adaptive',7);run(a,30);run(b,30);expect(a.demands).toEqual(b.demands);expect(compare('normal',20)).toEqual(compare('normal',20));});
 it('rejects non-finite or excessive simulation steps',()=>{const s=isolated();for(const dt of [NaN,Infinity,0,-1,.2])expect(()=>s.step(dt)).toThrow();});
});
