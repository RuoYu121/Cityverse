import {IDM, type FollowingModel} from './following';
import {auditJunctionState, type GapPair} from './junctionCalibration';
import {multiDemand, multiScenarios, multiSettings, runMultiCase} from './multiJunctionResearch';
import {entryProgress, laneAxis, NETWORK_VERSION, road, stopProgress} from './network';
import {carPose, Simulation, type Car, type FollowingResearchSettings} from './simulation';

const step = .1;
const fixtureSeconds = 40;
const crossingSpeed = 4;
const minimumGap = IDM.length + IDM.minGap;
const networkIntervals = [1.5, .75] as const;
const networkScenarios = ['turns', 'spillback'] as const;
type Candidate = {id: string; model: FollowingModel; tuning?: FollowingResearchSettings; occupancy?: 'combined'};
type Kind = 'free'|'red-stop'|'queue'|'blocked-exit';
type Route = readonly [number, number, number];
type Fixture = {id: string; roadClass: 'ordinary'|'short'; kind: Kind; route: Route; releaseAt: number|null};

const fixtureRoads = [{roadClass: 'ordinary', route: [11, 12, 13]}, {roadClass: 'short', route: [8, 13, 18]}] as const;
const fixtureKinds: {kind: Kind; releaseAt: number|null}[] = [
  {kind: 'free', releaseAt: null}, {kind: 'red-stop', releaseAt: 8},
  {kind: 'queue', releaseAt: 5}, {kind: 'blocked-exit', releaseAt: 8},
];
export const followingFixtures: Fixture[] = fixtureRoads.flatMap(road => fixtureKinds.map(fixture => ({
  id: `${road.roadClass}-${fixture.kind}`, ...road, ...fixture,
})));

const reference = {id: 'reference', model: 'idm-plus'} satisfies Candidate;
export const legacyApproachGuard = {id: 'baseline-approach-guard-v1', model: 'baseline',
  tuning: {approachCrossingGap: true}} satisfies Candidate;
export const followingCandidates: Candidate[] = [
  {id: 'baseline', model: 'baseline'},
  {id: 'plain-idm', model: 'idm'},
  reference,
  {id: 'headway-low', model: 'idm-plus', tuning: {headway: .8}},
  {id: 'headway-high', model: 'idm-plus', tuning: {headway: 1.6}},
  {id: 'brake-low', model: 'idm-plus', tuning: {comfortableBrake: 1.5}},
  {id: 'brake-high', model: 'idm-plus', tuning: {comfortableBrake: 3}},
  {id: 'crossing-low', model: 'idm-plus', tuning: {crossingSpeed: 3}},
  {id: 'crossing-high', model: 'idm-plus', tuning: {crossingSpeed: 5}},
  {id: 'combined-occupancy', model: 'idm-plus', occupancy: 'combined'},
];

function precision(value: number){return Number(value.toFixed(8));}

// The speed-difference metric includes speed clamps and transition effects.
function brakeObservation(){
  let previous = new Map<number, number>();
  let hardBrakeSamples = 0, peakDeceleration = 0;
  return {
    sample(cars: Car[]){
      const current = new Map<number, number>();
      const deceleration = new Map<number, number>();
      for(const car of cars){
        current.set(car.id, car.speed);
        const speed = previous.get(car.id);
        if(speed === undefined)continue;
        const change = (speed - car.speed) / step;
        deceleration.set(car.id, precision(change));
        peakDeceleration = Math.max(peakDeceleration, change);
        if(change >= IDM.emergencyBrake - 1e-5)hardBrakeSamples++;
      }
      previous = current;
      return deceleration;
    },
    results(){return {hardBrakeSamples, peakDeceleration: precision(peakDeceleration)};},
  };
}

