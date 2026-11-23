import {memo,useLayoutEffect,useMemo,useRef,useState,useEffect} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {OrbitControls,Line} from '@react-three/drei';
import {Color,InstancedMesh,Object3D,Vector3,Vector2,Quaternion,Shape as ThreeShape,ExtrudeGeometry,Float32BufferAttribute,BoxGeometry,CylinderGeometry,ConeGeometry,IcosahedronGeometry,TorusGeometry,PMREMGenerator,ACESFilmicToneMapping,PCFSoftShadowMap,DoubleSide,DataTexture,RGBAFormat,AdditiveBlending,MeshBasicMaterial,MeshStandardMaterial,HemisphereLight,DirectionalLight} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three-stdlib';
import type {OrbitControls as OrbitControlsType} from 'three-stdlib';
import {useCity} from './store';
import {nodes,edges,lanePoint,carPose,entryProgress,stopProgress,laneAxis} from './simulation';
import {junctionRadii} from './network';
import {districtModels,citySurfaces,type Kind,type Part} from './cityModels';
import {dayState,type DaylightMode} from './dayCycle';
import Ocean from './Ocean';
import {routePolyline} from './routeGeometry';
const STREETLIGHT_BRIGHTNESS=2;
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
const StaticBatch=memo(function StaticBatch({kind,parts}:{kind:Kind;parts:Part[]}){
 const ref=useRef<InstancedMesh>(null),dummy=useMemo(()=>new Object3D(),[]),yaw=useMemo(()=>new Quaternion(),[]),axis=useMemo(()=>new Vector3(0,1,0),[]);
 const lightMaterial=useRef<MeshBasicMaterial>(null),palette=useMemo(()=>({day:new Color('#8c9384'),night:new Color('#fff0d1'),off:new Color('#526361'),on:new Color('#ffe6b3'),target:new Color()}),[]);
 useFrame((_,delta)=>{if(!lightMaterial.current)return;const state=useCity.getState(),day=dayState(state.dayElapsed,state.daylightMode);if(kind==='lamp')lightMaterial.current.color.copy(day.lampsOn?palette.on:palette.off).multiplyScalar(day.lampsOn?STREETLIGHT_BRIGHTNESS:1);else lightMaterial.current.color.lerp(palette.target.copy(palette.day).lerp(palette.night,1-day.daylight),1-Math.exp(-6*delta));});
 useLayoutEffect(()=>{const mesh=ref.current!;parts.forEach((p,i)=>{dummy.position.set(...p.p);dummy.scale.set(...p.s);dummy.rotation.set(p.rx??0,p.ry??0,p.rz??0);dummy.quaternion.premultiply(yaw.setFromAxisAngle(axis,p.yaw??0));dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,new Color(p.color));});mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();},[parts,dummy,yaw,axis]);
 const glazing=['glass','glassCylinder','canopy'].includes(kind);
 return <instancedMesh name={`city-${kind}`} ref={ref} args={[undefined,undefined,parts.length]} castShadow={!['glow','lamp','water'].includes(kind)} receiveShadow={kind!=='glow'&&kind!=='lamp'}><Shape kind={kind}/>{kind==='glow'||kind==='lamp'?<meshBasicMaterial ref={lightMaterial} color={kind==='lamp'?'#526361':'#8c9384'} toneMapped={false}/>:glazing?<meshPhysicalMaterial roughness={.22} metalness={.45} clearcoat={.65} side={kind==='canopy'?DoubleSide:undefined}/>:kind==='water'?<meshPhysicalMaterial roughness={.16} metalness={.3} clearcoat={1}/>:<meshStandardMaterial roughness={kind==='stone'?.78:.85} metalness={.05}/>}</instancedMesh>;
});
const SurfaceBatch=memo(function SurfaceBatch({kind}:{kind:typeof citySurfaces[number]['kind']}){
 const geometry=useMemo(()=>{
  const pieces=citySurfaces.filter(s=>s.kind===kind).map(s=>{const shape=new ThreeShape(s.points.map(p=>new Vector2(p.x,-p.z))),g=new ExtrudeGeometry(shape,{depth:s.depth,bevelEnabled:false,steps:1});g.rotateX(-Math.PI/2);g.translate(0,s.top-s.depth,0);const color=new Color(s.color),count=g.getAttribute('position').count,colors=new Float32Array(count*3);for(let i=0;i<count;i++){colors[i*3]=color.r;colors[i*3+1]=color.g;colors[i*3+2]=color.b;}g.setAttribute('color',new Float32BufferAttribute(colors,3));return g;});
  const merged=mergeGeometries(pieces)!;pieces.forEach(g=>g.dispose());return merged;
 },[kind]);useEffect(()=>()=>geometry.dispose(),[geometry]);
 return <mesh geometry={geometry} receiveShadow castShadow={kind==='terrain'}><meshStandardMaterial vertexColors roughness={.9}/></mesh>;
});
const Town=memo(function Town(){return <>{(['terrain','paving','grass'] as const).map(k=><SurfaceBatch key={k} kind={k}/>)}{(Object.keys(districtModels) as Kind[]).filter(k=>districtModels[k].length).map(k=><StaticBatch key={k} kind={k} parts={districtModels[k]}/>)}<StreetLightPools/></>;});
function StreetLightPools(){
 const ref=useRef<InstancedMesh>(null),material=useRef<MeshBasicMaterial>(null);
 const texture=useMemo(()=>{const size=64,data=new Uint8Array(size*size*4);for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,r=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(Math.max(0,1-r)**2*255);}const t=new DataTexture(data,size,size,RGBAFormat);t.needsUpdate=true;return t;},[]);
 useEffect(()=>()=>texture.dispose(),[texture]);
 useLayoutEffect(()=>{const dummy=new Object3D();districtModels.lamp.forEach((p,i)=>{dummy.position.set(p.p[0],.63,p.p[2]);dummy.rotation.set(-Math.PI/2,0,0);dummy.scale.set(7,7,1);dummy.updateMatrix();ref.current!.setMatrixAt(i,dummy.matrix);});ref.current!.instanceMatrix.needsUpdate=true;ref.current!.computeBoundingSphere();},[]);
 useFrame(()=>{const state=useCity.getState(),on=dayState(state.dayElapsed,state.daylightMode).lampsOn;ref.current!.visible=on;material.current!.opacity=on?.28*STREETLIGHT_BRIGHTNESS:0;});
 return <instancedMesh name="streetlight-pools" ref={ref} args={[undefined,undefined,districtModels.lamp.length]} visible={false}><planeGeometry/><meshBasicMaterial ref={material} map={texture} color="#ffd086" transparent opacity={0} blending={AdditiveBlending} depthWrite={false} toneMapped={false}/></instancedMesh>;
}
const Lighting=memo(function Lighting(){
 const {gl,scene,invalidate}=useThree(),elapsed=useCity(s=>s.dayElapsed),mode=useCity(s=>s.daylightMode),running=useCity(s=>s.running);
 const hemisphere=useRef<HemisphereLight>(null),sun=useRef<DirectionalLight>(null),fill=useRef<DirectionalLight>(null);
 const palette=useMemo(()=>({night:new Color('#081723'),day:new Color('#263f46'),dusk:new Color('#805b55'),moon:new Color('#a6c8df'),sun:new Color('#ffedcf'),warm:new Color('#ffb36f'),target:new Color()}),[]);
 // The light direction stays fixed, so changing its brightness reuses the shadow map.
 useEffect(()=>{const previous=gl.shadowMap.autoUpdate;gl.shadowMap.autoUpdate=false;gl.shadowMap.needsUpdate=true;invalidate();return()=>{gl.shadowMap.autoUpdate=previous;gl.shadowMap.needsUpdate=true;};},[gl,invalidate]);
 useEffect(()=>{const generator=new PMREMGenerator(gl),room=new RoomEnvironment(),environment=generator.fromScene(room,.04),previous=scene.environment,previousIntensity=scene.environmentIntensity;scene.environment=environment.texture;scene.environmentIntensity=.08+.22*dayState(0).daylight;room.dispose();generator.dispose();invalidate();return()=>{scene.environment=previous;scene.environmentIntensity=previousIntensity;environment.dispose();};},[gl,scene,invalidate]);
 useEffect(()=>invalidate(),[elapsed,mode,running,invalidate]);
 useFrame((_,delta)=>{
  const state=useCity.getState(),day=dayState(state.dayElapsed,state.daylightMode),alpha=1-Math.exp(-6*delta);let pending=false;
  const scalar=(value:number,target:number)=>{if(Math.abs(value-target)>.001)pending=true;return value+(target-value)*alpha;};
  const color=(value:Color,target:Color)=>{if(Math.max(Math.abs(value.r-target.r),Math.abs(value.g-target.g),Math.abs(value.b-target.b))>.001)pending=true;value.lerp(target,alpha);};
  const sky=palette.target.copy(palette.night).lerp(palette.day,day.daylight).lerp(palette.dusk,day.twilight*.32);
  if(scene.background instanceof Color){color(scene.background,sky);scene.fog?.color.copy(scene.background);}
  scene.environmentIntensity=scalar(scene.environmentIntensity,.08+.22*day.daylight);
  hemisphere.current!.intensity=scalar(hemisphere.current!.intensity,.25+.6*day.daylight);
  sun.current!.intensity=scalar(sun.current!.intensity,.55+2.15*day.daylight);
  color(sun.current!.color,palette.target.copy(palette.moon).lerp(palette.sun,day.daylight).lerp(palette.warm,day.twilight*.8));
  fill.current!.intensity=scalar(fill.current!.intensity,.45+.15*day.daylight);
  if(state.running||pending)invalidate();
 });
 return <><hemisphereLight name="ambient-sky" ref={hemisphere} args={['#d8eeef','#63776a',.7]}/><directionalLight name="sun-light" ref={sun} castShadow position={[-145,245,128]} intensity={2.1} color="#ffedcf" shadow-mapSize={[2048,2048]} shadow-camera-left={-250} shadow-camera-right={250} shadow-camera-top={250} shadow-camera-bottom={-250} shadow-camera-near={1} shadow-camera-far={650} shadow-bias={-.00015} shadow-normalBias={.08}/><directionalLight ref={fill} position={[60,65,-80]} intensity={.55} color="#a7d4df"/></>;
});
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
  edges.forEach((e,i)=>{const p=lanePoint(e.from,e.to,stopProgress(e.from,e.to)),dx=e.dx,dz=e.dz,s=sim.signals[e.to],axis=laneAxis(e.from,e.to);
   const activeLight=s.clearance||s.axis!==axis?0:s.yellow?1:2;
   for(let j=0;j<3;j++){place(signals.current!,i*3+j,p.x-dz*2.7-dx*.26,4.2-j*.5,p.z+dx*2.7-dz*.26,.18,.18,.18,0);signals.current!.setColorAt(i*3+j,new Color(j===activeLight?['#ff7765','#ffd17c','#7df0b1'][j]:'#243831'));}
  });signals.current!.instanceMatrix.needsUpdate=true;signals.current!.instanceColor!.needsUpdate=true;
 });
 return <><instancedMesh ref={body} args={[undefined,undefined,300]} frustumCulled={false}><boxGeometry/><meshStandardMaterial roughness={.4} metalness={.25}/></instancedMesh><instancedMesh ref={glass} args={[undefined,undefined,300]} frustumCulled={false}><boxGeometry/><meshStandardMaterial color="#264d63" metalness={.4} roughness={.2}/></instancedMesh><instancedMesh ref={wheels} args={[undefined,undefined,1200]} frustumCulled={false}><cylinderGeometry args={[1,1,1,8]}/><meshStandardMaterial color="#18242b"/></instancedMesh><instancedMesh ref={head} args={[undefined,undefined,600]} frustumCulled={false}><boxGeometry/><meshBasicMaterial color="#fff0be"/></instancedMesh><instancedMesh ref={tail} args={[undefined,undefined,600]} frustumCulled={false}><boxGeometry/><meshBasicMaterial/></instancedMesh><instancedMesh ref={signals} args={[undefined,undefined,edges.length*3]} frustumCulled={false}><sphereGeometry args={[1,6,6]}/><meshBasicMaterial/></instancedMesh></>;
}
function CameraRig({view}:{view:number}){
 const controls=useRef<OrbitControlsType>(null),{camera,size}=useThree();
 useEffect(()=>{const positions:[[number,number,number],[number,number,number],[number,number,number]]=[[290,310,315],[22,465,29],[112,70,125]],fit=Math.max(1,(view%3===2?1.1:1.25)/(size.width/size.height));camera.position.set(...positions[view%3]).multiplyScalar(fit);controls.current?.target.copy(new Vector3(view%3===2?0:22,0,view%3===2?0:28));controls.current?.update();},[view,camera,size.width,size.height]);
 return <OrbitControls ref={controls} makeDefault minDistance={45} maxDistance={1200} maxPolarAngle={Math.PI/2.12} enableDamping dampingFactor={.08}/>;
}
const City=memo(function City(){
 const route=useCity(s=>s.route),selected=useCity(s=>s.selected),incident=useCity(s=>s.sim.incident('12-13')), revision=useCity(s=>s.revision);const elapsed=useCity(s=>s.dayElapsed),daylightMode=useCity(s=>s.daylightMode),day=dayState(elapsed,daylightMode),[view,setView]=useState(0);const sim=useCity.getState().sim,routePoints=useMemo(()=>routePolyline(route),[route]);void revision;
 return <><div className="city-toolbar"><span className="city-clock" title="运行 5 分钟为一天；06:00 熄灯，18:00 开灯"><span>{daylightMode==='auto'?'城市时间':'预览时间'}</span><b data-testid="city-clock">{day.time}</b><small>{day.lampsOn?'路灯开':'路灯关'}</small></span><button onClick={()=>setView(v=>v+3)}>复位视角</button><button onClick={()=>setView(v=>Math.floor(v/3)*3+(v%3===1?0:1))}>{view%3===1?'城市透视':'俯视路网'}</button><button onClick={()=>setView(v=>Math.floor(v/3)*3+2)}>街区近景</button><select aria-label="昼夜模式" value={daylightMode} onChange={e=>useCity.getState().setDaylightMode(e.target.value as DaylightMode)}><option value="auto">自动昼夜</option><option value="day">日景预览</option><option value="night">夜景预览</option></select></div><Canvas frameloop="demand" shadows camera={{position:[290,310,315],fov:45,near:.5,far:1700}} dpr={[1,1.5]} gl={{antialias:true,toneMapping:ACESFilmicToneMapping}} onCreated={({gl})=>{gl.shadowMap.type=PCFSoftShadowMap;gl.toneMappingExposure=.9;}}><color attach="background" args={['#20353f']}/><fog attach="fog" args={['#20353f',650,1300]}/><Lighting/><Ocean/><Town/><Traffic/>
 {nodes.map(n=><mesh key={n.id} position={[n.x,.28,n.z]} rotation={[-Math.PI/2,0,0]} onClick={e=>{e.stopPropagation();useCity.setState({selected:n.id});}}><circleGeometry args={[3.4,24]}/><meshBasicMaterial transparent opacity={0} depthWrite={false}/><mesh><ringGeometry args={[selected===n.id?2.7:1.2,selected===n.id?3.1:1.5,24]}/><meshBasicMaterial color={selected===n.id?'#f5cc8a':'#507683'} transparent opacity={selected===n.id?.9:.45}/></mesh></mesh>)}
 {edges.map(e=>{const start=lanePoint(e.from,e.to,entryProgress(e.from,e.to)),end=lanePoint(e.from,e.to,stopProgress(e.from,e.to)),highlight=sim.activeEvents(e.key),isClosed=highlight.some(x=>x.type==='closure');return <group key={e.key}><mesh position={[(start.x+end.x)/2,.45,(start.z+end.z)/2]} rotation={[0,Math.atan2(e.dx,e.dz),0]} onClick={event=>{event.stopPropagation();useCity.setState({selectedRoad:e.key});}}><boxGeometry args={[3.2,.3,Math.hypot(end.x-start.x,end.z-start.z)]}/><meshBasicMaterial transparent opacity={0} depthWrite={false}/></mesh>{(highlight.length>0||(incident&&e.key==='12-13'))&&<Line points={[[start.x,.42,start.z],[end.x,.42,end.z]]} color={isClosed?'#ff5c64':'#f6bb63'} lineWidth={5}/>}</group>})}
 {routePoints.length>1&&<><Line name="navigation-route" points={routePoints} color="#a8ff6a" lineWidth={4}/>{[routePoints[0],routePoints[routePoints.length-1]].map((p,i)=><mesh name={i?'route-end':'route-start'} key={i} position={[p[0],.5,p[2]]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[1.2,1.65,32]}/><meshBasicMaterial color={i?'#f5cc8a':'#a8ff6a'} toneMapped={false}/></mesh>)}</>}
 <CameraRig view={view}/></Canvas></>;
});
export default City;
