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
