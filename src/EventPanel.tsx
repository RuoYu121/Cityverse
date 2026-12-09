import {useMemo,useRef,useState} from 'react';
import {NETWORK_VERSION, activeClosureCorridorRoads, activeIncidentLabel} from './network';
import {useCity} from './store';
import {edges,names} from './simulation';
import {activeEvent,type EventConfig,type EventSpec} from './trafficEvents';
import {captureScenario,importScenario} from './scenarioConfig';
import {demandPreset,summarizeDemandSchedule,type DemandPreset} from './demandSchedule';
const roadName=(key:string)=>{const [a,b]=key.split('-').map(Number);return `${names[a]} → ${names[b]}`;};
const clock=(t:number)=>`${Math.floor(t/60)}:${Math.floor(t%60).toString().padStart(2,'0')}`;
const movementMix=(moves:ReturnType<typeof summarizeDemandSchedule>[number]['movements'])=>{
 const total=moves.straight+moves.left+moves.right+moves.uturn;
 if(!total)return '无固定路线转向样本';
 const part=(value:number)=>`${(value/total*100).toFixed(0)}%`;
 return `直行 ${part(moves.straight)} · 左转 ${part(moves.left)} · 右转 ${part(moves.right)} · 掉头 ${part(moves.uturn)}`;
};
export default function EventPanel(){
 const {sim,selectedRoad,tick}=useCity(),[kind,setKind]=useState<'speed'|'closure'>('speed'),[speed,setSpeed]=useState('12'),[duration,setDuration]=useState('60'),[delay,setDelay]=useState('0'),[bidirectional,setBidirectional]=useState(true),[error,setError]=useState(''),[loaded,setLoaded]=useState(''),input=useRef<HTMLInputElement>(null);
 const active=sim.activeEvents(selectedRoad),count=sim.occupancy()[selectedRoad]??0,baseline=active.find(e=>e.baseline)?.baseline,current=sim.metrics();
 const hasActiveEvents=sim.activeEvents().length>0||Boolean(sim.incidentOverride);
 const [preset,setPreset]=useState<DemandPreset>('tidal');
 const demandBands=useMemo(()=>{const schedule=sim.snapshotDemandSchedule();return schedule?summarizeDemandSchedule(schedule):[];},[sim]);
 function applyConfig(config:EventConfig){
  const next=importScenario(config);
  useCity.setState({sim:next,route:[],revision:0,dayElapsed:0,daylightMode:'auto',selectedRoad:config.events[0]?.key??selectedRoad});
 }
 function applyDemand(){
  try{
   const config=captureScenario(sim),schedule=demandPreset(preset,config.seed);
   applyConfig({...config,demandSchedule:schedule});
   setLoaded(`已加载 ${schedule.departures.length} 条出行记录，仿真从 0 秒开始。`);
   setError('');
  }catch(e){setError(e instanceof Error?e.message:'无法加载出行计划');}
 }
 function add(){
  try{
   const seconds=Number(duration),wait=Number(delay),limit=Number(speed);
   if(!Number.isFinite(wait)||wait<0||wait>86400)throw Error('开始延迟须在 0–86400 秒之间');
   const keys=[selectedRoad];
   if(bidirectional){
    const [a,b]=selectedRoad.split('-');
    const rev=`${b}-${a}`;
    if(edges.some(e=>e.key===rev))keys.push(rev);
   }
   for(const key of keys){
    const spec:EventSpec={key,type:kind,start:sim.time+wait,duration:seconds,speed:kind==='speed'?limit:12};
    sim.addEvent(spec);
   }
   setError('');setLoaded('');tick();
   useCity.getState().focusRoadIn3D(selectedRoad,kind==='closure'?'#fb7185':'#f59e0b');
  }catch(e){setError(e instanceof Error?e.message:'事件参数无效');}
 }
 function addCorridorClosure(){
  try{
   const seconds=Number(duration),wait=Number(delay);
   if(!Number.isFinite(wait)||wait<0||wait>86400)throw Error('开始延迟须在 0–86400 秒之间');
   for(const key of activeClosureCorridorRoads){
    sim.addEvent({key,type:'closure',start:sim.time+wait,duration:seconds,speed:12});
   }
   const segs=Math.max(1,Math.round(activeClosureCorridorRoads.length/2));
   setError('');
   setLoaded(`已联动封控 ${activeIncidentLabel}等 ${segs} 段双向主干道。`);
   tick();
   useCity.getState().focusRoadIn3D(activeClosureCorridorRoads[0]??selectedRoad,'#fb7185');
  }catch(e){setError(e instanceof Error?e.message:'封路参数无效');}
 }
 function clearAllEvents(){
  for(const e of sim.events){if(e.endedAt===undefined)sim.endEvent(e.id);}
  sim.incidentOverride=false;
  setError('');
  setLoaded('已解除全部道路事件。');
  tick();
 }
 function exportConfig(){const config=captureScenario(sim);const url=URL.createObjectURL(new Blob([JSON.stringify(config,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='cityverse-scenario.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function importConfig(file:File){try{if(file.size>4*1024*1024)throw Error('配置文件超过 4 MiB');const config=JSON.parse(await file.text()) as EventConfig;applyConfig(config);setError('');setLoaded(config.networkVersion===NETWORK_VERSION?'配置已加载，仿真从 0 秒开始。':'旧配置已迁移到不规则路网，从 0 秒开始；道路位置和长度已变化，结果不可与旧路网直接比较。');}catch(e){setError(e instanceof Error?e.message:'无法读取配置');}finally{if(input.current)input.current.value='';}}
 return <details className="settings event-panel"><summary>交通事件 <span>＋</span></summary><div className="settings-content"><p className="hint">点击城市道路或选择方向；操作即同步定位三维路段。</p><label className="setting-label">路段方向<select aria-label="路段方向" value={selectedRoad} onChange={e=>useCity.getState().focusRoadIn3D(e.target.value,'#0ea5e9')}>{edges.map(e=><option key={e.key} value={e.key}>{roadName(e.key)}</option>)}</select></label><div className="road-summary"><span>在途 <b>{count} 辆</b></span><span>状态 <b>{active.some(e=>e.type==='closure')?'封闭':active.length?'限速':sim.incident(selectedRoad)?'场景限速':'正常'}</b></span></div><div className="segmented"><button className={kind==='speed'?'active':''} onClick={()=>setKind('speed')}>限速</button><button className={kind==='closure'?'active':''} onClick={()=>setKind('closure')}>封路</button></div><div className="event-inputs">{kind==='speed'&&<label>限速 km/h<input aria-label="限速 km/h" type="number" min="1" max="36" value={speed} onChange={e=>setSpeed(e.target.value)}/></label>}<label>持续秒数<input aria-label="持续秒数" type="number" min="1" max="86400" value={duration} onChange={e=>setDuration(e.target.value)}/></label><label>延迟秒数<input aria-label="延迟秒数" type="number" min="0" max="86400" value={delay} onChange={e=>setDelay(e.target.value)}/></label></div><label className="event-bidir-check"><input type="checkbox" checked={bidirectional} onChange={e=>setBidirectional(e.target.checked)}/>双向同时生效</label><button className="primary event-submit" onClick={add}>添加交通事件</button><div className="event-corridor-actions"><button onClick={addCorridorClosure}>⛔ 一键封控主干走廊</button>{hasActiveEvents&&<button onClick={clearAllEvents}>解除全部事件</button>}</div><p className="hint">封路禁止新车进入，已进入或获得路口许可的车辆继续驶离。重置或切换场景会清除事件。</p>{error&&<p className="event-error" role="alert">{error}</p>}{loaded&&<p className="hint" role="status">{loaded}</p>}<div className="event-actions"><label>出行预设<select aria-label="出行预设" value={preset} onChange={e=>setPreset(e.target.value as DemandPreset)}><option value="tidal">潮汐出行</option><option value="event">活动散场</option><option value="turns">混合转向</option></select></label><button onClick={applyDemand}>加载出行预设</button></div>{demandBands.length>0&&<details className="reroute-details"><summary>出行计划分段</summary><div className="table-scroll"><table aria-label="出行计划分段"><thead><tr><th>时段（秒）</th><th>出发</th><th>按策略寻路</th><th>固定路径转向比例</th></tr></thead><tbody>{demandBands.map(band=><tr key={band.start}><td>{band.start}–{band.end}</td><td>{band.departures}</td><td>{band.freeRoute}</td><td>{movementMix(band.movements)}</td></tr>)}</tbody></table></div></details>}<div className="event-actions"><button onClick={exportConfig}>导出场景配置</button><button onClick={()=>input.current?.click()}>导入并重置</button><input ref={input} type="file" accept="application/json,.json" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void importConfig(file);}}/></div><p className="hint">配置包含场景、策略、种子和事件；导入会从 0 秒重新仿真，不保留当前车辆状态。</p>{baseline&&<div className="event-compare"><strong>事件前 / 当前 · 全路网</strong><span>平均车速 {baseline.speed.toFixed(1)} → {current.speed.toFixed(1)} km/h</span><span>在途车辆 {baseline.count} → {current.count} 辆</span><small>对照为事件开始前后的快照，包含其他交通变化，不代表事件因果效果。</small></div>}<div className="event-timeline"><h4>事件时间线</h4>{sim.events.length===0?<p className="hint">暂无自定义事件</p>:sim.events.slice().reverse().map(e=>{const status=e.endedAt!==undefined?(e.reason==='manual'?'已解除':'已结束'):activeEvent(e,sim.time)?'进行中':'待开始';return <div className="event-row" key={e.id}><div className="event-row-focus" onClick={()=>useCity.getState().focusRoadIn3D(e.key,e.type==='closure'?'#fb7185':'#f59e0b')}><strong>{e.type==='closure'?'封路':`限速 ${e.speed} km/h`} · {status}</strong><small>{roadName(e.key)}<br/>{clock(e.start)} — {clock(e.endedAt??e.start+e.duration)}</small></div>{e.endedAt===undefined&&<button onClick={()=>{sim.endEvent(e.id);tick();}}>{sim.time+1e-8<e.start?'取消':'解除'}</button>}</div>;})}</div></div></details>;
}
