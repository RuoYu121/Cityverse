import {Component, lazy, memo, Suspense, useEffect, useState, type ReactNode} from 'react';
import {useShallow} from 'zustand/react/shallow';
import {dayAtmosphere, dayState} from './dayCycle';
import {applySimScene} from './demoScenePresets';
import EventPanel from './EventPanel';
import DemoScenes from './DemoScenes';
import NarratorPanel from './NarratorPanel';
import TrafficTrend from './TrafficTrend';
import TrafficMap2D from './TrafficMap2D';
import VehicleInspection from './VehicleInspection';
import {junctionDiagnostics} from './junctionDiagnostics';
import RouteComparison, {type RouteSnapshot} from './RouteComparison';
import {activeDefaultRoute, activeHeroRoad, activeIncidentLabel, edges, getNetworkMeta, laneAxis, searchRoute} from './network';
import type {MapId} from './maps/types';
import {followingLabels} from './following';
import {liveRoutingLabels} from './routingLabels';
import {useCity, type UiTheme} from './store';
import FancySelect from './FancySelect';
import {names, nodes, routeDistance, type AdmissionAttempt, type AdmissionReason, type Movement, type Routing, type Scenario} from './simulation';

const City = lazy(() => import('./City'));
const ResearchLab = lazy(() => import('./ResearchLab'));
const AllTrajectoriesView = lazy(() => import('./AllTrajectoriesView'));
const scenarioLabels: Record<Scenario, string> = {normal:'日常交通', peak:'早晚高峰', incident:'突发拥堵'};
const denialLabels: Record<AdmissionReason, string> = {
  red:'红灯', yellow:'黄灯禁入', 'all-red':'等待全红清空', conflict:'路口轨迹冲突', yield:'让行保护转向',
  metered:'预警限流',
  'exit-closed':'出口封闭', 'exit-reserved':'出口已预留', 'exit-entrance':'出口入口受阻', 'exit-full':'出口容量不足',
};
const movementLabels: Record<Movement, string> = {straight:'直行', left:'左转', right:'右转', uturn:'掉头'};

class SceneBoundary extends Component<{children: ReactNode; fallback: ReactNode; onFailure: () => void}, {failed: boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function Header({onReset}: {onReset: () => void}) {
  const mapId = useCity(s => s.mapId);
  const uiTheme = useCity(s => s.uiTheme);
  const running = useCity(s => s.running);
  const rate = useCity(s => s.rate);
  const elapsed = useCity(s => Math.floor(s.sim.time));
  const clock = [Math.floor(elapsed/60), elapsed%60].map(n => String(n).padStart(2,'0')).join(':');
  const subtitle = getNetworkMeta(mapId).subtitle;
  return <header className="clean-header"><div className="brand"><span className="logo">C<span>V</span></span><div><h1>CITYVERSE</h1><p>{subtitle}</p></div></div>
    <div className="map-switcher" role="group" aria-label="城市地图切换">
      {(['zhujiang', 'organic'] as MapId[]).map(id => (
        <button
          key={id}
          className={mapId === id ? 'active' : ''}
          aria-pressed={mapId === id}
          onClick={() => useCity.getState().setMap(id)}
        >
          {id === 'zhujiang' ? '🌆 广州珠江新城 CBD' : '🏝 经典滨海岛城'}
        </button>
      ))}
    </div>
    <div className="theme-switcher" role="group" aria-label="界面主题">
      {(
        [
          ['light', '☀️ 浅色'],
          ['dark', '🌙 深色'],
          ['auto', '🌓 随昼夜'],
        ] as Array<[UiTheme, string]>
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={uiTheme === id ? 'active' : ''}
          aria-pressed={uiTheme === id}
          onClick={() => useCity.getState().setUiTheme(id)}
        >
          {label}
        </button>
      ))}
    </div>
    <div className="header-right"><div className="status"><i/> {running?'仿真运行':'仿真暂停'} <b>{clock}</b></div>
      <div className="controls"><button className="run-button" onClick={()=>useCity.setState({running:!running})}>{running?'Ⅱ 暂停':'▷ 继续'}</button>
        <FancySelect
          ariaLabel="仿真速度"
          compact
          value={rate}
          options={[
            {value: 1, label: '1× 速度'},
            {value: 2, label: '2× 速度'},
            {value: 4, label: '4× 速度'},
          ]}
          onChange={v => useCity.setState({rate: v})}
        />
        <button onClick={onReset}>↻ 重置</button>
      </div>
    </div>
  </header>;
}

