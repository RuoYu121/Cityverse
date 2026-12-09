import {demandPreset, type DemandSchedule} from './demandSchedule';
import {junctionDiagnostics} from './junctionDiagnostics';
import {boundaryHold, multiDemand, multiScenarios} from './multiJunctionResearch';
import {organicNetworkSnapshot, withOrganicNetwork} from './network';
import {createReplay, type ReplaySettings} from './scenarioConfig';
import {carPose, type AdmissionAttempt, type Metrics, type Mode, type Routing, type Simulation} from './simulation';

export const replayPresets = {
  closure: '中央东路封闭',
  mixed: '混合转向',
  spillback: '下游回堵与恢复',
} as const;
export type ReplayPreset = keyof typeof replayPresets;
export type ReplaySide = 'A' | 'B';
export type ReplayPolicy = {mode: Mode; routing: Routing; turnFairness: boolean};
export type ReplayRequest = {preset: ReplayPreset; seed: number; policies: Record<ReplaySide, ReplayPolicy>};

export type ReplayVehicle = {id: number; x: number; z: number; angle: number; speed: number; road: string | null};
export type ReplayEventKind = 'closure' | 'speed' | 'hold';
type ReplaySignal = Pick<Simulation['signals'][number], 'axis' | 'yellow' | 'clearance' | 'reason'>;
type ReplayJunction = {blockedA: number; blockedB: number; approaches: AdmissionAttempt[]};
type ReplayTimelineEvent = {start: number; end: number; label: string; road: string; kind: ReplayEventKind; junction?: number};
export type ReplayFrame = {
  time: number;
  vehicles: ReplayVehicle[];
  signals: ReplaySignal[];
  queues: Record<string, number>;
  events: Record<string, ReplayEventKind>;
  junctions: Record<number, ReplayJunction>;
  metrics: Metrics;
};

type ReplayConfig = {
  preset: ReplayPreset;
  seed: number;
  networkVersion: typeof organicNetworkSnapshot.version;
  step: number;
  sampleSeconds: number;
  duration: number;
  timeline: ReplayTimelineEvent[];
  recoveryRule: {roads: string[]; stableSamples: number};
  demand: DemandSchedule;
  settings: Omit<ReplaySettings, 'demandSchedule'>;
  policies: Record<ReplaySide, ReplayPolicy>;
};

type ReplayRun = {id: string; frames: ReplayFrame[]; recovery: number | null};

export type ReplayResult = {schema: 'cityverse-paired-replay-v1'; config: ReplayConfig; runs: Record<ReplaySide, ReplayRun>};
export type ReplayWorkerMessage =
  | {type: 'progress'; done: number; total: number}
  | {type: 'done'; result: ReplayResult}
  | {type: 'error'; message: string};

const REPLAY_STEP = .1;
const SAMPLE_SECONDS = 1;
export const replayJunctions = [6, 7, 11, 12, 13] as const;
export const replayRoad = '12-13';
const sides = ['A', 'B'] as const;
const recoveryRoads = organicNetworkSnapshot.edges.filter(edge=>edge.to===12 || edge.to===13).map(edge=>edge.key);
const RECOVERY_SAMPLES = 5;

export function createReplayRequest(preset: ReplayPreset, seed: number): ReplayRequest {
  const A: ReplayPolicy = {mode: 'fixed', routing: 'distance', turnFairness: false};
  const B: ReplayPolicy = preset==='mixed' ? {...A, turnFairness:true} : {...A, mode:'adaptive'};
  return {preset, seed, policies:{A, B}};
}

