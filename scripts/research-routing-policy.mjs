import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
import {routingReview} from './routing-review.mjs';

const step = .1;
const horizon = 270;
const calibrationSeeds = [2026, 2027, 2028];
const validationSeeds = [2060, 2061, 2062, 2063, 2064, 2065];
const review = process.argv[2] === '--retrospective';
if (process.argv.length > 2 && (!review || process.argv.length > 3)) throw Error('Usage: node scripts/research-routing-policy.mjs [--retrospective]');
const seeds = review ? [...calibrationSeeds, ...validationSeeds] : calibrationSeeds;
const policies = [
  {id: 'dynamic', routing: 'dynamic'},
  {id: 'pure-distance', routing: 'pure-distance'},
  {id: 'travel-time', routing: 'travel-time'},
  {id: 'eta-smoothed', routing: 'travel-time', smoothSeconds: 3},
  {id: 'eta-cooldown', routing: 'travel-time', cooldownSeconds: 20},
];
const scenarios = [
  {id: 'tidal', events: ['12-13', '13-12'].map(key => ({key, type: 'closure', start: 30, duration: 45, speed: 12}))},
  {id: 'event', events: [
    ...['12-13', '13-12'].map(key => ({key, type: 'closure', start: 25, duration: 55, speed: 12})),
    {key: '7-8', type: 'speed', start: 30, duration: 55, speed: 18},
  ]},
];
const secondaryLinks = [[6,7], [7,8], [16,17], [17,18]].flatMap(([from, to]) => [`${from}-${to}`, `${to}-${from}`]);
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const round = value => Number(value.toFixed(8));
const server = await createServer({server: {middlewareMode: true, ws: false}, appType: 'custom'});

