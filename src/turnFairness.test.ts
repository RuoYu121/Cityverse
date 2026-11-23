import {describe,it,expect} from 'vitest';
import {Simulation,makeCrossing,stopProgress,entryProgress,TURN_FAIRNESS,type Car} from './simulation';
import {road} from './network';
import {auditJunctionState} from './junctionCalibration';
import {runCase,experimentCsv,validateConfig as validateExperiment} from './experiments';
import {validateConfig as validateScene} from './trafficEvents';
import {useCity} from './store';
function car(id:number,path=[11,12,13],distance=0,age=0):Car{return {id,path,leg:0,p:stopProgress(path[0],path[1])-distance/road(path[0],path[1]).length,speed:0,wait:0,born:0,entryWait:0,approachWait:age};}
function isolated(){const s=new Simulation('normal','fixed',7,'distance');s.turnFairness=true;s.junctionFollowing=true;s.exitReservation='shared';s.followingModel='idm-plus';s.nextSpawn=Infinity;for(const signal of s.signals){signal.axis=0;signal.elapsed=-1000;}return s;}
function pair(){const s=isolated(),turn=car(2,[13,12,17],.3,6),straight=car(3);s.cars=[turn,straight];return {s,turn,straight};}
describe('bounded turn fairness',()=>{
 it('counts near-line waiting before a car reaches the exact stop point',()=>{
  const s=isolated(),c=car(1,[11,12,7],.5);s.cars=[c];s.signals[12].axis=1;for(let i=0;i<50;i++)s.step(.1);
  expect(c.approachWait).toBeCloseTo(5);expect(c.junctionWait??0).toBe(0);expect(s.turnPriority(12)).toBeUndefined();
 });
 it('lets a busy junction drain and reserves the empty-junction opportunity for an older turn',()=>{
  const {s,turn,straight}=pair(),leader=car(1);leader.crossing=makeCrossing(leader);leader.crossing.distance=7;s.cars.push(leader);
  expect(s.yieldsToTurn(straight)).toBe(true);expect(s.canCross(straight)).toBe(false);expect(s.canCross(turn)).toBe(false);
  s.cars=s.cars.filter(c=>c!==leader);expect(s.canCross(turn)).toBe(true);expect(s.canCross(straight)).toBe(false);
  straight.approachWait=8;expect(s.canCross(straight)).toBe(true);
 });
 it('does not prioritise a turn behind its lane head or one with a blocked exit',()=>{
  const {s,turn,straight}=pair();s.cars.push(car(4,[13,12,11]));expect(s.turnPriority(12)).toBeUndefined();
  s.cars=s.cars.filter(c=>c.id!==4);s.cars.push({...car(4,[12,17]),p:entryProgress(12,17)});expect(s.turnPriority(12)).toBeUndefined();expect(s.canCross(straight)).toBe(true);
  s.cars=s.cars.filter(c=>c.id!==4);s.addEvent({key:'12-17',type:'closure',start:0,duration:20,speed:12});expect(s.turnPriority(12)).toBeUndefined();expect(s.canCross(turn)).toBe(false);
 });
 it('respects the waiting threshold, other phases, yellow and all-red',()=>{
  const {s,turn}=pair();turn.approachWait=3.9;expect(s.turnPriority(12)).toBeUndefined();turn.approachWait=4;expect(s.turnPriority(12)).toBe(turn);
  s.signals[12].axis=1;expect(s.turnPriority(12)).toBeUndefined();s.signals[12].axis=0;
  s.signals[12].yellow=1;expect(s.canCross(turn)).toBe(false);s.signals[12].yellow=0;s.signals[12].clearance=1;expect(s.canCross(turn)).toBe(false);
 });
 it('limits adaptive protection to one four-second window per green',()=>{
  const {s,turn}=pair();s.mode='adaptive';s.signals[12].elapsed=7.9;
  const blocker=car(1);blocker.crossing=makeCrossing(blocker);blocker.crossing.distance=1;s.cars=[blocker,turn,...[5,6,7].map((id,i)=>car(id,[7,12],i*5))];
  s.step(.1);expect(s.signals[12].yellow).toBe(0);expect(s.signals[12].turnHoldUntil).toBeCloseTo(12);
  for(let i=0;i<40;i++){turn.p=stopProgress(13,12)-.3/road(13,12).length;turn.speed=0;blocker.crossing!.distance=1;blocker.speed=0;s.step(.1);}
  expect(s.signals[12].elapsed).toBeLessThanOrEqual(12.1);expect(s.signals[12].yellow).toBeGreaterThan(0);
 });
 it('keeps maximum adaptive green and fixed timing unchanged',()=>{
  for(const [mode,elapsed] of [['adaptive',29.9],['fixed',17.9]] as const){const {s}=pair();s.mode=mode;s.signals[12].elapsed=elapsed;s.step(.1);expect(s.signals[12].yellow).toBeGreaterThan(0);}
 });
 it('isolates near-line ranking while straight yielding and green extension are disabled',()=>{
  for(const waitOrder of [false,true]){
   const {s,turn,straight}=pair();
   s.turnFairnessComponents={waitOrder,straightYield:false,greenExtension:false};
   turn.p=stopProgress(13,12);
   straight.junctionWait=10;
   expect(s.yieldsToTurn(straight)).toBe(false);
   s.step(.1);
   expect(s.cars.filter(c=>c.crossing).map(c=>c.id)).toEqual([waitOrder?turn.id:straight.id]);
  }
 });
 it('disables green extension independently of straight yielding',()=>{
  const {s,straight}=pair();s.mode='adaptive';s.signals[12].elapsed=7.9;
  s.turnFairnessComponents={waitOrder:false,straightYield:true,greenExtension:false};
  s.cars.push(...[5,6,7,8].map((id,i)=>car(id,[7,12],i*5)));
  expect(s.yieldsToTurn(straight)).toBe(true);
  s.step(.1);
  expect(s.signals[12].yellow).toBeGreaterThan(0);
  expect(s.signals[12].turnHoldUntil).toBeUndefined();
 });
 it('cancels an active extension when a serviceable opposing queue head reaches the limit',()=>{
  const {s}=pair();
  s.mode='adaptive';
  s.signals[12].elapsed=7.9;
  s.turnFairnessComponents={waitOrder:true,straightYield:true,greenExtension:true,opposingWaitLimit:12};
  const opposing=car(5,[7,12],0,11.9);
  s.cars.push(opposing,...[6,7,8].map((id,i)=>car(id,[7,12],(i+1)*5)));
  s.step(.1);
  expect(s.signals[12].yellow).toBe(0);
  expect(s.signals[12].turnHoldUntil).toBeCloseTo(12);
  expect(opposing.approachWait).toBeCloseTo(12);
  s.step(.1);
  expect(s.signals[12].yellow).toBe(2);
  expect(s.signals[12].turnHoldVetoed).toBe(true);
  expect(s.signals[12].turnHoldUntil).toBeUndefined();
  expect(s.signals[12].axis).toBe(0);
 });
 it('does not use a blocked opposing queue head to veto an extension',()=>{
  const {s}=pair();
  s.mode='adaptive';
  s.signals[12].elapsed=7.9;
  s.turnFairnessComponents={waitOrder:true,straightYield:true,greenExtension:true,opposingWaitLimit:12};
  s.cars.push(car(5,[7,12,11],0,20),{...car(6,[12,11]),p:entryProgress(12,11)});
  s.cars.push(...[7,8,9,10].map((id,i)=>car(id,[17,12],i*5)));
  s.step(.1);
  expect(s.signals[12].yellow).toBe(0);
  expect(s.signals[12].turnHoldVetoed).toBeUndefined();
  expect(s.signals[12].turnHoldUntil).toBeCloseTo(12);
 });
 it('resets local age after leaving either junction integrator',()=>{
  for(const following of [false,true]){const s=isolated();s.junctionFollowing=following;s.exitReservation=following?'shared':'exclusive';const c=car(1);c.crossing=makeCrossing(c);c.crossing.distance=c.crossing.length-.01;c.speed=4;c.approachWait=9;s.cars=[c];s.step(.1);expect(c.leg).toBe(1);expect(c.approachWait).toBe(0);}
 });
 it('keeps priority queries read-only and legacy permission unchanged when disabled',()=>{
  const {s,straight}=pair(),before=JSON.stringify(s);s.turnPriority(12);s.yieldsToTurn(straight);expect(JSON.stringify(s)).toBe(before);s.turnFairness=false;expect(s.canCross(straight)).toBe(true);
  expect(TURN_FAIRNESS.greenExtension).toBe(4);
 });
 it('records the policy in scenes and experiment CSV while old configurations stay disabled',()=>{
  const config={scenario:'normal' as const,seeds:[7],demandSeconds:8,drainSeconds:7,turnFairness:true},row=runCase(config,7,'adaptive','distance');
  expect(row).toEqual(runCase(config,7,'adaptive','distance'));const csv=experimentCsv({config,rows:[row]});expect(csv).toContain('turn_fairness,fairness_policy_version');expect(csv).toContain(',true,near-line-v1');
  const old={scenario:'normal' as const,seeds:[7],demandSeconds:8,drainSeconds:7};expect(runCase(old,7,'adaptive','distance')).toEqual(runCase({...old,turnFairness:false},7,'adaptive','distance'));
  expect(()=>validateExperiment({...config,turnFairness:'yes'} as never)).toThrow();
  const scene={version:1 as const,scenario:'normal' as const,mode:'adaptive' as const,routing:'distance' as const,junctionMode:'parallel' as const,seed:7,turnFairness:true,events:[]};expect(()=>validateScene(scene)).not.toThrow();expect(()=>validateScene({...scene,turnFairness:1} as never)).toThrow();
 });
 it('preserves the imported seed and fairness choice when resetting or changing scene',()=>{
  const before=useCity.getState();try{const sim=new Simulation('normal','adaptive',2030);sim.turnFairness=true;useCity.setState({sim});useCity.getState().reset('peak');const next=useCity.getState().sim;expect(next.initialSeed).toBe(2030);expect(next.turnFairness).toBe(true);expect(next.time).toBe(0);}finally{useCity.setState(before);}
 });
 for(const model of ['baseline','idm','idm-plus'] as const)it(`preserves transition gaps and demand under peak events (${model})`,()=>{
  const s=new Simulation('peak','adaptive',2026,'dynamic');s.followingModel=model;s.turnFairness=true;s.junctionFollowing=true;s.exitReservation='shared';s.demandUntil=30;
  s.addEvent({key:'12-13',type:'closure',start:10,duration:15,speed:12});
  for(let i=0;i<600;i++){s.step(.1);const m=s.metrics(),audit=auditJunctionState(s);expect(m.generated).toBe(m.completed+m.count+m.pending);expect(audit.conflicts).toBe(0);if(audit.minGap!==null)expect(audit.minGap).toBeGreaterThanOrEqual(5-1e-5);}
  expect(s.completed).toBeGreaterThan(0);
 },20000);
});
