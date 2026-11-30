import {edges,NETWORK_VERSION} from './network';
import {validateDemandSchedule,type DemandSchedule} from './demandSchedule';
import type {Scenario,JunctionMode,Routing,Mode,AdaptiveRule,FollowingModel,ExitReservation} from './simulation';
export type EventSpec={key:string;type:'closure'|'speed';start:number;duration:number;speed:number};
export type EventRecord=EventSpec&{id:number;endedAt?:number;reason?:'manual'|'expired';baseline?:{speed:number;count:number;wait:number}};
export const SCENARIO_EVENT_LIMIT=100;
export const SCENARIO_EVENT_LIMIT_MESSAGE='场景配置最多可保存 '+SCENARIO_EVENT_LIMIT+' 个事件';
const MIN_EVENT_DURATION=.1;
export type EventConfig={version:1;networkVersion?:typeof NETWORK_VERSION|'grid7-v1';scenario:Scenario;mode:Mode;routing:Routing;junctionMode:JunctionMode;seed:number;adaptiveRule?:AdaptiveRule;followingModel?:FollowingModel;junctionFollowing?:boolean;turnFairness?:boolean;exitReservation?:ExitReservation;incidentOverride?:boolean|null;events:EventSpec[];demandSchedule?:DemandSchedule};
export function validateEvent(e:EventSpec){if(e&&!edges.some(x=>x.key===e.key))throw new Error('路段 '+e.key+' 不存在于当前不规则路网，请重新选择道路后导入');if(!e||!edges.some(x=>x.key===e.key)||!['closure','speed'].includes(e.type)||!Number.isFinite(e.start)||e.start<0||e.start>86400||!Number.isFinite(e.duration)||e.duration<0.1||e.duration>86400||!Number.isFinite(e.speed)||e.speed<1||e.speed>36)throw new Error('事件参数无效：请检查方向、时间、时长和速度（1–36 km/h）');}
export function validateConfig(c:EventConfig){if(!c||(c.turnFairness!==undefined&&typeof c.turnFairness!=='boolean')||(c.junctionFollowing!==undefined&&typeof c.junctionFollowing!=='boolean')||(c.exitReservation!==undefined&&!['exclusive','shared'].includes(c.exitReservation))||(c.networkVersion!==undefined&&c.networkVersion!==NETWORK_VERSION&&c.networkVersion!=='grid7-v1')||(c.followingModel!==undefined&&!['baseline','idm','idm-plus'].includes(c.followingModel))||(c.adaptiveRule!==undefined&&!['queue','capacity'].includes(c.adaptiveRule))||(c.incidentOverride!==undefined&&c.incidentOverride!==null&&typeof c.incidentOverride!=='boolean')||c.version!==1||!['normal','peak','incident'].includes(c.scenario)||!['fixed','adaptive'].includes(c.mode)||!['distance','dynamic','pure-distance','travel-time'].includes(c.routing)||!['exclusive','parallel'].includes(c.junctionMode)||!Number.isInteger(c.seed)||c.seed<0||c.seed>4294967295)throw new Error('场景配置无效');validateEventList(c.events);if(c.demandSchedule!==undefined)validateDemandSchedule(c.demandSchedule);}
export function validateEventList(events:unknown){
 if(!Array.isArray(events))throw new Error('场景事件应为列表');
 if(events.length>SCENARIO_EVENT_LIMIT)throw new Error(SCENARIO_EVENT_LIMIT_MESSAGE);
 events.forEach(validateEvent);
}
export function activeEvent(e:EventRecord,time:number){return time+1e-8>=e.start&&time+1e-8<e.start+e.duration&&(e.endedAt===undefined||time<e.endedAt);}

/** Freeze the recorded timeline; omit events cancelled before their start. */
export function replayableEvent(event:EventRecord){
 return event.reason!=='manual'||(event.endedAt??0)-event.start>=MIN_EVENT_DURATION-1e-8;
}
export function snapshotEvents(events:EventRecord[]):EventSpec[]{
 return events.filter(replayableEvent).map(event=>({
  key:event.key,type:event.type,start:event.start,speed:event.speed,
  duration:event.endedAt===undefined?event.duration:Math.max(MIN_EVENT_DURATION,Math.min(event.duration,event.endedAt-event.start)),
 }));
}
