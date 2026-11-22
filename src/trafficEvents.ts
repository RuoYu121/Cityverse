import {edges} from './network';
import type {Scenario,JunctionMode,Routing,Mode,AdaptiveRule,FollowingModel} from './simulation';
export type EventSpec={key:string;type:'closure'|'speed';start:number;duration:number;speed:number};
export type EventRecord=EventSpec&{id:number;endedAt?:number;reason?:'manual'|'expired';baseline?:{speed:number;count:number;wait:number}};
export type EventConfig={version:1;scenario:Scenario;mode:Mode;routing:Routing;junctionMode:JunctionMode;seed:number;adaptiveRule?:AdaptiveRule;followingModel?:FollowingModel;incidentOverride?:boolean|null;events:EventSpec[]};
export function validateEvent(e:EventSpec){if(!e||!edges.some(x=>x.key===e.key)||!['closure','speed'].includes(e.type)||!Number.isFinite(e.start)||e.start<0||e.start>86400||!Number.isFinite(e.duration)||e.duration<0.1||e.duration>86400||!Number.isFinite(e.speed)||e.speed<1||e.speed>36)throw new Error('事件参数无效：请检查方向、时间、时长和速度（1–36 km/h）');}
export function validateConfig(c:EventConfig){if(!c||(c.followingModel!==undefined&&!['baseline','idm'].includes(c.followingModel))||(c.adaptiveRule!==undefined&&!['queue','capacity'].includes(c.adaptiveRule))||(c.incidentOverride!==undefined&&c.incidentOverride!==null&&typeof c.incidentOverride!=='boolean')||c.version!==1||!['normal','peak','incident'].includes(c.scenario)||!['fixed','adaptive'].includes(c.mode)||!['distance','dynamic'].includes(c.routing)||!['exclusive','parallel'].includes(c.junctionMode)||!Number.isInteger(c.seed)||c.seed<0||c.seed>4294967295||!Array.isArray(c.events)||c.events.length>100)throw new Error('场景配置无效');c.events.forEach(validateEvent);}
export function activeEvent(e:EventRecord,time:number){return time+1e-8>=e.start&&time+1e-8<e.start+e.duration&&(e.endedAt===undefined||time<e.endedAt);}

/** Freeze the recorded timeline; omit events cancelled before their start. */
export function snapshotEvents(events:EventRecord[]):EventSpec[]{return events.filter(e=>e.reason!=='manual'||(e.endedAt??0)-e.start>=0.1-1e-8).map(e=>({key:e.key,type:e.type,start:e.start,duration:e.endedAt!==undefined?Math.min(e.duration,e.endedAt-e.start):e.duration,speed:e.speed}));}
