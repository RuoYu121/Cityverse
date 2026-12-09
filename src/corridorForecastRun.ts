import { forecastFeatures, forecastHistory, measureQueue, predictCorridor,
  type CorridorForecastModel, type ForecastObservation } from './corridorForecast';
import { generateDemandSchedule, type DemandSchedule } from './demandSchedule';
import { auditJunctionState } from './junctionCalibration';
import { laneAxis, laneGeometry, organicNetworkSnapshot, road, withOrganicNetwork } from './network';
import { createCorridorNetwork, CORRIDOR_NETWORK_VERSION } from './networkImport';
import { sampleReplayFrame, type ReplayFrame } from './pairedSceneReplay';
import { createReplay } from './scenarioConfig';

export type ForecastCase = { seed: number; interval: number; holdStart: number; holdSeconds: number };
const network = createCorridorNetwork();
const roads = new Map(network.edges.map(edge => [edge.id, edge.speed]));
const observed = [11, 12, 13];
const outlet = '13-14';
const orgNode13 = organicNetworkSnapshot.nodes[13];
const orgNode14 = organicNetworkSnapshot.nodes[14];
const outletAxis: 0 | 1 = Math.abs(orgNode14.x - orgNode13.x) >= Math.abs(orgNode14.z - orgNode13.z) ? 0 : 1;
const outletLength = organicNetworkSnapshot.edgeMap.get(outlet)!.length;
const { entry, stop } = organicNetworkSnapshot.laneGeometry.get(outlet)!;
export const forecastLaneMeters = (stop - entry) * outletLength;
export const forecastRunSpec = { step: .1, duration: 240, demandSeconds: 100,
  triggerCooldownSeconds: 28, targetRoad: outlet, networkVersion: CORRIDOR_NETWORK_VERSION };

const mainPaths = [[10,11,12,13,14], [6,11,12,13,14], [7,12,13,14], [8,13,14], [14,13,12,11,10]];
const sidePaths = [[16,11,6], [6,11,16], [7,12,17], [17,12,7], [8,13,18], [18,13,8]];
const sideApproaches = new Set(sidePaths.map(path => `${path[0]}-${path[1]}`));
const upstreamApproaches = new Set(['12-13', '8-13', '18-13']);

export function forecastDemand({ seed, interval }: ForecastCase) {
  const choices = (paths: number[][]) => paths.map(path => ({ path, start: path[0], end: path.at(-1)!, weight: 1 }));
  return generateDemandSchedule([
    { start: 0, interval, count: Math.ceil(forecastRunSpec.demandSeconds / interval), choices: choices(mainPaths) },
    { start: 2, interval: 4.5, count: 22, choices: choices(sidePaths) },
  ], seed);
}