function fixtureState(fixture: Fixture){
  const [from, junction, to] = fixture.route;
  const approach = road(from, junction);
  const usable = (stopProgress(from, junction) - entryProgress(from, junction)) * approach.length;
  const cars: Car[] = [];
  function place(path: number[], p: number, speed: number){
    cars.push({id: cars.length, path, leg: 0, p, speed, wait: 0, born: 0, entryWait: 0});
  }
  const approachCars = fixture.kind === 'queue' ? 3 : 1;
  for(let i = 0; i < approachCars; i++){
    const offset = fixture.kind === 'free' ? usable : fixture.kind === 'queue' ? 5.1 * i : Math.min(usable * .8, 18);
    place([...fixture.route], stopProgress(from, junction) - offset / approach.length,
      fixture.kind === 'red-stop' || fixture.kind === 'blocked-exit' ? 6 : 0);
  }
  if(fixture.kind === 'blocked-exit'){
    const outlet = road(junction, to);
    const length = (stopProgress(junction, to) - entryProgress(junction, to)) * outlet.length;
    for(let i = 0; i <= Math.floor(length / minimumGap); i++){
      place([junction, to], stopProgress(junction, to) - i * minimumGap / outlet.length, 0);
    }
  }
  return {cars, approachCars, usable, approach};
}

type TracePoint = {
  time: number; vehicle: number; edge: string; crossingNode: number|null;
  speed: number; position: number; stopOffset: number|null; deceleration: number|null;
};

type GapTracePoint = {
  time: number; vehicle: number; edge: string; leg: number; crossingNode: number|null;
  reservedExit: string|null; x: number; z: number; speed: number;
};

