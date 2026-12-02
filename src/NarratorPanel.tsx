// CV-27 narration panel. Folded by default, opt-in auto refresh. Lives entirely
// in the UI layer: deleting this file and roadNarrator.ts removes the feature.
import {useEffect,useState} from 'react';
import {useCity} from './store';
import {describeTraffic,NARRATOR_INTERVAL} from './roadNarrator';

export default function RoadNarrator(){
  const sim=useCity(s=>s.sim);
  useCity(s=>s.replay?0:s.revision);
  const [auto,setAuto]=useState(false);
  const [entries,setEntries]=useState<{key:string;lines:string[]}[]>([]);
  const bucket=Math.floor(sim.time/NARRATOR_INTERVAL);
  useEffect(()=>{
    if(!auto)return;
    setEntries(prev=>[{key:`t${sim.time.toFixed(0)}-${bucket}`,lines:describeTraffic(sim)},...prev].slice(0,3));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[auto,bucket]);
  function narrate(){
    setEntries(prev=>[{key:`m${sim.time.toFixed(2)}-${prev.length}`,lines:describeTraffic(sim)},...prev].slice(0,3));
  }
  return <details className="settings narrator-block">
    <summary>实时路况播报 <span>＋</span></summary>
    <div className="settings-content">
      <label className="narrator-toggle"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/>
        每 {NARRATOR_INTERVAL} 秒自动生成一条播报</label>
      <button className="event-button" onClick={narrate}>立即播报当前路况</button>
      {entries.length===0
        ?<p className="hint">暂无播报。点击"立即播报当前路况"，或勾选自动播报后由仿真推进触发。</p>
        :entries.map(entry=><div className="narrator-entry" key={entry.key}>{entry.lines.map((line,i)=><p className="narrator-line" key={i}>{line}</p>)}</div>)}
      <p className="hint">播报由实时指标与事件按模板生成，不引入外部模型；本功能独立于仿真内核，可整体移除。</p>
    </div>
  </details>;
}
