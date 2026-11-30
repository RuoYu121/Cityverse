import {auditJunctionState} from './junctionCalibration';
import {multiDemand, multiSettings} from './multiJunctionResearch';
import {entryProgress, laneAxis, NETWORK_VERSION, nodes, road, stopProgress} from './network';
import {movement, Simulation, type Demand} from './simulation';
import {sharedDemand, sumoPaths, sumoSettings} from './sumoExperiment';
import {IDM} from './following';

type PlannedDeparture = Demand & {path: number[]};
type Run = {seed: number; demands: PlannedDeparture[]};
type CaseId = 'straight' | 'turns' | 'outlet' | 'spillback';

const settings = {
  networkVersion: NETWORK_VERSION,
  demandSeconds: multiSettings.demandSeconds,
  endSeconds: multiSettings.demandSeconds + multiSettings.drainSeconds,
  step: multiSettings.step,
  queueSpeed: 1,
  roadSpeed: sumoSettings.roadSpeed,
  crossingSpeed: sumoSettings.crossingSpeed,
  laneWidth: 3.6,
  phases: {green: sumoSettings.green, yellow: sumoSettings.yellow, allRed: sumoSettings.allRed},
  idm: IDM,
};

function departures(id: CaseId, seed: number): PlannedDeparture[] {
  if (id === 'straight') {
    return sharedDemand(seed).map(demand => ({
      ...demand, path: [...sumoPaths.find(path => path[0] === demand.start)!],
    }));
  }
  return multiDemand(id, seed).map(demand => demand.end === 13
    ? {...demand, end: 14, path: [...demand.path, 14]}
    : demand);
}

function buildCase(id: CaseId) {
  const runs: Run[] = multiSettings.seeds.map(seed => ({seed, demands: departures(id, seed)}));
  const paths = runs.flatMap(run => run.demands.map(demand => demand.path));
  const nodeIds = [...new Set(paths.flat())].sort((a, b) => a - b);
  const cyclicNodes = new Set<number>(id === 'straight' ? [12] : multiSettings.core);
  const terminalEdges = new Set(paths.map(path => `${path.at(-2)}-${path.at(-1)}`));
  const incomingEdges = new Map<string, ReturnType<typeof road>>();
  const connections = new Map<string, {node: number; from: string; to: string; axis: 0|1; turn: ReturnType<typeof movement>}>();
  for (const path of paths) {
    for (let leg = 0; leg < path.length - 1; leg++) {
      const from = road(path[leg], path[leg + 1]);
      incomingEdges.set(from.key, from);
      if (leg + 2 === path.length) continue;
      const to = road(path[leg + 1], path[leg + 2]);
      const axis = laneAxis(from.from, from.to);
      connections.set(`${from.key}/${to.key}`, {
        node: from.to, from: from.key, to: to.key, axis,
        turn: movement({path, leg, id: 0, p: 0, speed: 0, wait: 0, born: 0, entryWait: 0}),
      });
    }
  }
  const edges = [...incomingEdges.values()].map(edge => {
    const entry = entryProgress(edge.from, edge.to) * edge.length;
    const stop = stopProgress(edge.from, edge.to) * edge.length;
    return {id: edge.key, from: edge.from, to: edge.to, entry, stop, length: edge.length,
      sumoLength: (terminalEdges.has(edge.key) ? edge.length : stop) - entry};
  });
  const signals = nodeIds.flatMap(node => {
    if (cyclicNodes.has(node)) return [{node, cyclic: true, initialAxis: (node % 2) as 0|1}];
    const axes = new Set(edges.filter(edge => edge.to === node && terminalEdges.has(edge.id))
      .map(edge => laneAxis(edge.from, edge.to)));
    for (const connection of connections.values()) if (connection.node === node) axes.add(connection.axis);
    if (axes.size > 1) throw new Error(`Non-cyclic junction ${node} has multiple arrival axes`);
    return [...axes].map(initialAxis => ({node, cyclic: false, initialAxis}));
  });
  return {
    id, runs, edges, nodes: nodeIds.map(id => nodes[id]), signals,
    connections: [...connections.values()],
    hold: id === 'spillback' ? {node: 13, edge: '12-13', start: 30, end: 150} : null,
  };
}

export function sumoRoadmapFixture() {
  return {schema: 'sumo-roadmap-v1', settings, cases: (['straight', 'turns', 'outlet', 'spillback'] as const).map(buildCase)};
}

type Case = ReturnType<typeof buildCase>;
type CityFrame = {
  tick: number;
  vehicles: {id: number; edge: string|null; crossingNode: number|null; speed: number; position: number|null}[];
  arrived: number[];
  signals: {node: number; axis: number; phase: 'green'|'yellow'|'all-red'}[];
  conflictPairs: number;
  belowMinimumGap: boolean;
};

export function runRoadmapCity(config: typeof settings, experiment: Case, run: Run, sample: (frame: CityFrame) => void) {
  const sim = new Simulation('normal', 'fixed', run.seed, 'distance');
  sim.nextSpawn = Infinity;
  sim.incidentOverride = false;
  sim.followingModel = 'idm-plus';
  const edges = new Map(experiment.edges.map(edge => [edge.id, edge]));
  for (const signal of experiment.signals) {
    const actual = sim.signals[signal.node];
    actual.axis = signal.initialAxis;
    if (!signal.cyclic) actual.elapsed = -1e9;
  }

  let departure = 0;
  let previousIds: number[] = [];
  const numberOfTicks = Math.round(config.endSeconds / config.step);
  const hold = experiment.hold;
  for (let tick = 1; tick <= numberOfTicks; tick++) {
    const before = (tick - 1) * config.step;
    while (departure < run.demands.length && run.demands[departure].at <= before + 1e-8) {
      const {id, at, start, end, path} = run.demands[departure++];
      sim.demands.push({id, at, start, end});
      sim.pending.push({id, at, start, end, path: [...path]});
    }
    if (hold) sim.signals[hold.node].axis = before >= hold.start && before < hold.end ? 1 : 0;
    const completedBefore = sim.completed;
    sim.step(config.step);
    const vehicles = sim.cars.map(car => {
      if (car.crossing) return {id: car.id, edge: null, crossingNode: car.crossing.node, speed: car.speed, position: null};
      const edge = edges.get(sim.key(car))!;
      return {id: car.id, edge: edge.id, crossingNode: null, speed: car.speed, position: car.p * edge.length - edge.entry};
    });
    const ids = new Set(vehicles.map(vehicle => vehicle.id));
    const arrived = previousIds.filter(id => !ids.has(id));
    if (arrived.length !== sim.completed - completedBefore || departure !== sim.completed + sim.cars.length + sim.pending.length) {
      throw new Error(`Demand conservation mismatch at tick ${tick}`);
    }
    previousIds = [...ids];
    const audit = auditJunctionState(sim);
    const signals: CityFrame['signals'] = experiment.signals.map(({node}) => {
      const s = sim.signals[node];
      return {node, axis: s.axis, phase: s.yellow ? 'yellow' : s.clearance ? 'all-red' : 'green'};
    });
    sample({tick, vehicles, arrived, signals, conflictPairs: audit.conflicts,
      belowMinimumGap: audit.minGap !== null && audit.minGap < config.idm.length + config.idm.minGap - 1e-5});
  }
  return {scenario: experiment.id, seed: run.seed, model: sim.followingModel,
    generated: sim.demands.length, completed: sim.completed, active: sim.cars.length, pending: sim.pending.length};
}
