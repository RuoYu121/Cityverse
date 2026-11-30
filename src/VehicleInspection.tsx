import {names, routeDistance} from './simulation';
import {selectedVehicle, useCity} from './store';

export default function VehicleInspection({onShow}: {onShow: (path: number[], time: number) => void}) {
  const vehicle = useCity(selectedVehicle);
  const following = useCity(s => s.following);
  const setFollowing = useCity(s => s.setFollowing);
  const selectVehicle = useCity(s => s.selectVehicle);

  if (!vehicle) return <div className="vehicle-inspector sidebar-block"><h3>车辆检查</h3><p className="hint">点击视图中的车辆，或在 2D 路网中用车辆列表选择。</p></div>;

  const {id, arrived, trip, wait, entryWait, speed, path, reroute} = vehicle;
  return <div className="vehicle-inspector sidebar-block">
    <div className="inspection-title">
      <h3>车辆 <strong>#{id}</strong></h3>
      <span role="status">{arrived ? '已到达 · 已解除跟随' : following ? '正在跟随' : '在途'}</span>
    </div>
    <dl className="inspection-values">
      <div><dt>行程时间</dt><dd>{trip.toFixed(1)} 秒</dd></div>
      <div><dt>累计等待</dt><dd>{wait.toFixed(1)} 秒</dd></div>
      <div><dt>入口等待</dt><dd>{entryWait.toFixed(1)} 秒</dd></div>
      <div><dt>速度</dt><dd>{arrived ? '已离场' : (speed * 3.6).toFixed(1) + ' km/h'}</dd></div>
    </dl>
    <p className="hint">行程 {names[path[0]]} → {names[path[path.length - 1]]} · {routeDistance(path).toFixed(0)} 米</p>
    <div className="event-actions">
      <button disabled={arrived} aria-pressed={following} onClick={() => setFollowing(!following)}>{following ? '停止跟随' : '跟随车辆'}</button>
      <button onClick={() => selectVehicle(null)}>清除选择</button>
    </div>
    {reroute && <details className="reroute-details">
      <summary>{reroute.time.toFixed(1)} 秒时改道</summary>
      <p className="hint">原路线　{reroute.before.map(i => names[i]).join(' → ')}</p>
      <p className="hint">新路线　{reroute.after.map(i => names[i]).join(' → ')}</p>
      <div className="event-actions">
        <button onClick={() => onShow(reroute.before, reroute.time)}>标出原路线</button>
        <button onClick={() => onShow(reroute.after, reroute.time)}>标出新路线</button>
      </div>
    </details>}
  </div>;
}
