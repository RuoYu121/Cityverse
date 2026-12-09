import { useEffect, useMemo, useRef, useState } from 'react';
import { CorridorMap } from './CorridorPilotPanel';
import { buildForecastRows, forecastHorizon, forecastHistory, predictCorridor, queueTailTolerance,
  type CorridorForecastModel, type ForecastObservation } from './corridorForecast';
import { forecastLaneMeters, type runForecastPair } from './corridorForecastRun';
import bundle from './models/corridor-forecast-v1.json';
import { useCity } from './store';

type Pair = ReturnType<typeof runForecastPair>;
const model = bundle.model as CorridorForecastModel;
const { summary } = bundle;
const referenceColor = '#80d9f2', interventionColor = '#a0e3b1', warningColor = '#f6bc6d';
const number = (value: number) => value.toFixed(1);
const percent = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)}%`;

function QueueChart({ pair, time, prediction, revealed }: { pair: Pair; time: number; prediction: number; revealed: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const { width, height } = context.canvas;
    const left = 52, right = width - 18, top = 17, bottom = height - 38;
    const end = time + forecastHorizon;
    const from = Math.max(0, time - 32);
    const x = (value: number) => left + ((value - from) / (end - from)) * (right - left);
    const y = (value: number) => bottom - value / forecastLaneMeters * (bottom - top);
    const threshold = forecastLaneMeters - queueTailTolerance;
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#2a3a40';
    context.fillRect(x(time), top, right - x(time), bottom - top);
    context.strokeStyle = '#68808a';
    context.lineWidth = 1;
    for (const level of [0, 10, threshold]) {
      context.setLineDash(level === threshold ? [6, 4] : []);
      context.beginPath();
      context.moveTo(left, y(level));
      context.lineTo(right, y(level));
      context.stroke();
      context.fillStyle = '#c6dee5';
      context.font = '19px system-ui, sans-serif';
      context.textAlign = 'right';
      context.fillText(`${Math.round(level)} m`, left - 5, y(level) + 6);
    }
    function trace(observations: ForecastObservation[], color: string) {
      context!.setLineDash([]);
      context!.strokeStyle = color;
      context!.lineWidth = 4;
      context!.beginPath();
      for (let second = from; second <= (revealed ? end : time); second++) {
        const value = observations[second].queueMeters;
        if (second === from) context!.moveTo(x(second), y(value));
        else context!.lineTo(x(second), y(value));
      }
      context!.stroke();
    }
    trace(pair.reference.observations, referenceColor);
    if (revealed) trace(pair.intervention.observations, interventionColor);
    context.setLineDash([7, 5]);
    context.lineWidth = 3;
    context.strokeStyle = warningColor;
    context.beginPath();
    context.moveTo(x(time), y(prediction));
    context.lineTo(right, y(prediction));
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = '#c6dee5';
    context.textAlign = 'left';
    context.fillText(`${from} s`, left, height - 10);
    context.textAlign = 'center';
    context.fillText(`${time} s`, x(time), height - 10);
    context.textAlign = 'right';
    context.fillText(`${end} s`, right, height - 10);
  }, [pair, time, prediction, revealed]);
  return <figure className="forecast-chart">
    <canvas ref={canvas} width={660} height={242} role="img"
      aria-label={`${time} 秒到 ${time + forecastHorizon} 秒的队列预测${revealed ? '与实际队列' : ''}`}/>
    <figcaption><span style={{ color: referenceColor }}>原配时队列</span>
      {revealed && <span style={{ color: interventionColor }}>限流队列</span>}
      <span style={{ color: warningColor }}>预测峰值</span><span>灰虚线为回堵线</span></figcaption>
  </figure>;
}

export default function CorridorForecastPanel() {
  const [caseType, setCaseType] = useState('intervention');
  const [pair, setPair] = useState<Pair | null>(null);
  const [time, setTime] = useState(forecastHistory - 1);
  const [revealed, setRevealed] = useState(false);
  const [side, setSide] = useState<'A' | 'B'>('A');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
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
  const config = caseType === 'failure' && summary.failure ? summary.failure.config : bundle.demo;
  const rows = useMemo(() => pair ? buildForecastRows(pair.reference.observations) : [], [pair]);
  const row = rows[time - forecastHistory + 1];
  const prediction = row ? predictCorridor(model, row.features, forecastLaneMeters) : null;
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
  }
  function run() {
    stop();
    setBusy(true);
    setPair(null);
    setSide('A');
    setRevealed(false);
    setStatus('正在运行同需求的两组仿真');
    setError('');
    try {
      const active = new Worker(new URL('./corridorForecast.worker.ts', import.meta.url), { type: 'module' });
      worker.current = active;
      active.onmessage = (event: MessageEvent<{ result: Pair } | { error: string }>) => {
        if (worker.current !== active) return;
        stop();
        if ('error' in event.data) {
          setStatus('');
          setError(event.data.error);
          return;
        }
        const result = event.data.result;
        const firstWarning = buildForecastRows(result.reference.observations).find(item =>
          !result.reference.observations[item.time].spillback && predictCorridor(model, item.features, forecastLaneMeters).alert);
        setTime(caseType === 'failure' && summary.failure ? summary.failure.time : firstWarning?.time ?? result.config.holdStart);
        setPair(result);
        setStatus('已生成预测与处置对照');
      };
      active.onerror = () => {
        stop();
        setStatus('');
        setError('预测计算失败，请重试。');
      };
      active.postMessage({ config, model });
    } catch (cause) {
      stop();
      setStatus('');
      setError(cause instanceof Error ? cause.message : '无法启动预测');
    }
  }
  useEffect(() => {
    if (labTarget !== 'corridor-forecast' || labTargetNonce === 0) return;
    if (detailsRef.current) detailsRef.current.open = true;
    if (!pair && !worker.current && !autoRanRef.current) {
      autoRanRef.current = true;
      run();
    }
  }, [labTarget, labTargetNonce]);

  return <details
    id="corridor-forecast"
    ref={detailsRef}
    className="research-group corridor-forecast"
    onToggle={e => {
      if (e.currentTarget.open && !pair && !busy && !autoRanRef.current) {
        autoRanRef.current = true;
        run();
      }
    }}
  >
    <summary>20 秒回堵预警</summary>
    <p className="hint">东向出口 13–14（标准三路口基准路网 {bundle.model ? 'organic-corridor-v1' : ''}，独立于当前三维场景）。拖动时间轴，先看模型判断，再揭晓仿真里的未来 20 秒。</p>
    <div className="replay-transport">
      <label>测试集案例<select value={caseType} disabled={busy} onChange={event => {
        setCaseType(event.target.value); setPair(null); setStatus(''); setError('');
      }}><option value="intervention">处置预演</option>{summary.failure && <option value="failure">漏报案例</option>}</select></label>
      <button type="button" disabled={busy} onClick={run}>运行预测案例</button>
      {busy && <button type="button" onClick={() => { stop(); setStatus('已取消计算'); }}>取消计算</button>}
    </div>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="event-error">{error}</p>}
    {pair && row && prediction && <div className="corridor-results">
      <div className="forecast-readout" data-forecast-output>
        <div><span>未来 20 秒预计最长队列</span><strong>{number(prediction.maxQueueMeters)} <small>米</small></strong></div>
        <div><span>回堵风险分</span><strong>{Math.round(prediction.risk * 100)} <small>/ 100</small></strong>
          <span className="forecast-alert">{pair.reference.observations[time].spillback ? '回堵已发生' : prediction.alert ? '回堵预警' : '未达到预警线'}</span></div>
      </div>
      <label className="corridor-timeline">预测时点 <output>{time} 秒</output>
        <input type="range" aria-label="预测时点" min={forecastHistory - 1} max={rows.at(-1)?.time} value={time}
          onChange={event => { setTime(Number(event.target.value)); setRevealed(false); }}/>
      </label>
      <QueueChart pair={pair} time={time} prediction={prediction.maxQueueMeters} revealed={revealed}/>
      <button type="button" aria-pressed={revealed} onClick={() => setRevealed(value => !value)}>
        {revealed ? '隐藏仿真结果' : '揭晓仿真结果'}</button>
      {revealed && <p data-observed-output>原配时仿真最长队列 {number(row.maxQueueMeters)} 米。
        {row.onset === null ? '窗口内未观测到回堵。' : `窗口内在第 ${row.onset} 秒观测到回堵。`}</p>}
      <div className="replay-transport">
        <button type="button" aria-pressed={side === 'A'} onClick={() => setSide('A')}>原配时</button>
        <button type="button" aria-pressed={side === 'B'} onClick={() => setSide('B')}>预警限流</button>
      </div>
      <CorridorMap network={pair.network} frame={(side === 'A' ? pair.reference : pair.intervention).frames[time]} side={side} node={13}/>
      <p className="hint">同一批 {pair.demand.departures.length} 次出发。限流点 {model.meter.outgoing}，每次 {model.meter.holdSeconds} 秒。
        本例实际限制 {pair.intervention.metrics.meteredVehicles} 辆车的放行。</p>
      <div className="table-scroll"><table aria-label="处置对照"><thead><tr><th>240 秒内</th><th>原配时</th><th>预警限流</th></tr></thead>
        <tbody>{([
          ['回堵时长（秒）', 'spillbackSeconds'], ['完成车辆', 'completed'], ['未完成车辆', 'unfinished'],
          ['支路停车等待（车秒）', 'sideWaitSeconds'],
        ] as const).map(([label, key]) => <tr key={key}><th scope="row">{label}</th>
          <td>{pair.reference.metrics[key]}</td><td>{pair.intervention.metrics[key]}</td></tr>)}</tbody>
      </table></div>
    </div>}
    <details className="forecast-evaluation">
      <summary>独立测试与基线</summary>
      <p className="hint">{summary.testRuns} 次合成仿真，{summary.testWindows} 个预测时点。每次运行只进入一个数据分区。</p>
      <div className="table-scroll"><table aria-label="预测评估"><thead><tr><th>方法</th><th>MAE（米）</th><th>漏报</th><th>误报</th><th>F1</th></tr></thead>
        <tbody>{([
          ['完整模型', summary.test.full], ['去掉邻路口特征', summary.test.local],
          ['维持当前队列', summary.test.persistence], ['队列阈值', summary.test.threshold],
        ] as const).map(([label, score]) => <tr key={label}><th scope="row">{label}</th><td>{score.maeMeters?.toFixed(2)}</td>
          <td>{score.fn}</td><td>{score.fp}</td><td>{percent(score.f1)}</td></tr>)}</tbody>
      </table></div>
      <p>完整模型提前覆盖 {summary.test.full.warnedEvents}/{summary.test.full.events} 次回堵，
        {summary.test.full.meanLeadSeconds !== null && <>命中事件平均提前 {number(summary.test.full.meanLeadSeconds)} 秒。</>}</p>
    </details>
  </details>;
}
