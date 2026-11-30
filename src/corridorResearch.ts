import {multiDemand, multiSettings, runMultiCase} from './multiJunctionResearch';
import {laneAxis, laneGeometry, names, NETWORK_VERSION, road} from './network';
import type {Signal, Simulation} from './simulation';

const nodes = [11, 12, 13] as const;
const eastbound = [10, ...nodes, 14];
const westbound = [...eastbound].reverse();
const sidePaths = [[6,11,16], [16,11,6], [7,12,17], [17,12,7], [8,13,18], [18,13,8]];
const freeFlowSpeed = 10;
const greenSeconds = 18;
const yellowSeconds = 2;
const allRedSeconds = 2;
const halfCycle = greenSeconds + yellowSeconds + allRedSeconds;
const initialGreenElapsed = 10;
const outletNode = nodes.at(-1)!;
const downstream = eastbound.at(-1)!;
const outletKey = `${outletNode}-${downstream}`;
const outletAxis = laneAxis(outletNode, downstream);
const releaseTime = 150;
const blockedApproachMetres = 8;
export const corridorScenarios = ['tidal', 'side-heavy', 'spillback'] as const;
export const corridorPolicies = ['independent', 'coordinated', 'capacity'] as const;
type Scenario = typeof corridorScenarios[number];
type Policy = typeof corridorPolicies[number];
type Stream = 'main' | 'side';
type Phase = 'green' | 'yellow' | 'all-red';
type TracePoint = {vehicleId: number; node: number; time: number; stream: Stream; axis: 0 | 1};
type PhaseWindow = {node: number; axis: 0 | 1; phase: Phase; start: number; end: number;
 plannedStart: number | null; offsetDrift: number | null};
const roundTime = (value: number) => Math.round(value * 10) / 10;
const phase = (signal: Signal): Phase => signal.yellow ? 'yellow' : signal.clearance ? 'all-red' : 'green';
const approaches = nodes.map((node, index) => {
  const preceding = eastbound[index];
  return {
    node,
    name: names[node],
    distance: nodes.slice(0, index).reduce((total, previous, i) => total + road(previous, nodes[i + 1]).length, 0),
    mainAxis: laneAxis(preceding, node),
  };
});
export const corridorSettings = {
  networkVersion: NETWORK_VERSION, demandSeconds: multiSettings.demandSeconds, drainSeconds: multiSettings.drainSeconds,
  step: multiSettings.step, followingModel: multiSettings.model, routing: multiSettings.routing,
  adaptiveRule: multiSettings.adaptiveRule, intervals: {tidal: 1.2, 'side-heavy': 1.2, spillback: 0.9},
  corridors: approaches.map(approach => ({...approach, offset: roundTime(approach.distance / freeFlowSpeed)})),
  mainPath: eastbound, reversePath: westbound, sidePaths, freeFlowSpeed, initialGreenElapsed,
  greenSeconds, yellowSeconds, allRedSeconds, nominalCycle: halfCycle * 2,
  spillback: {node: downstream, releaseTime}, blockedApproachMetres,
} as const;

export function corridorDemand(scenario: Scenario, seed: number) {
  const interval = corridorSettings.intervals[scenario];
  // Reuse the seeded departure clock and path variety from the multi-junction fixture.
  return multiDemand('turns', seed, interval).map((demand, index) => {
    const dominant = scenario === 'side-heavy' ? index % 4 === 0 : index % 5 !== 4;
    const stream: Stream = dominant ? 'main' : 'side';
    const direction = scenario === 'tidal' && demand.at >= multiSettings.demandSeconds / 2 ? westbound : eastbound;
    const path = dominant ? direction : sidePaths[(index + demand.start + demand.end) % sidePaths.length];
    return {...demand, stream, start: path[0], end: path.at(-1)!, path: [...path]};
  });
}