function replayConfig(request: ReplayRequest): ReplayConfig {
  const {preset, seed, policies} = request;
  const settings: ReplaySettings = {
    scenario:'normal', adaptiveRule:'capacity', followingModel:'idm-plus',
    junctionMode:'parallel', junctionFollowing:false, exitReservation:'exclusive', incidentOverride:false,
  };
  const timeline: ReplayTimelineEvent[] = [];
  let demand: DemandSchedule;
  let duration = 150;

  if (preset==='spillback') {
    const {hold} = multiScenarios.find(s=>s.id==='spillback')!;
    demand = {version:1, departures:multiDemand('spillback', seed)};
    timeline.push({start:hold.start, end:hold.end, junction:hold.node, road:replayRoad, kind:'hold', label:'中央东路下游信号保持红灯'});
    duration = 270;
  } else {
    demand = demandPreset(preset==='mixed' ? 'turns' : 'event', seed);
  }
  if (preset==='closure') {
    timeline.push({start:24, end:54, road:replayRoad, kind:'closure', label:'中央东路单向封闭'});
    settings.events = [{key:replayRoad, type:'closure', start:24, duration:30, speed:10}];
  }

  return {
    preset, seed, networkVersion:organicNetworkSnapshot.version, step:REPLAY_STEP, sampleSeconds:SAMPLE_SECONDS,
    duration, timeline, demand, settings, policies,
    recoveryRule:{roads:recoveryRoads, stableSamples:RECOVERY_SAMPLES},
  };
}

export function sampleReplayFrame(sim: Simulation, time: number, observedJunctions: readonly number[], holdRoad?: string): ReplayFrame {
  const queues: Record<string, number> = {};
  const vehicles = sim.cars.map(car => {
    const {x, z, angle} = carPose(car);
    const road = car.crossing ? null : sim.key(car);
    if (road && car.speed<1) queues[road] = (queues[road] ?? 0) + 1;
    return {id:car.id, x:+x.toFixed(3), z:+z.toFixed(3), angle:+angle.toFixed(4), speed:car.speed, road};
  });
  const signals = sim.signals.map(({axis, yellow, clearance, reason})=>({axis,yellow,clearance,reason}));
  const events: Record<string, ReplayEventKind> = {};
  for (const {key, type} of sim.activeEvents()) {
    if (events[key]!=='closure') events[key]=type;
  }
  if (holdRoad) events[holdRoad] = 'hold';
  const junctions = Object.fromEntries(observedJunctions.map(node => {
    const {blockedA, blockedB, approaches} = junctionDiagnostics(sim, node);
    return [node, {blockedA, blockedB, approaches}];
  }));
  return {time, vehicles, signals, queues, events, junctions, metrics:{...sim.metrics(), time}};
}

export function recoveryQueue(frame: ReplayFrame, roads: string[]) {
  return roads.reduce((count, road)=>count+(frame.queues[road]??0),0);
}

function recoveryTime(frames: ReplayFrame[], config: ReplayConfig) {
  const event = config.timeline[0];
  if (!event) return null;
  const {roads, stableSamples} = config.recoveryRule;
  const counts = frames.map(frame=>recoveryQueue(frame,roads));
  const baseline = counts[event.start / config.sampleSeconds - 1];
  const release = event.end / config.sampleSeconds;
  for (let index = release; index + stableSamples <= frames.length; index++) {
    if (counts.slice(index,index+stableSamples).every(count=>count<=baseline)) return frames[index].time;
  }
  return null;
}

export function runScenarioReplay(request: ReplayRequest, onProgress?: (done:number, total:number) => void): ReplayResult {
  return withOrganicNetwork(() => {
    const config = replayConfig(request);
    const {duration, preset, seed, settings, policies, demand} = config;
    const cases = sides.map((side, index) => {
      const policy = policies[side];
      const sim = createReplay({...settings, demandSchedule:demand, turnFairness:policy.turnFairness}, seed, policy.mode, policy.routing);
      const id = [preset, seed, side, policy.mode, policy.routing, policy.turnFairness ? 'fair' : 'base'].join('-');
      const frames: ReplayFrame[] = [];
      const steps = Math.round(duration / REPLAY_STEP);
      const interval = Math.round(SAMPLE_SECONDS / REPLAY_STEP);

      for (let step=0;step<=steps;step++) {
        const holding = preset==='spillback' && boundaryHold(sim, preset);
        if (step % interval === 0) frames.push(sampleReplayFrame(sim, step / interval, replayJunctions, holding ? replayRoad : undefined));
        if (step % (interval * 10) === 0) onProgress?.(duration * index + step / interval, duration * sides.length);
        if (step<steps) sim.step(REPLAY_STEP);
      }
      return {id, frames, recovery:recoveryTime(frames,config)};
    });
    return {schema:'cityverse-paired-replay-v1', config, runs:{A:cases[0], B:cases[1]}};
  });
}
