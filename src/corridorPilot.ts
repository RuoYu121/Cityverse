import { generateDemandSchedule, validateDemandSchedule, type DemandSchedule } from './demandSchedule';
import { countUnservedNearLineTurns, percentile95 } from './experiments';
import { auditJunctionState } from './junctionCalibration';
import { laneAxis, withOrganicNetwork } from './network';
import { createCorridorNetwork, loadCorridorNetwork, type CorridorNetworkData } from './networkImport';
import { sampleReplayFrame, type ReplayFrame } from './pairedSceneReplay';
import { createReplay } from './scenarioConfig';
import type { PressureDecision } from './pressurePolicy';
import type { AdmissionAttempt, Signal } from './simulation';

const step = 0.1;
const duration = 270;
const observed = [11, 12, 13];
const outlet = { incoming: '13-14', from: 13, node: 14, start: 30, end: 150 } as const;
const auditedSignals = [...observed, outlet.node];
const phaseOf = (signal: Signal) => signal.yellow > 0 ? 'yellow' as const : signal.clearance > 0 ? 'all-red' as const : 'green' as const;
const pilotSchema = 'cityverse-corridor-case-v1' as const;
const paths = [[10,11,12,13,14], [6,11,12,13,14], [7,12,13,14], [8,13,14], [16,11,10], [14,13,12,11,10], [6,11,16]];

export type CorridorPilotInput = { schema: typeof pilotSchema; seed: number; network: CorridorNetworkData;
  demand: DemandSchedule; comparison?: 'fixed' | 'pressure-v1' };
export type CorridorPilotResult = ReturnType<typeof runCorridorPilot>;

export function createCorridorPilot(seed: number): CorridorPilotInput {
  const choices = paths.map(path => ({ start: path[0], end: path.at(-1)!, path, weight: 1 }));
  return { schema: pilotSchema, seed, network: createCorridorNetwork(),
    demand: generateDemandSchedule([{ start: 0, interval: 1.5, count: 60, choices }], seed) };
}

export function validateCorridorPilot(input: unknown): CorridorPilotInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('案例须为 JSON 对象');
  const raw = input as Partial<CorridorPilotInput>;
  if (raw.schema !== pilotSchema) throw Error('案例.schema：不支持的格式');
  if (typeof raw.seed !== 'number' || !Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > 0xffffffff) throw Error('案例.seed：应为 32 位非负整数');
  const network = loadCorridorNetwork(raw.network);
  if (!network.data.edges.some(edge => edge.id === outlet.incoming)) throw Error('network.json.edges：案例需要出口 13-14');
  if (raw.demand?.version !== 1 || !Array.isArray(raw.demand.departures) || raw.demand.departures.length !== 60) {
    throw Error('demand.json.departures：试点需要 60 条出发记录');
  }
  for (const [index, departure] of raw.demand.departures.entries()) {
    const field = `demand.json.departures[${index}]`;
    if (!departure || !Array.isArray(departure.path)) throw Error(`${field}.path：试点需要显式路线`);
    if (departure.at >= 90) throw Error(`${field}.at：须在发车窗内`);
    network.checkPath(departure.path, `${field}.path`);
  }
  if (raw.comparison !== undefined && raw.comparison !== 'fixed' && raw.comparison !== 'pressure-v1') throw Error('案例.comparison：未知的研究策略');
  return { schema: pilotSchema, seed: raw.seed, network: network.data, demand: validateDemandSchedule(raw.demand),
    ...(raw.comparison ? { comparison: raw.comparison } : {}) };
}