export function runFollowingFixture(fixture: Fixture, candidate: Candidate, {captureGapEvidence = false} = {}){
  const [from, junction, to] = fixture.route;
  const {cars, approachCars, usable, approach} = fixtureState(fixture);
  const sim = new Simulation('normal', 'fixed', 7, 'distance');
  sim.nextSpawn = Infinity;
  sim.incidentOverride = false;
  sim.followingModel = candidate.model;
  sim.followingResearch = candidate.tuning;
  sim.junctionFollowing = candidate.occupancy === 'combined';
  sim.exitReservation = candidate.occupancy === 'combined' ? 'shared' : 'exclusive';
  sim.cars = cars;
  sim.demands = cars.map(car => ({id: car.id, start: car.path[0], end: car.path.at(-1)!, at: car.born}));
  const initialCars = cars.map(car => ({id: car.id, path: [...car.path], position: car.p, speed: car.speed}));
  const approachAxis = laneAxis(from, junction), outletAxis = laneAxis(junction, to);
  const monitor = brakeObservation();
  const trace: TracePoint[] = [];
  const gapTrace: GapTracePoint[] = [];
  const completedAt = new Map<number, number>();
  let priorVehicles = new Set<number>();
  let firstGap: (GapPair & {time: number})|null = null;
  function capturePositions(time: number) {
    const activeVehicles = new Set<number>();
    for (const car of sim.cars) {
      activeVehicles.add(car.id);
      const {x,z} = carPose(car);
      gapTrace.push({time, vehicle:car.id, edge:sim.key(car), leg:car.leg, crossingNode:car.crossing?.node ?? null,
        reservedExit:car.crossing?.outKey ?? null, x, z, speed:car.speed});
    }
    for (const id of priorVehicles) if (!activeVehicles.has(id)) completedAt.set(id, time);
    priorVehicles = activeVehicles;
  }
  const admissions = new Map<number, number>();
  let peakApproachSpeed = 0, peakCrossingSpeed = 0, gapViolationFrames = 0, conflictFrames = 0;
  let blockedFrames = 0, conservationErrors = 0, prematureAdmissions = 0;
  let stopOffsetAtRelease: number|null = null, speedAtRelease: number|null = null;
  let firstMovementAt: number|null = null, minGap: number|null = null;
  monitor.sample(sim.cars);
  if (captureGapEvidence) capturePositions(0);
  for(let tick = 1; tick <= fixtureSeconds / step; tick++){
    const before = (tick - 1) * step;
    const holding = fixture.releaseAt !== null && before < fixture.releaseAt;
    const closeApproach = holding && (fixture.kind === 'queue' || fixture.kind === 'red-stop');
    sim.signals[junction].axis = closeApproach ? (1 - approachAxis) as 0|1 : approachAxis;
    sim.signals[to].axis = holding && fixture.kind === 'blocked-exit' ? (1 - outletAxis) as 0|1 : outletAxis;
    sim.signals[junction].elapsed = -1e9;
    sim.signals[to].elapsed = -1e9;
    sim.step(step);
    const time = precision(tick * step);
    const deceleration = monitor.sample(sim.cars);
    const closest: {pair?: GapPair} = {};
    const audit = auditJunctionState(sim, captureGapEvidence && firstGap === null ? pair => {closest.pair = pair;} : undefined);
    if (closest.pair && closest.pair.distance < minimumGap - 1e-5) firstGap = {...closest.pair,time};
    if (captureGapEvidence) capturePositions(time);
    if(audit.minGap !== null)minGap = minGap === null ? audit.minGap : Math.min(minGap, audit.minGap);
    if(audit.minGap !== null && audit.minGap < minimumGap - 1e-5)gapViolationFrames++;
    if(audit.conflicts)conflictFrames++;
    const metrics = sim.metrics();
    if(metrics.generated !== metrics.completed + metrics.count + metrics.pending)conservationErrors++;
    for(const car of sim.cars){
      const entering = car.crossing?.node === junction;
      const approached = car.id < approachCars && car.leg === 0 && !car.crossing;
      const stopOffset = approached ? (stopProgress(from, junction) - car.p) * approach.length : null;
      trace.push({time, vehicle: car.id, edge: sim.key(car), crossingNode: car.crossing?.node ?? null,
        speed: car.speed, position: car.crossing?.distance ?? car.p * road(car.path[car.leg], car.path[car.leg + 1]).length,
        stopOffset, deceleration: deceleration.get(car.id) ?? null});
      if(entering && !admissions.has(car.id)){
        admissions.set(car.id, time);
        if(holding)prematureAdmissions++;
      }
      if(entering)peakCrossingSpeed = Math.max(peakCrossingSpeed, car.speed);
      if(approached)peakApproachSpeed = Math.max(peakApproachSpeed, car.speed);
      if(car.id === 0){
        if(time === fixture.releaseAt){stopOffsetAtRelease = stopOffset; speedAtRelease = car.speed;}
        if(fixture.releaseAt !== null && !holding && firstMovementAt === null && car.speed >= 1)firstMovementAt = time;
        if(fixture.kind === 'blocked-exit' && approached && !sim.exitAvailable(car))blockedFrames++;
      }
    }
  }
  const admissionTimes = [...admissions.values()];
  const releaseHeadways = admissionTimes.slice(1).map((time, i) => precision(time - admissionTimes[i]));
  const m = sim.metrics();
  const row = {fixture: fixture.id, kind: fixture.kind, roadClass: fixture.roadClass, candidate: candidate.id,
    model: candidate.model, occupancy: candidate.occupancy ?? 'original', usableApproachMetres: precision(usable),
    releaseAt: fixture.releaseAt, stopOffsetAtRelease: stopOffsetAtRelease === null ? null : precision(stopOffsetAtRelease),
    speedAtRelease, firstMovementAt, startupLoss: fixture.releaseAt === null || firstMovementAt === null
      ? null : precision(firstMovementAt - fixture.releaseAt),
    firstAdmissionAt: admissionTimes[0] ?? null, admissionTimes, releaseHeadways,
    peakApproachSpeed, peakCrossingSpeed, exitBlockedVehicleSeconds: precision(blockedFrames * step), ...monitor.results(),
    generated: m.generated, completed: m.completed, active: m.count, pending: m.pending, unfinished: m.unfinished,
    totalWait: m.totalWait, minGap, gapViolationFrames, conflictFrames, conservationErrors, prematureAdmissions};
  const witness = firstGap;
  const firstGapEvidence = witness === null ? null : {first:witness,
    window:{start:Math.max(0,precision(witness.time-5)),end:Math.min(fixtureSeconds,precision(witness.time+5))},
    completedAt:witness.vehicleIds.map(vehicle => ({vehicle,time:completedAt.get(vehicle)??null})),
    trace:gapTrace.filter(point => witness.vehicleIds.includes(point.vehicle) && Math.abs(point.time - witness.time) <= 5 + 1e-8)};
  return {row, trace, initialCars, firstGapEvidence};
}