export function runForecastCase(config: ForecastCase, demand: DemandSchedule, model?: CorridorForecastModel,
    captureFrames = false) {
  return withOrganicNetwork(() => {
    const sim = createReplay({ scenario: 'normal', followingModel: 'idm-plus', incidentOverride: false,
      demandSchedule: demand }, config.seed, 'fixed', 'pure-distance');
    sim.configurePilotRoads(roads);
    const { duration, step, triggerCooldownSeconds } = forecastRunSpec;
    const meter = model?.meter;
    const [meterAt, meterTo] = meter ? meter.outgoing.split('-').map(Number) : [];
    const holdEnd = config.holdStart + config.holdSeconds;
    const sink = sim.signals[14];
    sink.axis = outletAxis;
    sink.elapsed = -1e9;
    const observations: ForecastObservation[] = [];
    const frames: ReplayFrame[] = [];
    const warnings: number[] = [];
    const triggers: number[] = [];
    const meteredVehicles = new Set<number>();
    const safety = { gap: 0, conflict: 0, demand: 0, clearance: 0, signalAdmission: 0 };
    let outletArrivals = 0, upstreamArrivals = 0, sideWaitTicks = 0;
    let previousPhase = '', outletPhaseSeconds = 0;
    let meterUntil = 0;
    let requestUntil = 0;

    sim.observeAdmission = attempt => {
      if (attempt.reason !== null) return;
      if (attempt.phase !== 'green') safety.signalAdmission++;
      if (attempt.outgoing === outlet) outletArrivals++;
      if (attempt.outgoing && upstreamApproaches.has(attempt.outgoing)) upstreamArrivals++;
    };

    const ticksPerSecond = Math.round(1 / step);
    for (let tick = 0; tick <= duration * ticksPerSecond; tick++) {
      const time = tick / ticksPerSecond;
      const holding = config.holdSeconds > 0 && time >= config.holdStart && time < holdEnd;
      if (config.holdSeconds > 0 && (time === config.holdStart || time === holdEnd)) sink.elapsed = 30;
      if (!sink.yellow && !sink.clearance && sink.axis === (holding ? 1 - outletAxis : outletAxis) &&
          !(config.holdSeconds > 0 && (time === config.holdStart || time === holdEnd))) sink.elapsed = -1e9;

      if (tick % ticksPerSecond === 0) {
        const onOutlet = sim.cars.filter(car => !car.crossing && sim.key(car) === outlet);
        const queue = measureQueue(onOutlet.map(car => ({ distance: (stop - car.p) * outletLength, speed: car.speed })), forecastLaneMeters);
        const upstream = sim.signals[13];
        const phase = `${sink.axis}/${sink.yellow > 0 ? 'yellow' : sink.clearance > 0 ? 'all-red' : 'green'}`;
        outletPhaseSeconds = phase === previousPhase ? outletPhaseSeconds + 1 : 0;
        previousPhase = phase;
        observations.push({ time, ...queue, arrivals: outletArrivals, outletVehicles: sim.occupancy()[outlet] ?? 0,
          outletGreen: sink.axis === outletAxis && !sink.yellow && !sink.clearance,
          outletPhaseSeconds: Math.min(30, outletPhaseSeconds),
          upstreamGreen: upstream.axis === laneAxis(12, 13) && !upstream.yellow && !upstream.clearance,
          upstreamQueue: sim.cars.filter(car => !car.crossing && car.speed < 1 && upstreamApproaches.has(sim.key(car))).length,
          upstreamArrivals });
        outletArrivals = 0;
        upstreamArrivals = 0;
        if (captureFrames) frames.push(sampleReplayFrame(sim, time, observed, holding ? outlet : undefined));
        if (model && !queue.spillback && time >= forecastHistory - 1 && time + model.horizon <= duration &&
            time - (warnings.at(-1) ?? -Infinity) >= triggerCooldownSeconds &&
            time - (triggers.at(-1) ?? -Infinity) >= triggerCooldownSeconds &&
            predictCorridor(model, forecastFeatures(observations, time), forecastLaneMeters).alert) {
          requestUntil = time + model.horizon;
          warnings.push(time);
        }
      }
      if (time === duration) break;

      // Use only the next observable release opportunity. IDM can brake before a car requests a crossing.
      if (meter && (time < requestUntil || time < meterUntil)) {
        for (const car of sim.cars) {
          if (car.crossing || car.path[car.leg + 1] !== meterAt || car.path[car.leg + 2] !== meterTo) continue;
          const distance = (laneGeometry(sim.key(car)).stop - car.p) * road(car.path[car.leg], meterAt).length;
          if (distance > 8) continue;
          const reason = sim.admissionReason(car);
          if (time < requestUntil && reason === null) {
            meterUntil = time + meter.holdSeconds;
            sim.holdResearchEntry(meter.outgoing, meterUntil);
            triggers.push(time);
            requestUntil = 0;
            meteredVehicles.add(car.id);
          } else if (reason === 'metered') meteredVehicles.add(car.id);
        }
      }
      const occupiedAxes = sim.cars.flatMap(car => car.crossing ? [{ node: car.crossing.node, axis: sim.signals[car.crossing.node].axis }] : []);
      sim.step(step);
      const { minGap, conflicts } = auditJunctionState(sim);
      if (minGap !== null && minGap < 5 - 1e-5) safety.gap++;
      if (conflicts) safety.conflict++;
      if (occupiedAxes.some(({ node, axis }) => sim.signals[node].axis !== axis)) safety.clearance++;
      const metrics = sim.metrics();
      if (metrics.generated !== metrics.completed + metrics.count + metrics.pending) safety.demand++;
      sideWaitTicks += sim.cars.filter(car => !car.crossing && car.speed < 1 && sideApproaches.has(sim.key(car))).length;
    }

    const { completed, unfinished, generated } = sim.metrics();
    if (generated !== demand.departures.length) safety.demand++;
    return { observations, frames, warnings, triggers, safety, metrics: { completed, unfinished, generated,
      spillbackSeconds: observations.slice(0, -1).filter(row => row.spillback).length,
      sideWaitSeconds: sideWaitTicks / ticksPerSecond, meteredVehicles: meteredVehicles.size } };
  });
}

export function runForecastPair(config: ForecastCase, model: CorridorForecastModel, captureFrames = false) {
  const demand = forecastDemand(config);
  return { config, demand, network, reference: runForecastCase(config, demand, undefined, captureFrames),
    intervention: runForecastCase(config, demand, model, captureFrames) };
}
