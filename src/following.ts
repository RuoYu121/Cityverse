export type FollowingModel = 'baseline' | 'idm' | 'idm-plus';
export const followingLabels:Record<FollowingModel,string>={baseline:'基线跟车',idm:'基础 IDM','idm-plus':'IDM 路口预瞄'};
export type IdmParameters = Readonly<{
  length:number;
  minGap:number;
  headway:number;
  acceleration:number;
  comfortableBrake:number;
  emergencyBrake:number;
  exponent:number;
}>;

// SI units. Independently implemented from the published IDM equations;
// see docs/IDM-following.md for provenance and the short-road assumptions.
export const IDM:IdmParameters = Object.freeze({length:3.5,minGap:1.5,headway:1.2,acceleration:2.5,comfortableBrake:2,emergencyBrake:8,exponent:4});
/** Approach a junction at its crossing speed using the comfortable braking distance. */
export function approachSpeed(roadSpeed:number,distance:number,crossingSpeed:number,comfortableBrake=IDM.comfortableBrake){
  return Math.min(roadSpeed,Math.sqrt(crossingSpeed**2+2*comfortableBrake*Math.max(0,distance)));
}
export function idmAcceleration(speed:number,desiredSpeed:number,gap=Infinity,leaderSpeed=0,parameters:IdmParameters=IDM){
  const {minGap,headway,acceleration,comfortableBrake,exponent}=parameters;
  const desiredGap=minGap+Math.max(0,speed*headway+speed*(speed-leaderSpeed)/(2*Math.sqrt(acceleration*comfortableBrake)));
  return acceleration*(1-(speed/Math.max(.01,desiredSpeed))**exponent-(desiredGap/Math.max(.01,gap))**2);
}

/** Ballistic integration, including the exact stopping distance within a step. */
export function integrateMotion(speed:number,acceleration:number,dt:number){
  if(speed+acceleration*dt<0)return {speed:0,distance:Math.max(0,-speed*speed/(2*acceleration))};
  return {speed:Math.max(0,speed+acceleration*dt),distance:Math.max(0,speed*dt+.5*acceleration*dt*dt)};
}
