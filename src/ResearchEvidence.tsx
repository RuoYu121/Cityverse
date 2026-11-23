import research from '../docs/experiments/research-summary.json';
import sumo from '../docs/experiments/sumo/sumo-results.json';
import city from '../docs/experiments/sumo/cityverse-results.json';
import followingCsv from '../docs/experiments/following-organic-v1.csv?url';
import routingCsv from '../docs/experiments/routing-organic-v1.csv?url';
import sumoCsv from '../docs/experiments/sumo/comparison.csv?url';
import {followingLabels,type FollowingModel} from './following';
const labels:Record<string,string>={normal:'日常',peak:'高峰',incident:'拥堵'};
export default function ResearchEvidence(){
 const r=research.routing,saving=(1-r.astarExpanded/r.dijkstraExpanded)*100;
 return <details className="reroute-details research-evidence"><summary>查看阶段对照记录 · 跟车 / 寻路 / SUMO</summary><p className="hint">离线复现实验，路网 {research.networkVersion}；与当前实时城市分开。全城对照：3 个场景 × 3 个模型 × 3 个种子，需求 90 秒 + 观察 60 秒。</p>
 <div className="table-scroll"><table><thead><tr><th>场景 / 跟车</th><th>完成均值</th><th>未完成均值</th><th>总等待均值</th></tr></thead><tbody>{research.following.map(row=><tr key={row.scenario+row.model}><td>{labels[row.scenario]} / {followingLabels[row.model as FollowingModel]}</td><td>{row.completed.toFixed(1)}</td><td>{row.unfinished.toFixed(1)}</td><td>{row.totalWait.toFixed(0)} 车·秒</td></tr>)}</tbody></table></div>
 <p className="hint">预瞄模型结果因场景而异，基础 IDM 继续作为默认；需同时关注完成量和未完成量。</p>
 <p className="hint">A* / Dijkstra：{r.queries} 组起终点与快照，{r.equalCost?'最优代价全部一致':'存在差异'}。累计展开节点 {r.astarExpanded} / {r.dijkstraExpanded}，此批 A* 少 {saving.toFixed(1)}%；这是搜索量对照。</p>
 <h4>SUMO 单路口交叉实验</h4><p className="hint">{sumo.sumoVersion} · 共享 60 辆出发需求 · 90 秒需求 + 90 秒观察。以下 CITYVERSE 使用路口预瞄模型。</p>
 <div className="table-scroll"><table><thead><tr><th>种子</th><th>CITYVERSE 完成 / 未完成</th><th>SUMO 完成 / 未完成</th><th>SUMO 碰撞 / 急刹</th></tr></thead><tbody>{sumo.rows.map(row=>{const c=city.find(c=>c.seed===row.seed&&c.model==='idm-plus')!;return <tr key={row.seed}><td>{row.seed}</td><td>{c.completed} / {c.unfinished}</td><td>{row.completed} / {row.unfinished}</td><td>{row.collisions} / {row.emergencyBrakes}</td></tr>;})}</tbody></table></div>
 <p className="hint">两引擎的路口占用、清空规则和车辆位置定义不同；CITYVERSE 低于 1 m/s 的等待与 SUMO 不高于 0.1 m/s 的等待分栏记录。单路口结果用于发现模型差异，尚未做真实交通标定。</p>
 <div className="research-downloads"><a href={followingCsv} download="cityverse-following.csv">跟车 CSV ↓</a><a href={routingCsv} download="cityverse-routing.csv">寻路 CSV ↓</a><a href={sumoCsv} download="cityverse-sumo.csv">SUMO CSV ↓</a></div>
 </details>;
}
