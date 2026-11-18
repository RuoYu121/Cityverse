import {validateEvent,type EventSpec} from './trafficEvents';
import {Simulation,type Mode,type Routing,type Scenario,type Metrics,type JunctionMode} from './simulation';
export const groups=[{mode:'fixed',routing:'distance'},{mode:'adaptive',routing:'distance'},{mode:'fixed',routing:'dynamic'},{mode:'adaptive',routing:'dynamic'}] as const;
export const groupName=(mode:Mode,routing:Routing)=>`${mode==='fixed'?'固定':'自适应'} / ${routing==='distance'?'距离':'动态'}`;
export type ExperimentConfig={scenario:Scenario;seeds:number[];demandSeconds:number;drainSeconds:number;junctionMode?:JunctionMode;events?:EventSpec[];incidentOverride?:boolean|null};
export type ExperimentRow=Metrics & {seed:number;mode:Mode;routing:Routing};
export type ExperimentResult={config:ExperimentConfig;rows:ExperimentRow[]};
export function validateConfig(c:ExperimentConfig){
 if((c.events!==undefined&&(!Array.isArray(c.events)||c.events.length>100))||(c.incidentOverride!==undefined&&c.incidentOverride!==null&&typeof c.incidentOverride!=='boolean')||(c.junctionMode!==undefined&&!['parallel','exclusive'].includes(c.junctionMode))||!['normal','peak','incident'].includes(c.scenario)||!Array.isArray(c.seeds)||c.seeds.length<1||c.seeds.length>10||new Set(c.seeds).size!==c.seeds.length||c.seeds.some(s=>!Number.isInteger(s)||s<0||s>4294967295)||![c.demandSeconds,c.drainSeconds].every(n=>Number.isInteger(n)&&n>=0&&n<=600)||c.demandSeconds<1)throw new Error('实验参数无效');
 c.events?.forEach(validateEvent);
}
export function runCase(config:ExperimentConfig,seed:number,mode:Mode,routing:Routing):ExperimentRow{
 const sim=new Simulation(config.scenario,mode,seed,routing);sim.junctionMode=config.junctionMode??'parallel';sim.incidentOverride=config.incidentOverride??null;for(const e of config.events??[])sim.addEvent(e);sim.demandUntil=config.demandSeconds;
 for(let i=0;i<(config.demandSeconds+config.drainSeconds)*10;i++)sim.step(.1);
 return {seed,mode,routing,...sim.metrics()};
}
export function stats(values:number[]){const n=values.length;if(!n)return {mean:0,sd:0};const mean=values.reduce((a,b)=>a+b,0)/n;return {mean,sd:n>1?Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(n-1)):0};}
export function summaries(rows:ExperimentRow[]){return groups.map(g=>{const group=rows.filter(r=>r.mode===g.mode&&r.routing===g.routing);return {...g,n:group.length,wait:stats(group.map(r=>r.wait)),completed:stats(group.map(r=>r.completed)),unfinished:stats(group.map(r=>r.unfinished)),totalWait:stats(group.map(r=>r.totalWait)),pairedDelta:stats(group.map(r=>r.totalWait-(rows.find(b=>b.seed===r.seed&&b.mode==='fixed'&&b.routing==='distance')?.totalWait??r.totalWait)))};});}
export function experimentCsv(result:ExperimentResult){const {config,rows}=result;const events=JSON.stringify(config.events??[]).replace(/"/g,'""');return 'schema,events_json,incident_override,scenario,junction_mode,seed,signal,routing,demand_seconds,drain_seconds,time,generated,completed,active,pending,unfinished,mean_completed_wait_s,total_wait_vehicle_s,mean_completed_trip_s,reroutes\n'+rows.map(r=>['0.6',`"${events}"`,config.incidentOverride===null||config.incidentOverride===undefined?'default':String(config.incidentOverride),config.scenario,config.junctionMode??'parallel',r.seed,r.mode,r.routing,config.demandSeconds,config.drainSeconds,r.time,r.generated,r.completed,r.count,r.pending,r.unfinished,r.wait,r.totalWait,r.trip,r.reroutes].join(',')).join('\n');}
