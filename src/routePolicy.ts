import {ROAD_LENGTH} from './network';
import type {Routing} from './simulation';

export function routeCostScale(routing:Routing){
 if(routing==='pure-distance')return {factor:ROAD_LENGTH,unit:'m',label:'纯距离',version:'pure-distance-v1'};
 if(routing==='travel-time')return {factor:ROAD_LENGTH/10,unit:'s',label:'预计行程时间',version:'travel-time-v1'};
 return {factor:1,unit:'cost',label:routing==='dynamic'?'动态改道':'距离优先',version:`${routing}-legacy`};
}