const TrafficViews = memo(function TrafficViews({start, end, reducedMotion, onToggleReducedMotion}: {start: number; end: number; reducedMotion: boolean; onToggleReducedMotion: (v: boolean) => void}) {
  const replay = useCity(s => s.replay);
  const theaterMode = useCity(s => s.theaterMode);
  const hudHidden = useCity(s => s.hudHidden);
  const recordingFrame169 = useCity(s => s.recordingFrame169);
  const running = useCity(s => s.running);
  const count = useCity(s => (s.replay?.frame.metrics ?? s.sim.history.at(-1))?.count ?? s.sim.cars.length);
  const elapsed = useCity(s => Math.floor(s.sim.time));
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<'3d' | '2d' | 'trajectories'>('3d');
  const [lowQuality, setLowQuality] = useState(false);
  const map = <TrafficMap2D start={start} end={end}/>;
  function show3D(low: boolean) {
    if (failed) setRetry(n => n+1);
    setFailed(false);
    setView('3d');
    setLowQuality(low);
  }
  function jumpTo3DVehicle(carId: number) {
    const state = useCity.getState();
    state.selectVehicle(carId);
    state.setFollowing(true);
    setView('3d');
  }
  const clock = [Math.floor(elapsed/60), elapsed%60].map(n => String(n).padStart(2,'0')).join(':');
  return <>
    <div className="traffic-view-bar" role="group" aria-label="交通视图">
      <button aria-pressed={view==='3d'&&!lowQuality&&!failed} onClick={() => show3D(false)}>3D 城市</button>
      <button aria-pressed={view==='2d'||failed} onClick={() => {setView('2d');setFailed(false);}}>2D 路网</button>
      <button aria-pressed={view==='trajectories'} onClick={() => setView('trajectories')}>🗺 全城轨迹</button>
      <button aria-pressed={view==='3d'&&lowQuality&&!failed} onClick={() => show3D(true)}>低画质 3D</button>
      {view==='3d'&&!failed && <button className="theater-toggle" aria-pressed={theaterMode} onClick={() => useCity.getState().setTheaterMode(!theaterMode)} title="进入全屏沉浸展示（F 全屏 / Esc 退出）">⛶ 沉浸全屏</button>}
      <label className="traffic-motion"><input type="checkbox" checked={reducedMotion} onChange={e => onToggleReducedMotion(e.target.checked)}/>减少动态效果</label>
    </div>
    <div className={`${view!=='3d'?'scene showing-map':'scene'}${theaterMode?' is-theater':''}${hudHidden?' is-hud-hidden':''}${recordingFrame169&&view==='3d'&&!theaterMode?' is-169-frame':''}`}>
      {theaterMode && <div className="theater-hud-top">
        <div className="theater-pill">
          <span className="live-dot"/>
          <strong>CITYVERSE</strong>
          <span>{running?'运行中':'已暂停'} · {clock}</span>
          <span>在途 {count.toFixed(0)} 辆</span>
        </div>
        <div className="theater-actions">
          <button onClick={() => useCity.setState({running: !running})}>{running?'Ⅱ 暂停':'▷ 继续'}</button>
          <button onClick={() => useCity.getState().setHudHidden(!hudHidden)} title="快捷键 H">{hudHidden?'显隐控件 (H)':'隐藏控件 (H)'}</button>
          <button onClick={() => useCity.getState().setTheaterMode(false)} title="快捷键 Esc">✕ 退出全屏</button>
        </div>
      </div>}
      {hudHidden && theaterMode && <button className="hud-restore-chip" onClick={() => useCity.getState().setHudHidden(false)}>按 H 恢复界面</button>}
      {view==='trajectories' ? (
        <Suspense fallback={<p className="scene-loading" role="status">正在加载全城轨迹总览…</p>}>
          <AllTrajectoriesView onJumpTo3D={jumpTo3DVehicle}/>
        </Suspense>
      ) : view==='2d' ? map : <SceneBoundary key={lowQuality + '-' + retry} onFailure={()=>setFailed(true)} fallback={<div className="scene-map-fallback">
        <p className="fallback" role="status">当前浏览器无法启动三维渲染，已切换到 2D 路网。</p>{map}
      </div>}>
        <Suspense fallback={<p className="scene-loading" role="status">正在加载三维城市…</p>}>
          <City lowQuality={lowQuality} reducedMotion={reducedMotion}/>
          <div className="scene-bottom"><span>{replay?'拖动旋转 · 滚轮缩放 · 点击回放路口或道路':'拖动旋转 · 滚轮缩放 · 点击路口、道路或车辆查看 · 快捷键 F 全屏 / H 隐显'}</span><span>● 行驶　<span className="amber">● 等待</span></span></div>
        </Suspense>
      </SceneBoundary>}
    </div>
    {replay && <p className="replay-view-status" data-replay-side={replay.side} data-replay-time={replay.frame.time}>回放 {replay.side} · {replay.frame.time} 秒</p>}
    <div id="scenario-replay-stage"/>
  </>;
});

