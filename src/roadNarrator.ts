// CV-27 natural-language traffic narration. Template-based, read-only over the
// simulation: the kernel never imports this module, so the whole feature can be
// removed by deleting this file, RoadNarrator.tsx and its single mount in App.tsx.
import {activeEvent} from './trafficEvents';
import {clockHourAt,formatDayTime} from './dayCycle';
import {activeIncidentLabel,names,nodes,road} from './network';
import type {Simulation} from './simulation';

export const NARRATOR_INTERVAL=30;
const roadName=(key:string)=>{const [a,b]=key.split('-').map(Number);return `${names[a]} → ${names[b]}`;};

export function describeTraffic(sim:Simulation):string[]{
  const m=sim.metrics();
  const lines:string[]=[];
  lines.push(`城市时间 ${formatDayTime(clockHourAt(sim.time))}：在途 ${m.count} 辆，平均车速 ${m.speed.toFixed(1)} km/h，低速占比 ${m.congestion.toFixed(0)}%，平均等待 ${m.wait.toFixed(1)} 秒。`);
  if(m.congestion>=35)lines.push('路网明显拥堵，主要路口的排队正在加深，建议关注信号放行与下游空间。');
  let best=-1,bestTotal=0,bestQueues:[number,number]=[0,0];
  for(const i of nodes.keys()){
    const q=sim.queues(i),total=q[0]+q[1];
    if(total>bestTotal){bestTotal=total;best=i;bestQueues=[q[0],q[1]];}
  }
  if(best>=0&&bestTotal>=3)lines.push(`排队最长的路口是「${names[best]}」：A 组 ${bestQueues[0]} 辆、B 组 ${bestQueues[1]} 辆。`);
  for(const e of sim.events){
    if(e.endedAt===undefined&&activeEvent(e,sim.time)){
      lines.push(e.type==='closure'
        ?`路段 ${roadName(e.key)} 封路，受影响车辆正在动态绕行。`
        :`路段 ${roadName(e.key)} 限速至 ${e.speed} km/h，通行能力下降。`);
    }
  }
  if(sim.incidentOverride)lines.push(`${activeIncidentLabel}预警限流生效中，请留意入口排队。`);
  if(sim.backpressureHolds>0)lines.push(`发车背压已暂缓 ${sim.backpressureHolds} 次出行需求：路网接近承载上限，新需求正在入口排队等待空位。`);
  if(m.pending>0&&sim.backpressureHolds===0)lines.push(`另有 ${m.pending} 辆车在入口等待放行。`);
  const reroute=sim.rerouteLog[0];
  if(reroute&&sim.time-reroute.time<60){
    lines.push(`最近一次改道发生在 ${sim.time-reroute.time<1?'刚刚':`${(sim.time-reroute.time).toFixed(0)} 秒前`}：车辆 #${reroute.carId} ${reroute.cause==='closure'?'因封路':'因拥堵代价改善'}切换了路线。`);
  }
  return lines.slice(0,6);
}
