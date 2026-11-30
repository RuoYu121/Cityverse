import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const mode = process.argv[2];
if (process.argv.length > 3 || (mode && !['--publish', '--check'].includes(mode))) {
  throw new Error('Use npm run research:forecast [-- --publish|--check]');
}
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const round = value => Number(value.toFixed(4));
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const roundedMean = values => values.length ? round(mean(values)) : null;
const divide = (n, d) => d ? round(n / d) : null;

function cases(intervals, holds, start, copies, seedStart) {
  return intervals.flatMap(interval => holds.flatMap(holdSeconds => Array.from({ length: copies }, (_, index) => ({
    interval, holdSeconds, holdStart: start[index], seed: seedStart++,
  }))));
}

const splits = {
  train: cases([.95, 1.6, 2.8], [0, 29, 77], [16, 29, 41], 3, 27000),
  validation: cases([1.15, 1.95, 2.45], [18, 52, 90], [21, 47], 2, 27100),
  test: cases([1.02, 2.32], [46, 104], [19, 33, 49, 27, 55], 5, 27300),
};

function score(runs, getPrediction) {
  let tp = 0, fn = 0, fp = 0, tn = 0, events = 0;
  const errors = [], lead = [];
  for (const run of runs) {
    const alerts = [];
    for (const row of run.rows) {
      const pr = getPrediction(row);
      if (pr.queue !== undefined) errors.push(Math.abs(row.maxQueueMeters - pr.queue));
      if (run.observations[row.time].spillback) continue;
      if (pr.alert) alerts.push(row.time);
      if (row.spillback) pr.alert ? tp++ : fn++;
      else pr.alert ? fp++ : tn++;
    }
    for (const { time, spillback } of run.observations) {
      if (!spillback || time <= run.rows[0].time || run.observations[time - 1].spillback) continue;
      events++;
      const issue = alerts.find(at => at < time && at >= time - 20);
      if (issue !== undefined) lead.push(time - issue);
    }
  }
  return { maeMeters: roundedMean(errors), tp, fn, fp, tn, precision: divide(tp, tp + fp), recall: divide(tp, tp + fn),
    f1: divide(2 * tp, 2 * tp + fp + fn), falseAlarmRate: divide(fp, fp + tn),
    events, warnedEvents: lead.length, meanLeadSeconds: roundedMean(lead) };
}

function summarizePairs(pairs) {
  const metrics = ['spillbackSeconds', 'completed', 'unfinished', 'sideWaitSeconds'];
  return Object.fromEntries(metrics.map(key => [key, {
    reference: roundedMean(pairs.map(pair => pair.reference[key])),
    intervention: roundedMean(pairs.map(pair => pair.intervention[key])),
    delta: roundedMean(pairs.map(pair => pair.intervention[key] - pair.reference[key])),
  }]));
}