function useMetricSample() {
  const sim = useCity(s => s.sim);
  const sample = useCity(s => s.replay?.frame.metrics ?? s.sim.history.at(-1));
  return sample ?? sim.metrics();
}

function TrafficMetrics() {
 const m = useMetricSample();
 const source = useCity(s => s.replay ? "replay" : "live");
 const heatmap3D = useCity(s => s.heatmap3D);
 const focusBusiest = () => {
   const state = useCity.getState();
   const best = nodes.reduce((acc, n) => {
     const q = state.sim.queues(n.id);
     const tot = q[0] + q[1];
     return tot > acc.tot ? {id: n.id, tot} : acc;
   }, {id: state.selected, tot: -1});
   state.focusNodeIn3D(best.id, '#f59e0b');
 };
 return <div className="clean-metrics" aria-label={source==="replay"?"回放交通指标":"实时交通指标"} data-traffic-source={source}>
   <button type="button" className={`clean-metric is-interactive${heatmap3D ? ' is-active-card' : ''}`} onClick={() => useCity.getState().setHeatmap3D(!heatmap3D)} title="点击切换 3D 拥堵热力图">
     <span>在途车辆 <small className="metric-cue">🔥 点击显隐热力</small></span><strong>{m.count.toFixed(0)}<em>辆</em></strong><small>路网内</small>
   </button>
   <button type="button" className="clean-metric is-interactive" onClick={focusBusiest} title="点击定位最繁忙路口">
     <span>平均车速 <small className="metric-cue">🎯 点击定位繁忙口</small></span><strong>{m.speed.toFixed(1)}<em>km/h</em></strong><small>含停车车辆</small>
   </button>
   <button type="button" className="clean-metric is-interactive" onClick={focusBusiest} title="点击定位最拥堵路口">
     <span>平均等待 <small className="metric-cue">🎯 点击定位排队口</small></span><strong>{m.wait.toFixed(1)}<em>秒</em></strong><small>{m.completed} 辆已完成 · 含入口等待</small>
   </button>
 </div>;
}

function DetailedData() {
 const m = useMetricSample();
 const seed = useCity(s => s.replay?.seed ?? s.sim.initialSeed);
 return <details className="settings"><summary>详细数据 <span>＋</span></summary><div className="settings-content overview"><span>低速车辆占比</span><b>{m.congestion.toFixed(1)} %</b><span>完成行程</span><b>{m.completed} 次</b><span>平均行程耗时</span><b>{m.trip.toFixed(1)} 秒</b><span>入口等待</span><b data-testid="pending-count">{m.pending} 辆</b><span>累计出行需求</span><b>{m.generated} 次</b><span>累计总等待</span><b>{m.totalWait.toFixed(0)} 车·秒</b><span>随机种子</span><b>{seed}</b><p className="hint data-note">累计需求 = 已完成 + 在途 + 入口等待；总等待包含入口与路内低速时间。</p></div></details>;
}

