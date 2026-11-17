export type Scenario = 'normal' | 'peak' | 'incident';
export type Mode = 'fixed' | 'adaptive';
export const nodes = Array.from({length:25},(_,id)=>({id,x:(id%5-2)*40,z:(Math.floor(id/5)-2)*40}));
export const edges = nodes.flatMap(n=>nodes.filter(m=>Math.abs(n.x-m.x)+Math.abs(n.z-m.z)===40).map(m=>({from:n.id,to:m.id,key:`${n.id}-${m.id}`})));
export const names = ['西北入口','北部商务区','科技大道北','公共服务北','东北入口','西部商务区','商业中心','创新路口','市民广场','东部服务区','西城入口','中央西路','城市中枢','中央东路','东城入口','西部产业区','智造园区','生态大道','滨水公园','东部生态区','西南入口','产业大道南','南城入口','绿地南路','东南入口'];
export function astar(start:number,end:number,weights:Record<string,number>={}) {
  if(!nodes[start] || !nodes[end]) return [];
  const open=new Set([start]),g=new Map([[start,0]]),prev=new Map<number,number>();
  const h=(i:number)=>(Math.abs(nodes[i].x-nodes[end].x)+Math.abs(nodes[i].z-nodes[end].z))/40;
  while(open.size){
    const u=[...open].sort((a,b)=>(g.get(a)!+h(a))-(g.get(b)!+h(b)))[0];
    if(u===end){const path=[u];while(prev.has(path[0]))path.unshift(prev.get(path[0])!);return path;}
    open.delete(u);
    for(const e of edges.filter(e=>e.from===u)){
      const cost=weights[e.key]??1;
      if(!Number.isFinite(cost))continue;
      const tentative=g.get(u)!+Math.max(1,cost);
      if(tentative<(g.get(e.to)??Infinity)){g.set(e.to,tentative);prev.set(e.to,u);open.add(e.to);}
    }
  }return [];
}
export type Car={id:number;path:number[];leg:number;p:number;speed:number;wait:number;born:number};
export type Signal={axis:0|1;elapsed:number;clearance:number};
export type Metrics={time:number;count:number;speed:number;congestion:number;wait:number;completed:number;trip:number;rejected:number};
export class Simulation {
  cars:Car[]=[];signals:Signal[]=nodes.map((_,i)=>({axis:(i%2) as 0|1,elapsed:0,clearance:0}));
  time=0;completed=0;completedWait=0;tripTotal=0;rejected=0;nextSpawn=0;serial=0;seed:number;history:Metrics[]=[];lastSample=-1;
  constructor(public scenario:Scenario='normal',public mode:Mode='adaptive',seed=2026){this.seed=seed;}
  random(){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return this.seed/4294967296;}
  key(c:Car){return `${c.path[c.leg]}-${c.path[c.leg+1]}`;}
  incident(key:string){return this.scenario==='incident' && (key==='12-13'||key==='13-12');}
  occupancy(){const counts:Record<string,number>={};for(const c of this.cars)counts[this.key(c)]=(counts[this.key(c)]??0)+1;return counts;}
  weights(){const counts=this.occupancy();return Object.fromEntries(edges.map(e=>[e.key,1+(counts[e.key]??0)*.5+(this.incident(e.key)?12:0)]));}
  queues(id:number){const q=[0,0];for(const c of this.cars){if(c.path[c.leg+1]===id&&c.speed<1){const a=nodes[c.path[c.leg]],b=nodes[id];q[a.z===b.z?0:1]++;}}return q;}
  step(dt:number){
    if(dt<=0||dt>.1)throw new Error('Use a fixed step of at most 0.1 seconds');
    this.time+=dt;
    for(let i=0;i<25;i++){
      const s=this.signals[i];
      if(s.clearance>0){s.clearance=Math.max(0,s.clearance-dt);if(s.clearance===0){s.axis=s.axis===0?1:0;s.elapsed=0;}continue;}
      s.elapsed+=dt;const q=this.queues(i);
      const change=this.mode==='fixed'?s.elapsed>=18:s.elapsed>=30||(s.elapsed>=8&&q[1-s.axis]>q[s.axis]+1)||(s.elapsed>=14&&q[s.axis]===0&&q[1-s.axis]>0);
      if(change)s.clearance=2;
    }
    if(this.time>=this.nextSpawn){
      this.nextSpawn+=this.scenario==='normal'?.75:.28;
      const start=Math.floor(this.random()*25);let end=Math.floor(this.random()*24);if(end>=start)end++;
      const path=astar(start,end,this.weights());const key=`${path[0]}-${path[1]}`;
      if(path.length>1&&this.cars.length<300&&!this.cars.some(c=>this.key(c)===key&&c.p<.15))this.cars.push({id:this.serial++,path,leg:0,p:0,speed:0,wait:0,born:this.time});else this.rejected++;
    }
    const lanes=new Map<string,Car[]>();for(const c of this.cars){const key=this.key(c);if(!lanes.has(key))lanes.set(key,[]);lanes.get(key)!.push(c);}
    const done=new Set<number>();
    // Per-lane front-to-back update: retain a minimum five metre following gap.
    for(const [key,lane] of lanes){lane.sort((a,b)=>b.p-a.p);let front=Infinity;
      for(const c of lane){
        const a=nodes[c.path[c.leg]],b=nodes[c.path[c.leg+1]],s=this.signals[b.id];
        const axis=a.z===b.z?0:1;const green=s.clearance===0&&s.axis===axis;
        let limit=Math.min(1,front-.125);if(!green&&c.p<=.87)limit=Math.min(limit,.87);
        const hasNext=c.leg<c.path.length-2;
        if(hasNext){const next=`${c.path[c.leg+1]}-${c.path[c.leg+2]}`;if(this.cars.some(o=>o!==c&&this.key(o)===next&&o.p<.15))limit=Math.min(limit,.98);}
        const old=c.p;const vmax=this.incident(key)?1.8:10;
        c.p=Math.max(old,Math.min(limit,old+vmax*dt/40));c.speed=(c.p-old)*40/dt;
        if(c.speed<1)c.wait+=dt;
        front=c.p;
        if(c.p>=1){if(hasNext){c.leg++;c.p=0;}else{done.add(c.id);this.completed++;this.completedWait+=c.wait;this.tripTotal+=this.time-c.born;}}
      }
    }
    this.cars=this.cars.filter(c=>!done.has(c.id));
    if(Math.floor(this.time)>this.lastSample){this.lastSample=Math.floor(this.time);this.history.push(this.metrics());if(this.history.length>120)this.history.shift();}
  }
  metrics():Metrics {const n=this.cars.length;return {time:this.time,count:n,speed:n?this.cars.reduce((s,c)=>s+c.speed,0)/n*3.6:0,congestion:n?this.cars.filter(c=>c.speed<1).length/n*100:0,wait:this.completed?this.completedWait/this.completed:0,completed:this.completed,trip:this.completed?this.tripTotal/this.completed:0,rejected:this.rejected};}
}
export function compare(scenario:Scenario,seconds=180){return (['fixed','adaptive'] as Mode[]).map(mode=>{const sim=new Simulation(scenario,mode,2026);for(let t=0;t<seconds*10;t++)sim.step(.1);return {mode,...sim.metrics()};});}
