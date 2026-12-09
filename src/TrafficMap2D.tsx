import {useMemo, useState} from 'react';
import {carPose, edges, names, nodes, type Car} from './simulation';
import {getCityScene} from './cityModels';
import {activeExpresswayKeys, entryProgress, lanePoint, stopProgress} from './network';
import {routePolyline} from './routeGeometry';
import {roadHighlights, selectedVehicle, useCity} from './store';
import type {ReplayVehicle} from './pairedSceneReplay';
import FancySelect, {type SelectOption} from './FancySelect';

type Layer = 'traffic' | 'speed' | 'queue';

function trafficByRoad(cars: Car[] | ReplayVehicle[]) {
  const roads = new Map<string, {count: number; speed: number; queue: number}>();
  for (const car of cars) {
    const key = 'road' in car ? car.road : car.crossing ? null : car.path[car.leg] + '-' + car.path[car.leg + 1];
    if (!key) continue;
    const road = roads.get(key) ?? {count: 0, speed: 0, queue: 0};
    road.count++;
    road.speed += car.speed;
    if (car.speed < 1) road.queue++;
    roads.set(key, road);
  }
  return roads;
}

export default function TrafficMap2D({start, end}: {start: number; end: number}) {
  const mapId = useCity(s => s.mapId);
  const sim = useCity(s => s.sim);
  const selected = useCity(s => s.selected);
  const selectedRoad = useCity(s => s.selectedRoad);
  const route = useCity(s => s.route);
  const following = useCity(s => s.following);
  const selectVehicle = useCity(s => s.selectVehicle);
  const replay = useCity(s => s.replay?.frame);
  const liveVehicle = useCity(selectedVehicle);
  const currentVehicle = replay ? null : liveVehicle;
  const revision = useCity(s => s.revision);
  const [query, setQuery] = useState('');
  const [layer, setLayer] = useState<Layer>('traffic');
  const {lanes, fullMap, underlays} = useMemo(() => {
    const builtLanes = edges.map(edge => ({
      ...edge,
      label: names[edge.from] + ' → ' + names[edge.to],
      a: lanePoint(edge.from, edge.to, entryProgress(edge.from, edge.to)),
      b: lanePoint(edge.from, edge.to, stopProgress(edge.from, edge.to)),
    }));
    const xs = nodes.map(n => n.x);
    const zs = nodes.map(n => n.z);
    const minX = Math.min(...xs) - 18;
    const minZ = Math.min(...zs) - 18;
    const maxX = Math.max(...xs) + 18;
    const maxZ = Math.max(...zs) + 18;
    return {
      lanes: builtLanes,
      fullMap: [minX, minZ, maxX - minX, maxZ - minZ],
      underlays: getCityScene(mapId).underlays,
    };
  }, [mapId]);
  const roadFilter = query.trim().toLowerCase();
  const matchingLanes = useMemo(() => lanes.filter(lane => !roadFilter || lane.label.includes(roadFilter) || lane.key.includes(roadFilter)), [lanes, roadFilter]);
  const activeRoad = lanes.find(lane => lane.key === selectedRoad);
  const roadTraffic = useMemo(() => trafficByRoad(replay?.vehicles ?? sim.cars), [sim, revision, replay]);
  const stats = roadTraffic.get(selectedRoad);
  const limit = replay ? 10 : sim.roadSpeed(selectedRoad);
  const signature = useCity(s => s.replay ? '' : roadHighlights(s.sim));
  const liveEvents = useMemo(() => Object.fromEntries(signature.split(',').filter(Boolean).map(x => x.split(':'))), [signature]);
  const events = replay?.events ?? liveEvents;
  const eventSegments = useMemo(() => {
    const map = new Map<string, {key: string; from: number; to: number; kind: 'closure' | 'speed'}>();
    for (const [key, kind] of Object.entries(events)) {
      if (kind !== 'closure' && kind !== 'speed') continue;
      const [a, b] = key.split('-').map(Number);
      const from = Math.min(a, b);
      const to = Math.max(a, b);
      const pk = `${from}-${to}`;
      const existing = map.get(pk);
      if (!existing || kind === 'closure') map.set(pk, {key: pk, from, to, kind});
    }
    return [...map.values()];
  }, [events]);
  const selectedCar = currentVehicle && !currentVehicle.arrived ? sim.cars.find(car => car.id === currentVehicle.id) : undefined;
  const followPose = following && selectedCar ? carPose(selectedCar) : undefined;
  const viewBox = followPose ? [followPose.x - 75, followPose.z - 75, 150, 150] : fullMap;
  const mapCars = replay?.vehicles ?? sim.cars.filter(car => car.id !== currentVehicle?.id).concat(selectedCar ?? []);
  const routePoints = useMemo(() => routePolyline(route).map(([x, , z]) => x + ',' + z).join(' '), [route]);
  const vehicleRoutePoints = useMemo(
    () => (currentVehicle && currentVehicle.path.length >= 2 ? routePolyline(currentVehicle.path).map(([x, , z]) => x + ',' + z).join(' ') : ''),
    [currentVehicle],
  );
  const carOptions = useMemo<SelectOption<number | ''>[]>(() => {
    const opts: SelectOption<number | ''>[] = [
      {value: '', label: sim.cars.length ? '选择车辆' : '暂无在途车辆'},
    ];
    if (currentVehicle?.arrived) {
      opts.push({value: currentVehicle.id, label: `#${currentVehicle.id} · 已到达`});
    }
    for (const car of sim.cars) {
      opts.push({value: car.id, label: `#${car.id} · ${names[car.path[car.path.length - 1]]}`});
    }
    return opts;
  }, [sim.cars, currentVehicle, revision]);

  return <div className="traffic-map">
    <div className="traffic-map-controls">
      <label>道路搜索<input type="search" placeholder="路口名称或道路 ID" value={query} onChange={e => setQuery(e.target.value)}/></label>
      <label>道路<FancySelect ariaLabel="地图道路" placeholder={matchingLanes.length ? '选择道路' : '没有匹配道路'}
        value={matchingLanes.some(lane => lane.key === selectedRoad) ? selectedRoad : ''}
        options={matchingLanes.map(lane => ({value: lane.key, label: `${lane.label} [${lane.key}]`}))}
        onChange={key => { if (key) useCity.setState({selectedRoad: key}); }}/></label>
      <label>路口<FancySelect ariaLabel="地图路口" value={selected}
        options={nodes.map(node => ({value: node.id, label: names[node.id]}))}
        onChange={id => useCity.setState({selected: id})}/></label>
      {!replay && <label>车辆<FancySelect ariaLabel="地图车辆" value={currentVehicle?.id ?? ''}
        options={carOptions}
        onChange={id => selectVehicle(id === '' ? null : id)}/></label>}
      <label>图层<FancySelect ariaLabel="地图图层" value={layer}
        options={[
          {value: 'traffic', label: '交通状态'},
          {value: 'speed', label: '平均速度'},
          {value: 'queue', label: '排队计数'},
        ]}
        onChange={v => setLayer(v as Layer)}/></label>
    </div>
    <svg className="traffic-map-svg" viewBox={viewBox.join(' ')} aria-hidden="true">
      {underlays.map((u, idx) => (
        <polygon
          key={idx}
          className={u.kind === 'park' ? 'map-underlay-park' : 'map-underlay-water'}
          points={u.points.map(p => `${p.x},${p.z}`).join(' ')}
        />
      ))}
      {lanes.filter(lane => lane.from < lane.to).map(lane => <line
        className={activeExpresswayKeys.has(lane.key) ? 'map-road-bed is-express' : 'map-road-bed'}
        key={lane.key}
        x1={nodes[lane.from].x} y1={nodes[lane.from].z} x2={nodes[lane.to].x} y2={nodes[lane.to].z}/>)}
      {eventSegments.map(seg => <line
        key={`ev-glow-${seg.key}`}
        className={`map-road-event-glow is-${seg.kind}`}
        x1={nodes[seg.from].x} y1={nodes[seg.from].z} x2={nodes[seg.to].x} y2={nodes[seg.to].z}/>)}
      {lanes.map(lane => {
        const stats = roadTraffic.get(lane.key);
        const kind = events[lane.key];
        const speed = stats ? stats.speed / stats.count : undefined;
        const heat = layer === 'queue' ? (stats?.queue ? 'queued' : '') :
          layer === 'speed' && speed !== undefined ? (speed < 1 ? 'slow' : speed < 5 ? 'medium' : 'fast') : '';
        return <g key={lane.key} data-road={lane.key} className={lane.key === selectedRoad ? 'map-lane selected' : 'map-lane'}
          onClick={() => useCity.setState({selectedRoad: lane.key})}>
          <title>{lane.label}{kind === 'closure' ? ' · 封闭' : kind === 'speed' ? ' · 限速' : kind === 'hold' ? ' · 下游信号保持红灯' : ''}{stats ? ' · ' + stats.queue + ' 辆低速' : ''}</title>
          <line className={'map-road ' + (kind ?? heat)} x1={lane.a.x} y1={lane.a.z} x2={lane.b.x} y2={lane.b.z}/>
          <line className="map-road-hit" x1={lane.a.x} y1={lane.a.z} x2={lane.b.x} y2={lane.b.z}/>
        </g>;
      })}
      {!replay && routePoints && <polyline className="traffic-route" points={routePoints}/>}
      {!replay && vehicleRoutePoints && <polyline className="vehicle-planned-route" points={vehicleRoutePoints}/>}
      {nodes.map(node => <circle key={node.id} className={node.id === selected ? 'map-junction selected' : 'map-junction'} cx={node.x} cy={node.z}
        r={node.id === selected ? 4 : 2.5} onClick={() => useCity.setState({selected: node.id})}><title>{names[node.id]}</title></circle>)}
      {!replay && ([['起', start], ['终', end]] as const).map(([text, id], i) => <g className={'map-endpoint endpoint-' + i} key={text}
        transform={`translate(${nodes[id].x + (start === end ? (i === 0 ? -5 : 5) : 0)} ${nodes[id].z - 7})`}>
        <rect x={-4} y={-4} width={8} height={8} rx={1}/><text textAnchor="middle" y={2.25}>{text}</text>
      </g>)}
      {mapCars.map(car => {
        const {x, z, angle} = 'x' in car ? car : carPose(car);
        const chosen = car.id === currentVehicle?.id;
        return <g data-vehicle={car.id} className={chosen ? 'map-vehicle selected' : 'map-vehicle'} key={car.id}
          transform={`translate(${x} ${z}) rotate(${-angle * 180 / Math.PI})`} onClick={replay ? undefined : () => selectVehicle(car.id)}>
          <title>车辆 #{car.id}</title>
          <path d={car.speed < 1 ? 'M-1.65,-1.65 h3.3 v3.3 h-3.3z' : 'M0,2.7 -1.8,-1.7 1.8,-1.7 Z'}/>
          <circle className="map-vehicle-hit" r={2.8}/>
        </g>;
      })}
      {eventSegments.map(seg => {
        const mx = (nodes[seg.from].x + nodes[seg.to].x) / 2;
        const my = (nodes[seg.from].z + nodes[seg.to].z) / 2;
        return <g key={`ev-badge-${seg.key}`} className={`map-event-badge is-${seg.kind}`} transform={`translate(${mx} ${my})`}>
          <circle r={seg.kind === 'closure' ? 6.2 : 5.4}/>
          {seg.kind === 'closure'
            ? <path d="M-2.5,-2.5 L2.5,2.5 M2.5,-2.5 L-2.5,2.5"/>
            : <text textAnchor="middle" y={2.8}>!</text>}
        </g>;
      })}
    </svg>
    <div className="traffic-map-key"><span>△ 行驶</span><span>■ 低速 &lt; 3.6 km/h</span><span>○ 路口</span>{!replay && <span>起 / 终 路线端点</span>}
      {layer === 'speed' && <span>点线 &lt; 3.6 · 短线 &lt; 18 · 实线 ≥ 18 km/h</span>}
      {layer === 'queue' && <span>粗点线有低速排队</span>}
      {Object.values(events).includes('closure') && <span>✕ 红光封闭路障</span>}
      {Object.values(events).includes('speed') && <span>! 琥珀预警限速</span>}
      {Object.values(events).includes('hold') && <span>双点线为下游红灯保持</span>}
    </div>
    <p className="map-road-status">
      {activeRoad ? activeRoad.label + ' [' + selectedRoad + ']' : '选择道路'}
      {' · '}{events[selectedRoad] === 'closure' ? '封闭' : events[selectedRoad] === 'hold' ? '下游信号保持红灯' : limit < 10 ? `限速 ${(limit * 3.6).toFixed(1)} km/h` : '通行'}
      {' · '}{stats ? `均速 ${(stats.speed * 3.6 / stats.count).toFixed(1)} km/h · 排队 ${stats.queue} 辆` : '暂无车辆 · 排队 0 辆'}
    </p>
  </div>;
}
