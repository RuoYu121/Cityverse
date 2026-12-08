// CV-28 one-click demo scenes. Every button fully configures the simulation for
// one presentation moment - no manual setup, no ordering requirements.
import {getCityScene} from './cityModels';
import {activeHeroNode, activeHeroRoad, activeIncidentLabel, activeIncidentRoads, names, nodes} from './network';
import {useCity} from './store';

export type DemoScene={
  id:string;title:string;blurb:string;
  kind:'sim'|'lab';
  apply?:()=>void;
  target?:string;
};

function focusEdge(key:string,offset:[number,number,number]=[48,46,62]){
  const [from,to]=key.split('-').map(Number);
  const a=nodes[from],b=nodes[to];
  if(!a||!b)return;
  const cx=(a.x+b.x)/2,cz=(a.z+b.z)/2;
  useCity.getState().focusCamera([cx+offset[0],offset[1],cz+offset[2]],[cx,2,cz]);
}

export function applySimScene(id:'daily'|'peak'|'closure'|'incident'){
  const {mapId,reset,setActiveDemo,focusCamera}=useCity.getState();
  const presets=getCityScene(mapId).cameraPresets;
  const [fromId,toId]=activeHeroRoad.split('-').map(Number);
  const roadLabel=`${names[fromId]} → ${names[toId]} [${activeHeroRoad}]`;
  // Demo scenes are self-contained presets: every knob is set explicitly so the
  // scene never depends on settings left over from a previous session.
  if(id==='daily'){
    reset('normal');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=true;
    useCity.setState({running:true,rate:1});
    setActiveDemo({id:'daily',title:'▶ 日常运行',subtitle:'自适应信号 + 潮汐需求，观察全城昼夜车流演化'});
    focusCamera(presets.perspective.pos,presets.perspective.target);
    return '日常运行已加载：自适应信号 + 潮汐需求，城市时间从 08:00 开始，全天约 5 分钟走完。';
  }
  if(id==='peak'){
    reset('peak');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=false;
    useCity.setState({running:true,rate:1,heatmap3D:true});
    setActiveDemo({id:'peak',title:'▲ 晚高峰压力',subtitle:'发车密度 3.6× + 开启 3D 拥堵热力，观察自适应信号排队消散',focusNode:activeHeroNode});
    focusCamera(presets.closeup.pos,presets.closeup.target);
    return '晚高峰已加载：发车密度约为日常的 3.6 倍，观察自适应信号与排队消散。';
  }
  if(id==='closure'){
    reset('normal');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=false;
    sim.addEvent({key:activeHeroRoad,type:'closure',start:0,duration:240,speed:12});
    useCity.setState({running:true,rate:1,selectedRoad:activeHeroRoad,selected:activeHeroNode});
    setActiveDemo({id:'closure',title:'⛔ 主干道封路处置',subtitle:`${roadLabel} 封路 4 分钟，触发红白路障与动态改道`,focusRoad:activeHeroRoad,focusNode:activeHeroNode});
    focusEdge(activeHeroRoad,[42,42,56]);
    return `封路处置已加载：${activeIncidentLabel}封路 4 分钟，切到路线面板或观察改道提示。`;
  }
  reset('normal');
  const sim=useCity.getState().sim;
  sim.tidalDemand=false;
  sim.incidentOverride=true;
  useCity.setState({running:true,rate:1,selectedRoad:activeHeroRoad,selected:activeHeroNode});
  setActiveDemo({id:'incident',title:'⚠ 突发限速预警',subtitle:`${activeIncidentLabel}双向 [${activeIncidentRoads[0]} / ${activeIncidentRoads[1]}] 限速 6.5 km/h，周边路口协同改道`,focusRoad:activeHeroRoad,focusNode:activeHeroNode});
  focusEdge(activeHeroRoad,[46,44,58]);
  return `预警限流已加载：${activeIncidentLabel}限速生效，可在事件面板查看对照数据。`;
}

export function openLabSection(target:string){
  useCity.setState({labOpen:true});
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
  {id:'closure',title:'⛔ 封路处置',blurb:'主干道封路 4 分钟，展示动态改道与恢复过程。',kind:'sim'},
  {id:'incident',title:'⚠ 预警限流',blurb:'中央东路限速注入，配合事件对照数据讲解。',kind:'sim'},
  {id:'corridor',title:'🔬 走廊试点',blurb:'跳转到算法实验的三路口走廊策略对照。',kind:'lab',target:'details#corridor-pilot'},
  {id:'forecast',title:'📈 回堵预测',blurb:'跳转到 20 秒回堵预警：先看预测，再揭晓仿真结果。',kind:'lab',target:'details#corridor-forecast'},
];