export function runCorridorPilot(input: unknown, onProgress?: (done: number, total: number) => void) {
  return withOrganicNetwork(() => {
    const config = validateCorridorPilot(input);
    const policies = { A: 'capacity', B: config.comparison ?? 'fixed' } as const;
    function run(side: keyof typeof policies) {
      const sim = createReplay({ scenario: 'normal', adaptiveRule: 'capacity', followingModel: 'idm-plus',
        incidentOverride: false, demandSchedule: config.demand }, config.seed, policies[side] === 'fixed' ? 'fixed' : 'adaptive', 'pure-distance');
      sim.configurePilotRoads(new Map(config.network.edges.map(edge => [edge.id, edge.speed])));
      const frames: ReplayFrame[] = [];
      const decisions: AdmissionAttempt[] = [];
      const phaseTransitions: { node: number; time: number; axis: 0 | 1; phase: ReturnType<typeof phaseOf>; reason: string }[] = [];
      const pressureDecisions: PressureDecision[] = [];
      if (policies.B === 'pressure-v1') sim.configurePressureReview(observed, side === 'A' ? 'shadow' : 'active',
        decision => pressureDecisions.push(decision));
      const safety = { gap: 0, conflict: 0, demand: 0, clearance: 0, signalAdmission: 0 };
      sim.observeAdmission = attempt => {
        if (attempt.reason === null && attempt.phase !== 'green') safety.signalAdmission++;
        if (auditedSignals.includes(attempt.node)) decisions.push(attempt);
      };
      const sink = sim.signals[outlet.node];
      const travelAxis = laneAxis(outlet.from, outlet.node);
      sink.axis = travelAxis;
      sink.elapsed = -1e9;
      let greenAt: number | null = null;
      let firstDeparture: number | null = null;

      for (let tick = 0; tick <= duration / step; tick++) {
        const time = tick / 10;
        if (time === outlet.start || time === outlet.end) sink.elapsed = 30;
        if (time >= outlet.start && time < outlet.end && sink.axis !== travelAxis && !sink.yellow && !sink.clearance) sink.elapsed = -1e9;
        if (time > outlet.end && greenAt === null && sink.axis === travelAxis && !sink.yellow && !sink.clearance) {
          sink.elapsed = -1e9;
          greenAt = time;
        }
        if (greenAt !== null && firstDeparture === null &&
            sim.cars.some(car => car.crossing?.node === outlet.node && sim.key(car) === outlet.incoming)) firstDeparture = time;
        if (tick % 10 === 0) frames.push(sampleReplayFrame(sim, time, observed, time >= outlet.start && time < outlet.end ? outlet.incoming : undefined));
        if (tick % 100 === 0) onProgress?.((side === 'A' ? 0 : duration) + time, 2 * duration);
        if (time === duration) break;

        const prior = auditedSignals.map(node => ({ node, axis: sim.signals[node].axis, phase: phaseOf(sim.signals[node]), occupied: sim.occupied(node) }));
        sim.step(step);
        const audit = auditJunctionState(sim);
        if (audit.minGap !== null && audit.minGap < 5 - 1e-5) safety.gap++;
        if (audit.conflicts !== 0) safety.conflict++;
        const metrics = sim.metrics();
        if (metrics.generated !== metrics.completed + metrics.count + metrics.pending) safety.demand++;
        for (const { node, axis, phase, occupied } of prior) {
          const signal = sim.signals[node];
          const nextPhase = phaseOf(signal);
          if (signal.axis !== axis || nextPhase !== phase) phaseTransitions.push({
            node, time: (tick + 1) / 10, axis: signal.axis, phase: nextPhase, reason: signal.reason,
          });
          if (occupied && signal.axis !== axis) safety.clearance++;
        }
      }
      if (sim.metrics().generated !== config.demand.departures.length) safety.demand++;
      return { frames, decisions, phaseTransitions, ...(policies.B === 'pressure-v1' ? { pressureDecisions } : {}), safety,
        release: { requestedAt: outlet.end, greenAt, firstDeparture },
        summary: { completedP95: percentile95(sim.completedTripTimes), unservedTurns: countUnservedNearLineTurns(sim) } };
    }
    return { schema: 'cityverse-corridor-result-v1' as const, config, policies,
      hold: outlet, step, duration, runs: { A: run('A'), B: run('B') } };
  });
}
