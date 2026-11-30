const mean = values => values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
const completed = trip => Number.isFinite(trip?.actualSeconds);
const forecast = trip => Number.isFinite(trip?.estimatedSeconds);

export function fitEtaOffset(runs) {
  const differences = runs.flatMap(({ trips }) => trips.filter(trip => completed(trip) && forecast(trip))
    .map(trip => trip.actualSeconds - trip.estimatedSeconds)).sort((a, b) => a - b);
  if (!differences.length) throw Error('ETA 校准需要至少一个具有有限估计的完成样本');
  const middle = Math.floor(differences.length / 2);
  return differences.length % 2 ? differences[middle] : (differences[middle - 1] + differences[middle]) / 2;
}

export function compareRoutingRuns(reference, candidate, offset = 0, departureIds) {
  const old = new Map(reference.trips.map(trip => [trip.id, trip]));
  const next = new Map(candidate.trips.map(trip => [trip.id, trip]));
  const ids = departureIds ?? new Set([...old.keys(), ...next.keys()]);
  let jointlyCompleted = 0, baselineOnly = 0, candidateOnly = 0, neither = 0;
  const changes = [];
  for (const id of ids) {
    const baseline = old.get(id), trial = next.get(id);
    if (completed(baseline) && completed(trial)) {
      jointlyCompleted++;
      if (forecast(baseline) && forecast(trial)) changes.push([
        Math.abs(baseline.estimatedSeconds - baseline.actualSeconds),
        Math.abs(Math.max(0, trial.estimatedSeconds + offset) - trial.actualSeconds),
      ]);
    } else if (completed(baseline)) baselineOnly++;
    else if (completed(trial)) candidateOnly++;
    else neither++;
  }
  return { jointlyCompleted, baselineOnly, candidateOnly, neither, commonEtaSamples: changes.length,
    baselineMae: mean(changes.map(change => change[0])), candidateMae: mean(changes.map(change => change[1])) };
}

export function routingReview(rows, fixtures, calibrationSeeds, validationSeeds) {
  const referencePolicy = 'travel-time';
  const holdout = fixtures.filter(item => validationSeeds.includes(item.seed));
  const offsets = Object.fromEntries([...new Set(rows.map(row => row.scenario))].map(scenario => [
    scenario, fitEtaOffset(rows.filter(row => row.scenario === scenario && row.policy === referencePolicy && calibrationSeeds.includes(row.seed))),
  ]));
  const comparisons = holdout.map(({ scenario, seed, schedule }) => {
    const cases = rows.filter(row => row.scenario === scenario && row.seed === seed);
    const reference = cases.find(row => row.policy === referencePolicy);
    const departures = schedule.departures.map(item => item.id);
    return { scenario, seed, offsetOnly: compareRoutingRuns(reference, reference, offsets[scenario], departures),
      decisionOnly: cases.filter(row => ['eta-smoothed', 'eta-cooldown'].includes(row.policy)).map(row => ({
        policy: row.policy, ...compareRoutingRuns(reference, row, 0, departures),
        completedDelta: row.completed - reference.completed,
        repeatedVehiclesDelta: row.repeatedVehicles - reference.repeatedVehicles,
        totalWaitDelta: row.totalWait - reference.totalWait,
        secondaryVehicleSecondsDelta: row.secondaryVehicleSeconds - reference.secondaryVehicleSeconds,
      })) };
  });
  return { referencePolicy, calibrationSeeds, validationSeeds, offsets, comparisons };
}
