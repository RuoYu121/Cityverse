import {useEffect,useState} from 'react';
import {useCity} from './store';
import {applySimScene,DEMO_SCENES,openLabSection} from './demoScenePresets';

export default function DemoScenes(){
  const [active,setActive]=useState<string|null>(null);
  const [note,setNote]=useState<string|null>(null);
  function launch(id:string){
    const scene=DEMO_SCENES.find(s=>s.id===id);
    if(!scene)return;
    setActive(id);
    if(scene.kind==='sim'&&scene.apply!==undefined){
      setNote(applySimScene(id as 'daily'|'peak'|'closure'|'incident'));
    }else if(scene.target){
      setNote(scene.blurb+'（正在打开算法实验…）');
      openLabSection(scene.target);
    }
  }
  return <div className="demo-bar" role="group" aria-label="演示场景">
    <div className="demo-bar-title">演示模式 · 一键切换</div>
    <div className="demo-buttons">{DEMO_SCENES.map(scene=>
      <button key={scene.id} className={active===scene.id?'active':''} aria-pressed={active===scene.id}
        onClick={()=>launch(scene.id)}>{scene.title}</button>)}
    </div>
    {note&&<p className="demo-note" role="status">{note}</p>}
  </div>;
}