export function runCorridorCase(scenario: Scenario, seed: number, policy: Policy, offsetScale = 1) {
  if (!Number.isFinite(offsetScale) || offsetScale < 0 || offsetScale > 2) throw Error('无效的相位偏移倍率');
  const demands = corridorDemand(scenario, seed);
  const streamOf = new Map(demands.map(demand => [demand.id, demand.stream]));
  const totals = {main: {stops: 0, wait: 0, completed: 0}, side: {stops: 0, wait: 0, completed: 0}};
  const passages: TracePoint[] = [], windows: PhaseWindow[] = [];
  const open = new Map<number, PhaseWindow>();
  const greenIndex = new Map<number, number>();
  const occupied = new Map<number, boolean>();
  const waits = new Map<number, number>();
  const seenPassage = new Set<string>();
  let moving = new Map<number, boolean>();
  let previous = new Set<number>();
  let clearanceViolations = 0, invalidPassages = 0, blockedOutletSeconds = 0, outletQueuePeak = 0;
  let releaseRequested = false, downstreamGreenAt: number | null = null;

  function observeSignals(sim: Simulation) {
    const time = roundTime(sim.time);
    for (const approach of corridorSettings.corridors) {
      const {node, offset} = approach;
      const {axis} = sim.signals[node];
      const nextPhase = phase(sim.signals[node]);
      const current = open.get(node);
      const wasOccupied = occupied.get(node) ?? false;
      occupied.set(node, sim.occupied(node));
      if (current?.axis === axis && current.phase === nextPhase) continue;
      if (current) {
        current.end = time;
        if ((current.phase === 'yellow' && time - current.start < yellowSeconds - 1e-8) ||
            (current.phase === 'all-red' && time - current.start < allRedSeconds - 1e-8) ||
            (current.axis !== axis && (current.phase !== 'all-red' || wasOccupied))) clearanceViolations++;
      }
      const ordinal = nextPhase === 'green' ? (greenIndex.get(node) ?? -1) + 1 : null;
      if (ordinal !== null) greenIndex.set(node, ordinal);
      const plannedStart = ordinal !== null && policy !== 'capacity'
        ? roundTime(-initialGreenElapsed + ordinal * halfCycle + (policy === 'coordinated' ? offset * offsetScale : 0)) : null;
      const window = {node, axis, phase: nextPhase, start: time, end: time, plannedStart,
        offsetDrift: plannedStart !== null && time > 0 ? roundTime(time - plannedStart) : null};
      windows.push(window);
      open.set(node, window);
    }
  }

  const run = runMultiCase('corridor', seed, 'original', policy === 'capacity' ? 'adaptive' : 'fixed', {
    demands, interval: corridorSettings.intervals[scenario],
    onSetup(sim) {
      for (const path of [eastbound, westbound, ...sidePaths]) {
        for (let i = 1; i < path.length; i++) road(path[i - 1], path[i]);
        const end = path.at(-1)!;
        Object.assign(sim.signals[end], {axis: laneAxis(path.at(-2)!, end), elapsed: -1e9});
      }
      for (const {node, offset, mainAxis} of corridorSettings.corridors) {
        Object.assign(sim.signals[node], {axis: mainAxis, yellow: 0, clearance: 0,
          elapsed: initialGreenElapsed - (policy === 'coordinated' ? offset * offsetScale : 0)});
      }
      if (scenario === 'spillback') sim.signals[downstream].axis = outletAxis === 0 ? 1 : 0;
      observeSignals(sim);
    },
    onStep(sim) {
      observeSignals(sim);
      const now = roundTime(sim.time);
      if (scenario === 'spillback' && !releaseRequested && now >= releaseTime) {
        // Both controllers use their ordinary yellow and clearance sequence to release the sink.
        sim.signals[downstream].elapsed = 30;
        releaseRequested = true;
      }
      const sink = sim.signals[downstream];
      if (releaseRequested && downstreamGreenAt === null && sink.axis === outletAxis && phase(sink) === 'green') {
        sink.elapsed = -1e9;
        downstreamGreenAt = now;
      }
      const active = new Set<number>();
      const nextMoving = new Map<number, boolean>();
      let outletQueue = 0, outletBlocked = false;
      for (const car of sim.cars) {
        const stream = streamOf.get(car.id)!;
        active.add(car.id);
        waits.set(car.id, car.wait + car.entryWait);
        const stopped = car.speed < .1;
        const movingBefore = moving.get(car.id) ?? false;
        if (stopped && movingBefore) totals[stream].stops++;
        nextMoving.set(car.id, !stopped);
        if (!car.crossing && car.speed < 1) {
          const key = sim.key(car);
          if (key === outletKey) outletQueue++;
          if (car.path[car.leg + 1] === outletNode && car.path[car.leg + 2] === downstream) {
            const approach = road(car.path[car.leg], outletNode);
            const remaining = (laneGeometry(key).stop - car.p) * approach.length;
            if (remaining <= blockedApproachMetres && !sim.exitAvailable(car)) outletBlocked = true;
          }
        }
        const node = car.crossing?.node;
        if (node === undefined || !open.has(node)) continue;
        const key = `${car.id}-${node}`;
        if (seenPassage.has(key)) continue;
        seenPassage.add(key);
        const axis = laneAxis(car.path[car.leg], node);
        const window = open.get(node)!;
        if (window.phase !== 'green' || window.axis !== axis) invalidPassages++;
        passages.push({vehicleId: car.id, node, time: now, stream, axis});
      }
      for (const id of previous) if (!active.has(id)) totals[streamOf.get(id)!].completed++;
      moving = nextMoving;
      previous = active;
      outletQueuePeak = Math.max(outletQueuePeak, outletQueue);
      if (outletBlocked) blockedOutletSeconds += multiSettings.step;
      for (const pending of sim.pending) waits.set(pending.id, sim.time - pending.at);
    },
  });
  const end = multiSettings.demandSeconds + multiSettings.drainSeconds;
  for (const window of open.values()) window.end = end;
  for (const [id, wait] of waits) totals[streamOf.get(id)!].wait += wait;
  return {
    scenario, seed, policy, completed: run.completed, unfinished: run.unfinished, generated: run.generated,
    mainCompleted: totals.main.completed, sideCompleted: totals.side.completed,
    mainStops: totals.main.stops, sideStops: totals.side.stops,
    mainWait: totals.main.wait, sideWait: totals.side.wait, totalWait: run.totalWait,
    outletQueuePeak, blockedOutletSeconds: roundTime(blockedOutletSeconds), downstreamGreenAt,
    maxOffsetDrift: policy === 'capacity' ? null : Math.max(0, ...windows.map(window => window.offsetDrift ?? 0)),
    clearanceViolations: clearanceViolations + run.clearanceErrors, invalidPassages,
    conservationErrors: run.conservationErrors, gapViolationFrames: run.gapViolationFrames, conflictFrames: run.conflictFrames,
    clearedAt: run.clearedAt, demands, windows, passages,
  };
}

export function runCorridorResearch(seeds: readonly number[] = multiSettings.seeds) {
  return {schema: 'cityverse-corridor-v1', settings: corridorSettings, seeds,
    rows: corridorScenarios.flatMap(scenario => seeds.flatMap(seed =>
      corridorPolicies.map(policy => runCorridorCase(scenario, seed, policy))))};
}
