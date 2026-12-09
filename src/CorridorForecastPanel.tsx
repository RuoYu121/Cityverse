import { useEffect, useMemo, useRef, useState } from 'react';
import { CorridorMap } from './CorridorPilotPanel';
import { buildForecastRows, forecastHorizon, forecastHistory, predictCorridor, queueTailTolerance,
  type CorridorForecastModel, type ForecastObservation } from './corridorForecast';
import { forecastLaneMeters, type runForecastPair } from './corridorForecastRun';
import bundle from './models/corridor-forecast-v1.json';
import { useCity } from './store';
import FancySelect from './FancySelect';

type Pair = ReturnType<typeof runForecastPair>;
const model = bundle.model as CorridorForecastModel;
const { summary } = bundle;
const referenceColor = 'var(--forecast-ref)', interventionColor = 'var(--forecast-int)', warningColor = 'var(--forecast-warn)';
const number = (value: number) => value.toFixed(1);
const percent = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)}%`;

function QueueChart({ pair, time, prediction, revealed }: { pair: Pair; time: number; prediction: number; revealed: boolean }) {
  const width = 680, height = 232;
  const left = 52, right = width - 18, top = 16, bottom = height - 34;
  const end = time + forecastHorizon;
  const from = Math.max(0, time - 32);
  const x = (value: number) => left + ((value - from) / Math.max(1, end - from)) * (right - left);
  const y = (value: number) => bottom - (value / forecastLaneMeters) * (bottom - top);
  const threshold = forecastLaneMeters - queueTailTolerance;

  const tracePoints = (observations: ForecastObservation[], until: number) => {
    const pts: string[] = [];
    for (let second = from; second <= Math.min(observations.length - 1, until); second++) {
      pts.push(`${x(second).toFixed(1)},${y(observations[second].queueMeters).toFixed(1)}`);
    }
    return pts.join(' ');
  };
  const refPts = tracePoints(pair.reference.observations, revealed ? end : time);
  const refAreaPts = refPts ? `${x(from).toFixed(1)},${bottom} ${refPts} ${x(Math.min(pair.reference.observations.length - 1, revealed ? end : time)).toFixed(1)},${bottom}` : '';
  const intPts = revealed ? tracePoints(pair.intervention.observations, end) : '';

  return <figure className="forecast-chart">
    <svg
      className="forecast-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${time} 秒到 ${end} 秒的队列预测${revealed ? '与实际队列' : ''}`}
    >
      <defs>
        <linearGradient id="forecastRefGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={referenceColor} stopOpacity="0.28"/>
          <stop offset="100%" stopColor={referenceColor} stopOpacity="0.02"/>
        </linearGradient>
      </defs>
      {/* Future horizon shaded window */}
      <rect x={x(time)} y={top} width={Math.max(0, right - x(time))} height={bottom - top} fill="var(--forecast-horizon-bg)"/>
      {/* Horizontal gridlevels */}
      {[0, 10, threshold].map(level => <g key={level}>
        <line
          x1={left} y1={y(level)} x2={right} y2={y(level)}
          stroke="var(--forecast-grid-line)"
          strokeWidth={1}
          strokeDasharray={level === threshold ? '5 4' : undefined}
        />
        <text x={left - 6} y={y(level) + 4} textAnchor="end" className="forecast-axis-label">{Math.round(level)} m</text>
      </g>)}
      {/* Reference & Intervention area / curves */}
      {refAreaPts && <polygon points={refAreaPts} fill="url(#forecastRefGrad)"/>}
      {refPts && <polyline fill="none" stroke={referenceColor} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" points={refPts}/>}
      {intPts && <polyline fill="none" stroke={interventionColor} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" points={intPts}/>}
      {/* Predicted peak line & current time marker */}
      <line x1={x(time)} y1={y(prediction)} x2={right} y2={y(prediction)} stroke={warningColor} strokeWidth={2.2} strokeDasharray="6 4"/>
      <line x1={x(time)} y1={top} x2={x(time)} y2={bottom} stroke="var(--forecast-now-line)" strokeWidth={1.2} strokeDasharray="3 3"/>
      <circle cx={x(time)} cy={y(prediction)} r={4} fill={warningColor}/>
      {/* Time ticks */}
      <text x={left} y={height - 10} textAnchor="start" className="forecast-axis-label">{from} s</text>
      <text x={x(time)} y={height - 10} textAnchor="middle" className="forecast-axis-label is-now">{time} s</text>
      <text x={right} y={height - 10} textAnchor="end" className="forecast-axis-label">{end} s</text>
    </svg>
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
    className="research-group corridor-forecast lab-card"
    onToggle={e => {
      if (e.currentTarget.open && !pair && !busy && !autoRanRef.current) {
        autoRanRef.current = true;
        run();
      }
    }}
  >
    <summary><span><span className="eyebrow">SPILLBACK FORECAST</span><strong>20 秒回堵预警（矢量预测与干预对照）</strong></span><b>展开 ↗</b></summary>
    <p className="hint">东向出口 13–14（标准三路口基准路网 {bundle.model ? 'organic-corridor-v1' : ''}，独立于当前三维场景）。拖动时间轴，先看模型判断，再揭晓仿真里的未来 20 秒。</p>
    <div className="replay-transport corridor-toolbar">
      <label className="inline-select-label">测试集案例<FancySelect
        ariaLabel="测试集案例"
        value={caseType}
        disabled={busy}
        options={[
          { value: 'intervention', label: '处置预演' },
          ...(summary.failure ? [{ value: 'failure', label: '漏报案例' }] : []),
        ]}
        onChange={next => {
          setCaseType(next); setPair(null); setStatus(''); setError('');
        }}
      /></label>
      <button type="button" className="primary" disabled={busy} onClick={run}>运行预测案例</button>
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
      <div className="table-scroll"><table aria-label="处置对照" className="html-metric-table"><thead><tr><th>240 秒内</th><th>原配时</th><th>预警限流</th></tr></thead>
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
