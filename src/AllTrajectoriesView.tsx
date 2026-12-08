import {useMemo, useState} from 'react';
import {carPose, edges, names, nodes, routeDistance, type Car} from './simulation';
import {getCityScene} from './cityModels';
import {routePolyline} from './routeGeometry';
import {selectedVehicle, useCity} from './store';

type FilterKind = 'all' | 'slow' | 'rerouted' | 'manual';
type PathSpan = 'full' | 'remaining';

const carColor = (car: Car, isManual: boolean, isRerouted: boolean) => {
  if (isManual) return '#58b4ff';
  if (isRerouted) return '#a78bfa';
  if (car.speed < 1) return '#f59e0b';
  return '#34d399';
};

function remainingPolyline(car: Car): Array<[number, number, number]> {
  const pose = carPose(car);
  const restNodes = car.path.slice(car.leg + 1);
  if (restNodes.length < 2) {
    const end = nodes[car.path[car.path.length - 1]];
    return end ? [[pose.x, 0.48, pose.z], [end.x, 0.48, end.z]] : [];
  }
  return [[pose.x, 0.48, pose.z], ...routePolyline(restNodes)];
}

export default function AllTrajectoriesView({onJumpTo3D}: {onJumpTo3D: (carId: number) => void}) {
  const mapId = useCity(s => s.mapId);
  const sim = useCity(s => s.sim);
  useCity(s => s.revision);
  const current = useCity(selectedVehicle);
  const [filter, setFilter] = useState<FilterKind>('all');
  const [span, setSpan] = useState<PathSpan>('remaining');
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const {viewBox, underlays} = useMemo(() => {
    const xs = nodes.map(n => n.x);
    const zs = nodes.map(n => n.z);
    const minX = Math.min(...xs) - 20;
    const minZ = Math.min(...zs) - 20;
    const maxX = Math.max(...xs) + 20;
    const maxZ = Math.max(...zs) + 20;
    return {
      viewBox: `${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`,
      underlays: getCityScene(mapId).underlays,
    };
  }, [mapId]);

  const reroutedIds = useMemo(() => new Set(sim.rerouteLog.map(r => r.carId)), [sim, sim.reroutes]);

  const items = useMemo(() => {
    return sim.cars.map(car => {
      const isManual = sim.manualCarIds.has(car.id);
      const isRerouted = reroutedIds.has(car.id);
      const pts = span === 'full' ? routePolyline(car.path) : remainingPolyline(car);
      const remDist = routeDistance(car.path.slice(car.leg));
      const pose = carPose(car);
      return {
        car,
        isManual,
        isRerouted,
        color: carColor(car, isManual, isRerouted),
        pointsAttr: pts.map(([x, , z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join(' '),
        remDist,
        pose,
      };
    });
  }, [sim, sim.cars, reroutedIds, span]);

  const filtered = useMemo(() => {
    return items.filter(item => {
      if (filter === 'slow') return item.car.speed < 1;
      if (filter === 'rerouted') return item.isRerouted;
      if (filter === 'manual') return item.isManual;
      return true;
    });
  }, [items, filter]);

  const insights = useMemo(() => {
    const corridorCounts = new Map<string, number>();
    let totalRem = 0;
    for (const item of items) {
      totalRem += item.remDist;
      for (let i = item.car.leg; i < item.car.path.length - 1; i++) {
        const key = `${item.car.path[i]}-${item.car.path[i + 1]}`;
        corridorCounts.set(key, (corridorCounts.get(key) ?? 0) + 1);
      }
    }
    const topCorridors = [...corridorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([key, count]) => {
        const [f, t] = key.split('-').map(Number);
        return {key, label: `${names[f]} → ${names[t]}`, count};
      });
    return {
      total: items.length,
      avgRem: items.length ? totalRem / items.length : 0,
      reroutedCount: items.filter(i => i.isRerouted).length,
      manualCount: items.filter(i => i.isManual).length,
      topCorridors,
    };
  }, [items]);

  const activeFocusId = hoveredId ?? (current && !current.arrived ? current.id : null);

  return (
    <div className="all-traj-view">
      <div className="all-traj-toolbar">
        <div className="all-traj-pills" role="group" aria-label="轨迹筛选">
          {(
            [
              ['all', `全部在途 (${items.length})`],
              ['slow', `低速排队 (${items.filter(i => i.car.speed < 1).length})`],
              ['rerouted', `发生改道 (${insights.reroutedCount})`],
              ['manual', `手动投放 (${insights.manualCount})`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="all-traj-pills" role="group" aria-label="路径显示范围">
          <button className={span === 'remaining' ? 'active' : ''} onClick={() => setSpan('remaining')}>
            前方剩余轨迹
          </button>
          <button className={span === 'full' ? 'active' : ''} onClick={() => setSpan('full')}>
            完整规划轨迹
          </button>
        </div>
      </div>

      <div className="all-traj-body">
        <div className="all-traj-canvas-wrap">
          <svg className="all-traj-svg" viewBox={viewBox} aria-label="全城车辆规划轨迹总览图">
            {underlays.map((u, idx) => (
              <polygon
                key={idx}
                className={u.kind === 'park' ? 'map-underlay-park' : 'map-underlay-water'}
                points={u.points.map(p => `${p.x},${p.z}`).join(' ')}
              />
            ))}
            {edges
              .filter(e => e.from < e.to)
              .map(e => (
                <line
                  key={e.key}
                  className="traj-road-bed"
                  x1={nodes[e.from].x}
                  y1={nodes[e.from].z}
                  x2={nodes[e.to].x}
                  y2={nodes[e.to].z}
                />
              ))}
            {filtered.map(item => {
              if (!item.pointsAttr) return null;
              const isFocused = activeFocusId === item.car.id;
              const dimmed = activeFocusId !== null && !isFocused;
              return (
                <polyline
                  key={item.car.id}
                  points={item.pointsAttr}
                  className={`traj-line${isFocused ? ' is-focused' : ''}${dimmed ? ' is-dimmed' : ''}`}
                  stroke={item.color}
                />
              );
            })}
            {nodes.map(n => (
              <circle key={n.id} className="traj-node" cx={n.x} cy={n.z} r={2} />
            ))}
            {filtered.map(item => {
              const isFocused = activeFocusId === item.car.id;
              const dimmed = activeFocusId !== null && !isFocused;
              return (
                <g
                  key={item.car.id}
                  className={`traj-car${isFocused ? ' is-focused' : ''}`}
                  style={{opacity: dimmed ? 0.22 : 1}}
                  transform={`translate(${item.pose.x} ${item.pose.z}) rotate(${(-item.pose.angle * 180) / Math.PI})`}
                  onMouseEnter={() => setHoveredId(item.car.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onJumpTo3D(item.car.id)}
                >
                  <title>{`车辆 #${item.car.id} · ${(item.car.speed * 3.6).toFixed(1)} km/h · 点击进入 3D 跟随`}</title>
                  <path d="M0,2.7 -1.7,-1.7 1.7,-1.7 Z" fill={item.color} />
                </g>
              );
            })}
          </svg>
          <div className="all-traj-legend">
            <span><i style={{background: '#34d399'}} /> 正常行驶</span>
            <span><i style={{background: '#f59e0b'}} /> 低速排队</span>
            <span><i style={{background: '#a78bfa'}} /> 动态改道</span>
            <span><i style={{background: '#58b4ff'}} /> 手动投放</span>
            <small>悬停高亮单车轨迹 · 点击跳转 3D 跟随视角</small>
          </div>
        </div>

        <div className="all-traj-side">
          <div className="traj-insights">
            <div>
              <span>活跃轨迹</span>
              <strong>{insights.total}</strong>
            </div>
            <div>
              <span>均余里程</span>
              <strong>{insights.avgRem.toFixed(0)}m</strong>
            </div>
            <div>
              <span>改道占比</span>
              <strong>{insights.total ? ((insights.reroutedCount / insights.total) * 100).toFixed(0) : 0}%</strong>
            </div>
          </div>

          <div className="traj-corridors">
            <h4>热门规划走廊 Top 3</h4>
            {insights.topCorridors.length === 0 ? (
              <p className="hint">暂无在途规划走廊。</p>
            ) : (
              <ul>
                {insights.topCorridors.map(c => (
                  <li key={c.key}>
                    <span>{c.label}</span>
                    <b>{c.count} 车</b>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="traj-list-wrap">
            <h4>车辆轨迹清单 ({filtered.length})</h4>
            <ul className="traj-car-list">
              {filtered.slice(0, 60).map(item => {
                const startName = names[item.car.path[0]];
                const endName = names[item.car.path[item.car.path.length - 1]];
                const isFocused = activeFocusId === item.car.id;
                return (
                  <li
                    key={item.car.id}
                    className={isFocused ? 'active' : ''}
                    onMouseEnter={() => setHoveredId(item.car.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => onJumpTo3D(item.car.id)}
                  >
                    <div className="traj-car-row-top">
                      <strong>
                        <i style={{background: item.color}} />#{item.car.id}
                      </strong>
                      <span>{(item.car.speed * 3.6).toFixed(1)} km/h</span>
                    </div>
                    <small>
                      {startName} → {endName} · 余 {item.remDist.toFixed(0)}m
                    </small>
                  </li>
                );
              })}
              {filtered.length === 0 && <li className="traj-empty">当前筛选条件下暂无在途车辆。</li>}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
