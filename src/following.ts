export type FollowingModel = 'baseline' | 'idm' | 'idm-plus';
export const followingLabels:Record<FollowingModel,string>={baseline:'基线跟车',idm:'基础 IDM','idm-plus':'IDM 路口预瞄'};

// SI units. Independently implemented from the published IDM equations;
// see docs/IDM-following.md for provenance and the short-road assumptions.
export const IDM = Object.freeze({length:3.5,minGap:1.5,headway:1.2,acceleration:2.5,comfortableBrake:2,emergencyBrake:8,exponent:4});
/** Approach a junction at its crossing speed using the comfortable braking distance. */
export function approachSpeed(roadSpeed:number,distance:number,crossingSpeed:number){
  return Math.min(roadSpeed,Math.sqrt(crossingSpeed**2+2*IDM.comfortableBrake*Math.max(0,distance)));
}
export function idmAcceleration(speed:number,desiredSpeed:number,gap=Infinity,leaderSpeed=0){
  const desiredGap=IDM.minGap+Math.max(0,speed*IDM.headway+speed*(speed-leaderSpeed)/(2*Math.sqrt(IDM.acceleration*IDM.comfortableBrake)));
  return IDM.acceleration*(1-(speed/Math.max(.01,desiredSpeed))**IDM.exponent-(desiredGap/Math.max(.01,gap))**2);
}

/** Ballistic integration, including the exact stopping distance within a step. */
export function integrateMotion(speed:number,acceleration:number,dt:number){
  if(speed+acceleration*dt<0)return {speed:0,distance:Math.max(0,-speed*speed/(2*acceleration))};
  return {speed:Math.max(0,speed+acceleration*dt),distance:Math.max(0,speed*dt+.5*acceleration*dt*dt)};
}
