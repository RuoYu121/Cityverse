// CV-28 one-click demo scenes. Every button fully configures the simulation for
// one presentation moment - no manual setup, no ordering requirements.
import {getCityScene} from './cityModels';
import {
  activeClosureCorridorRoads,
  activeHeroNode,
  activeHeroRoad,
  activeIncidentLabel,
  activeIncidentRoads,
  activeWarningCorridorRoads,
  names,
  nodes,
} from './network';
import {useCity} from './store';

export type DemoScene={
  id:string;title:string;blurb:string;
  kind:'sim'|'lab';
  apply?:()=>void;
  target?:string;
};

function focusCorridor(keys:string[],offset:[number,number,number]=[95,105,125]){
  const pts:Array<{x:number;z:number}>=[];
  const seen=new Set<number>();
  for(const key of keys){
    const [from,to]=key.split('-').map(Number);
    for(const id of [from,to]){
      if(seen.has(id))continue;
      const node=nodes[id];
      if(node){seen.add(id);pts.push(node);}
    }
  }
  if(!pts.length)return;
  const cx=pts.reduce((s,p)=>s+p.x,0)/pts.length;
  const cz=pts.reduce((s,p)=>s+p.z,0)/pts.length;
  useCity.getState().focusCamera([cx+offset[0],offset[1],cz+offset[2]],[cx,4,cz]);
}

export function applySimScene(id:'daily'|'peak'|'closure'|'incident'){
  const {mapId,reset,setActiveDemo,focusCamera,pulseMapAt,dayElapsed,daylightMode}=useCity.getState();
  const presets=getCityScene(mapId).cameraPresets;
  const heroNode=nodes[activeHeroNode];
  // Demo scenes are self-contained presets: every knob is set explicitly so the
  // scene never depends on settings left over from a previous session.
  if(id==='daily'){
    reset('normal');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=true;
    useCity.setState({running:true,rate:1});
    setActiveDemo({id:'daily',title:'▶ 日常运行',subtitle:'自适应信号 + 潮汐需求，观察全城昼夜车流演化'});
    focusCamera(presets.perspective.pos,presets.perspective.target);
    if(heroNode)pulseMapAt(heroNode.x,heroNode.z,'#10b981');
    return '日常运行已加载：自适应信号 + 潮汐需求，城市时间从 08:00 开始，全天约 5 分钟走完。';
  }
  if(id==='peak'){
    reset('peak');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=false;
    useCity.setState({running:true,rate:1,heatmap3D:true,dayElapsed,daylightMode});
    setActiveDemo({id:'peak',title:'▲ 晚高峰压力',subtitle:'发车密度 3.6× + 开启 3D 拥堵热力，观察自适应信号排队消散',focusNode:activeHeroNode});
    focusCamera(presets.closeup.pos,presets.closeup.target);
    if(heroNode)pulseMapAt(heroNode.x,heroNode.z,'#f59e0b');
    return '晚高峰已加载：发车密度约为日常的 3.6 倍，观察自适应信号与排队消散。';
  }
  if(id==='closure'){
    reset('normal');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=false;
    for(const key of activeClosureCorridorRoads){
      sim.addEvent({key,type:'closure',start:0,duration:240,speed:12});
    }
    const segmentCount=Math.max(1,Math.round(activeClosureCorridorRoads.length/2));
    useCity.setState({running:true,rate:1,selectedRoad:activeHeroRoad,selected:activeHeroNode,dayElapsed,daylightMode});
    setActiveDemo({
      id:'closure',
      title:'⛔ 主干走廊联合封路',
      subtitle:`${activeIncidentLabel}等 ${segmentCount} 段双向主干道同步封控 4 分钟（共 ${activeClosureCorridorRoads.length} 条车道），触发红白路障、警示信标与全网动态改道`,
      focusRoad:activeHeroRoad,
      focusNode:activeHeroNode,
    });
    focusCorridor(activeClosureCorridorRoads,mapId==='zhujiang'?[125,132,168]:[78,82,98]);
    if(heroNode)pulseMapAt(heroNode.x,heroNode.z,'#f43f5e');
    return `联合封路已加载：${activeIncidentLabel}等 ${segmentCount} 段双向主干道同步封控 4 分钟，可在 3D/2D 视图观察路障与全网改道。`;
  }
  reset('normal');
  const sim=useCity.getState().sim;
  sim.tidalDemand=false;
  sim.incidentOverride=true;
  const extraKeys=activeWarningCorridorRoads.filter(k=>!activeIncidentRoads.includes(k));
  for(const key of extraKeys){
    sim.addEvent({key,type:'speed',start:0,duration:240,speed:6.5});
  }
  const warnSegs=1+Math.round(extraKeys.length/2);
  const allWarnKeys=[...activeIncidentRoads,...extraKeys];
  useCity.setState({running:true,rate:1,selectedRoad:activeHeroRoad,selected:activeHeroNode,dayElapsed,daylightMode});
  setActiveDemo({
    id:'incident',
    title:'⚠ 走廊预警限流',
    subtitle:`${activeIncidentLabel}及周边共 ${warnSegs} 段双向主干道联动限速 6.5 km/h（${names[activeHeroNode]}周边），触发协同改道`,
    focusRoad:activeHeroRoad,
    focusNode:activeHeroNode,
  });
  focusCorridor(allWarnKeys,mapId==='zhujiang'?[118,126,162]:[76,80,96]);
  if(heroNode)pulseMapAt(heroNode.x,heroNode.z,'#f59e0b');
  return `走廊限流已加载：${activeIncidentLabel}及周边 ${warnSegs} 段双向主干道联动限速生效，可在事件面板查看对照数据。`;
}

export function openLabSection(target:string){
  const id=target.replace(/^details#/,'');
  const heroNode=nodes[activeHeroNode];
  useCity.setState(s=>({
    labOpen:true,
    labTarget:id,
    labTargetNonce:s.labTargetNonce+1,
    ...(heroNode?{mapFocusPulse:{x:heroNode.x,z:heroNode.z,color:'#0ea5e9',nonce:(s.mapFocusPulse?.nonce??0)+1}}:{}),
  }));
  const tryScroll=(attempts:number)=>{
    const el=document.querySelector<HTMLElement>(target);
    if(el){
      if(el instanceof HTMLDetailsElement)el.open=true;
      el.scrollIntoView({behavior:'smooth',block:'start'});
    }else if(attempts>0)setTimeout(()=>tryScroll(attempts-1),200);
  };
  setTimeout(()=>tryScroll(15),300);
}

export const DEMO_SCENES:DemoScene[]=[
  {id:'daily',title:'▶ 日常运行',blurb:'自适应信号 + 潮汐需求，一键从零开始整天运行。',kind:'sim'},
  {id:'peak',title:'▲ 晚高峰',blurb:'高密度出行压力测试，适合展示自适应信号的价值。',kind:'sim'},
  {id:'closure',title:'⛔ 封路处置',blurb:'核心主干走廊多路段同步封控 4 分钟，展示重型路障与全网动态改道。',kind:'sim'},
  {id:'incident',title:'⚠ 预警限流',blurb:'核心走廊多路段联动限速 6.5 km/h，配合事件对照数据讲解。',kind:'sim'},
  {id:'corridor',title:'🔬 走廊试点',blurb:'跳转到算法实验的三路口走廊策略对照。',kind:'lab',target:'details#corridor-pilot'},
  {id:'forecast',title:'📈 回堵预测',blurb:'跳转到 20 秒回堵预警：先看预测，再揭晓仿真结果。',kind:'lab',target:'details#corridor-forecast'},
];