try {
  const { buildForecastRows, forecastFeatureNames, localFeatureNames, predictCorridor, queueTailTolerance } =
    await server.ssrLoadModule('/src/corridorForecast.ts');
  const { fitTreeEnsemble, predictTrees } = await server.ssrLoadModule('/src/forecastTrees.ts');
  const { forecastDemand, forecastLaneMeters, forecastRunSpec, runForecastCase } =
    await server.ssrLoadModule('/src/corridorForecastRun.ts');

  const allConfigs = Object.values(splits).flat();
  if (new Set(allConfigs.map(item => item.seed)).size !== allConfigs.length) {
    throw new Error('A scenario seed appeared more than once');
  }
  const developmentCombinations = new Set([...splits.train, ...splits.validation].map(item => `${item.interval}/${item.holdSeconds}`));
  if (splits.test.some(item => developmentCombinations.has(`${item.interval}/${item.holdSeconds}`))) {
    throw new Error('A holdout traffic and blockage combination appeared in development');
  }

  const data = {};
  for (const [name, configs] of Object.entries(splits)) {
    data[name] = configs.map(config => {
      const demand = forecastDemand(config);
      const run = runForecastCase(config, demand);
      return { config, demand, ...run, rows: buildForecastRows(run.observations) };
    });
    console.log(`${name}: ${configs.length} runs, ${data[name].reduce((sum, run) => sum + run.rows.length, 0)} windows`);
  }
  const trainRows = data.train.flatMap(run => run.rows);
  const trainRisk = data.train.flatMap(run => run.rows.filter(row => !run.observations[row.time].spillback));
  const valRows = data.validation.flatMap(run => run.rows);
  const clampQueue = value => Math.max(0, Math.min(forecastLaneMeters, value));
  const options = [{ depth: 3, rounds: 24 }, { depth: 3, rounds: 40 }, { depth: 4, rounds: 32 }];
  const riskThresholds = [.15, .22, .30, .40, .50, .60];
  function fit(featureCount) {
    const input = rows => rows.map(row => row.features.slice(0, featureCount));
    const queueCandidates = options.map(params => {
      const tree = fitTreeEnsemble(input(trainRows), trainRows.map(row => row.maxQueueMeters), params);
      const error = mean(valRows.map(row => Math.abs(row.maxQueueMeters - clampQueue(predictTrees(tree, row.features)))));
      return { tree, params, error };
    }).sort((a, b) => a.error - b.error);
    const riskCandidates = options.flatMap(params => {
      const tree = fitTreeEnsemble(input(trainRisk), trainRisk.map(row => Number(row.spillback)), params);
      return riskThresholds.map(threshold => ({ tree, params, threshold,
        metrics: score(data.validation, row => ({ alert: predictTrees(tree, row.features) >= threshold })) }));
    }).sort((a, b) => (b.metrics.f1 ?? 0) - (a.metrics.f1 ?? 0) || a.metrics.fp - b.metrics.fp);
    const queue = queueCandidates[0], risk = riskCandidates[0];
    return { model: { schema: 'cityverse-forecast-v1', horizon: 20, riskThreshold: risk.threshold,
      maxQueue: queue.tree, risk: risk.tree },
      selection: { queue: queue.params, queueMae: round(queue.error), risk: risk.params, riskThreshold: risk.threshold,
        validationF1: risk.metrics.f1 } };
  }
  const full = fit(forecastFeatureNames.length), local = fit(localFeatureNames.length);
  function comparePolicy(runs, model) {
    return runs.map(reference => {
      const intervention = runForecastCase(reference.config, reference.demand, model);
      return { config: reference.config, reference: reference.metrics, intervention: intervention.metrics,
        safety: { reference: reference.safety, intervention: intervention.safety }, warnings: intervention.warnings,
        triggers: intervention.triggers };
    });
  }
  const policyCandidates = ['11-12', '12-13', '13-14'].flatMap(outgoing => [4, 8, 12].map(holdSeconds => ({ outgoing, holdSeconds })));
  const policySelection = policyCandidates.map(meter => {
    const pairs = comparePolicy(data.validation, { ...full.model, meter });
    const effects = summarizePairs(pairs);
    const activeRuns = pairs.filter(pair => pair.intervention.meteredVehicles > 0).length;
    const safe = pairs.every(pair => Object.values(pair.safety.intervention).every(value => value === 0));
    // Charge unfinished trips and added side-street waiting against seconds of spillback avoided.
    const cost = effects.spillbackSeconds.delta + 2 * Math.max(0, -effects.completed.delta) +
      .01 * Math.max(0, effects.sideWaitSeconds.delta);
    return { meter, effects, activeRuns, safe, cost: round(cost) };
  }).sort((a, b) => a.cost - b.cost || a.meter.holdSeconds - b.meter.holdSeconds);
  const meter = policySelection.find(candidate => candidate.safe && candidate.activeRuns > 0)?.meter;
  if (!meter) throw new Error('No candidate was both safe and active on validation');
  full.model.meter = meter;
  const prediction = model => row => {
    const value = predictCorridor(model, row.features, forecastLaneMeters);
    return { queue: value.maxQueueMeters, alert: value.alert, risk: value.risk };
  };
  const persistence = row => ({ queue: row.features[0], alert: row.features[0] >= forecastLaneMeters - queueTailTolerance });
  const queueAlert = threshold => row => ({ queue: row.features[0], alert: row.features[0] >= threshold });
  const threshold = [5, 8, 11, 14, 17, 19].map(meters => ({ meters, report: score(data.validation, queueAlert(meters)) }))
    .sort((a, b) => (b.report.f1 ?? 0) - (a.report.f1 ?? 0) || a.report.fp - b.report.fp)[0].meters;
  const compare = runs => ({ full: score(runs, prediction(full.model)), local: score(runs, prediction(local.model)),
    persistence: score(runs, persistence), threshold: score(runs, queueAlert(threshold)) });
  const test = compare(data.test);
  const groups = [...new Set(data.test.map(run => `${run.config.interval}/${run.config.holdSeconds}`))]
    .map(key => ({ group: key, scores: compare(data.test.filter(run => `${run.config.interval}/${run.config.holdSeconds}` === key)) }));

  const pairResults = comparePolicy(data.test, full.model);
  const allSafe = [...Object.values(data).flat().map(run => run.safety), ...pairResults.map(pair => pair.safety.intervention)]
    .every(safety => Object.values(safety).every(value => value === 0));
  const failureCandidates = data.test.flatMap(run => run.rows.filter(row => row.spillback && !run.observations[row.time].spillback)
    .map(row => ({ config: run.config, time: row.time, onset: row.onset, actualQueueMeters: round(row.maxQueueMeters),
      currentQueueMeters: round(row.features[0]), recentArrivals: row.features[3], outletGreen: Boolean(row.features[5]),
      outletPhaseSeconds: row.features[6], upstreamQueue: row.features[8], predicted: prediction(full.model)(row) })));
  const failure = failureCandidates.filter(row => !row.predicted.alert && row.onset - row.time >= 5)
    .sort((a, b) => a.predicted.risk - b.predicted.risk || a.onset - a.time - (b.onset - b.time))[0] ?? null;
  const activePairs = pairResults.filter(pair => pair.intervention.meteredVehicles > 0);
  const demo = [...(activePairs.length ? activePairs : pairResults)].sort((a, b) => (a.intervention.spillbackSeconds - a.reference.spillbackSeconds) -
    (b.intervention.spillbackSeconds - b.reference.spillbackSeconds) || b.reference.spillbackSeconds - a.reference.spillbackSeconds)[0];
  const caseSummary = { testRuns: data.test.length, testWindows: data.test.reduce((sum, run) => sum + run.rows.length, 0),
    test, ruleMeters: threshold, comparisons: summarizePairs(pairResults), allSafe, failure,
    interventionRuns: activePairs.length };
  const bundle = { model: full.model, summary: caseSummary, demo: demo.config };
  const encoded = JSON.stringify(bundle) + '\n';
  const sha256 = createHash('sha256').update(encoded).digest('hex');

  const parent = '.local/roadmap/CV-27';
  await mkdir(parent, { recursive: true });
  const output = await mkdtemp(join(parent, 'run-'));
  await writeFile(join(output, 'model.json'), encoded);
  await writeFile(join(output, 'report.json'), JSON.stringify({ ...caseSummary, modelSha256: sha256, forecastRunSpec,
    laneMeters: forecastLaneMeters, features: forecastFeatureNames, splits, validationSelection: { full: full.selection, local: local.selection },
    policySelection, groups, pairResults, demo }, null, 2) + '\n');
  const header = ['seed', 'time', ...forecastFeatureNames, 'longestQueueMeters', 'spillback', 'firstSpillbackSecond',
    'predictedQueueMeters', 'riskScore', 'alert', 'localQueueMeters', 'localAlert', 'thresholdAlert'];
  await writeFile(join(output, 'test-windows.csv'), [header.join(','), ...data.test.flatMap(run => run.rows.map(row => {
    const pr = prediction(full.model)(row), ablated = prediction(local.model)(row);
    return [run.config.seed, row.time, ...row.features, row.maxQueueMeters, +row.spillback, row.onset ?? '',
      pr.queue, pr.risk, +pr.alert, ablated.queue, +ablated.alert, +queueAlert(threshold)(row).alert].join(',');
  }))].join('\n') + '\n');
  console.log(JSON.stringify({ output, sha256, ...caseSummary, meter, demo }, null, 2));
  if (!allSafe) throw new Error(`Simulation safety audit failed. Inspect ${output}`);
  if (mode === '--check') {
    const frozen = await readFile('src/models/corridor-forecast-v1.json', 'utf8');
    if (frozen !== encoded) throw new Error(`Refitted model or metrics differ from the frozen bundle. Inspect ${output}`);
    console.log('Reproduction matches the frozen model and metrics byte for byte.');
  }
  if (mode === '--publish') {
    await mkdir('src/models', { recursive: true });
    await writeFile('src/models/corridor-forecast-v1.json', encoded);
  }
} finally {
  await server.close();
}
