import { useEffect, useRef, useState } from 'react';
import { createCorridorPilot, validateCorridorPilot, type CorridorPilotResult } from './corridorPilot';
import type { CorridorNetworkData } from './networkImport';
import type { ReplayFrame } from './pairedSceneReplay';
import { useCity } from './store';

type Side = 'A' | 'B';
type WorkerMessage = { type: 'progress'; done: number; total: number }
  | { type: 'done'; result: CorridorPilotResult } | { type: 'error'; message: string };

export function CorridorMap({ network, frame, side, node }: {
  network: CorridorNetworkData; frame: ReplayFrame; side: Side; node: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const drawing = canvas.current;
    const context = drawing?.getContext('2d');
    if (!drawing || !context) return;
    const { nodes, edges } = network;
    const minX = Math.min(...nodes.map(point => point.x)), maxX = Math.max(...nodes.map(point => point.x));
    const minZ = Math.min(...nodes.map(point => point.z)), maxZ = Math.max(...nodes.map(point => point.z));
    const scale = Math.min((drawing.width - 64) / Math.max(1, maxX - minX), (drawing.height - 68) / Math.max(1, maxZ - minZ));
    function project(x: number, z: number): [number, number] {
      return [(x - (minX + maxX) / 2) * scale + drawing!.width / 2, (z - (minZ + maxZ) / 2) * scale + drawing!.height / 2];
    }
    context.clearRect(0, 0, drawing.width, drawing.height);
    context.lineCap = 'round';
    for (const edge of edges) {
      const [a, b] = edge.line;
      const offsetX = (b.z - a.z) * 1.4 / edge.length;
      const offsetZ = (b.x - a.x) * 1.4 / edge.length;
      const active = frame.events[edge.id] === 'hold';
      context.strokeStyle = active ? '#fbbb77' : (frame.queues[edge.id] ?? 0) > 0 ? '#72c3ce' : '#355662';
      context.lineWidth = active ? 6 : 3;
      context.beginPath();
      context.moveTo(...project(a.x - offsetX, a.z + offsetZ));
      context.lineTo(...project(b.x - offsetX, b.z + offsetZ));
      context.stroke();
    }
    context.textAlign = 'center';
    context.font = '22px system-ui, sans-serif';
    for (const point of nodes.filter(point => frame.junctions[point.id])) {
      const [x, y] = project(point.x, point.z);
      context.fillStyle = point.id === node ? '#d9f0f0' : '#98bfc6';
      context.beginPath();
      context.arc(x, y, point.id === node ? 7 : 5, 0, Math.PI * 2);
      context.fill();
      context.fillText(String(point.id), x, y - 16);
    }
    context.fillStyle = side === 'A' ? '#bde4c5' : '#c0bcf3';
    for (const { x, z } of frame.vehicles) {
      const [px, py] = project(x, z);
      context.fillRect(px - 3, py - 2, 6, 4);
    }
  }, [network, frame, side, node]);
  return <canvas ref={canvas} width={720} height={280} role="img" aria-label={`策略 ${side}，${frame.time} 秒的三路口走廊`}
    data-time={frame.time} data-side={side}/>;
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
  return <details
    id="corridor-pilot"
    ref={detailsRef}
    className="corridor-pilot experiment-panel"
    onToggle={e => {
      if (e.currentTarget.open && !result && !busy && !autoRanRef.current) {
        autoRanRef.current = true;
        run();
      }
    }}
  >
    <summary>三路口走廊</summary>
    <div className="replay-actions">
      <button onClick={run} disabled={busy || loading}>运行走廊案例</button>
      {busy && <button onClick={() => { stop(); setStatus('走廊运行已取消'); }}>取消运行</button>}
      <label>导入案例 JSON<input aria-label="导入走廊案例" type="file" accept=".json,application/json" disabled={busy || loading}
        onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void importCase(file); event.currentTarget.value = ''; }}/></label>
      <button onClick={() => saveJson(`cityverse-corridor-${input.seed}-case.json`, input)}>下载案例 JSON</button>
      <label>策略 B<select aria-label="走廊策略 B" value={input.comparison ?? 'fixed'} disabled={busy || loading}
        onChange={event => {
          setInput({ ...input, comparison: event.target.value === 'pressure-v1' ? 'pressure-v1' : 'fixed' });
          setStatus('');
          setResult(null);
        }}><option value="fixed">固定配时</option><option value="pressure-v1">压力评分（研究）</option></select></label>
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
      <CorridorMap network={result.config.network} frame={frame} side={side} node={node}/>
      <p className="hint">橙色标记阻塞请求窗，青色道路有低速车辆</p>
      <div className="replay-actions">
        <label>检查路口<select aria-label="走廊路口" value={node} onChange={event => setNode(+event.target.value)}>
          {[11, 12, 13].map(id => <option key={id} value={id}>{id} {result.config.network.nodes.find(point => point.id === id)?.name}</option>)}
        </select></label>
        {selectedJunction && <p className="hint">{frame.signals[node].reason} · 下游受阻 {selectedJunction.blockedA + selectedJunction.blockedB} 辆</p>}
      </div>
      <div className="table-scroll"><table aria-label="走廊策略对照">
        <thead><tr><th>策略</th><th>完成</th><th>在途</th><th>入口等待</th><th>总等待（车·秒）</th></tr></thead>
        <tbody>{(['A','B'] as const).map(item => {
          const m = result.runs[item].frames[time].metrics;
          return <tr key={item}><th scope="row">{item}</th><td>{m.completed}</td><td>{m.count}</td><td>{m.pending}</td><td>{m.totalWait.toFixed(1)}</td></tr>;
        })}</tbody>
      </table></div>
      <p className="hint">策略 {side} 出口恢复绿灯 {result.runs[side].release.greenAt ?? '—'} 秒</p>
      <button onClick={() => saveJson(`cityverse-corridor-${result.config.seed}-result.json`, { ...result, runId })}>下载走廊结果</button>
    </div>}
  </details>;
}
