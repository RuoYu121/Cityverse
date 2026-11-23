import {useState} from 'react';
import data from '../docs/experiments/turn-fairness-ablation/summary.json';
import csv from '../docs/experiments/turn-fairness-ablation/comparison.csv?url';
import records from '../docs/experiments/turn-fairness-ablation/results.json?url';

function signed(value:number|null){
  if(value===null)return '—';
  const rounded=Math.round(value*10)/10;
  return `${rounded>0?'+':''}${rounded.toFixed(1)}`;
}

export default function TurnFairnessAblationEvidence(){
  const [cohort,setCohort]=useState('new');
  const [scenario,setScenario]=useState('turns');
  const [interval,setInterval]=useState(1.5);
  const summary=data.summaries.find(row=>row.cohort===cohort&&row.scenario===scenario&&row.interval===interval)!;

  return <details className="reroute-details turn-ablation-evidence">
    <summary>三项规则拆分对照 · {data.runs} 次</summary>
    <p className="hint">组合规则下使用自适应信号。八种开关组合共用相同的出发序列，每组取三种子均值。</p>
    <div className="lab-params">
      <label>种子分组<select aria-label="拆分实验种子" value={cohort} onChange={event=>setCohort(event.target.value)}>
        {data.cohorts.map(group=><option key={group.id} value={group.id}>{group.label}</option>)}
      </select></label>
      <label>场景<select aria-label="拆分实验场景" value={scenario} onChange={event=>setScenario(event.target.value)}>
        {data.scenarios.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <label>需求<select aria-label="拆分实验需求" value={interval} onChange={event=>setInterval(Number(event.target.value))}>
        {data.demandLevels.map(level=><option key={level.interval} value={level.interval}>{level.label}</option>)}
      </select></label>
    </div>
    <div className="table-scroll">
      <table aria-label="单项规则平均影响">
        <thead><tr><th>单项开关</th><th>完成变化 / 辆</th><th>总等待变化 / 车·秒</th><th>近线 P95 变化 / 秒</th><th>未服务近线转向变化 / 辆</th></tr></thead>
        <tbody>{summary.effects.map((effect,index)=><tr key={effect.factor}>
          <td>{data.factors[index].label}</td><td>{signed(effect.completionDelta)}</td><td>{signed(effect.totalWaitDelta)}</td>
          <td>{signed(effect.p95Delta)}</td><td>{signed(effect.unservedDelta)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="hint">每项比较同一种子、其余两项开关相同的运行，取 12 对的开启减关闭均值。P95 使用两次运行都有已获许可转向的配对。</p>
    <div className="table-scroll">
      <table aria-label="八种规则组合">
        <thead><tr><th>策略组合</th><th>完成 / 未完成</th><th>总等待 / 车·秒</th><th>转向近线 P95 / 秒</th><th>未服务近线转向 / 辆</th></tr></thead>
        <tbody>{summary.combinations.map(row=><tr key={row.combination}>
          <td>{data.combinations[row.combination].label}</td><td>{row.completed.toFixed(1)} / {row.unfinished.toFixed(1)}</td>
          <td>{row.totalWait.toFixed(0)}</td><td>{row.p95?.toFixed(1)??'—'}</td><td>{row.unservedNearLineTurns.toFixed(1)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="research-downloads">
      <a href={csv} download="cityverse-turn-ablation.csv">下载拆分实验 CSV</a>
      <a href={records} download="cityverse-turn-ablation.json">下载实验配置与逐次记录</a>
    </div>
  </details>;
}
