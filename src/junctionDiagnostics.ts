import type {Simulation} from './simulation';
export function junctionDiagnostics(sim:Simulation,node:number){
 if(!sim.signals[node])throw Error('Unknown junction');
 const demand=sim.serviceDemand(node),inside=sim.cars.filter(c=>c.crossing?.node===node),signal=sim.signals[node],turn=sim.turnPriority(node);
 return {blockedA:demand.blocked[0],blockedB:demand.blocked[1],inside:inside.length,nearStopped:inside.filter(c=>c.speed<.1).length,reservations:inside.filter(c=>c.crossing?.outKey).length,waitingForClearance:signal.clearance>0&&signal.reason==='等待路口内车辆驶离',protectedTurnId:turn?.id??null,protectedTurnWait:turn?.approachWait??0};
}
