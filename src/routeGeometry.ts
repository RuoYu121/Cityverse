import {lanePoint,entryProgress,stopProgress} from './network';
import {makeCrossing,carPose,type Car} from './simulation';

const polylineCache=new Map<string,Array<[number,number,number]>>();

export function clearRoutePolylineCache(){
 polylineCache.clear();
}

/** Follow the same lane offsets and junction curves as the simulated vehicles. */
export function routePolyline(path:number[]):Array<[number,number,number]>{
 if(path.length<2)return [];
 const key=path.join('-'),cached=polylineCache.get(key);
 if(cached)return cached;
 const points:Array<[number,number,number]>=[];
 for(let leg=0;leg<path.length-1;leg++){
  const from=path[leg],to=path[leg+1];
  for(const progress of [entryProgress(from,to),stopProgress(from,to)]){const p=lanePoint(from,to,progress);points.push([p.x,.48,p.z]);}
  const car:Car={id:-1,path,leg,p:stopProgress(from,to),speed:0,wait:0,born:0,entryWait:0};car.crossing=makeCrossing(car);
  for(let i=1;i<=16;i++){car.crossing.distance=car.crossing.length*i/16;const p=carPose(car);points.push([p.x,.48,p.z]);}
 }
 if(polylineCache.size>600)polylineCache.clear();
 polylineCache.set(key,points);
 return points;
}
