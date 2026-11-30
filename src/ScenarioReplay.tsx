import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {names, type AdmissionReason, type Routing} from './simulation';
import {liveRoutingLabels} from './routingLabels';
import {useCity} from './store';
import {
  createReplayRequest, recoveryQueue, replayJunctions, replayPresets,
  type ReplayFrame, type ReplayPolicy, type ReplayPreset, type ReplayRequest,
  type ReplayResult, type ReplaySide, type ReplayWorkerMessage,
} from './pairedSceneReplay';

const sides = ['A','B'] as const;
const reasons: Record<AdmissionReason, string> = {
  red:'红灯', yellow:'黄灯禁入', 'all-red':'等待全红清空', conflict:'轨迹冲突', yield:'让行保护转向',
  metered:'预警限流',
  'exit-closed':'出口关闭', 'exit-reserved':'出口已有预留', 'exit-entrance':'出口入口受阻', 'exit-full':'出口容量不足',
};

function PolicyFields({side, value, onChange, busy}: {
  side: ReplaySide; value: ReplayPolicy; onChange: (policy: ReplayPolicy) => void; busy: boolean;
}) {
  return <fieldset disabled={busy} className="replay-policy">
    <legend>策略 {side}</legend>
    <label>信号<select aria-label={`策略 ${side} 信号`} value={value.mode}
      onChange={e => onChange({...value, mode:e.target.value as ReplayPolicy['mode']})}>
      <option value="fixed">固定配时</option><option value="adaptive">自适应控制</option>
    </select></label>
    <label>路线<select aria-label={`策略 ${side} 路线`} value={value.routing}
      onChange={e => onChange({...value, routing:e.target.value as Routing})}>
      {(Object.keys(liveRoutingLabels) as Routing[]).map(routing => <option key={routing} value={routing}>{liveRoutingLabels[routing]}</option>)}
    </select></label>
    <label className="replay-check"><input type="checkbox" checked={value.turnFairness}
      onChange={e => onChange({...value, turnFairness:e.target.checked})}/>转向等待保护</label>
  </fieldset>;
}

function ReplayCurves({result, time}: {result: ReplayResult; time: number}) {
  const width = 360, height = 66;
  const graphs = useMemo(() => {
    const line = (name: string, metric: (frame: ReplayFrame) => number) => {
      const max = Math.max(1,...sides.flatMap(side => result.runs[side].frames.map(metric)));
      const points = sides.map(side => result.runs[side].frames.map(frame =>
        `${(frame.time/result.config.duration*width).toFixed(1)},${(height-(metric(frame)/max)*(height-4)).toFixed(1)}`).join(' '));
      return {name, max, points};
    };
    return [
      line('总等待（车·秒）', frame=>frame.metrics.totalWait),
      line('中央路口来向低速车辆（辆）', frame=>recoveryQueue(frame,result.config.recoveryRule.roads)),
    ];
  },[result]);
  const cursor = time / result.config.duration * width;

  return <div className="replay-curves">
    {graphs.map(({name,max,points}) => <figure key={name}>
      <figcaption>{name} <span>峰值 {max.toFixed(0)}</span></figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={name + '，A 为实线，B 为虚线'}>
        <polyline className="replay-curve-a" points={points[0]}/><polyline className="replay-curve-b" points={points[1]}/>
        <line className="replay-cursor" x1={cursor} x2={cursor} y1={0} y2={height}/>
      </svg>
    </figure>)}
  </div>;
}

function JunctionReplay({frame}: {frame: ReplayFrame}) {
  const node = useCity(s => s.selected);
  const junction = frame.junctions[node];
  return <details className="reroute-details">
    <summary>回放路口解释</summary>
    <label>检查路口<select aria-label="回放路口" value={junction ? node : ''}
      onChange={e=>useCity.setState({selected:+e.target.value})}>
      {!junction&&<option value="" disabled>选择采样路口</option>}
      {replayJunctions.map(id => <option key={id} value={id}>{names[id]}</option>)}
    </select></label>
    {junction && <>
      <p className="hint">下游受阻 A {junction.blockedA} 辆，B {junction.blockedB} 辆。{frame.signals[node].reason}</p>
      {junction.approaches.length ? <ul className="replay-admissions">{junction.approaches.map(attempt => <li key={attempt.vehicleId}>
        车辆 #{attempt.vehicleId} · {attempt.incoming} → {attempt.outgoing ?? '到达终点'} · {attempt.reason ? reasons[attempt.reason] : '当前可通行'}
      </li>)}</ul> : <p className="hint">这一时间片没有距停止线 8 米以内的入口队首。</p>}
    </>}
  </details>;
}

