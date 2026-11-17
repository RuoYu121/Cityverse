import {Canvas} from '@react-three/fiber';
import {OrbitControls,Line} from '@react-three/drei';
import {useCity} from './store';
import {nodes, edges, lanePoint, STOP, carPose} from './simulation';
const colors=['#32677b','#395677','#477469','#355746'];
function Box({position,size,color}:{position:[number,number,number];size:[number,number,number];color:string}){return <mesh position={position}><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.65}/></mesh>;}
export default function City(){
 const {sim,route,selected}=useCity();
 return <Canvas camera={{position:[155,160,180],fov:48}} dpr={[1,1.5]}><color attach="background" args={['#091820']}/><fog attach="fog" args={['#091820',250,550]}/><ambientLight intensity={1.7}/><directionalLight position={[50,100,60]} intensity={2.5}/>
 <Box position={[0,-2,0]} size={[204,3,204]} color="#142b36"/>
 {[-80,-40,0,40,80].map(p=><group key={p}><Box position={[p,0,0]} size={[9,.2,192]} color="#22343e"/><Box position={[0,0,p]} size={[192,.2,9]} color="#22343e"/><Line points={[[p,.2,-96],[p,.2,96]]} color="#677c82" lineWidth={1} dashed dashSize={2} gapSize={2}/><Line points={[[-96,.2,p],[96,.2,p]]} color="#677c82" lineWidth={1} dashed dashSize={2} gapSize={2}/></group>)}
 {Array.from({length:16},(_,i)=>{const x=(i%4)*40-60,z=Math.floor(i/4)*40-60;const district=(x>0?1:0)+(z>0?2:0);return <group key={i}><Box position={[x,.1,z]} size={[29,.6,29]} color={district===3?'#1d403a':'#233c48'}/>{[0,1,2,3].map(j=>{const h=district===3?3:8+((i*7+j*11)%24),bx=x+(j%2?8:-8),bz=z+(j>1?8:-8);return <group key={j}><Box position={[bx,h/2,bz]} size={[10,h,10]} color={colors[district]}/><Box position={[bx,h+.3,bz]} size={[10.3,.6,10.3]} color="#75b8bc"/>{district===3?<mesh position={[bx,7,bz]}><icosahedronGeometry args={[5,0]}/><meshStandardMaterial color="#4f9575"/></mesh>:<><Box position={[bx,h*.55,bz+5.05]} size={[7,.5,.1]} color="#a9e9d8"/><Box position={[bx+5.05,h*.72,bz]} size={[.1,.5,7]} color="#a9e9d8"/></>}</group>})}</group>})}
 {edges.map(e=>{const p=lanePoint(e.from,e.to,STOP),a=nodes[e.from],b=nodes[e.to],dx=(b.x-a.x)/40,dz=(b.z-a.z)/40;return <Line key={e.key} points={[[p.x-dz*1.5,.25,p.z+dx*1.5],[p.x+dz*1.5,.25,p.z-dx*1.5]]} color="#8ea8ad" lineWidth={2}/>;})}
 {nodes.map(n=>{const s=sim.signals[n.id];return <group key={n.id}><mesh position={[n.x,.25,n.z]} onClick={e=>{e.stopPropagation();useCity.setState({selected:n.id});}}><cylinderGeometry args={[selected===n.id?3.8:2.3,2.3,.1,24]}/><meshStandardMaterial color={selected===n.id?'#f4c77a':'#294753'} emissive={selected===n.id?'#664a16':'#102530'}/></mesh>{[0,1].map(axis=><mesh key={axis} position={[n.x+(axis===0?5:0),2,n.z+(axis===1?5:0)]}><sphereGeometry args={[.75,8,8]}/><meshBasicMaterial color={s.clearance>0?'#f56b78':s.axis!==axis?'#f56b78':s.yellow>0?'#ffbe66':'#68edb6'}/></mesh>)}</group>})}
 {sim.scenario==='incident'&&<Line points={[[3,1,1.6],[37,1,1.6]]} color="#ff735f" lineWidth={6}/>}
 {route.length>1&&<Line points={route.map(i=>[nodes[i].x,2,nodes[i].z] as [number,number,number])} color="#a8ff6a" lineWidth={5}/>}
 {sim.cars.map(c=>{const {x,z,angle}=carPose(c);return <group key={c.id} position={[x,1,z]} rotation={[0,angle,0]}><Box position={[0,0,0]} size={[1.6,1.2,3.2]} color={c.speed<1?'#ffbb72':c.id%3?'#7be4cc':'#e8edf1'}/><Box position={[0,.8,-.2]} size={[1.2,.6,1.6]} color="#305064"/></group>})}
 <OrbitControls makeDefault minDistance={65} maxDistance={340} maxPolarAngle={Math.PI/2.15} target={[0,0,0]}/><gridHelper args={[220,22,'#244d59','#16323e']} position={[0,-.3,0]}/>
 </Canvas>;
}
