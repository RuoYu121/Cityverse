import {describe,it,expect} from 'vitest';
import {astar,Simulation,compare,edges} from './simulation';
describe('A* routes',()=>{
 it('finds the Manhattan shortest path',()=>{expect(astar(0,24)).toHaveLength(9);expect(astar(12,12)).toEqual([12]);});
 it('avoids a congested direct road and disconnected destinations',()=>{expect(astar(12,13,{'12-13':20})).toHaveLength(4);expect(astar(0,24,Object.fromEntries(edges.map(e=>[e.key,Infinity])))).toEqual([]);});
});
describe('traffic simulation',()=>{
 it('stops at red, then resumes on green',()=>{const s=new Simulation();s.nextSpawn=999;s.cars=[{id:1,path:[0,1],leg:0,p:.86,speed:10,wait:0,born:0}];s.signals[1]={axis:1,elapsed:0,clearance:0};for(let i=0;i<10;i++)s.step(.1);expect(s.cars[0].p).toBeCloseTo(.87);expect(s.cars[0].wait).toBeGreaterThan(0);s.signals[1].axis=0;s.step(.1);expect(s.cars[0].p).toBeGreaterThan(.87);});
 it('maintains following distance',()=>{const s=new Simulation();s.nextSpawn=999;s.signals[1].axis=1;s.cars=[{id:1,path:[0,1],leg:0,p:.87,speed:0,wait:0,born:0},{id:2,path:[0,1],leg:0,p:.7,speed:10,wait:0,born:0}];for(let i=0;i<10;i++)s.step(.1);expect(s.cars[0].p-s.cars[1].p).toBeGreaterThanOrEqual(.1249);});
 it('switches an overlong adaptive phase through clearance',()=>{const s=new Simulation();s.nextSpawn=999;s.signals[0]={axis:0,elapsed:30,clearance:0};s.step(.1);expect(s.signals[0].clearance).toBe(2);for(let i=0;i<21;i++)s.step(.1);expect(s.signals[0].axis).toBe(1);});
 it('reproduces experiments and conserves accepted arrivals',()=>{expect(compare('normal',20)).toEqual(compare('normal',20));const s=new Simulation('peak');for(let i=0;i<600;i++)s.step(.1);expect(s.completed+s.cars.length).toBe(s.serial);expect(s.completed).toBeGreaterThan(0);expect(s.cars.every(c=>c.p>=0&&c.p<=1)).toBe(true);});
});