function PlaybackControls({result, side, setSide, index, setIndex, playing, toggle, onClose}: {
  result: ReplayResult; side: ReplaySide; setSide: (side: ReplaySide) => void; index: number; setIndex: (index: number) => void;
  playing: boolean; toggle: () => void; onClose: () => void;
}) {
  const frame = result.runs[side].frames[index];
  const frames = sides.map(candidate => result.runs[candidate].frames[index]);
  return <section className="replay-playback" aria-label="场景回放控制">
    <div className="replay-playback-header">
      <h3>场景回放 · {replayPresets[result.config.preset]}</h3>
      <button onClick={onClose}>返回实时城市</button>
    </div>
    <div className="replay-transport">
      {sides.map(candidate => <button key={candidate} aria-pressed={side===candidate} onClick={()=>setSide(candidate)}>查看 {candidate}</button>)}
      <button onClick={toggle}>{playing ? '暂停回放' : '播放回放'}</button>
      <label><span>共享时点 <output>{frame.time} 秒</output></span>
        <input aria-label="回放时间" type="range" min={0} max={result.runs.A.frames.length - 1} value={index}
          aria-valuetext={frame.time+' 秒'} onChange={e=>setIndex(+e.target.value)}/>
      </label>
    </div>
    <div className="replay-comparison">
      {sides.map((candidate,i) => {
        const {mode,routing,turnFairness} = result.config.policies[candidate];
        const m = frames[i].metrics;
        const recovery = result.runs[candidate].recovery;
        return <div key={candidate}>
          <strong>{candidate} {mode==='fixed' ? '固定' : '自适应'} · {liveRoutingLabels[routing]}{turnFairness ? ' · 转向保护' : ''}</strong>
          <p>已完成 {m.completed} · 在途 {m.count} · 入口等待 {m.pending}</p>
          <p>累计等待 {m.totalWait.toFixed(0)} 车·秒 · 改道 {m.reroutes} 次</p>
          {result.config.timeline.length>0 && <p>放行后低速排队恢复 {recovery===null ? '在观察窗口未出现' : `${recovery} 秒`}</p>}
        </div>;
      })}
    </div>
    <p className="hint">A 实线，B 虚线。恢复按城市中枢和中央东路的来向低速车辆数计算，回到各组事件前一秒的水平并维持 5 个采样点。</p>
    <ReplayCurves result={result} time={frame.time}/>
    <div className="replay-events">
      {result.config.timeline.length>0 ? result.config.timeline.map(event => <div key={event.road}>
        <strong>{event.label}</strong>
        <button onClick={()=>setIndex(event.start/result.config.sampleSeconds)}>开始 {event.start} 秒</button>
        <button onClick={()=>setIndex(event.end/result.config.sampleSeconds)}>结束 {event.end} 秒</button>
      </div>) : <p className="hint">混合转向预设无定时交通事件。</p>}
    </div>
    <JunctionReplay frame={frame}/>
  </section>;
}

