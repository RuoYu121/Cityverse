import {routeDistance,NETWORK_VERSION,type SearchResult} from './network';
export type RouteSnapshot={start:number;end:number;time:number;weights:Record<string,number>;results:SearchResult[]};
export default function RouteComparison({snapshot,onShow}:{snapshot:RouteSnapshot;onShow:(path:number[])=>void}){
 const [a,d]=snapshot.results,equal=a.path.length&&d.path.length?Math.abs(a.cost-d.cost)<1e-8:!a.path.length&&!d.path.length;
 function download(){
  const header='network_version,simulation_time,start,end,algorithm,reachable,cost,distance_m,expanded_nodes,relaxations,path,weights_json';
  const weights='"'+JSON.stringify(snapshot.weights,(_,v)=>typeof v==='number'&&!Number.isFinite(v)?'closed':v).replace(/"/g,'""')+'"';
  const csv=header+'\n'+snapshot.results.map(r=>[NETWORK_VERSION,snapshot.time,snapshot.start,snapshot.end,r.algorithm,!!r.path.length,Number.isFinite(r.cost)?r.cost:'',r.path.length?routeDistance(r.path):'',r.expanded,r.relaxed,r.path.join('>'),weights].join(',')).join('\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='cityverse-routing-comparison.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <details className="reroute-details"><summary>A* / Dijkstra 对照</summary><p className="hint">同一次路况快照 · {snapshot.time.toFixed(1)} 秒 · {equal?'最优代价一致':'结果不一致，请检查'}。相同代价可能对应不同路线。</p><div className="table-scroll"><table><thead><tr><th>算法</th><th>代价</th><th>展开节点</th></tr></thead><tbody>{snapshot.results.map(r=><tr key={r.algorithm}><td>{r.algorithm==='astar'?'A*':'Dijkstra'}</td><td>{Number.isFinite(r.cost)?r.cost.toFixed(3):'不可达'}</td><td>{r.expanded}</td></tr>)}</tbody></table></div><div className="event-actions">{snapshot.results.map(r=><button key={r.algorithm} onClick={()=>onShow(r.path)}>{r.algorithm==='astar'?'显示 A*':'显示 Dijkstra'}</button>)}<button onClick={download}>导出对照 CSV</button></div><p className="hint">代价含道路长度及拥堵权重，单位不是秒。展开节点包含终点；49 路口上不以单次毫秒耗时判断快慢。</p></details>;
}
