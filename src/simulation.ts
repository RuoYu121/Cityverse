import {activeEvent,validateEvent,type EventSpec,type EventRecord} from './trafficEvents';
import {astar, nodes, edges} from './network';
import {IDM,idmAcceleration,integrateMotion,type FollowingModel} from './following';
export type {FollowingModel} from './following';
export {astar, nodes, edges, names} from './network';
export type Scenario = 'normal' | 'peak' | 'incident';
export type Mode = 'fixed' | 'adaptive';
export type AdaptiveRule = 'queue' | 'capacity';
export type Routing = 'distance' | 'dynamic';
export type JunctionMode = 'exclusive' | 'parallel';
export type Movement = 'straight' | 'left' | 'right' | 'uturn';
export function movement(c:Car):Movement {const a=nodes[c.path[c.leg]],b=nodes[c.path[c.leg+1]],next=c.path[c.leg+2];if(next===undefined)return 'straight';const d=nodes[next],ix=b.x-a.x,iz=b.z-a.z,ox=d.x-b.x,oz=d.z-b.z;const cross=ix*oz-iz*ox;return cross>0?'right':cross<0?'left':ix*ox+iz*oz>0?'straight':'uturn';}
export function compatible(a:Car,b:Car):boolean {if(a.path[a.leg+1]!==b.path[b.leg+1]||movement(a)!=='straight'||movement(b)!=='straight')return false;const af=nodes[a.path[a.leg]],bf=nodes[b.path[b.leg]],n=nodes[a.path[a.leg+1]];return af.x+bf.x===2*n.x&&af.z+bf.z===2*n.z;}
export type Reroute = {time:number;carId:number;before:number[];after:number[];savedCost:number;cause:'closure'|'improvement';oldCost:number|null;newCost:number};
export const ENTRY = .15, STOP = .85, GAP = .125;
const EPS = 1e-8, ACCEL = 2.5, BRAKE = 4, CROSS_SPEED = 4;
type Point = {x:number;z:number};
export type Crossing = {node:number;outKey:string|null;distance:number;length:number;points:Point[];samples:number[]};
export type Car = {id:number;path:number[];leg:number;p:number;speed:number;wait:number;born:number;entryWait:number;junctionWait?:number;lastRouteCheck?:number;lastReroute?:number;crossing?:Crossing};
export type Demand = {id:number;at:number;start:number;end:number};
type Pending = Demand & {path:number[]};
export type Signal = {axis:0|1;elapsed:number;yellow:number;clearance:number;reason:string};
export type Metrics = {time:number;count:number;speed:number;congestion:number;wait:number;completed:number;trip:number;pending:number;generated:number;totalWait:number;entryWait:number;unfinished:number;reroutes:number};
export function lanePoint(from:number,to:number,p:number):Point {
  const a=nodes[from],b=nodes[to],dx=(b.x-a.x)/40,dz=(b.z-a.z)/40;
  return {x:a.x+dx*40*p-dz*1.8,z:a.z+dz*40*p+dx*1.8};
}
function bezier(points:Point[],t:number){const [a,b,c,d]=points,u=1-t;return {x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,z:u*u*u*a.z+3*u*u*t*b.z+3*u*t*t*c.z+t*t*t*d.z};}
export function makeCrossing(car:Car):Crossing {
  const from=car.path[car.leg],node=car.path[car.leg+1],next=car.path[car.leg+2];
  const a=lanePoint(from,node,STOP),d=next===undefined?lanePoint(from,node,1):lanePoint(node,next,ENTRY);
  const incoming={x:(nodes[node].x-nodes[from].x)/40,z:(nodes[node].z-nodes[from].z)/40};
  const outgoing=next===undefined?incoming:{x:(nodes[next].x-nodes[node].x)/40,z:(nodes[next].z-nodes[node].z)/40};
  const points=[a,{x:a.x+incoming.x*5,z:a.z+incoming.z*5},{x:d.x-outgoing.x*5,z:d.z-outgoing.z*5},d];
  const samples=[0];let prev=a;for(let i=1;i<=32;i++){const p=bezier(points,i/32);samples.push(samples[i-1]+Math.hypot(p.x-prev.x,p.z-prev.z));prev=p;}
  return {node,outKey:next===undefined?null:`${node}-${next}`,distance:0,length:samples[32],points,samples};
}
export function carPose(car:Car){
  const c=car.crossing;
  if(!c){const a=nodes[car.path[car.leg]],b=nodes[car.path[car.leg+1]];return {...lanePoint(a.id,b.id,car.p),angle:Math.atan2(b.x-a.x,b.z-a.z)};}
  const distance=Math.min(c.length,Math.max(0,c.distance));let i=1;while(i<32&&c.samples[i]<distance)i++;
  const t=(i-1+(distance-c.samples[i-1])/(c.samples[i]-c.samples[i-1]))/32;
  const p=bezier(c.points,t),[a,b,d,e]=c.points,u=1-t;
  const dx=3*u*u*(b.x-a.x)+6*u*t*(d.x-b.x)+3*t*t*(e.x-d.x),dz=3*u*u*(b.z-a.z)+6*u*t*(d.z-b.z)+3*t*t*(e.z-d.z);
  return {...p,angle:Math.atan2(dx,dz)};
}
export class Simulation {
  followingModel:FollowingModel='idm';
  adaptiveRule:AdaptiveRule='capacity';
  routing:Routing; junctionMode:JunctionMode='parallel'; reroutes=0; rerouteLog:Reroute[]=[]; incidentOverride:boolean|null=null; events:EventRecord[]=[]; private eventId=0; initialSeed:number;
  cars:Car[]=[];pending:Pending[]=[];demands:Demand[]=[];
  signals:Signal[]=nodes.map((_,i)=>({axis:(i%2) as 0|1,elapsed:0,yellow:0,clearance:0,reason:'初始相位'}));
  completedTripTimes:number[]=[];
  time=0;completed=0;completedWait=0;completedEntryWait=0;tripTotal=0;nextSpawn=0;serial=0;seed:number;history:Metrics[]=[];lastSample=-1;demandUntil=Infinity;
  constructor(public scenario:Scenario='normal',public mode:Mode='adaptive',seed=2026,routing:Routing='dynamic'){this.seed=seed;this.initialSeed=seed;this.routing=routing;}
  random(){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return this.seed/4294967296;}
  key(c:Car){return `${c.path[c.leg]}-${c.path[c.leg+1]}`;}
  incident(key:string){return (this.incidentOverride??(this.scenario==='incident'))&&(key==='12-13'||key==='13-12');}
  addEvent(spec:EventSpec){validateEvent(spec);const record:EventRecord={...spec,id:this.eventId++};this.events.push(record);return record;}
  endEvent(id:number){const event=this.events.find(e=>e.id===id);if(!event||event.endedAt!==undefined||this.time>=event.start+event.duration)return false;event.endedAt=this.time;event.reason='manual';return true;}
  activeEvents(key?:string){return this.events.filter(e=>(!key||e.key===key)&&activeEvent(e,this.time));}
  roadClosed(key:string){return this.activeEvents(key).some(e=>e.type==='closure');}
  roadSpeed(key:string){const speeds=this.activeEvents(key).filter(e=>e.type==='speed').map(e=>e.speed/3.6);if(this.incident(key))speeds.push(1.8);return Math.min(10,...speeds);}
  planningWeights(dynamic=this.routing==='dynamic'){const counts=dynamic?this.occupancy():{};return Object.fromEntries(edges.map(e=>[e.key,this.roadClosed(e.key)?Infinity:1+(counts[e.key]??0)*.5+(this.incident(e.key)?12:this.roadSpeed(e.key)<10?Math.max(0,10/this.roadSpeed(e.key)-1):0)]));}
  occupancy(){const counts:Record<string,number>={};for(const c of this.cars){const key=c.crossing?.outKey??this.key(c);counts[key]=(counts[key]??0)+1;}return counts;}
  weights(){return this.planningWeights(true);}
  replanCar(c:Car,weights:Record<string,number>){
    const upcoming=c.path[c.leg+2],forced=upcoming!==undefined&&this.roadClosed(`${c.path[c.leg+1]}-${upcoming}`);
    if((this.routing!=='dynamic'&&!forced)||c.crossing||c.p<.65||(!forced&&(this.time-(c.lastRouteCheck??-Infinity)<3||this.time-(c.lastReroute??-Infinity)<12)))return false;
    c.lastRouteCheck=this.time;
    const old=c.path.slice(c.leg+1),goal=c.path[c.path.length-1];if(old.length<2)return false;
    // Exclude visited nodes so a reroute cannot introduce a U-turn or route cycle.
    const blocked=new Set(c.path.slice(0,c.leg+1)),allowed={...weights};
    for(const e of edges)if(blocked.has(e.to))allowed[e.key]=Infinity;
    const next=astar(old[0],goal,allowed);if(next.length<2)return false;
    const cost=(p:number[])=>p.slice(1).reduce((sum,to,i)=>sum+(weights[`${p[i]}-${to}`]??1),0);
    const oldCost=cost(old),newCost=cost(next),saved=oldCost-newCost;
    if(!forced&&(saved<2||saved/oldCost<.2))return false;
    c.path=[...c.path.slice(0,c.leg+1),...next];c.lastReroute=this.time;this.reroutes++;
    this.rerouteLog.unshift({time:this.time,carId:c.id,before:old,after:next,savedCost:Number.isFinite(saved)?saved:0,cause:forced?'closure':'improvement',oldCost:Number.isFinite(oldCost)?oldCost:null,newCost});this.rerouteLog.length=Math.min(20,this.rerouteLog.length);return true;
  }
  queues(id:number){const q=[0,0];for(const c of this.cars)if(!c.crossing&&c.path[c.leg+1]===id&&c.speed<1)q[nodes[c.path[c.leg]].z===nodes[id].z?0:1]++;return q;}
  occupied(node:number){return this.cars.some(c=>c.crossing?.node===node);}
  serviceDemand(id:number,counts=this.occupancy()){
    const queue=[0,0],score=[0,0],blocked=[0,0],lanes=new Map<string,Car[]>();
    for(const c of this.cars)if(!c.crossing&&c.path[c.leg+1]===id){const key=this.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
    const capacity=Math.floor((STOP-ENTRY)/GAP)+1;
    for(const lane of lanes.values()){
      const head=lane.reduce((a,b)=>a.p>b.p?a:b),axis=nodes[head.path[head.leg]].z===nodes[id].z?0:1;
      const n=lane.filter(c=>c.speed<1).length;queue[axis]+=n;if(!n)continue;
      const next=head.path[head.leg+2],out=next===undefined?null:`${id}-${next}`;
      if(out&&(this.roadClosed(out)||!this.entryFree(out)||(counts[out]??0)>=capacity)){blocked[axis]+=n;continue;}
      score[axis]+=n*(out?Math.max(0,1-(counts[out]??0)/capacity):1);
    }
    return {queue,score,blocked};
  }
  entryFree(key:string){return !this.cars.some(c=>c.crossing?c.crossing.outKey===key:this.key(c)===key&&c.p<ENTRY+GAP-EPS);}
  canCross(c:Car){
    const node=c.path[c.leg+1],s=this.signals[node],axis=nodes[c.path[c.leg]].z===nodes[node].z?0:1;
    const next=c.path[c.leg+2];
    const occupants=this.cars.filter(other=>other!==c&&other.crossing?.node===node);
    const safe=occupants.length===0||(this.junctionMode==='parallel'&&occupants.every(other=>compatible(c,other)));
    return !s.yellow&&!s.clearance&&s.axis===axis&&safe&&(next===undefined||(!this.roadClosed(`${node}-${next}`)&&this.entryFree(`${node}-${next}`)));
  }
  private signalsStep(dt:number){
    const counts=this.occupancy();
    for(let i=0;i<this.signals.length;i++){
      const s=this.signals[i];
      if(s.yellow>0){s.yellow=Math.max(0,s.yellow-dt);if(s.yellow<EPS){s.yellow=0;s.clearance=2;}continue;}
      if(s.clearance>0){s.clearance=Math.max(0,s.clearance-dt);if(s.clearance<EPS){if(this.occupied(i)){s.clearance=dt;s.reason='等待路口内车辆驶离';}else{s.clearance=0;s.axis=s.axis===0?1:0;s.elapsed=0;}}continue;}
      s.elapsed+=dt;const demand=this.serviceDemand(i,counts),q=demand.queue;
      const current=s.axis,other=1-current,capacityMode=this.adaptiveRule==='capacity';
      let why='';
      if(this.mode==='fixed'){if(s.elapsed>=18-EPS)why='固定时长结束';}
      else if(s.elapsed>=30-EPS)why='达到最长绿灯，轮换服务';
      else if(s.elapsed>=8-EPS){
        if(capacityMode){
          if(demand.score[current]===0&&demand.score[other]>0)why=q[current]>0?'当前队列出口受阻，对向可放行':'当前无有效排队，对向可放行';
          else if(demand.score[other]>demand.score[current]+1)why='对向可服务队列更高';
          else if(s.elapsed>=14-EPS&&q[current]===0&&demand.score[other]>0)why='当前方向无排队';
        }else if(q[other]>q[current]+1||(s.elapsed>=14-EPS&&q[current]===0&&q[other]>0))why='对向队列优先';
      }
      if(why){s.yellow=2;const axisName=current===0?'东西':'南北';s.reason=`${axisName}绿灯 ${s.elapsed.toFixed(1)} 秒；东西/南北队列 ${q[0]}/${q[1]}${this.mode==='adaptive'&&capacityMode?`，可服务评分 ${demand.score[0].toFixed(1)}/${demand.score[1].toFixed(1)}`:''}：${why}`;}
    }
  }
  private crossingsStep(dt:number){
    const done=new Set<number>(),advanced=new Set<number>();
    for(const c of this.cars){const cross=c.crossing;if(!cross)continue;
      advanced.add(c.id);
      const target=cross.outKey?Math.min(CROSS_SPEED,this.roadSpeed(cross.outKey)):CROSS_SPEED;
      c.speed=Math.max(0,c.speed+Math.max(-BRAKE*dt,Math.min(ACCEL*dt,target-c.speed)));
      if(c.speed<1)c.wait+=dt;
      cross.distance=Math.min(cross.length,cross.distance+c.speed*dt);
      if(cross.distance>=cross.length-EPS){
        if(cross.outKey){c.leg++;c.p=ENTRY;c.crossing=undefined;c.junctionWait=0;}
        else{done.add(c.id);this.completed++;this.completedWait+=c.wait+c.entryWait;this.completedEntryWait+=c.entryWait;this.tripTotal+=this.time-c.born;this.completedTripTimes.push(this.time-c.born);}
      }
    }
    this.cars=this.cars.filter(c=>!done.has(c.id));
    return advanced;
  }
  private arrivals(){
    while(this.nextSpawn<=this.time+EPS&&this.nextSpawn<this.demandUntil-EPS){
      const start=Math.floor(this.random()*nodes.length);let end=Math.floor(this.random()*(nodes.length-1));if(end>=start)end++;
      const demand={id:this.demands.length,at:this.nextSpawn,start,end};this.demands.push(demand);
      this.pending.push({...demand,path:astar(start,end,this.planningWeights())});this.nextSpawn+=this.scenario==='normal'?.75:.28;
    }
    const retained:Pending[]=[],blocked=new Set<string>();
    for(const d of this.pending){if(d.path.length<2||this.roadClosed(`${d.path[0]}-${d.path[1]}`))d.path=astar(d.start,d.end,this.planningWeights());const key=`${d.path[0]}-${d.path[1]}`;
      // FIFO per departure lane; outgoing reservations also prevent spawning into a crossing vehicle.
      if(this.cars.length>=300||d.path.length<2||blocked.has(key)||!this.entryFree(key)){retained.push(d);blocked.add(key);continue;}
      this.cars.push({id:d.id,path:d.path,leg:0,p:ENTRY,speed:0,wait:0,born:d.at,entryWait:Math.max(0,this.time-d.at)});this.serial++;
    }
    this.pending=retained;
  }
  step(dt:number){
    if(!Number.isFinite(dt)||dt<=0||dt>.1)throw new Error('Use a finite fixed step of at most 0.1 seconds');
    this.time+=dt;for(const event of this.events)if(!event.baseline&&activeEvent(event,this.time)){const m=this.metrics();event.baseline={speed:m.speed,count:m.count,wait:m.totalWait};}for(const event of this.events)if(event.endedAt===undefined&&this.time+EPS>=event.start+event.duration){event.endedAt=event.start+event.duration;event.reason='expired';}this.signalsStep(dt);const advanced=this.crossingsStep(dt);
    const admittedBefore=new Set(this.cars.map(c=>c.id));this.arrivals();
    for(const c of this.cars)if(!admittedBefore.has(c.id))advanced.add(c.id);
    const routeWeights=this.planningWeights();
    for(const c of this.cars)this.replanCar(c,routeWeights);
    const lanes=new Map<string,Car[]>();for(const c of this.cars){if(c.crossing)continue;const key=this.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
    const requests:Car[]=[];
    for(const [key,lane] of lanes){lane.sort((a,b)=>b.p-a.p||a.id-b.id);let front=Infinity,leader:{p:number;speed:number}|undefined;
      for(const c of lane){
        // Read the leader at the beginning of the step, independent of update order.
        const previous={p:c.p,speed:c.speed};
        if(advanced.has(c.id)){front=c.p;leader=previous;continue;}
        const limit=Math.min(STOP,front-GAP),distance=Math.max(0,(limit-c.p)*40);
        const crossingAllowed=limit===STOP&&this.canCross(c),exitSpeed=crossingAllowed?Math.min(CROSS_SPEED,this.roadSpeed(key)<CROSS_SPEED?this.roadSpeed(key):CROSS_SPEED):0;
        const target=Math.min(this.roadSpeed(key),Math.max(0,Math.sqrt(exitSpeed*exitSpeed+2*BRAKE*distance)-BRAKE*dt));
        const old=c.p;
        if(this.followingModel==='idm'){
          let acceleration=idmAcceleration(c.speed,this.roadSpeed(key),leader?(leader.p-c.p)*40-IDM.length:Infinity,leader?.speed??0);
          // STOP denotes a vehicle centre; offset the virtual obstacle so its
          // equilibrium centre coincides with STOP. Green removes the obstacle.
          if(!this.canCross(c))acceleration=Math.min(acceleration,idmAcceleration(c.speed,this.roadSpeed(key),(STOP-c.p)*40+IDM.minGap,0));
          const motion=integrateMotion(c.speed,Math.max(-IDM.emergencyBrake,Math.min(IDM.acceleration,acceleration)),dt);
          // Keep the existing discrete safety envelope for signals and junctions.
          const travel=Math.max(0,Math.min(motion.distance,distance,target*dt));
          c.p=old+travel/40;c.speed=travel+EPS<motion.distance?travel/dt:motion.speed;
        }else{
          const speed=Math.max(0,c.speed+Math.max(-BRAKE*dt,Math.min(ACCEL*dt,target-c.speed)));
          c.p=Math.max(old,Math.min(limit,old+speed*dt/40));c.speed=(c.p-old)*40/dt;
        }
        if(c.speed<1)c.wait+=dt;
        front=c.p;leader=previous;if(c.p>=STOP-EPS){c.junctionWait=(c.junctionWait??0)+dt;requests.push(c);}
      }
    }
    // Local stop-line wait provides deterministic fairness, including for turning traffic.
    requests.sort((a,b)=>(b.junctionWait??0)-(a.junctionWait??0)||a.id-b.id);
    for(const c of requests)if(this.canCross(c)){c.crossing=makeCrossing(c);c.speed=Math.min(c.speed,CROSS_SPEED);}
    if(Math.floor(this.time)>this.lastSample){this.lastSample=Math.floor(this.time);this.history.push(this.metrics());if(this.history.length>120)this.history.shift();}
  }
  metrics():Metrics {
    const n=this.cars.length,pendingWait=this.pending.reduce((s,d)=>s+this.time-d.at,0);
    return {time:this.time,count:n,speed:n?this.cars.reduce((s,c)=>s+c.speed,0)/n*3.6:0,congestion:n?this.cars.filter(c=>c.speed<1).length/n*100:0,
      wait:this.completed?this.completedWait/this.completed:0,completed:this.completed,trip:this.completed?this.tripTotal/this.completed:0,
      pending:this.pending.length,generated:this.demands.length,totalWait:this.completedWait+pendingWait+this.cars.reduce((s,c)=>s+c.wait+c.entryWait,0),
      entryWait:this.completed?this.completedEntryWait/this.completed:0,unfinished:n+this.pending.length,reroutes:this.reroutes};
  }
}
export function compare(scenario:Scenario,seconds=180){return (['fixed','adaptive'] as Mode[]).map(mode=>{const sim=new Simulation(scenario,mode,2026);sim.demandUntil=seconds;for(let t=0;t<seconds*10;t++)sim.step(.1);return {mode,...sim.metrics()};});}
