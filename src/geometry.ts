import type {Point} from './network';
export const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
export function polygonArea(p:Point[]){return p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.z-b.x*a.z;},0)/2;}
export function centroid(p:Point[]){const area=polygonArea(p);let x=0,z=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],f=a.x*b.z-b.x*a.z;x+=(a.x+b.x)*f;z+=(a.z+b.z)*f;}return{x:x/(6*area),z:z/(6*area)};}
export function pointInPolygon(point:Point,p:Point[]){let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a.z>point.z)!==(b.z>point.z)&&point.x<(b.x-a.x)*(point.z-a.z)/(b.z-a.z)+a.x)inside=!inside;}return inside;}
export function distanceToSegment(p:Point,a:Point,b:Point){const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);}
export function segmentsCross(a:Point,b:Point,c:Point,d:Point){return cross(a,b,c)*cross(a,b,d)<-1e-8&&cross(c,d,a)*cross(c,d,b)<-1e-8;}
export function segmentDistance(a:Point,b:Point,c:Point,d:Point){return segmentsCross(a,b,c,d)?0:Math.min(distanceToSegment(a,c,d),distanceToSegment(b,c,d),distanceToSegment(c,a,b),distanceToSegment(d,a,b));}
export function insetPolygon(p:Point[],distance:number){
 const lines=p.map((a,i)=>{const b=p[(i+1)%p.length],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);return {p:{x:a.x-dz/len*distance,z:a.z+dx/len*distance},dx,dz};});
 const result=lines.map((line,i)=>{const prev=lines[(i+p.length-1)%p.length],den=prev.dx*line.dz-prev.dz*line.dx;if(Math.abs(den)<1e-7)return line.p;const t=((line.p.x-prev.p.x)*line.dz-(line.p.z-prev.p.z)*line.dx)/den;return{x:prev.p.x+prev.dx*t,z:prev.p.z+prev.dz*t};});
 return polygonArea(result)>20&&result.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.z)&&pointInPolygon(v,p))?result:[];
}
/** Round convex polygon corners inward using quadratic Bézier fillets (preserves clearance). */
export function chamferPolygon(points:Point[],radius:number,segments=3):Point[]{
 if(points.length<3||radius<=0.05)return points;
 const dedup:Point[]=[];
 for(const p of points){
  const prev=dedup[dedup.length-1];
  if(!prev||Math.hypot(p.x-prev.x,p.z-prev.z)>=0.15)dedup.push(p);
 }
 while(dedup.length>2&&Math.hypot(dedup[0].x-dedup[dedup.length-1].x,dedup[0].z-dedup[dedup.length-1].z)<0.15){
  dedup.pop();
 }
 if(dedup.length<3)return dedup;
 let clean=dedup;
 for(let pass=0;pass<2&&clean.length>=3;pass++){
  const nextClean:Point[]=[];
  const m=clean.length;
  for(let i=0;i<m;i++){
   const prev=clean[(i-1+m)%m],curr=clean[i],next=clean[(i+1)%m];
   const ux=prev.x-curr.x,uz=prev.z-curr.z,lu=Math.hypot(ux,uz);
   const vx=next.x-curr.x,vz=next.z-curr.z,lv=Math.hypot(vx,vz);
   if(lu<0.15||lv<0.15)continue;
   const crossVal=(ux*vz-uz*vx)/(lu*lv);
   const dotVal=(ux*vx+uz*vz)/(lu*lv);
   if(Math.abs(crossVal)<0.04&&dotVal<0)continue;
   nextClean.push(curr);
  }
  if(nextClean.length<3)break;
  clean=nextClean;
 }
 const out:Point[]=[];
 const n=clean.length;
 for(let i=0;i<n;i++){
  const prev=clean[(i-1+n)%n],curr=clean[i],next=clean[(i+1)%n];
  const ux=prev.x-curr.x,uz=prev.z-curr.z,lu=Math.hypot(ux,uz);
  const vx=next.x-curr.x,vz=next.z-curr.z,lv=Math.hypot(vx,vz);
  if(lu<0.2||lv<0.2){out.push(curr);continue;}
  const dot=(ux*vx+uz*vz)/(lu*lv);
  if(dot<-0.96){out.push(curr);continue;}
  const d=Math.min(radius,lu*0.34,lv*0.34);
  const p1={x:curr.x+(ux/lu)*d,z:curr.z+(uz/lu)*d};
  const p2={x:curr.x+(vx/lv)*d,z:curr.z+(vz/lv)*d};
  for(let s=0;s<=segments;s++){
   const t=s/segments,mt=1-t;
   out.push({x:mt*mt*p1.x+2*mt*t*curr.x+t*t*p2.x,z:mt*mt*p1.z+2*mt*t*curr.z+t*t*p2.z});
  }
 }
 const filtered:Point[]=[];
 for(const pt of out){
  const prev=filtered[filtered.length-1];
  if(!prev||Math.hypot(pt.x-prev.x,pt.z-prev.z)>=0.08)filtered.push(pt);
 }
 while(filtered.length>2&&Math.hypot(filtered[0].x-filtered[filtered.length-1].x,filtered[0].z-filtered[filtered.length-1].z)<0.08){
  filtered.pop();
 }
 return filtered.length>=3?filtered:clean;
}
export type FittedSite={x:number;z:number;angle:number;width:number;depth:number;corners:Point[]};
export function fittedSite(p:Point[]):FittedSite|null{
 if(p.length<3)return null;let best:FittedSite|null=null;const centers=[centroid(p)],minX=Math.min(...p.map(v=>v.x)),maxX=Math.max(...p.map(v=>v.x)),minZ=Math.min(...p.map(v=>v.z)),maxZ=Math.max(...p.map(v=>v.z));
 for(const fx of [.25,.5,.75])for(const fz of [.25,.5,.75])centers.push({x:minX+(maxX-minX)*fx,z:minZ+(maxZ-minZ)*fz});
 for(const center of centers){if(!pointInPolygon(center,p))continue;for(let i=0;i<p.length;i++){
  const a=p[i],b=p[(i+1)%p.length],angle=Math.atan2(b.z-a.z,b.x-a.x),c=Math.cos(angle),s=Math.sin(angle),rot=p.map(v=>({x:(v.x-center.x)*c+(v.z-center.z)*s,z:-(v.x-center.x)*s+(v.z-center.z)*c}));
  const maxW=2*Math.min(Math.max(...rot.map(v=>v.x)),-Math.min(...rot.map(v=>v.x))),maxD=2*Math.min(Math.max(...rot.map(v=>v.z)),-Math.min(...rot.map(v=>v.z)));
  for(const ratio of [.65,1,1.5,2])for(let shrink=1;shrink>=.3;shrink-=.04){const d=Math.min(maxD,maxW/ratio)*shrink,w=d*ratio,corners=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([x,z])=>({x:center.x+x*c-z*s,z:center.z+x*s+z*c}));
   if(corners.every(v=>pointInPolygon(v,p))&&!corners.some((v,k)=>p.some((e,j)=>segmentsCross(v,corners[(k+1)%4],e,p[(j+1)%p.length])))){
    if(!best||Math.min(w,d)**2+w*d*.1>Math.min(best.width,best.depth)**2+best.width*best.depth*.1)best={...center,angle,width:w,depth:d,corners};break;
   }
  }
 }}return best;
}
