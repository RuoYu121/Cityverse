import {useState} from 'react';
import TurnFairnessAblationEvidence from './TurnFairnessAblationEvidence';
import TurnGreenEvidence from './TurnGreenEvidence';
import data from '../docs/experiments/turn-fairness/summary.json';
import csv from '../docs/experiments/turn-fairness/comparison.csv?url';
import configuration from '../docs/experiments/turn-fairness/results.json?url';
export default function TurnFairnessEvidence(){
 const [cohort,setCohort]=useState('validation'),[scenario,setScenario]=useState('turns'),rows=data.summaries.filter(r=>r.cohort===cohort&&r.scenario===scenario);
 const combined=rows.find(r=>r.variant==='combined'&&r.signal==='adaptive')!,fair=rows.find(r=>r.variant==='fair'&&r.signal==='adaptive')!;
 return <details className="reroute-details research-evidence turn-fairness-evidence"><summary>转向公平性 · {data.runs} 次配对实验</summary>
 <p className="hint">同一份四路口需求 · IDM 路口预瞄 · 原规则 / 组合规则 / 组合加转向保护。原对照种子 2026–2028，新增验证种子 2029–2031；每次 60 辆，90 秒需求 + 180 秒观察，表内数值按三种子取均值。</p>
 <div className="lab-params"><label>种子分组<select aria-label="公平性种子分组" value={cohort} onChange={e=>setCohort(e.target.value)}>{data.cohorts.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label><label>验证场景<select aria-label="公平性实验场景" value={scenario} onChange={e=>setScenario(e.target.value)}>{data.scenarios.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label></div>
 <div className="table-scroll"><table><thead><tr><th>信号 / 策略</th><th>完成 / 未完成</th><th>总等待 / 车·秒</th><th>转向近线 P95 / 秒</th><th>末尾未服务近线转向</th><th>较组合完成差</th></tr></thead><tbody>{rows.map(r=><tr key={r.variant+r.signal}><td>{r.signal==='fixed'?'固定':'自适应'} / {r.rule}</td><td>{r.completed.toFixed(1)} / {r.unfinished.toFixed(1)}</td><td>{r.totalWait.toFixed(0)}</td><td>{r.meanRunTurnP95?.toFixed(1)??'—'}</td><td>{r.unservedNearLineTurns.toFixed(1)} 辆</td><td>{r.deltaCompletedVersusCombined>0?'+':''}{r.deltaCompletedVersusCombined.toFixed(1)} 辆</td></tr>)}</tbody></table></div>
 <p className="hint">当前场景、自适应信号：组合规则完成 {combined.completed.toFixed(1)} 辆，转向保护完成 {fair.completed.toFixed(1)} 辆。保护效果随场景变化，回堵验证仍有回退，保护保持默认关闭。</p>
 <p className="hint">P95 先对每次已获许可转向的近线低速累计等待计算，再对三种子取均值。它不包含整条行程的等待，且只统计已获许可样本；末尾仍未服务的近线转向另列，需与未完成需求一起看。</p>
 <p className="hint">策略参数：近线 {data.policy.distance} m，低速等待 {data.policy.wait} 秒；每绿灯阶段最多额外保留 {data.policy.greenExtension} 秒，自适应绿灯仍不超过 30 秒。新策略关闭时已重放历史结果；本批间距、冲突、守恒与清空切相检查均通过。</p>
 <div className="research-downloads"><a href={csv} download="cityverse-turn-fairness.csv">下载转向公平性 CSV</a><a href={configuration} download="cityverse-turn-fairness.json">下载公平性实验配置与记录</a></div>
 <TurnFairnessAblationEvidence/>
 <TurnGreenEvidence/>
 </details>;
}