try {
  const {Simulation} = await server.ssrLoadModule('/src/simulation.ts');
  const {demandPreset} = await server.ssrLoadModule('/src/demandSchedule.ts');
  const {edges, routeCost, NETWORK_VERSION} = await server.ssrLoadModule('/src/network.ts');
  const {routeCostScale} = await server.ssrLoadModule('/src/routePolicy.ts');
  const etaScale = routeCostScale('travel-time');
  const settings = {networkVersion: NETWORK_VERSION, seeds, step, horizon, signal: 'adaptive', adaptiveRule: 'capacity',
    followingModel: 'idm', policies: policies.map(policy => ({...policy, ...routeCostScale(policy.routing)})),
    scenarios, secondaryLinks, etaVersion: etaScale.version};

  function run(scenario, seed, policy, departures) {
    const sim = new Simulation('normal', settings.signal, seed, policy.routing);
    sim.adaptiveRule = settings.adaptiveRule;
    sim.followingModel = settings.followingModel;
    sim.setDemandSchedule(departures);
    for (const event of scenario.events) sim.addEvent(event);

    const reroutes = [];
    const replan = sim.replanCar.bind(sim);
    const alpha = policy.smoothSeconds ? 1 - Math.exp(-step / policy.smoothSeconds) : 1;
    let lastWeightTime, smoothed;
    sim.replanCar = (car, weights, topology) => {
      const upcoming = car.path[car.leg + 2];
      const forced = upcoming !== undefined && sim.roadClosed(`${car.path[car.leg + 1]}-${upcoming}`);
      if (policy.smoothSeconds && lastWeightTime !== sim.time) {
        const previous = smoothed;
        smoothed = Object.fromEntries(Object.entries(weights).map(([key, cost]) => {
          const old = previous?.[key];
          return [key, Number.isFinite(old) && Number.isFinite(cost) ? old + alpha * (cost - old) : cost];
        }));
        lastWeightTime = sim.time;
      }
      if (policy.cooldownSeconds && !forced && sim.time - (car.lastReroute ?? -Infinity) < policy.cooldownSeconds) return false;
      const changed = replan(car, !forced && smoothed ? smoothed : weights, topology);
      if (changed) reroutes.push({...sim.rerouteLog[0]});
      return changed;
    };

    const trips = new Map();
    const secondaryUsers = new Set();
    const roads = Object.fromEntries(edges.map(({key}) => [key, {entries: 0, vehicleSeconds: 0, peak: 0}]));
    let previous = new Map();
    let secondaryPeak = 0;
    let conservationErrors = 0;
    let closedEntries = 0;
    for (let i = 0; i < horizon / step; i++) {
      // Entering a road after an already authorized reservation is allowed even if it closes later.
      const pendingReservations = new Map(sim.cars.filter(car => car.crossing?.outKey).map(car => [car.id, car.crossing.outKey]));
      sim.step(step);
      const time = round(sim.time);
      const active = new Map();
      const occupancy = new Map();
      let forecastWeights;
      for (const car of sim.cars) {
        const key = sim.key(car);
        active.set(car.id, key);
        occupancy.set(key, (occupancy.get(key) ?? 0) + 1);
        if (previous.get(car.id) !== key) {
          roads[key].entries++;
          if (secondaryLinks.includes(key)) secondaryUsers.add(car.id);
          if (sim.roadClosed(key) && pendingReservations.get(car.id) !== key) closedEntries++;
        }
        if (trips.has(car.id)) continue;
        // Apply the same unmodified estimator to the route actually used by each policy at entry.
        if (!forecastWeights) {
          sim.routing = 'travel-time';
          try { forecastWeights = sim.planningWeights(); }
          finally { sim.routing = policy.routing; }
        }
        const seconds = routeCost(car.path, forecastWeights) * etaScale.factor;
        trips.set(car.id, {id: car.id, enteredAt: time, entryPath: [...car.path], estimatedSeconds: Number.isFinite(seconds) ? round(seconds) : null,
          completedAt: null, actualSeconds: null, errorSeconds: null});
      }
      for (const id of previous.keys()) if (!active.has(id)) {
        const trip = trips.get(id);
        trip.completedAt = time;
        trip.actualSeconds = round(time - trip.enteredAt);
        trip.errorSeconds = trip.estimatedSeconds === null ? null : round(trip.estimatedSeconds - trip.actualSeconds);
      }
      for (const [key, count] of occupancy) {
        roads[key].vehicleSeconds += count * step;
        roads[key].peak = Math.max(roads[key].peak, count);
      }
      secondaryPeak = Math.max(secondaryPeak, secondaryLinks.reduce((sum, key) => sum + (occupancy.get(key) ?? 0), 0));
      previous = active;
      if (sim.demands.length !== sim.completed + sim.cars.length + sim.pending.length) conservationErrors++;
    }
    const result = sim.metrics();
    const reroutesByCar = new Map();
    for (const {carId} of reroutes) reroutesByCar.set(carId, (reroutesByCar.get(carId) ?? 0) + 1);
    const completedTrips = [...trips.values()].filter(trip => trip.completedAt !== null);
    const errors = completedTrips.filter(trip => trip.errorSeconds !== null);
    return {
      scenario: scenario.id, seed, policy: policy.id,
      generated: result.generated, completed: result.completed, unfinished: result.unfinished, pending: result.pending,
      meanTripWithEntryWait: result.completed ? result.trip : null, totalWait: result.totalWait,
      reroutes: result.reroutes, forcedReroutes: reroutes.filter(event => event.cause === 'closure').length,
      repeatedVehicles: [...reroutesByCar.values()].filter(count => count > 1).length,
      entries: trips.size, etaSamples: errors.length, etaBias: mean(errors.map(trip => trip.errorSeconds)),
      etaMae: mean(errors.map(trip => Math.abs(trip.errorSeconds))), etaUnavailable: completedTrips.length - errors.length,
      etaUnfinished: trips.size - completedTrips.length, secondaryVehicles: secondaryUsers.size, secondaryPeak,
      secondaryEntries: secondaryLinks.reduce((sum, key) => sum + roads[key].entries, 0),
      secondaryVehicleSeconds: secondaryLinks.reduce((sum, key) => sum + roads[key].vehicleSeconds, 0),
      conservationErrors, closedEntries, completeTrace: result.completed === completedTrips.length && result.reroutes === reroutes.length,
      roads, trips: [...trips.values()], rerouteTrace: reroutes,
    };
  }

  const fixtures = scenarios.flatMap(scenario => seeds.map(seed => ({scenario: scenario.id, seed, schedule: demandPreset(scenario.id, seed)})));
  const rows = fixtures.flatMap(({scenario, seed, schedule}) => policies.map(policy => run(scenarios.find(fixture => fixture.id === scenario), seed, policy, schedule)));
  const root = '.local/roadmap/CV-12';
  await mkdir(root, {recursive: true});
  const output = await mkdtemp(join(root, 'run-'));
  await writeFile(join(output, 'traces.json'), JSON.stringify({schema: 'cityverse-routing-policy-v1', settings, fixtures, rows}, null, 2) + '\n');
  const csvRows = rows.map(({roads, trips, rerouteTrace, ...fields}) => fields);
  const columns = Object.keys(csvRows[0]);
  await writeFile(join(output, 'comparison.csv'), [columns.join(','), ...csvRows.map(row => columns.map(key => row[key] ?? '').join(','))].join('\n') + '\n');
  if (review) await writeFile(join(output, 'retrospective.json'), JSON.stringify(routingReview(rows, fixtures, calibrationSeeds, validationSeeds), null, 2) + '\n');
  const invalid = rows.filter(row => row.conservationErrors || row.closedEntries || !row.completeTrace || row.generated !== 60);
  console.log(JSON.stringify({runs: rows.length, validated: rows.length - invalid.length, output}, null, 2));
  if (invalid.length) throw new Error(`${invalid.length} policy runs failed the simulation or trace audit. Inspect ${output}`);
} finally {
  await server.close();
}
