import { useEffect, useRef, useState } from 'react';
import { createCorridorPilot, validateCorridorPilot, type CorridorPilotResult } from './corridorPilot';
import type { CorridorNetworkData } from './networkImport';
import type { ReplayFrame } from './pairedSceneReplay';
import { useCity } from './store';
import FancySelect from './FancySelect';

type Side = 'A' | 'B';
type WorkerMessage = { type: 'progress'; done: number; total: number }
  | { type: 'done'; result: CorridorPilotResult } | { type: 'error'; message: string };

export function CorridorMap({ network, frame, side, node, onSelectNode }: {
  network: CorridorNetworkData; frame: ReplayFrame; side: Side; node: number; onSelectNode?: (id: number) => void;
}) {
  const { nodes, edges } = network;
  const W = 720, H = 260;
  const minX = Math.min(...nodes.map(point => point.x)), maxX = Math.max(...nodes.map(point => point.x));
  const minZ = Math.min(...nodes.map(point => point.z)), maxZ = Math.max(...nodes.map(point => point.z));
  const scale = Math.min((W - 88) / Math.max(1, maxX - minX), (H - 80) / Math.max(1, maxZ - minZ));
  const project = (x: number, z: number): [number, number] => [
    (x - (minX + maxX) / 2) * scale + W / 2,
    (z - (minZ + maxZ) / 2) * scale + H / 2,
  ];
  const carColor = side === 'A' ? '#10b981' : '#8b5cf6';

  return <svg
    className="corridor-svg"
    viewBox={`0 0 ${W} ${H}`}
    role="img"
    aria-label={`策略 ${side}，${frame.time} 秒的三路口走廊`}
    data-time={frame.time}
    data-side={side}
  >
    {/* Background road bed silhouettes */}
    {edges.filter(e => e.from < e.to).map(edge => {
      const [a, b] = edge.line;
      const [x1, y1] = project(a.x, a.z);
      const [x2, y2] = project(b.x, b.z);
      return <line key={`bed-${edge.id}`} className="corridor-road-bed" x1={x1} y1={y1} x2={x2} y2={y2}/>;
    })}

    {/* Directional lane status strokes */}
    {edges.map(edge => {
      const [a, b] = edge.line;
      const ox = (b.z - a.z) * 1.5 / edge.length;
      const oz = (b.x - a.x) * 1.5 / edge.length;
      const [x1, y1] = project(a.x - ox, a.z + oz);
      const [x2, y2] = project(b.x - ox, b.z + oz);
      const active = frame.events[edge.id] === 'hold';
      const queued = (frame.queues[edge.id] ?? 0) > 0;
      const stroke = active ? '#f59e0b' : queued ? '#0ea5e9' : 'var(--corridor-lane-idle)';
      return <line
        key={edge.id}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={stroke}
        strokeWidth={active ? 5.5 : queued ? 3.8 : 2.6}
        strokeLinecap="round"
        opacity={active ? 0.96 : queued ? 0.9 : 0.72}
      />;
    })}

    {/* Vehicles as crisp vector capsules */}
    {frame.vehicles.map((v, idx) => {
      const [px, py] = project(v.x, v.z);
      return <rect
        key={idx}
        x={px - 3.8}
        y={py - 2.3}
        width={7.6}
        height={4.6}
        rx={2.2}
        fill={carColor}
        stroke="var(--corridor-car-stroke)"
        strokeWidth={0.9}
      />;
    })}

    {/* Interactive junction nodes */}
    {nodes.filter(point => frame.junctions[point.id]).map(point => {
      const [cx, cy] = project(point.x, point.z);
      const selected = point.id === node;
      return <g
        key={point.id}
        className={`corridor-svg-node${selected ? ' is-selected' : ''}`}
        style={{ cursor: onSelectNode ? 'pointer' : 'default' }}
        onClick={() => onSelectNode?.(point.id)}
      >
        {selected && <circle cx={cx} cy={cy} r={14} fill="none" stroke="var(--accent-primary)" strokeWidth={1.8} strokeDasharray="3 2"/>}
        <circle cx={cx} cy={cy} r={selected ? 8.5 : 6.5} fill={selected ? 'var(--accent-primary)' : 'var(--corridor-node-fill)'} stroke="var(--corridor-node-stroke)" strokeWidth={1.6}/>
        <text x={cx} y={cy - 17} textAnchor="middle" className="corridor-svg-label">{point.id} {point.name}</text>
      </g>;
    })}
  </svg>;
}