export default function ScenarioReplay() {
  const [request, setRequest] = useState<ReplayRequest>(()=>createReplayRequest('closure',2026));
  const [seed, setSeed] = useState('2026');
  const [result, setResult] = useState<ReplayResult|null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [active, setActive] = useState(false);
  const [side, setSide] = useState<ReplaySide>('A');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const worker = useRef<Worker|null>(null);
  const stage = document.getElementById('scenario-replay-stage');

  useEffect(()=>()=>{
    worker.current?.terminate();
    useCity.setState({replay:null});
  },[]);

  useEffect(()=>{
    if (!active || !result) {
      useCity.setState({replay:null});
      return;
    }
    const run = result.runs[side];
    useCity.setState({replay:{id:run.id, side, seed:result.config.seed, frame:run.frames[index]}});
  },[active,result,side,index]);

  useEffect(()=>{
    if (!active || !playing || !result) return;
    const last = result.runs[side].frames.length - 1;
    if (index>=last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(()=>setIndex(index+1),1000*result.config.sampleSeconds);
    return ()=>clearTimeout(timer);
  },[active,index,playing,result,side]);

  function close() {
    setActive(false);
    setPlaying(false);
  }

  function open() {
    setActive(true);
    requestAnimationFrame(()=>document.querySelector('.traffic-view-bar')?.scrollIntoView({block:'start'}));
  }

  function terminate() {
    worker.current?.terminate();
    worker.current=null;
    setBusy(false);
  }

  function run() {
    const value = Number(seed);
    if (!seed.trim() || !Number.isInteger(value) || value<0 || value>4294967295) {
      setStatus('请输入 0–4294967295 之间的整数种子。');
      return;
    }
    close();
    setBusy(true);
    setStatus('正在从 0 秒生成 A/B 回放。');
    try {
      const next = new Worker(new URL('./scenarioReplay.worker.ts',import.meta.url),{type:'module'});
      worker.current = next;
      next.onmessage = ({data}: MessageEvent<ReplayWorkerMessage>) => {
        if (worker.current!==next) return;
        if (data.type==='progress') {
          setStatus(`已模拟 ${data.done} / ${data.total} 秒`);
          return;
        }
        terminate();
        if (data.type==='error') setStatus(data.message);
        else {
          setResult(data.result);
          setSide('A');
          setIndex(0);
          setStatus(`回放已生成。A/B 各 ${data.result.runs.A.frames.length} 个时间片。`);
        }
      };
      next.onerror = ()=>{
        if (worker.current!==next) return;
        terminate();
        setStatus('后台回放失败，请重试。');
      };
      next.postMessage({...request, seed:value});
    } catch {
      terminate();
      setStatus('当前浏览器无法启动后台回放。');
    }
  }

  function download() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result)],{type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `cityverse-replay-${result.config.preset}-${result.config.seed}.json`;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <section className="replay-panel">
    <h3>同场景 A/B 回放</h3>
    <p className="hint">共用路网、出发计划与事件时间轴。以 0.1 秒推进，按 1 秒采样。回放在主交通视图中查看。</p>
    <div className="replay-inputs">
      <label>回放预设<select disabled={busy} value={request.preset} onChange={e=>setRequest(createReplayRequest(e.target.value as ReplayPreset,Number(seed)))}>
        {(Object.keys(replayPresets) as ReplayPreset[]).map(preset=><option key={preset} value={preset}>{replayPresets[preset]}</option>)}
      </select></label>
      <label>回放种子<input type="number" min={0} max={4294967295} value={seed} disabled={busy} onChange={e=>setSeed(e.target.value)}/></label>
      {sides.map(key=><PolicyFields key={key} side={key} value={request.policies[key]} busy={busy}
        onChange={policy=>setRequest(previous=>({...previous, policies:{...previous.policies,[key]:policy}}))}/>)}
    </div>
    <div className="replay-actions">
      <button className="primary" disabled={busy} onClick={run}>生成 A/B 回放</button>
      {busy&&<button onClick={()=>{terminate();setStatus('本次回放已取消。');}}>取消回放</button>}
      {result&&<>
        <button disabled={busy} onClick={open}>在主视图查看回放</button>
        <button disabled={busy} onClick={download}>导出配对回放 JSON</button>
      </>}
    </div>
    <p className="hint" role="status">{status}</p>
    {stage && active && result && createPortal(<PlaybackControls result={result} side={side} setSide={setSide}
      index={index} setIndex={value=>{setPlaying(false);setIndex(value);}} playing={playing} toggle={()=>setPlaying(value=>!value)} onClose={close}/>,stage)}
  </section>;
}
