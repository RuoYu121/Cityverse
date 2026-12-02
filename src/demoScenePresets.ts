// CV-28 one-click demo scenes. Every button fully configures the simulation for
// one presentation moment - no manual setup, no ordering requirements.
import {useCity} from './store';

export type DemoScene={
  id:string;title:string;blurb:string;
  kind:'sim'|'lab';
  apply?:()=>void;
  target?:string;
};

export function applySimScene(id:'daily'|'peak'|'closure'|'incident'){
  const {reset}=useCity.getState();
  // Demo scenes are self-contained presets: every knob is set explicitly so the
  // scene never depends on settings left over from a previous session.
  if(id==='daily'){
    reset('normal');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=true;
    useCity.setState({running:true,rate:1});
    return '日常运行已加载：自适应信号 + 潮汐需求，城市时间从 08:00 开始，全天约 5 分钟走完。';
  }
  if(id==='peak'){
    reset('peak');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=false;
    useCity.setState({running:true,rate:1});
    return '晚高峰已加载：发车密度约为日常的 3.6 倍，观察自适应信号与排队消散。';
  }
  if(id==='closure'){
    reset('normal');
    const sim=useCity.getState().sim;
    sim.mode='adaptive';sim.tidalDemand=false;
    sim.addEvent({key:'12-13',type:'closure',start:0,duration:240,speed:12});
    useCity.setState({running:true,rate:1});
    return '封路处置已加载：中央大道封路 4 分钟，切到路线面板或观察改道提示。';
  }
  reset('normal');
  const sim=useCity.getState().sim;
  sim.tidalDemand=false;
  sim.incidentOverride=true;
  useCity.setState({running:true,rate:1});
  return '预警限流已加载：中央东路限速生效，可在事件面板查看对照数据。';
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
