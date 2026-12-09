import {useState} from 'react';
import data from '../docs/experiments/multi-junction/summary.json';
import csv from '../docs/experiments/multi-junction/comparison.csv?url';
import configuration from '../docs/experiments/multi-junction/results.json?url';
import FancySelect from './FancySelect';
export default function MultiJunctionEvidence(){
 const [scenario,setScenario]=useState('turns'),rows=data.summaries.filter(r=>r.scenario===scenario);
 const original=data.summaries.find(r=>r.scenario==='turns'&&r.group==='original'&&r.signal==='adaptive')!,combined=data.summaries.find(r=>r.scenario==='turns'&&r.group==='combined'&&r.signal==='adaptive')!;
 return <details className="reroute-details research-evidence multi-junction-evidence"><summary>多路口与转向验证 · {data.runs} 次对照</summary>
 <p className="hint">4 个相邻路口 · 每次 60 辆 · 90 秒需求 + 180 秒观察 · 三种子均值。这里显示离线实验，选择场景可筛选结果。</p>
 <label>验证场景<FancySelect ariaLabel="多路口实验场景" value={scenario} options={data.scenarios.map(s=>({value:s.id,label:s.label}))} onChange={v=>setScenario(v)}/></label>
 <div className="table-scroll"><table><thead><tr><th>信号 / 路口规则</th><th>完成 / 未完成</th><th>总等待 / 车·秒</th><th>下游受阻队列 / 车·秒</th><th>需求清空运行数</th></tr></thead><tbody>{rows.map(r=><tr key={r.signal+r.group}><td>{r.signal==='fixed'?'固定':'自适应'} / {r.group==='original'?'原规则':'组合规则'}</td><td>{r.completed.toFixed(1)} / {r.unfinished.toFixed(1)}</td><td>{r.totalWait.toFixed(0)}</td><td>{r.blockedQueueVehicleSeconds.toFixed(0)}</td><td>{r.clearedRuns} / 3</td></tr>)}</tbody></table></div>
 {scenario==='spillback'&&<><p className="hint">集中出口参照与本场景使用相同出发序列；边界出口在 30–150 秒禁止新车通行，已进入者继续驶离。</p><div className="table-scroll"><table><thead><tr><th>信号 / 规则</th><th>队列传到上游 / 秒</th><th>边界排队峰值</th><th>解除后新增完成均值</th></tr></thead><tbody>{rows.map(r=><tr key={r.signal+r.group}><td>{r.signal==='fixed'?'固定':'自适应'} / {r.group==='original'?'原规则':'组合规则'}</td><td>{r.spillbackToCoreSeconds.toFixed(1)}</td><td>{r.boundaryQueuePeak} 辆</td><td>{r.completedAfterRelease?.toFixed(1)??'—'} 辆</td></tr>)}</tbody></table></div></>}
 <p className="hint">混合转向、自适应信号下，原规则平均完成 {original.completed.toFixed(1)} 辆，组合规则完成 {combined.completed.toFixed(1)} 辆。单路口收益未能稳定推广，两个实验开关继续默认关闭。</p>
 <p className="hint">本批间距、冲突、需求守恒及未清空切相异常帧均为 0。未完成车辆保留统计；持续静止或观察期未清空不直接判定为死锁。详细全红延长、路口内近停、转向次数及逐次指标见下载文件。</p>
 <div className="research-downloads"><a href={csv} download="cityverse-multi-junction.csv">下载多路口 CSV</a><a href={configuration} download="cityverse-multi-junction.json">下载实验配置与原始记录</a></div>
 </details>;
}
