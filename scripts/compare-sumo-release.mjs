import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runEvidenceBatch } from './research-evidence.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const [baselineDir, candidateDir] = process.argv.slice(2).map(directory => resolve(directory));
if (!baselineDir || !candidateDir || process.argv.length !== 4) throw Error('Use <baseline run directory> <release variant run directory>');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const baseline = await readJson(join(baselineDir, 'comparison.json'));
const candidate = await readJson(join(candidateDir, 'comparison.json'));
assert.equal(baseline.fixtureSha256, candidate.fixtureSha256, 'Run fixtures must match');
assert.deepEqual(baseline.versions, candidate.versions, 'Engine builds must match');
assert.equal(baseline.performedRuns, 24);
assert.equal(candidate.performedRuns, 24);
assert.equal(baseline.sumoReleaseClearance, 0);
assert.equal(candidate.sumoReleaseClearance, 4);
assert.deepEqual(baseline.rows.filter(row => row.engine === 'cityverse'), candidate.rows.filter(row => row.engine === 'cityverse'));
const seeds = baseline.rows.filter(row => row.scenario === 'spillback' && row.engine === 'cityverse').map(row => row.seed);
const inputs = [join(baselineDir, 'comparison.json'), join(candidateDir, 'comparison.json'),
  ...seeds.flatMap(seed => [
    join(baselineDir, `spillback-${seed}/cityverse-frames.jsonl`), join(baselineDir, `spillback-${seed}/sumo-frames.jsonl`),
    join(candidateDir, `spillback-${seed}/sumo-frames.jsonl`),
  ])];
const { directory } = await runEvidenceBatch({
  root, outputRoot: join(root, '.local', 'roadmap', 'retrospective', 'runs'), kind: 'sumo-alignment',
  command: ['node', 'scripts/compare-sumo-release.mjs', relative(root, baselineDir), relative(root, candidateDir)],
  sourcePaths: ['scripts/compare-sumo-release.mjs', ...inputs.map(path => relative(root, path))],
  protocol: { fixtureSha256: baseline.fixtureSha256, seeds, releaseRequestedAt: 150, clearanceSeconds: [0, 4] },
}, async ({ directory, writeJson }) => {
  const traces = [];
  const summaries = [];
  for (const seed of seeds) for (const [label, engine, dir, report] of [
    ['cityverse', 'cityverse', baselineDir, baseline], ['sumo', 'sumo', baselineDir, baseline],
    ['sumo-release-4', 'sumo', candidateDir, candidate],
  ]) {
    const data = await readFile(join(dir, `spillback-${seed}/${engine}-frames.jsonl`), 'utf8');
    const source = report.rows.find(row => row.seed === seed && row.engine === engine && row.scenario === 'spillback');
    const row = { label, seed, completed: source.completed, firstDischarge: source.firstDischargeAfterReleaseAt,
      nativeBrakeWarnings: source.nativeEmergencyBrakeWarnings, sampledHardBrakes: source.hardBrakeSamples };
    summaries.push(row);
    for (const line of data.trimEnd().split('\n')) {
      const frame = JSON.parse(line);
      const time = frame.tick / 10;
      if (time < 145 || time > 162) continue;
      const inboundQueue = frame.vehicles.filter(car => car.edge === '12-13' && car.speed < 1).length;
      const outletVehicles = frame.vehicles.filter(car => car.edge === '13-14').length;
      const signal = engine === 'sumo' ? frame.signals[13]
        : frame.signals.filter(signal => signal.node === 13).map(signal => `${signal.phase}:${signal.axis}`).join('|');
      traces.push({ label, seed, time, signal, inboundQueue, outletVehicles });
    }
  }
  await writeJson('result.json', { summaries, traces });
  const columns = ['label', 'seed', 'time', 'signal', 'inboundQueue', 'outletVehicles'];
  const csv = [columns.join(','), ...traces.map(row => columns.map(column => row[column] ?? '').join(','))].join('\n') + '\n';
  await writeFile(join(directory, 'alignment.csv'), csv);
});
console.log(JSON.stringify({ directory }));
