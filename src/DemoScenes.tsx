import {useState} from 'react';
import {applySimScene,DEMO_SCENES,openLabSection} from './demoScenePresets';
import {useCity} from './store';

export default function DemoScenes(){
  const [active,setActive]=useState<string|null>(null);
  const [note,setNote]=useState<string|null>(null);
  const recordingFrame169=useCity(s=>s.recordingFrame169);
  function launch(id:string){
    const scene=DEMO_SCENES.find(s=>s.id===id);
    if(!scene)return;
    setActive(id);
    if(scene.kind==='sim'){
      setNote(applySimScene(id as 'daily'|'peak'|'closure'|'incident'));
    }else if(scene.target){
      setNote(scene.blurb+'（正在打开算法实验…）');
      openLabSection(scene.target);
    }
  }
  return <div className="demo-bar" role="group" aria-label="演示场景">
    <div className="demo-bar-head">
      <div className="demo-bar-title">演示模式 · 一键切换（支持数字键 1-4）</div>
      <button className={recordingFrame169?'active':''} onClick={()=>useCity.getState().setRecordingFrame169(!recordingFrame169)} title="锁定 16:9 纯净演示画幅，方便课堂录屏或报告配图">🎬 16:9 录屏框</button>
    </div>
    <div className="demo-buttons">{DEMO_SCENES.map(scene=>
      <button key={scene.id} className={active===scene.id?'active':''} aria-pressed={active===scene.id}
        onClick={()=>launch(scene.id)}>{scene.title}</button>)}
    </div>
    {note&&<p className="demo-note" role="status">{note}</p>}
  </div>;
}