function saveJson(filename: string, contents: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(contents)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function CorridorPilotPanel() {
  const [input, setInput] = useState(() => createCorridorPilot(2026));
  const [result, setResult] = useState<CorridorPilotResult | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [side, setSide] = useState<Side>('A');
  const [time, setTime] = useState(0);
  const [node, setNode] = useState(12);
  const [runId, setRunId] = useState('');
  const worker = useRef<Worker | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const autoRanRef = useRef(false);
  const labTarget = useCity(s => s.labTarget);
  const labTargetNonce = useCity(s => s.labTargetNonce);
  useEffect(() => () => {
    if (worker.current) {
      worker.current.terminate();
      worker.current = null;
      autoRanRef.current = false;
    }
  }, []);
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
  }
  async function importCase(file: File) {
    setError('');
    setLoading(true);
    try {
      if (file.size > 1024 * 1024) throw Error('案例文件须小于 1 MB');
      const next = validateCorridorPilot(JSON.parse(await file.text()));
      setInput(next);
      setResult(null);
      setStatus(`已载入种子 ${next.seed}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : '无法读取案例文件');
    } finally {
      setLoading(false);
    }
  }
  function run() {
    setError('');
    setBusy(true);
    setStatus('计算中');
    try {
      const current = new Worker(new URL('./corridorPilot.worker.ts', import.meta.url), { type: 'module' });
      worker.current = current;
      current.onmessage = (event: MessageEvent<WorkerMessage>) => {
        if (worker.current !== current) return;
        const message = event.data;
        if (message.type === 'progress') {
          setStatus(`已计算 ${message.done} / ${message.total} 仿真秒`);
          return;
        }
        stop();
        if (message.type === 'done') {
          setResult(message.result);
          setRunId(crypto.randomUUID());
          setSide('A');
          setTime(0);
          setStatus('走廊回放已生成');
        } else {
          setStatus('');
          setError(message.message);
        }
      };
      current.onerror = () => {
        if (worker.current !== current) return;
        stop();
        setStatus('');
        setError('无法运行走廊计算，请重试');
      };
      current.postMessage(input);
    } catch (error) {
      stop();
      setStatus('');
      setError(error instanceof Error ? error.message : '无法启动走廊计算');
    }
  }
  useEffect(() => {
    if (labTarget !== 'corridor-pilot' || labTargetNonce === 0) return;
    if (detailsRef.current) detailsRef.current.open = true;
    if (!result && !worker.current && !autoRanRef.current) {
      autoRanRef.current = true;
      run();
    }
  }, [labTarget, labTargetNonce]);

  const frame = result?.runs[side].frames[time];
  const selectedJunction = frame?.junctions[node];
  const maxWait = result ? Math.max(1, ...(['A', 'B'] as const).map(s => result.runs[s].frames[time].metrics.totalWait)) : 1;

  return <details
    id="corridor-pilot"
    ref={detailsRef}
    className="corridor-pilot experiment-panel lab-card"
    onToggle={e => {
      if (e.currentTarget.open && !result && !busy && !autoRanRef.current) {
        autoRanRef.current = true;
        run();
      }
    }}
  >
    <summary><span><span className="eyebrow">CORRIDOR BENCHMARK</span><strong>三路口走廊试点（矢量视图与对照表）</strong></span><b>展开 ↗</b></summary>
    <div className="replay-actions corridor-toolbar">
      <button className="primary" onClick={run} disabled={busy || loading}>运行走廊案例</button>
      {busy && <button onClick={() => { stop(); setStatus('走廊运行已取消'); }}>取消运行</button>}
      <label className="file-upload-pill">
        <span>📂 导入案例 JSON</span>
        <input className="sr-only-file" aria-label="导入走廊案例" type="file" accept=".json,application/json" disabled={busy || loading}
          onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void importCase(file); event.currentTarget.value = ''; }}/>
      </label>
      <button onClick={() => saveJson(`cityverse-corridor-${input.seed}-case.json`, input)}>下载案例 JSON</button>
      <label className="inline-select-label">策略 B<FancySelect ariaLabel="走廊策略 B" value={input.comparison ?? 'fixed'} disabled={busy || loading}
        options={[{ value: 'fixed', label: '固定配时' }, { value: 'pressure-v1', label: '压力评分（研究）' }]}
        onChange={next => {
          setInput({ ...input, comparison: next === 'pressure-v1' ? 'pressure-v1' : 'fixed' });
          setStatus('');
          setResult(null);
        }}/></label>
    </div>
    <p className="hint">合成试点 · 标准三路口基准走廊 {input.network.version}（独立于当前三维城市场景） · 种子 {input.seed} · {input.demand.departures.length} 次出发</p>
    {status && <p role="status">{status}</p>}
    {error && <p className="event-error" role="alert">{error}</p>}
    {result && frame && <div className="corridor-results">
      <div className="replay-transport">
        <button data-policy="A" aria-pressed={side === 'A'} onClick={() => setSide('A')}>容量感知</button>
        <button data-policy="B" aria-pressed={side === 'B'} onClick={() => setSide('B')}>{result.policies.B === 'pressure-v1' ? '压力评分（研究）' : '固定配时'}</button>
        <button onClick={() => setTime(result.hold.start)}>阻塞请求</button>
        <button onClick={() => setTime(result.hold.end)}>解除请求</button>
      </div>
      <label className="corridor-timeline">走廊时间 <output>{time} 秒</output>
        <input aria-label="走廊时间" type="range" min={0} max={result.duration} value={time} onChange={event => setTime(+event.target.value)}/>
      </label>
      <CorridorMap network={result.config.network} frame={frame} side={side} node={node} onSelectNode={setNode}/>
      <p className="hint">橙色标记阻塞请求窗，蓝色道路有低速车辆；点击 SVG 路口或下方卡片可切换监测节点</p>

      {/* Interactive HTML Junction Telemetry Cards */}
      <div className="corridor-node-cards">
        {[11, 12, 13].map(id => {
          const jName = result.config.network.nodes.find(pt => pt.id === id)?.name ?? String(id);
          const j = frame.junctions[id];
          const sig = frame.signals[id];
          const phaseTxt = sig?.clearance > 0 ? '全红' : sig?.yellow > 0 ? '黄灯' : sig?.axis === 0 ? 'A 组绿' : 'B 组绿';
          return <button
            key={id}
            type="button"
            className={`corridor-node-card${node === id ? ' active' : ''}`}
            onClick={() => setNode(id)}
          >
            <div className="corridor-node-card-top">
              <strong>{id} {jName}</strong>
              <span className="corridor-phase-badge">{phaseTxt}</span>
            </div>
            <small>{sig?.reason ?? '—'} · 受阻 {j ? j.blockedA + j.blockedB : 0} 辆</small>
          </button>;
        })}
      </div>

      <div className="replay-actions corridor-inspect-row">
        <label className="inline-select-label">检查路口<FancySelect ariaLabel="走廊路口" value={node}
          options={[11, 12, 13].map(id => ({ value: id, label: `${id} ${result.config.network.nodes.find(point => point.id === id)?.name ?? ''}` }))}
          onChange={v => setNode(v)}/></label>
        {selectedJunction && <p className="hint">{frame.signals[node].reason} · 下游受阻 {selectedJunction.blockedA + selectedJunction.blockedB} 辆</p>}
      </div>
      <div className="table-scroll"><table aria-label="走廊策略对照" className="html-metric-table">
        <thead><tr><th>策略</th><th>完成</th><th>在途</th><th>入口等待</th><th>总等待（车·秒）</th></tr></thead>
        <tbody>{(['A', 'B'] as const).map(item => {
          const m = result.runs[item].frames[time].metrics;
          const pct = Math.min(100, Math.round((m.totalWait / maxWait) * 100));
          const label = item === 'A' ? 'A · 容量感知' : (result.policies.B === 'pressure-v1' ? 'B · 压力评分' : 'B · 固定配时');
          return <tr key={item} className={side === item ? 'is-active-row' : ''}>
            <th scope="row">{label}</th>
            <td><span className="metric-pill ok">{m.completed}</span></td>
            <td>{m.count}</td>
            <td>{m.pending}</td>
            <td>
              <div className="table-bar-cell">
                <span>{m.totalWait.toFixed(1)}</span>
                <i style={{ width: `${pct}%` }}/>
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table></div>
      <p className="hint">策略 {side} 出口恢复绿灯 {result.runs[side].release.greenAt ?? '—'} 秒</p>
      <button onClick={() => saveJson(`cityverse-corridor-${result.config.seed}-result.json`, { ...result, runId })}>下载走廊结果</button>
    </div>}
  </details>;
}
