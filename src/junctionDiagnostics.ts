import type {Car,Simulation} from './simulation';
import {road,stopProgress} from './network';
export function junctionDiagnostics(sim:Simulation,node:number){
 if(!sim.signals[node])throw Error('Unknown junction');
 const demand=sim.serviceDemand(node),inside=sim.cars.filter(c=>c.crossing?.node===node),signal=sim.signals[node],turn=sim.turnPriority(node);
 const heads=new Map<number,Car>();
 for(const car of sim.cars)if(!car.crossing&&car.path[car.leg+1]===node){
  const from=car.path[car.leg],head=heads.get(from);
  if(!head||car.p>head.p||car.p===head.p&&car.id<head.id)heads.set(from,car);
 }
 const approaches=[...heads].filter(([from,car])=>(stopProgress(from,node)-car.p)*road(from,node).length<=8)
  .map(([,car])=>sim.admissionAttempt(car,0));
 return {blockedA:demand.blocked[0],blockedB:demand.blocked[1],inside:inside.length,nearStopped:inside.filter(c=>c.speed<.1).length,reservations:inside.filter(c=>c.crossing?.outKey).length,waitingForClearance:signal.clearance>0&&signal.reason==='等待路口内车辆驶离',protectedTurnId:turn?.id??null,protectedTurnWait:turn?.approachWait??0,approaches};
}
