import {summaries} from '../docs/experiments/junction-calibration/results.json';
import csv from '../docs/experiments/junction-calibration/comparison.csv?url';
export default function JunctionCalibrationEvidence(){
 return <details className="reroute-details research-evidence junction-evidence"><summary>路口通行校准 · 36 次对照</summary><p className="hint">中央单路口 · 三种需求强度 × 三种子 × 四组规则 · IDM 路口预瞄 · 固定信号 · 90 秒需求 + 90 秒观察。原规则和实验规则使用相同的出发序列，以下为三种子均值。</p>
 <div className="table-scroll"><table><thead><tr><th>每次需求</th><th>规则</th><th>完成 / 未完成</th><th>已完成平均行程</th><th>最小同轨迹间距</th><th>间距 / 冲突异常帧</th></tr></thead><tbody>{summaries.map(row=><tr key={row.interval+row.group}><td>{row.generated} 辆</td><td>{row.label}</td><td>{row.completed.toFixed(1)} / {row.unfinished.toFixed(1)}</td><td>{row.meanPlannedTrip.toFixed(1)} 秒</td><td>{row.minGap.toFixed(2)} m</td><td>{row.gapViolationFrames} / {row.conflictFrames}</td></tr>)}</tbody></table></div>
 <p className="hint">60 辆需求时，组合规则在三个种子中均完成 60 辆；原规则平均完成 54 辆。单独开启任一项没有改善。90 辆时组合规则仍有未完成需求，不能视为已消除拥堵。</p>
 <p className="hint">间距检查覆盖道路、路口内及出入口过渡，同轨迹中心间距阈值为 5 m；冲突检查按当前简化轨迹规则执行。实验开关同时引入路口内跟随与停止约束，这些结果仍需在更多路口、转向和需求下验证；两项保持默认关闭。</p>
 <div className="research-downloads"><a href={csv} download="cityverse-junction-calibration.csv">下载路口校准 CSV</a></div>
 </details>;
}
