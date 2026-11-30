import {edges,nodes,roadMovementAt} from './network';

export type ScheduledDeparture={id:number;at:number;start:number;end:number;path?:number[]};
export type DemandSchedule={version:1;departures:ScheduledDeparture[]};
export type DemandPreset='tidal'|'event'|'turns';
export type DeparturePeriod={
 start:number;interval:number;count:number;
 choices:ReadonlyArray<Pick<ScheduledDeparture,'start'|'end'|'path'>&{weight:number}>;
};
const edgeKeys=new Set(edges.map(edge=>edge.key));
const nodeExists=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<nodes.length;

export function validateDemandSchedule(input:DemandSchedule):DemandSchedule{
 if(!input||input.version!==1||!Array.isArray(input.departures)||input.departures.length>5000)
  throw Error('出行计划须使用版本 1，最多包含 5000 条出发记录');
 const ids=new Set<number>();
 const departures=input.departures.map(departure=>{
  if(!departure||!Number.isSafeInteger(departure.id)||departure.id<0||ids.has(departure.id))throw Error('出行编号须为唯一非负整数');
  if(!Number.isFinite(departure.at)||departure.at<0||departure.at>86400)throw Error('出发时间须在 0–86400 秒之间');
  if(!nodeExists(departure.start)||!nodeExists(departure.end)||departure.start===departure.end)throw Error('出行起止路口无效');
  ids.add(departure.id);
  const path=departure.path;
  if(path!==undefined&&(!Array.isArray(path)||path.length<2||path.length>nodes.length||
    path[0]!==departure.start||path.at(-1)!==departure.end||new Set(path).size!==path.length||
    path.some((node,index)=>!nodeExists(node)||(index>0&&!edgeKeys.has(`${path[index-1]}-${node}`)))))
   throw Error('固定路线须使用有效的有向道路、起止路口并避免循环');
  return {id:departure.id,at:departure.at,start:departure.start,end:departure.end,...(path===undefined?{}:{path:[...path]})};
 });
 departures.sort((a,b)=>a.at-b.at||a.id-b.id);
 return {version:1,departures};
}

export function generateDemandSchedule(periods:readonly DeparturePeriod[],seed:number):DemandSchedule{
 if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('种子须为 32 位非负整数');
 const departures:ScheduledDeparture[]=[];
 for(const period of periods){
  if(!Number.isFinite(period.start)||period.start<0||!Number.isFinite(period.interval)||period.interval<=0||
    !Number.isInteger(period.count)||period.count<0||departures.length+period.count>5000||
    !period.choices.length||period.choices.some(choice=>!Number.isFinite(choice.weight)||choice.weight<=0))
   throw Error('需求时段、发车间隔、条数或 OD 权重无效');
  const total=period.choices.reduce((sum,choice)=>sum+choice.weight,0);
  if(!Number.isFinite(total))throw Error('OD 权重总计必须为有限值');
  for(let index=0;index<period.count;index++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   let value=seed/4294967296*total;
   const selected=period.choices.find(choice=>(value-=choice.weight)<0)??period.choices.at(-1)!;
   departures.push({id:departures.length,at:period.start+index*period.interval,start:selected.start,end:selected.end,path:selected.path});
  }
 }
 return validateDemandSchedule({version:1,departures});
}

export function demandPreset(preset:DemandPreset,seed:number):DemandSchedule{
 const choices=(origins:number[],destinations:number[])=>origins.flatMap(start=>destinations.map(end=>({start,end,weight:1})));
 const turns=[[1,6,11,12,13],[8,7,6,11,16],[2,7,12,11,10],[17,12,7,6,1],[10,11,6,7,8]];
 if(preset==='turns')return generateDemandSchedule([{start:0,interval:1.5,count:60,
  choices:turns.map(path=>({start:path[0],end:path.at(-1)!,path,weight:1}))}],seed);
 if(preset==='event'){
  const exits=choices([12,7,11],[0,4,19,24,32,40]);
  return generateDemandSchedule([{start:0,interval:2,count:15,choices:exits},{start:30,interval:.8,count:45,choices:exits}],seed);
 }
 const west=[0,5,10,15,20],east=[4,9,14,19,24];
 return generateDemandSchedule([{start:0,interval:1.5,count:30,choices:choices(west,east)},
  {start:45,interval:1.5,count:30,choices:choices(east,west)}],seed);
}

export function summarizeDemandSchedule(schedule:DemandSchedule){
 const bandSeconds=30;
 const bands=new Map<number,{start:number;end:number;departures:number;freeRoute:number;movements:Record<ReturnType<typeof roadMovementAt>,number>}>();
 for(const departure of schedule.departures){
  const start=Math.floor(departure.at/bandSeconds)*bandSeconds;
  let band=bands.get(start);
  if(!band){
   band={start,end:start+bandSeconds,departures:0,freeRoute:0,movements:{straight:0,left:0,right:0,uturn:0}};
   bands.set(start,band);
  }
  band.departures++;
  const path=departure.path;
  if(!path){band.freeRoute++;continue;}
  for(let i=1;i<path.length-1;i++)band.movements[roadMovementAt(path[i-1],path[i],path[i+1])]++;
 }
 return [...bands.values()].sort((a,b)=>a.start-b.start);
}
