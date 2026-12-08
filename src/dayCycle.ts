export type DaylightMode='auto'|'day'|'night';
export const DAY_CYCLE_SECONDS=300;
export const INITIAL_HOUR=8;
const wrap=(n:number,d:number)=>((n%d)+d)%d;
const smooth=(n:number)=>{const t=Math.max(0,Math.min(1,n));return t*t*(3-2*t);};
export function advanceDayClock(elapsed:number,seconds:number){return Number.isFinite(seconds)&&seconds>0?wrap(elapsed+seconds,DAY_CYCLE_SECONDS):elapsed;}
export function formatDayTime(hour:number){const minute=wrap(Math.floor(hour*60+1e-7),1440);return `${Math.floor(minute/60).toString().padStart(2,'0')}:${(minute%60).toString().padStart(2,'0')}`;}
export function dayState(elapsed:number,mode:DaylightMode='auto'){
 const clockHour=wrap(INITIAL_HOUR+(Number.isFinite(elapsed)?elapsed:0)*24/DAY_CYCLE_SECONDS,24),hour=mode==='day'?12:mode==='night'?0:clockHour;
 const elevation=Math.sin((hour-6)*Math.PI/12),daylight=smooth(.35+.65*elevation),twilight=Math.max(smooth(1-Math.abs(hour-6)/2),smooth(1-Math.abs(hour-18)/2));
 return {clockHour,hour,time:formatDayTime(hour),daylight,twilight,lampsOn:hour<6||hour>=18};
}
 export function sunDirection(hour:number):[number,number,number]{
 const h=wrap(hour,24);
 // Smooth continuous sun-to-moon transition across dusk (17:15-19:00) and dawn (05:00-06:45)
 const sunFactor=smooth((h-5.0)/1.75)*(1-smooth((h-17.25)/1.75));
 const dayT=Math.max(0,Math.min(1,(h-5.5)/13));
 const az=(dayT-.5)*Math.PI*.84;
 const sx=-Math.sin(az)*.88,sy=.14+.72*Math.sin(dayT*Math.PI),sz=.42+.18*Math.cos(dayT*Math.PI);
 const mx=-.32,my=.72,mz=.62;
 const x=mx+(sx-mx)*sunFactor,y=my+(sy-my)*sunFactor,z=mz+(sz-mz)*sunFactor;
 const len=Math.hypot(x,y,z);
 return [x/len,y/len,z/len];
}
export function dayAtmosphere(hour:number){
 const h=wrap(hour,24);
 const golden=Math.max(Math.exp(-(((h-6.35)/1.25)**2)),Math.exp(-(((h-17.65)/1.3)**2)));
 const blueHour=Math.max(Math.exp(-(((h-5.35)/.85)**2)),Math.exp(-(((h-18.55)/.9)**2)));
 const nightLights=h>=12?smooth((h-17.2)/1.25):1-smooth((h-5.5)/1.25);
 const sunDirect=smooth((h-5.3)/1.5)*(1-smooth((h-17.15)/1.5));
 return {golden,blueHour,nightLights,sunDirect};
}
export function clockHourAt(elapsed:number){return wrap(INITIAL_HOUR+(Number.isFinite(elapsed)?elapsed:0)*24/DAY_CYCLE_SECONDS,24);}
// Piecewise-linear demand multiplier over the city clock: night valley, morning and evening rush peaks.
const TIDAL_POINTS:ReadonlyArray<readonly [number,number]>=[[0,.35],[6,.35],[7,1.6],[9,1],[16,1],[17,1.6],[19,1],[22,1],[23,.35],[24,.35]];
export function tidalDemandMultiplier(clockHour:number){
 const h=wrap(clockHour,24);
 for(let i=1;i<TIDAL_POINTS.length;i++){
   const [t0,m0]=TIDAL_POINTS[i-1],[t1,m1]=TIDAL_POINTS[i];
   if(h<=t1)return m0+(m1-m0)*(h-t0)/(t1-t0);
 }
 return 1;
}
