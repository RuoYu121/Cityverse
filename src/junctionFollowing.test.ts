import {describe,it,expect} from 'vitest';
import {Simulation,makeCrossing,carPose,sameStraightMovement,JUNCTION_GAP,stopProgress,entryProgress,type Car} from './simulation';
import {road} from './network';
import {runCase,experimentCsv,validateConfig as validateExperiment} from './experiments';
import {validateConfig as validateScene} from './trafficEvents';
import {auditJunctionState} from './junctionCalibration';

function car(id:number,path=[11,12,13],p=stopProgress(path[0],path[1]),speed=0):Car{return {id,path,leg:0,p,speed,wait:0,born:0,entryWait:0};}
function isolated(){const s=new Simulation('normal','fixed',7,'distance');s.nextSpawn=Infinity;s.followingModel='idm-plus';s.junctionFollowing=true;s.exitReservation='shared';for(const sig of s.signals){sig.elapsed=-1000;sig.axis=0;}return s;}
function crossing(id:number,distance:number,path=[11,12,13]){const c=car(id,path);c.crossing=makeCrossing(c);c.crossing.distance=distance;c.speed=4;return c;}
function run(s:Simulation,seconds:number){for(let i=0;i<seconds*10;i++)s.step(.1);}

describe('independent junction following and exit reservations',()=>{
 it('requires both switches for the same straight movement to share a reserved exit',()=>{
  const s=isolated(),leader=crossing(1,7),follower=car(2);s.cars=[leader,follower];expect(s.canCross(follower)).toBe(true);
  s.exitReservation='exclusive';expect(s.canCross(follower)).toBe(false);
  s.exitReservation='shared';s.junctionFollowing=false;expect(s.canCross(follower)).toBe(false);
  s.junctionFollowing=true;s.junctionMode='exclusive';expect(s.canCross(follower)).toBe(false);
 });
 it('rejects short gaps, turning conflicts, yellow and all-red',()=>{
  const s=isolated(),follower=car(2);s.cars=[crossing(1,3),follower];expect(s.canCross(follower)).toBe(false);
  s.cars=[crossing(1,7,[11,12,7]),follower];expect(s.canCross(follower)).toBe(false);
  s.cars=[crossing(1,7),follower];s.signals[12].yellow=1;expect(s.canCross(follower)).toBe(false);
  s.signals[12].yellow=0;s.signals[12].clearance=1;expect(s.canCross(follower)).toBe(false);
 });
 it('counts reservations against downstream storage and keeps new spawning out of them',()=>{
  const s=isolated(),leader=crossing(1,7),follower=car(2);s.cars=[leader,follower];expect(s.exitAvailable(follower)).toBe(true);expect(s.entryFree('12-13')).toBe(false);
  s.cars.push(car(3,[12,13],entryProgress(12,13)));expect(s.exitAvailable(follower)).toBe(false);
  s.cars=s.cars.filter(c=>c.id!==3);s.addEvent({key:'12-13',type:'closure',start:0,duration:10,speed:12});expect(s.exitAvailable(follower)).toBe(false);
 });
 it('refuses a new reservation when moving vehicles and existing reservations fill storage',()=>{
  const s=isolated(),follower=car(2);s.cars=[crossing(1,7),follower];
  const e=road(12,13),entry=entryProgress(12,13),gap=5/e.length,capacity=Math.floor((stopProgress(12,13)-entry)/gap)+1;
  for(let i=1;i<capacity;i++)s.cars.push(car(i+2,[12,13],entry+i*gap,2));
  expect(s.exitAvailable(follower)).toBe(false);
 });
 it('keeps approaching, crossing and downstream vehicles separated after sudden blocking',()=>{
  const s=isolated(),a=crossing(1,6),b=crossing(2,.8),follower=car(3,[11,12,13],stopProgress(11,12)-5/road(11,12).length,2);
  s.cars=[a,b,follower];s.demands=s.cars.map(c=>({id:c.id,at:0,start:11,end:13}));
  const blocker=car(4,[12,13],entryProgress(12,13)+.03,0);s.cars.push(blocker);s.demands.push({id:4,at:0,start:12,end:13});
  for(let i=0;i<100;i++){
   if(!blocker.crossing){blocker.p=entryProgress(12,13)+.03;blocker.speed=0;}
   s.step(.1);
   for(const [x,y] of [[a,b],[b,follower]] as const)if(s.cars.includes(x)&&s.cars.includes(y)){const p=carPose(x),q=carPose(y);expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeGreaterThanOrEqual(5-1e-6);}
  }
  expect(a.crossing).toBeDefined();s.cars=s.cars.filter(c=>c!==blocker);run(s,30);expect(s.completed).toBe(3);
 });
 it('extends all-red until every following vehicle clears',()=>{
  const s=isolated();s.cars=[crossing(1,7),crossing(2,1)];s.signals[12].clearance=.1;s.step(.1);expect(s.signals[12].axis).toBe(0);expect(s.signals[12].clearance).toBeGreaterThan(0);
  run(s,10);expect(s.signals[12].axis).toBe(1);expect(s.occupied(12)).toBe(false);
 });
 for(const model of ['baseline','idm','idm-plus'] as const)it(`preserves demand, compatibility and transition distances in peak events (${model})`,()=>{
  const s=new Simulation('peak','adaptive',2026,'dynamic');s.followingModel=model;s.junctionFollowing=true;s.exitReservation='shared';s.demandUntil=35;
  s.addEvent({key:'12-13',type:'closure',start:10,duration:15,speed:12});s.addEvent({key:'7-12',type:'speed',start:5,duration:20,speed:9});
  for(let i=0;i<650;i++){
   s.step(.1);const m=s.metrics();expect(m.generated).toBe(m.completed+m.count+m.pending);
   const audit=auditJunctionState(s);expect(audit.conflicts).toBe(0);if(audit.minGap!==null)expect(audit.minGap).toBeGreaterThanOrEqual(5-1e-5);
   const crossings=s.cars.filter(c=>c.crossing);
   for(const a of crossings)for(const b of s.cars)if(a.id<b.id&&b.crossing?.node===a.crossing!.node){
    if(sameStraightMovement(a,b)){const p=carPose(a),q=carPose(b);expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeGreaterThanOrEqual(5-1e-6);}
    else expect(s.allowedOccupant(a,b)).toBe(true);
   }
  }
  expect(s.completed).toBeGreaterThan(0);expect(JUNCTION_GAP).toBeCloseTo(5.1);
 },20000);
 it('round-trips configuration, records both choices, and keeps old defaults',()=>{
  const config={scenario:'normal' as const,seeds:[7],demandSeconds:5,drainSeconds:5,junctionFollowing:true,exitReservation:'shared' as const};
  const row=runCase(config,7,'fixed','distance');expect(row).toEqual(runCase(config,7,'fixed','distance'));
  const csv=experimentCsv({config,rows:[row]});expect(csv).toContain('junction_following,exit_reservation');expect(csv).toContain(',true,shared');
  const base={scenario:'normal' as const,seeds:[7],demandSeconds:5,drainSeconds:5};expect(runCase(base,7,'fixed','distance')).toEqual(runCase({...base,junctionFollowing:false,exitReservation:'exclusive'},7,'fixed','distance'));
  expect(()=>validateExperiment({...config,junctionFollowing:'yes'} as never)).toThrow();expect(()=>validateExperiment({...config,exitReservation:'unsafe'} as never)).toThrow();
  const scene={version:1 as const,scenario:'normal' as const,mode:'fixed' as const,routing:'distance' as const,junctionMode:'parallel' as const,seed:7,events:[],junctionFollowing:true,exitReservation:'shared' as const};expect(()=>validateScene(JSON.parse(JSON.stringify(scene)))).not.toThrow();expect(()=>validateScene({...scene,exitReservation:'unsafe'} as never)).toThrow();
 });
});
