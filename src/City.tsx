import {memo,useLayoutEffect,useMemo,useRef,useState,useEffect} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {OrbitControls,Line} from '@react-three/drei';
import {Color,InstancedMesh,Object3D,Vector3,BoxGeometry,CylinderGeometry,ConeGeometry,IcosahedronGeometry,TorusGeometry,PMREMGenerator,ACESFilmicToneMapping,PCFSoftShadowMap,DoubleSide} from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three-stdlib';
import type {OrbitControls as OrbitControlsType} from 'three-stdlib';
import {useCity} from './store';
import {nodes,edges,lanePoint,STOP,carPose} from './simulation';
import {districtModels,type Kind,type Part} from './cityModels';
function Shape({kind}:{kind:Kind}){
 const geometry=useMemo(()=>{
  if(kind==='stone')return new RoundedBoxGeometry(1,1,1,2,.035);
  if(kind==='canopy')return new CylinderGeometry(1,1,1,28,1,true,-Math.PI/2,Math.PI).rotateX(-Math.PI/2);
  if(kind==='arch')return new TorusGeometry(1,.018,4,32,Math.PI);
  if(['cylinder','glassCylinder','water'].includes(kind))return new CylinderGeometry(1,1,1,32);
  if(kind==='cone')return new ConeGeometry(1,1,12);
  if(kind==='sphere')return new IcosahedronGeometry(1,2);
  return new BoxGeometry();
 },[kind]);
 useEffect(()=>()=>geometry.dispose(),[geometry]);
 return <primitive object={geometry} attach="geometry"/>;
}
const StaticBatch=memo(function StaticBatch({kind,parts,night}:{kind:Kind;parts:Part[];night:boolean}){
 const ref=useRef<InstancedMesh>(null),dummy=useMemo(()=>new Object3D(),[]);
 useLayoutEffect(()=>{const mesh=ref.current!;parts.forEach((p,i)=>{dummy.position.set(...p.p);dummy.scale.set(...p.s);dummy.rotation.set(p.rx??0,p.ry??0,p.rz??0);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,new Color(p.color));});mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();},[parts,dummy]);
 const glazing=['glass','glassCylinder','canopy'].includes(kind);
 return <instancedMesh ref={ref} args={[undefined,undefined,parts.length]} castShadow={kind!=='glow'&&kind!=='water'} receiveShadow={kind!=='glow'}><Shape kind={kind}/>{kind==='glow'?<meshBasicMaterial color={night?'#fff0d1':'#8c9384'}/>:glazing?<meshPhysicalMaterial roughness={.22} metalness={.45} clearcoat={.65} envMapIntensity={night?.65:1.1} side={kind==='canopy'?DoubleSide:undefined}/>:kind==='water'?<meshPhysicalMaterial roughness={.16} metalness={.3} clearcoat={1} envMapIntensity={1.4}/>:<meshStandardMaterial roughness={kind==='stone'?.78:.85} metalness={.05}/>}</instancedMesh>;
});
const Town=memo(function Town({night}:{night:boolean}){return <>{(Object.keys(districtModels) as Kind[]).filter(k=>districtModels[k].length).map(k=><StaticBatch key={k} kind={k} parts={districtModels[k]} night={night}/>)}</>;});
function Lighting({night}:{night:boolean}){
 const {gl,scene,invalidate}=useThree();
 // Buildings and the sun stay fixed; vehicle transforms need no shadow pass.
 useEffect(()=>{const previous=gl.shadowMap.autoUpdate;gl.shadowMap.autoUpdate=false;gl.shadowMap.needsUpdate=true;invalidate();return()=>{gl.shadowMap.autoUpdate=previous;gl.shadowMap.needsUpdate=true;};},[gl,invalidate]);
 useEffect(()=>{const generator=new PMREMGenerator(gl),room=new RoomEnvironment(),environment=generator.fromScene(room,.04);const previous=scene.environment;scene.environment=environment.texture;room.dispose();generator.dispose();invalidate();return()=>{scene.environment=previous;environment.dispose();};},[gl,scene,invalidate]);
 useEffect(()=>{const previous=scene.environmentIntensity;scene.environmentIntensity=night?.08:.3;invalidate();return()=>{scene.environmentIntensity=previous;};},[night,scene,invalidate]);
 return <><hemisphereLight args={['#d8eeef','#63776a',night?.25:.85]}/><directionalLight castShadow position={[-112,189,98]} intensity={night?.65:2.7} color={night?'#a6c8df':'#ffedcf'} shadow-mapSize={[2048,2048]} shadow-camera-left={-205} shadow-camera-right={205} shadow-camera-top={205} shadow-camera-bottom={-205} shadow-camera-near={1} shadow-camera-far={500} shadow-bias={-.00015} shadow-normalBias={.08}/><directionalLight position={[60,65,-80]} intensity={night?.45:.6} color="#a7d4df"/><mesh position={[0,-4.5,0]} rotation={[-Math.PI/2,0,0]} receiveShadow><planeGeometry args={[2400,2400]}/><meshStandardMaterial color={night?'#06101c':'#142830'} roughness={1}/></mesh></>;
}
function Traffic(){
 const running=useCity(s=>s.running),invalidate=useThree(s=>s.invalidate);
 useEffect(()=>invalidate(),[running,invalidate]);
 const body=useRef<InstancedMesh>(null),glass=useRef<InstancedMesh>(null),wheels=useRef<InstancedMesh>(null),head=useRef<InstancedMesh>(null),tail=useRef<InstancedMesh>(null),signals=useRef<InstancedMesh>(null);
 const dummy=useMemo(()=>new Object3D(),[]),colors=useMemo(()=>['#91d8c1','#edf0d9','#c4a77b','#7aa9c2'].map(c=>new Color(c)),[]),poses=useRef(new Map<number,{x:number;z:number;angle:number}>());
 useFrame((_,delta)=>{
  const state=useCity.getState(),sim=state.sim;const active=new Set<number>();
  if(state.running)invalidate();
  const place=(mesh:InstancedMesh,i:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,angle:number,roll=0)=>{dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(0,angle,roll);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);};
  sim.cars.forEach((c,i)=>{
   active.add(c.id);const target=carPose(c);let p=poses.current.get(c.id);if(!p||Math.hypot(p.x-target.x,p.z-target.z)>8){p={...target};poses.current.set(c.id,p);}const factor=state.running?Math.min(1,delta*20):1;p.x+=(target.x-p.x)*factor;p.z+=(target.z-p.z)*factor;p.angle+=Math.atan2(Math.sin(target.angle-p.angle),Math.cos(target.angle-p.angle))*factor;
   const {x,z,angle}=p,co=Math.cos(angle),si=Math.sin(angle),long=c.id%7===0;
   place(body.current!,i,x,.75,z,1.65,.75,long?3.5:3.2,angle);body.current!.setColorAt(i,colors[c.id%4]);
   place(glass.current!,i,x-si*.2,1.3,z-co*.2,1.35,.65,long?2.1:1.7,angle);
   for(let w=0;w<4;w++){const lx=w%2?.82:-.82,lz=w>1?1.05:-1.05;place(wheels.current!,i*4+w,x+lx*co+lz*si,.42,z-lx*si+lz*co,.34,.22,.34,angle,Math.PI/2);}
   for(let k=0;k<2;k++){const lx=k?.55:-.55;place(head.current!,i*2+k,x+lx*co+1.65*si,.84,z-lx*si+1.65*co,.35,.2,.12,angle);place(tail.current!,i*2+k,x+lx*co-1.65*si,.84,z-lx*si-1.65*co,.35,.2,.12,angle);tail.current!.setColorAt(i*2+k,new Color(c.speed<1?'#ff735b':'#963a38'));}
  });
  for(const id of poses.current.keys())if(!active.has(id))poses.current.delete(id);
  for(const [ref,multiplier] of [[body,1],[glass,1],[wheels,4],[head,2],[tail,2]] as const){ref.current!.count=sim.cars.length*multiplier;ref.current!.instanceMatrix.needsUpdate=true;if(ref.current!.instanceColor)ref.current!.instanceColor.needsUpdate=true;}
  edges.forEach((e,i)=>{const p=lanePoint(e.from,e.to,STOP),a=nodes[e.from],b=nodes[e.to],dx=(b.x-a.x)/40,dz=(b.z-a.z)/40,s=sim.signals[e.to],axis=a.z===b.z?0:1;
   const activeLight=s.clearance||s.axis!==axis?0:s.yellow?1:2;
   for(let j=0;j<3;j++){place(signals.current!,i*3+j,p.x-dz*2.7-dx*.26,4.2-j*.5,p.z+dx*2.7-dz*.26,.18,.18,.18,0);signals.current!.setColorAt(i*3+j,new Color(j===activeLight?['#ff7765','#ffd17c','#7df0b1'][j]:'#243831'));}
  });signals.current!.instanceMatrix.needsUpdate=true;signals.current!.instanceColor!.needsUpdate=true;
 });
 return <><instancedMesh ref={body} args={[undefined,undefined,300]} frustumCulled={false}><boxGeometry/><meshStandardMaterial roughness={.4} metalness={.25}/></instancedMesh><instancedMesh ref={glass} args={[undefined,undefined,300]} frustumCulled={false}><boxGeometry/><meshStandardMaterial color="#264d63" metalness={.4} roughness={.2}/></instancedMesh><instancedMesh ref={wheels} args={[undefined,undefined,1200]} frustumCulled={false}><cylinderGeometry args={[1,1,1,8]}/><meshStandardMaterial color="#18242b"/></instancedMesh><instancedMesh ref={head} args={[undefined,undefined,600]} frustumCulled={false}><boxGeometry/><meshBasicMaterial color="#fff0be"/></instancedMesh><instancedMesh ref={tail} args={[undefined,undefined,600]} frustumCulled={false}><boxGeometry/><meshBasicMaterial/></instancedMesh><instancedMesh ref={signals} args={[undefined,undefined,edges.length*3]} frustumCulled={false}><sphereGeometry args={[1,6,6]}/><meshBasicMaterial/></instancedMesh></>;
}
function CameraRig({view}:{view:number}){
 const controls=useRef<OrbitControlsType>(null),{camera,size}=useThree();
 useEffect(()=>{const positions:[[number,number,number],[number,number,number],[number,number,number]]=[[264,278,292],[0,390,4],[100,63,105]],fit=Math.max(1,(view%3===2?1.1:1.25)/(size.width/size.height));camera.position.set(...positions[view%3]).multiplyScalar(fit);controls.current?.target.copy(new Vector3(0,0,0));controls.current?.update();},[view,camera,size.width,size.height]);
 return <OrbitControls ref={controls} makeDefault minDistance={45} maxDistance={950} maxPolarAngle={Math.PI/2.12} enableDamping dampingFactor={.08}/>;
}
const City=memo(function City(){
 const route=useCity(s=>s.route),selected=useCity(s=>s.selected),incident=useCity(s=>s.sim.incident('12-13')), revision=useCity(s=>s.revision);const [night,setNight]=useState(false),[view,setView]=useState(0);const sim=useCity.getState().sim;void revision;
 return <><div className="city-toolbar"><button onClick={()=>setView(v=>v+3)}>复位视角</button><button onClick={()=>setView(v=>Math.floor(v/3)*3+(v%3===1?0:1))}>{view%3===1?'城市透视':'俯视路网'}</button><button onClick={()=>setView(v=>Math.floor(v/3)*3+2)}>街区近景</button><button onClick={()=>setNight(n=>!n)}>{night?'切换日景':'切换夜景'}</button></div><Canvas frameloop="demand" shadows camera={{position:[264,278,292],fov:45,near:.5,far:1500}} dpr={[1,1.5]} gl={{antialias:true,toneMapping:ACESFilmicToneMapping}} onCreated={({gl})=>{gl.shadowMap.type=PCFSoftShadowMap;gl.toneMappingExposure=.9;}}><color attach="background" args={[night?'#081723':'#263f46']}/><fog attach="fog" args={[night?'#081723':'#263f46',550,1150]}/><Lighting night={night}/><Town night={night}/><Traffic/>
 {nodes.map(n=><mesh key={n.id} position={[n.x,.28,n.z]} rotation={[-Math.PI/2,0,0]} onClick={e=>{e.stopPropagation();useCity.setState({selected:n.id});}}><circleGeometry args={[3.4,24]}/><meshBasicMaterial transparent opacity={0} depthWrite={false}/><mesh><ringGeometry args={[selected===n.id?2.7:1.2,selected===n.id?3.1:1.5,24]}/><meshBasicMaterial color={selected===n.id?'#f5cc8a':'#507683'} transparent opacity={selected===n.id?.9:.45}/></mesh></mesh>)}
 {edges.map(e=>{const a=nodes[e.from],b=nodes[e.to],dx=(b.x-a.x)/40,dz=(b.z-a.z)/40,highlight=sim.activeEvents(e.key),isClosed=highlight.some(x=>x.type==='closure');return <group key={e.key}><mesh position={[(a.x+b.x)/2-dz*1.8,.45,(a.z+b.z)/2+dx*1.8]} rotation={[0,Math.atan2(dx,dz),0]} onClick={event=>{event.stopPropagation();useCity.setState({selectedRoad:e.key});}}><boxGeometry args={[3.2,.3,25]}/><meshBasicMaterial transparent opacity={0} depthWrite={false}/></mesh>{highlight.length>0&&<Line points={[[a.x+dx*6-dz*1.8,.42,a.z+dz*6+dx*1.8],[b.x-dx*6-dz*1.8,.42,b.z-dz*6+dx*1.8]]} color={isClosed?'#ff5c64':'#f6bb63'} lineWidth={5}/>}</group>})}
 {incident&&<Line points={[[6,.28,1.8],[34,.28,1.8]]} color="#f78260" lineWidth={5}/>}
 {route.length>1&&<Line points={route.map(i=>[nodes[i].x,.35,nodes[i].z] as [number,number,number])} color="#a8ff6a" lineWidth={4}/>}
 <CameraRig view={view}/></Canvas></>;
});
export default City;