function AdmissionHeads({approaches, live}: {approaches: AdmissionAttempt[]; live: boolean}) {
  return <>
    <h4 className="admission-heading">距停止线 8 米内的各入口队首</h4>
    {approaches.length===0 ? <p className="hint">当前没有接近停止线的队首车辆。</p> :
      <ul className="admission-attempts">{approaches.map(attempt=><li key={attempt.vehicleId}>
        {live ? <button onClick={()=>{const st=useCity.getState();st.selectVehicle(attempt.vehicleId);st.focusNodeIn3D(st.selected,'#00e5ff',false);}}>车辆 #{attempt.vehicleId}</button> : <span>车辆 #{attempt.vehicleId}</span>}
        <span>{attempt.incoming} → {attempt.outgoing ?? '到达终点'} · {movementLabels[attempt.movement]} · {attempt.reason ? denialLabels[attempt.reason] : '当前可通行'}
          {attempt.outgoing && <small>出口 {attempt.outletVehicles} 辆 · 预留 {attempt.outletReservations} 辆</small>}
        </span>
      </li>)}</ul>}
  </>;
}

function JunctionDiagnosticData() {
 const selected = useCity(s=>s.selected), sim = useCity(s=>s.sim);
 const frame = useCity(s=>s.replay?.frame);
 useCity(s=>s.replay ? 0 : s.revision);
 if (frame) {
   const diagnostic = frame.junctions[selected];
   if (!diagnostic) return <p className="hint">当前时间片记录了该路口的灯色和排队。详细准入覆盖五个中央路口。</p>;
   return <>
     <div className="queue-line"><span>下游受阻 A <b>{diagnostic.blockedA}</b></span><span>下游受阻 B <b>{diagnostic.blockedB}</b></span></div>
     <AdmissionHeads approaches={diagnostic.approaches} live={false}/>
   </>;
 }
 const diagnostics = junctionDiagnostics(sim, selected);
 return <>
  <div className="queue-line"><span>下游受阻 A <b data-testid="blocked-a">{diagnostics.blockedA}</b></span><span>下游受阻 B <b data-testid="blocked-b">{diagnostics.blockedB}</b></span></div><p className="hint">路口内 {diagnostics.inside} 辆 · 近停 {diagnostics.nearStopped} 辆 · 出口预留 {diagnostics.reservations} 辆</p><p className="hint" data-testid="clearance-state">{diagnostics.waitingForClearance?'正在延长全红，等待路口内车辆驶离':'按当前信号和路口占用规则通行'}</p>{sim.turnFairness&&<p className="hint" data-testid="turn-protection-state">{diagnostics.protectedTurnId!==null?`保护转向车辆 #${diagnostics.protectedTurnId} · 近线等待 ${diagnostics.protectedTurnWait.toFixed(1)} 秒`:'转向保护已启用，当前无符合条件的转向队首'}</p>}<p className="hint">受阻队列按队首出口不可用时的低速车辆计数；近停为速度低于 0.1 m/s，包含起步车辆。</p>
   <AdmissionHeads approaches={diagnostics.approaches} live/>
 </>;
}

function JunctionStatus() {
  const selected = useCity(s=>s.selected), sim = useCity(s=>s.sim);
  const frame = useCity(s=>s.replay?.frame);
  const uiSyncPulse = useCity(s=>s.uiSyncPulse);
  useCity(s=>s.replay ? 0 : s.revision);
  const [open,setOpen] = useState(false);
  const signal = frame?.signals[selected] ?? sim.signals[selected];
  const queues = frame ? [0,0] : sim.queues(selected);
  if (frame) {
    for (const edge of edges) {
      if (edge.to===selected) queues[laneAxis(edge.from,edge.to)] += frame.queues[edge.key] ?? 0;
    }
  }
  const phase = signal.clearance>0?'全红清空':signal.yellow>0?'黄灯':signal.axis===0?'A 组绿灯':'B 组绿灯';
  const synced = uiSyncPulse?.panel === 'junction';
  return <div key={synced ? `j-${uiSyncPulse.nonce}` : 'j-idle'} className={`sidebar-block junction-block${synced ? ' is-synced-flash' : ''}`} data-traffic-source={frame?"replay":"live"}>
    <div className="side-heading">
      <span className="side-icon">◉</span>
      <div><h3>{frame?'回放路口状态':'路口状态'}</h3><small>从地图或列表点选同步定位</small></div>
      <button type="button" className="mini-focus-btn" onClick={() => useCity.getState().focusNodeIn3D(selected, '#0ea5e9')}>🎯 定位</button>
    </div>
    <label className="junction-select-row">切换路口
      <FancySelect
        ariaLabel="选择路口"
        value={selected}
        options={names.map((n, i) => ({value: i, label: n}))}
        onChange={id => useCity.getState().focusNodeIn3D(id, '#0ea5e9')}
      />
    </label>
    <div className="junction-name">{names[selected]} <span>{phase}</span></div>
    <div className="queue-line"><span>A 组排队 <b>{queues[0]}</b></span><span>B 组排队 <b>{queues[1]}</b></span></div>
    <p className="hint">{signal.reason} · {frame ? `回放 ${frame.time} 秒` : sim.occupied(selected) ? '路口有车通行' : '路口空闲'}</p>
    <details className="reroute-details junction-diagnostics" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>回堵与清空诊断</summary>{open && <JunctionDiagnosticData/>}
    </details>
  </div>;
}

function LatestReroute({onShow}: {onShow: (path: number[], time: number) => void}) {
 const latest = useCity(s => s.sim.rerouteLog[0]);
 return <>{latest&&<details className="reroute-details"><summary>最近一次改道 · {latest.time.toFixed(1)} 秒</summary><p className="hint">车辆 #{latest.carId} · {latest.cause==='closure'?'前方道路封闭，重新规划':`拥堵代价改善 ${latest.savedCost.toFixed(1)}（权重单位）`}</p><p className="hint">原路线：{latest.before.map(i=>names[i]).join(' → ')}<br/>新路线：{latest.after.map(i=>names[i]).join(' → ')}</p><p className="hint">原 / 新距离：{routeDistance(latest.before).toFixed(0)} / {routeDistance(latest.after).toFixed(0)} 米。权重不是时间，不能推断节省秒数。</p><div className="event-actions">{(['before','after'] as const).map(k=><button key={k} onClick={()=>{onShow(latest[k],latest.time);}}>{k==='before'?'显示原路线':'显示新路线'}</button>)}</div></details>}</>;
}

function Settings({clearRoute}: {clearRoute: () => void}) {
  const mapId = useCity(s => s.mapId);
  const sim = useCity(s => s.sim);
  useCity(useShallow(s => [s.sim.mode, s.sim.adaptiveRule, s.sim.followingModel, s.sim.junctionMode, s.sim.junctionFollowing, s.sim.exitReservation, s.sim.turnFairness, s.sim.routing, s.sim.incident(activeHeroRoad), s.sim.reroutes, mapId]));
  const actions = useCity.getState();
  function resetSimulation() {
    actions.reset(sim.scenario);
    clearRoute();
  }

  return <details className="settings">
    <summary>控制设置 <span>＋</span></summary>
    <div className="settings-content">
      <label className="setting-label">信号策略</label>
      <div className="segmented">{(['fixed','adaptive'] as const).map(mode =>
        <button className={sim.mode===mode?'active':''} onClick={()=>actions.setMode(mode)} key={mode}>{mode==='fixed'?'固定配时':'自适应控制'}</button>
      )}</div>
      <label className="setting-label">自适应规则</label>
      <div className="segmented">{(['capacity','queue'] as const).map(rule =>
        <button key={rule} className={sim.adaptiveRule===rule?'active':''} onClick={()=>{sim.adaptiveRule=rule;actions.tick();}}>{rule==='capacity'?'下游容量感知':'仅看队列'}</button>
      )}</div>
      <p className="hint">容量感知根据出口剩余空间估计可放行队列。绿灯 8–30 秒。规则切换即时生效，正式对比请从零运行。A/B 组按道路方向分组，同组仍检查轨迹冲突。</p>
      <label className="setting-label">跟车模型 <small>切换后重置</small></label>
      <div className="segmented">{(['idm-plus','idm','baseline'] as const).map(model =>
        <button key={model} className={sim.followingModel===model?'active':''} onClick={()=>{sim.followingModel=model;resetSimulation();}}>{followingLabels[model]}</button>
      )}</div>
      <p className="hint">路口预瞄提前向 4 m/s 通行速度减速，并继续感知刚驶入路口的前车。基础 IDM 和基线保留，可用同一种子对照。</p>
      <label className="setting-label">路口规则 <small>切换后重置</small></label>
      <div className="segmented">{(['parallel','exclusive'] as const).map(rule =>
        <button key={rule} className={sim.junctionMode===rule?'active':''} onClick={()=>{sim.junctionMode=rule;resetSimulation();}}>{rule==='parallel'?'对向直行并行':'单车独占'}</button>
      )}</div>
      <details className="junction-calibration">
        <summary>路口通行校准（实验）</summary>
        <label><input aria-label="同向连续通行" type="checkbox" checked={sim.junctionFollowing}
          onChange={e=>{sim.junctionFollowing=e.target.checked;resetSimulation();}}/>同向直行连续通行</label>
        <label><input aria-label="按容量共享出口" type="checkbox" checked={sim.exitReservation==='shared'}
          onChange={e=>{sim.exitReservation=e.target.checked?'shared':'exclusive';resetSimulation();}}/>按剩余容量共享出口</label>
        <label><input aria-label="转向等待保护" type="checkbox" checked={sim.turnFairness}
          onChange={e=>{sim.turnFairness=e.target.checked;resetSimulation();}}/>转向等待保护</label>
        <p className="hint">停止线前 1 m 的低速等待达到 4 秒后，符合条件的转向队首获得保护。自适应绿灯每阶段最多额外保留 4 秒，总绿灯仍不超过 30 秒。保护默认关闭。</p>
        <p className="hint">切换后重置。同向连续通行仅用于并行规则下的同一条直行轨迹，转向仍独占。新车继续避让已预留入口，出口拥堵时车辆在路口内排队，全部驶离后才切换相位。两项默认关闭，可分别对照。</p>
      </details>
      <label className="setting-label">路径策略</label>
      <div className="segmented">{(Object.keys(liveRoutingLabels) as Routing[]).map(routing =>
        <button key={routing} aria-pressed={sim.routing===routing} className={sim.routing===routing?'active':''}
          onClick={()=>{sim.routing=routing;actions.tick();}}>{liveRoutingLabels[routing]}</button>
      )}</div>
      <p className="hint">策略作用于新需求和后续改道，在途车辆保留当前路线。</p>
      <button className="event-button" onClick={()=>{sim.incidentOverride=!sim.incident(activeHeroRoad);actions.tick();}}>
        {sim.incident(activeHeroRoad)?`解除${activeIncidentLabel}限速`:`注入${activeIncidentLabel}限速`}
      </button>
      <p className="hint">累计改道 {sim.reroutes} 次 · 冷却 12 秒</p>
    </div>
  </details>;
}

function ResearchDisclosure() {
  const open = useCity(s => s.labOpen);
  const [loaded, setLoaded] = useState(false);
  const [labFailed, setLabFailed] = useState(false);
  const [labRetry, setLabRetry] = useState(0);
  useEffect(() => { if (open) setLoaded(true); }, [open]);
  return <details className="lab-disclosure" open={open} onToggle={e=>{const next=e.currentTarget.open;if(next!==useCity.getState().labOpen)useCity.setState({labOpen:next});}}>
    <summary><span><span className="eyebrow">RESEARCH LAB</span><strong>算法实验</strong><small>比较控制策略与动态路线的效果</small></span><b>展开 ↗</b></summary>
    {loaded && (labFailed ? (
      <div className="empty">
        <p className="event-error" role="alert">算法实验面板加载失败，请重试。</p>
        <button onClick={() => { setLabFailed(false); setLabRetry(n => n + 1); }}>↻ 重新加载实验面板</button>
      </div>
    ) : (
      <SceneBoundary key={`lab-${labRetry}`} onFailure={() => setLabFailed(true)} fallback={<p className="event-error" role="alert">算法实验面板发生异常。</p>}>
        <Suspense fallback={<p className="hint" role="status">正在加载算法实验…</p>}><ResearchLab/></Suspense>
      </SceneBoundary>
    ))}
  </details>;
}

export default function App() {
 const mapId = useCity(s => s.mapId);
 const replaying = useCity(s=>Boolean(s.replay));
 const sim = useCity(s => s.sim);
 const route = useCity(s => s.route);
 const theaterMode = useCity(s => s.theaterMode);
 const hudHidden = useCity(s => s.hudHidden);
 const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const [routeSnapshot, setRouteSnapshot] = useState<RouteSnapshot|null>(null);
 const [start, setStart] = useState(() => activeDefaultRoute[0]), [end, setEnd] = useState(() => activeDefaultRoute[1]);
 const [planned, setPlanned] = useState<{sim: typeof sim; time: number}|null>(null);
 const routeTime = planned?.sim === sim ? planned.time : null;
 const setRouteTime = (time: number|null) => setPlanned(time===null ? null : {sim, time});
 const mapMeta = getNetworkMeta(mapId);

 useEffect(() => {
   setStart(activeDefaultRoute[0]);
   setEnd(activeDefaultRoute[1]);
   setRouteSnapshot(null);
   setPlanned(null);
 }, [mapId]);

 useEffect(() => {
   const onKeyDown = (e: KeyboardEvent) => {
     const tag = (e.target as HTMLElement | null)?.tagName;
     if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
     const state = useCity.getState();
     if (e.key === 'Escape') {
       if (state.spawnMode) state.setSpawnMode(false);
       else if (state.theaterMode) state.setTheaterMode(false);
     } else if (e.key === 'h' || e.key === 'H') {
       state.setHudHidden(!state.hudHidden);
     } else if (e.key === 'f' || e.key === 'F') {
       state.setTheaterMode(!state.theaterMode);
     } else if (e.key === 'c' || e.key === 'C') {
       state.setAutoOrbit(!state.autoOrbit);
     } else if (e.key === ' ') {
       e.preventDefault();
       useCity.setState({running: !state.running});
     } else if (e.key === '1') applySimScene('daily');
     else if (e.key === '2') applySimScene('peak');
     else if (e.key === '3') applySimScene('closure');
     else if (e.key === '4') applySimScene('incident');
   };
   window.addEventListener('keydown', onKeyDown);
   return () => window.removeEventListener('keydown', onKeyDown);
 }, []);

 useEffect(() => {
   let previous = performance.now();
   const id = setInterval(() => {
     const now = performance.now();
     useCity.getState().advance((now - previous) / 1000);
     previous = now;
   }, 100);
   return () => clearInterval(id);
 }, []);

 const dayElapsed = useCity(s => s.dayElapsed);
 const daylightMode = useCity(s => s.daylightMode);
 const uiTheme = useCity(s => s.uiTheme);
 const day = dayState(dayElapsed, daylightMode);
 const atm = dayAtmosphere(day.hour);
 const atmosphere: 'day' | 'dusk' | 'night' =
   daylightMode === 'night' || atm.nightLights > 0.52
     ? 'night'
     : daylightMode === 'day' || atm.golden < 0.28
       ? 'day'
       : 'dusk';
 const resolvedTheme: 'day' | 'dusk' | 'night' =
   uiTheme === 'light' ? 'day' : uiTheme === 'dark' ? 'night' : atmosphere;

 useEffect(() => {
   document.body.dataset.atmosphere = resolvedTheme;
 }, [resolvedTheme]);

 function reset(scenario: Scenario) {
   useCity.getState().reset(scenario);
   setRouteTime(null);
 }
 function plan() {
   const weights = sim.planningWeights();
   const results = [searchRoute(start,end,weights,'astar'), searchRoute(start,end,weights,'dijkstra')];
   useCity.setState({route:results[0].path});
   if(results[0].path.length>=2)useCity.getState().focusRouteIn3D(results[0].path);
   setRouteSnapshot({start,end,time:sim.time,weights,results,routing:sim.routing});
   setRouteTime(sim.time);
 }
 function showRoute(path: number[], time: number) {
   setStart(path[0]);
   setEnd(path[path.length - 1]);
   useCity.setState({route:path});
   if(path.length>=2)useCity.getState().focusRouteIn3D(path);
   setRouteSnapshot(null);
   setRouteTime(time);
 }

 return <div className={`app clean-app${theaterMode?' theater-mode':''}${hudHidden?' hud-hidden':''}`} data-reduced-motion={reducedMotion} data-atmosphere={resolvedTheme}>
  <Header onReset={()=>reset(sim.scenario)}/>
  <div className="clean-workspace">
   <div className="city-column">
    <div className="city-topline"><div className="city-title"><span className="live-dot"/><h3>{mapMeta.label} · 实时视图</h3><span className="subtle">{nodes.length} 个路口 · {edges.length / 2} 条双向道路</span></div>
     <div className="scenario-tabs" aria-label="交通场景">{(Object.keys(scenarioLabels) as Scenario[]).map(s=><button key={s} className={s===sim.scenario?'active':''} aria-pressed={s===sim.scenario} onClick={()=>reset(s)}>{scenarioLabels[s]}</button>)}</div>
    </div>
    <DemoScenes/>
    <TrafficViews start={start} end={end} reducedMotion={reducedMotion} onToggleReducedMotion={setReducedMotion}/>
    <TrafficMetrics/>
   </div>
   <aside className="clean-sidebar">
    {replaying && <p className="hint">路径规划、车辆检查、交通事件和控制设置仍操作实时仿真。</p>}
    <div className="sidebar-block"><div className="side-heading"><span className="side-icon">↗</span><div><h3>路径规划</h3><small>选择起终点即时交互定位</small></div></div><div className="route-fields"><label>起点<FancySelect ariaLabel="起点" value={start} options={names.map((n,i)=>({value:i,label:n}))} onChange={id=>{setStart(id);useCity.setState({route:[]});setRouteTime(null);if(nodes[id])useCity.getState().pulseMapAt(nodes[id].x,nodes[id].z,'#0ea5e9');}}/></label><label>终点<FancySelect ariaLabel="终点" value={end} options={names.map((n,i)=>({value:i,label:n}))} onChange={id=>{setEnd(id);useCity.setState({route:[]});setRouteTime(null);if(nodes[id])useCity.getState().pulseMapAt(nodes[id].x,nodes[id].z,'#10b981');}}/></label></div><button className="primary route-button" onClick={plan}>计算推荐路线 <span>↗</span></button>{routeTime!==null&&<div className="route-info"><strong>{route.length?`${routeDistance(route).toFixed(0)} m`:'无法到达'}</strong><span>{route.length===1?'起终点相同':route.length?`${route.length-1} 段道路`:'暂无可达路径'}</span><p>{routeTime.toFixed(1)} 秒时的路况快照，路况变化后可重新计算。</p></div>}
     {routeSnapshot&&routeTime===routeSnapshot.time&&start===routeSnapshot.start&&end===routeSnapshot.end&&<RouteComparison snapshot={routeSnapshot} onShow={path=>{useCity.setState({route:path});useCity.getState().focusRouteIn3D(path);}}/>}
    <LatestReroute onShow={showRoute}/>
    </div>
    <VehicleInspection onShow={showRoute}/>
    <JunctionStatus/>
    <EventPanel/>
    <NarratorPanel/>
    <Settings clearRoute={()=>setRouteTime(null)}/>
    <DetailedData/>
   </aside>
  </div>
  <div className="clean-bottom"><section className="trend-section"><div className="section-title"><div><span className="eyebrow">NETWORK ACTIVITY</span><h3>实时交通运行趋势</h3></div><div className="legend">● 在途车辆 <span>● 低速车辆占比</span></div></div><TrafficTrend/></section><ResearchDisclosure/></div>
  <footer><span>CITYVERSE · 智慧交通数字孪生课程原型</span><span>合成交通数据 / 非真实城市监控</span></footer>
 </div>;
}
