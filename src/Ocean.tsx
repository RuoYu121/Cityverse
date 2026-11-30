import {memo,useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {Color,DataTexture,LinearFilter,LinearMipmapLinearFilter,Mesh,MeshPhysicalMaterial,RepeatWrapping,RGBAFormat} from 'three';
import {dayState} from './dayCycle';
import {useCity} from './store';

const SEA_LEVEL=-1.2,SEA_SIZE=24000,TILE_SIZE=24,FOLLOW_STEP=TILE_SIZE*8;
const Ocean=memo(function Ocean({reducedMotion}:{reducedMotion:boolean}){
 const ref=useRef<Mesh>(null),material=useRef<MeshPhysicalMaterial>(null),{gl,invalidate}=useThree();
 const palette=useMemo(()=>({night:new Color('#0b2536'),day:new Color('#2e7e8d'),sunset:new Color('#485963'),target:new Color()}),[]);
 const normalMap=useMemo(()=>{
  const size=128,data=new Uint8Array(size*size*4);
  // A periodic normal field gives ripples without external textures or dense geometry.
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const a=(x+.5)/size*Math.PI*2,b=(y+.5)/size*Math.PI*2,dx=.55*Math.cos(3*a+2*b)+.25*Math.cos(5*a-b)+.12*Math.sin(9*a+4*b),dy=.4*Math.cos(3*a+2*b)-.17*Math.cos(5*a-b)+.08*Math.sin(9*a+4*b),length=Math.hypot(dx,dy,1),i=(y*size+x)*4;
   data[i]=Math.round((1-dx/length)*127.5);data[i+1]=Math.round((1-dy/length)*127.5);data[i+2]=Math.round((1+1/length)*127.5);data[i+3]=255;
  }
  const texture=new DataTexture(data,size,size,RGBAFormat);texture.wrapS=texture.wrapT=RepeatWrapping;texture.repeat.set(SEA_SIZE/TILE_SIZE,SEA_SIZE/TILE_SIZE);texture.minFilter=LinearMipmapLinearFilter;texture.magFilter=LinearFilter;texture.generateMipmaps=true;texture.anisotropy=Math.max(1,Math.min(4,gl.capabilities.getMaxAnisotropy()));texture.needsUpdate=true;return texture;
 },[gl]);
 useEffect(()=>()=>normalMap.dispose(),[normalMap]);
 useFrame(({camera},delta)=>{
  // Follow camera panning on whole texture tiles: no exposed edge or sliding ripples.
  ref.current!.position.set(Math.floor(camera.position.x/FOLLOW_STEP)*FOLLOW_STEP,SEA_LEVEL,Math.floor(camera.position.z/FOLLOW_STEP)*FOLLOW_STEP);
  const state=useCity.getState(),day=dayState(state.dayElapsed,state.daylightMode);
  normalMap.offset.set(reducedMotion?0:state.dayElapsed*7/300,reducedMotion?0:state.dayElapsed*11/300);
  const target=palette.target.copy(palette.night).lerp(palette.day,day.daylight).lerp(palette.sunset,day.twilight*.24),color=material.current!.color;
  if(!reducedMotion&&Math.max(Math.abs(color.r-target.r),Math.abs(color.g-target.g),Math.abs(color.b-target.b))>.001)invalidate();
  color.lerp(target,reducedMotion?1:1-Math.exp(-6*delta));
 });
 return <mesh name="infinite-ocean" ref={ref} position={[0,SEA_LEVEL,0]} rotation={[-Math.PI/2,0,0]} receiveShadow frustumCulled={false}><planeGeometry args={[SEA_SIZE,SEA_SIZE]}/><meshPhysicalMaterial ref={material} color="#2e7e8d" normalMap={normalMap} normalScale={[.36,.36]} roughness={.3} metalness={.16} clearcoat={.7} clearcoatRoughness={.23}/></mesh>;
});
export default Ocean;