type NetworkInput = {scenario: typeof networkScenarios[number]; seed: number; interval: number;
  demands: ReturnType<typeof multiDemand>};

function verifyCandidates(inputs: NetworkInput[]){
  const candidates = followingCandidates.filter(candidate => candidate === reference || candidate.tuning !== undefined);
  return inputs.flatMap(({scenario, seed, interval, demands}) => {
    const paired = candidates.map(candidate => {
      const monitor = brakeObservation();
      let signalAdmissionErrors = 0;
      const row = runMultiCase(scenario, seed, 'original', 'fixed', {
        interval, demands, followingResearch: candidate.tuning,
        onSetup(sim){sim.observeAdmission = attempt => {
          if(attempt.reason === null && attempt.phase !== 'green')signalAdmissionErrors++;
        };},
        onStep(sim){monitor.sample(sim.cars);},
      });
      return {...row, candidate: candidate.id, signalAdmissionErrors, ...monitor.results()};
    });
    const base = paired[0];
    return paired.map(row => ({...row, completedDelta: row.completed - base.completed,
      unfinishedDelta: row.unfinished - base.unfinished, waitDelta: precision(row.totalWait - base.totalWait),
      blockedWaitDelta: precision(row.blockedQueueVehicleSeconds - base.blockedQueueVehicleSeconds),
      spillbackDelta: precision(row.spillbackToCoreSeconds - base.spillbackToCoreSeconds),
      hardBrakeDelta: row.hardBrakeSamples - base.hardBrakeSamples}));
  });
}

export function runFollowingCalibration(){
  const fixtureRuns = followingFixtures.flatMap(fixture => followingCandidates.map(candidate => runFollowingFixture(fixture, candidate)));
  const settings = {networkVersion: NETWORK_VERSION, step, fixtureSeconds, fixtureSeed: 7, crossingSpeed,
    hardBrakeThreshold: IDM.emergencyBrake, idm: IDM, network: multiSettings, networkIntervals};
  const networkInputs = networkScenarios.flatMap(scenario => networkIntervals.flatMap(interval => multiSettings.seeds.map(seed => ({
    scenario, seed, interval, event: multiScenarios.find(item => item.id === scenario)!.hold,
    demands: multiDemand(scenario, seed, interval),
  }))));
  return {schema: 'following-calibration-v1', settings, fixtures: followingFixtures, candidates: followingCandidates,
    networkInputs, fixtureRuns, validationRows: verifyCandidates(networkInputs)};
}

export function runLegacyApproachGuardReview(){
  return {
    fixtures: followingFixtures.flatMap(fixture => [followingCandidates[0], legacyApproachGuard]
      .map(candidate => runFollowingFixture(fixture, candidate).row)),
    network: networkScenarios.flatMap(scenario => networkIntervals.flatMap(interval => multiSettings.seeds.flatMap(seed =>
      [followingCandidates[0], legacyApproachGuard].map(candidate => {
        const monitor = brakeObservation();
        let signalAdmissionErrors = 0;
        const row = runMultiCase(scenario, seed, 'original', 'fixed', {
          interval, followingModel: candidate.model, followingResearch: candidate.tuning,
          onSetup(sim){sim.observeAdmission = attempt => {
            if(attempt.reason === null && attempt.phase !== 'green')signalAdmissionErrors++;
          };},
          onStep(sim){monitor.sample(sim.cars);},
        });
        return {...row, ...monitor.results(), candidate: candidate.id, signalAdmissionErrors};
      })))),
  };
}
