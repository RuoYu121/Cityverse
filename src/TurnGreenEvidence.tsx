import {useState} from 'react';
import data from '../docs/experiments/turn-green-constraint/summary.json';
import csv from '../docs/experiments/turn-green-constraint/comparison.csv?url';
import records from '../docs/experiments/turn-green-constraint/results.json?url';

const seconds=(value:number|null)=>value?.toFixed(1)??'—';

export default function TurnGreenEvidence(){
  const [cohort,setCohort]=useState('new');
  const [scenario,setScenario]=useState('turns');
  const [interval,setInterval]=useState(1);
  const summary=data.summaries.find(row=>row.cohort===cohort&&row.scenario===scenario&&row.interval===interval)!;
  const isSpillback=scenario==='spillback';

  return <details className="reroute-details turn-green-evidence">
    <summary>绿灯延长的对向等待约束 · {data.runs} 次</summary>
    <p className="hint">三组都启用等待排序和直行让行。对向可通行的队首近线等待达到 {data.policy.opposingWaitLimit} 秒时，停止额外延长绿灯。</p>
    <div className="lab-params">
      <label>种子分组<select aria-label="绿灯实验种子" value={cohort} onChange={event=>setCohort(event.target.value)}>
        {data.cohorts.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <label>场景<select aria-label="绿灯实验场景" value={scenario} onChange={event=>setScenario(event.target.value)}>
        {data.scenarios.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <label>需求<select aria-label="绿灯实验需求" value={interval} onChange={event=>setInterval(Number(event.target.value))}>
        {data.intervals.map(item=><option key={item} value={item}>每次 {data.settings.demandSeconds/item} 辆</option>)}
      </select></label>
    </div>
    <div className="table-scroll">
      <table aria-label="绿灯延长策略对照">
        <thead><tr><th>策略</th><th>完成 / 未完成</th><th>转向 P95 / 秒</th><th>直行 P95 / 秒</th><th>未服务近线转向</th><th>{isSpillback?'上游回堵 / 秒':'总等待 / 车·秒'}</th><th>延长被阻止</th></tr></thead>
        <tbody>{summary.outcomes.map(row=><tr key={row.variant}>
          <td>{row.label}</td><td>{row.completed.toFixed(1)} / {row.unfinished.toFixed(1)}</td>
          <td>{seconds(row.turnP95)}</td><td>{seconds(row.straightP95)}</td><td>{row.unservedTurns.toFixed(1)}</td>
          <td>{isSpillback?row.spillbackSeconds.toFixed(1):row.totalWait.toFixed(0)}</td><td>{row.vetoes}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="hint">P95 统计取得通行许可前的近线累计低速等待。表中数值取三个种子的均值，延长被阻止次数为三次运行合计。</p>
    <div className="research-downloads">
      <a href={csv} download="cityverse-turn-green.csv">下载绿灯约束 CSV</a>
      <a href={records} download="cityverse-turn-green.json">下载绿灯约束配置与记录</a>
    </div>
  </details>;
}
