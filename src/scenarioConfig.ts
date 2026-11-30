import {NETWORK_VERSION} from './network';
import {Simulation,type Mode,type Routing} from './simulation';
import {snapshotEvents,validateConfig,type EventConfig} from './trafficEvents';

export type ReplaySettings=Pick<EventConfig,'scenario'> & Partial<Pick<EventConfig,
 'adaptiveRule'|'followingModel'|'junctionFollowing'|'turnFairness'|'exitReservation'|'junctionMode'|'events'|'incidentOverride'|'demandSchedule'>>;

export function captureReplay(sim:Simulation):ReplaySettings & Pick<EventConfig,'junctionMode'|'events'>{
 return {
  scenario:sim.scenario,junctionMode:sim.junctionMode,adaptiveRule:sim.adaptiveRule,followingModel:sim.followingModel,
  junctionFollowing:sim.junctionFollowing,turnFairness:sim.turnFairness,exitReservation:sim.exitReservation,
  incidentOverride:sim.incidentOverride,events:snapshotEvents(sim.events),demandSchedule:sim.snapshotDemandSchedule(),
 };
}

export function captureScenario(sim:Simulation):EventConfig{
 return {
  ...captureReplay(sim),version:1,networkVersion:NETWORK_VERSION,mode:sim.mode,routing:sim.routing,
  seed:sim.initialSeed,
 };
}

export function createReplay(settings:ReplaySettings,seed:number,mode:Mode,routing:Routing):Simulation{
 const sim=new Simulation(settings.scenario,mode,seed,routing);
 sim.junctionMode=settings.junctionMode??'parallel';
 sim.adaptiveRule=settings.adaptiveRule??'queue';
 sim.followingModel=settings.followingModel??'baseline';
 sim.junctionFollowing=settings.junctionFollowing??false;
 sim.turnFairness=settings.turnFairness??false;
 sim.exitReservation=settings.exitReservation??'exclusive';
 sim.incidentOverride=settings.incidentOverride??null;
 if(settings.demandSchedule!==undefined)sim.setDemandSchedule(settings.demandSchedule);
 for(const event of settings.events??[])sim.addEvent(event);
 return sim;
}

export function importScenario(config:EventConfig):Simulation{
 validateConfig(config);
 return createReplay(config,config.seed,config.mode,config.routing);
}
