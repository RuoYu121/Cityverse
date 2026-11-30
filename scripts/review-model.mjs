import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { runEvidenceBatch } from './research-evidence.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const [kind, seedArg = '2026'] = process.argv.slice(2);
const seed = Number(seedArg);
const turnReviewSeeds = [2050, 2051, 2052, 2053, 2054, 2055];
const historicalGuard = { advance: 'spacing', continuousAdmission: true, reservation: 'shared',
  turnGuard: { remainingSlots: 2, distance: 2, waitSeconds: 3 } };
const widerWaitGuard = { ...historicalGuard, turnGuard: { ...historicalGuard.turnGuard, waitSeconds: 6 } };
if (!['baseline', 'replay', 'mixed-turns', 'short-exit', 'following-review', 'junction-review'].includes(kind) || process.argv.length > 4 ||
    !/^\d+$/.test(seedArg) || !Number.isInteger(seed) || seed > 0xffff_ffff) {
  throw new Error('Usage: node scripts/review-model.mjs <baseline|replay|mixed-turns|short-exit|following-review|junction-review> [seed]');
}
const outputRoot = join(root, '.local', 'roadmap', 'retrospective', 'runs');
const sourcePaths = ['src', 'scripts/review-model.mjs', 'scripts/research-evidence.mjs', 'vite.config.ts', 'package-lock.json', 'package.json'];
const { directory, manifest } = await runEvidenceBatch({
  root, outputRoot, kind, command: ['node', 'scripts/review-model.mjs', kind, seedArg],
  sourcePaths, protocol: kind === 'following-review' ? { fixtureSeed: 7, networkSeeds: [2026, 2027, 2028], stepSeconds: 0.1 }
    : kind === 'junction-review' ? { seeds: turnReviewSeeds, stepSeconds: 0.1, demandSeconds: 90, drainSeconds: 180,
      variants: ['original', 'combined', 'candidate-wait-6s'], candidate: widerWaitGuard, spillbackGainFraction: 0.75 }
    : kind === 'short-exit' ? { seed: 7, stepSeconds: 0.1, fixtureSeconds: 40 }
    : { seed, stepSeconds: 0.1, demandSeconds: 90, drainSeconds: 180 },
}, async ({ directory, writeJson }) => {
  const server = await createServer({ root, server: { middlewareMode: true, ws: false }, appType: 'custom' });
  try {
    if (kind === 'following-review') {
      if (process.argv[3] !== undefined) throw new Error('The following review uses its frozen seed groups');
      const { runFollowingCalibration, runLegacyApproachGuardReview } = await server.ssrLoadModule('/src/followingCalibration.ts');
      const { fixtureRuns, validationRows, ...protocol } = runFollowingCalibration();
      const guard = runLegacyApproachGuardReview();
      await writeJson('protocol.json', protocol);
      await writeJson('result.json', { originalFixtures: fixtureRuns.map(({ row }) => row), validationRows, guard });
      return;
    }
    if (kind === 'short-exit') {
      if (process.argv[3] !== undefined) throw new Error('The short-exit fixture uses seed 7');
      const { followingCandidates, followingFixtures, runFollowingFixture } = await server.ssrLoadModule('/src/followingCalibration.ts');
      const fixture = followingFixtures.find(item => item.id === 'short-blocked-exit');
      const runs = followingCandidates.filter(item => ['baseline', 'plain-idm', 'reference'].includes(item.id))
        .map(candidate => runFollowingFixture(fixture, candidate, { captureGapEvidence: true }));
      assert.equal(runs[0].row.gapViolationFrames, 47);
      assert.ok(runs[0].firstGapEvidence);
      const witness = runs[0].firstGapEvidence;
      await writeJson('result.json', { fixture, runs: runs.map(({ row, initialCars, firstGapEvidence }) =>
        ({ row, initialCars, firstGapEvidence })) });
      const columns = Object.keys(witness.trace[0]);
      await writeFile(join(directory, 'first-gap.csv'),
        [columns.join(','), ...witness.trace.map(point => columns.map(column => point[column] ?? '').join(','))].join('\n') + '\n');
      return;
    }
    if (kind === 'replay') {
      const { createReplayRequest, runScenarioReplay, replayPresets } = await server.ssrLoadModule('/src/pairedSceneReplay.ts');
      const summaries = [];
      for (const preset of Object.keys(replayPresets)) {
        const result = runScenarioReplay(createReplayRequest(preset, seed));
        const name = `${preset}.json`;
        await writeJson(name, result);
        const restored = JSON.parse(await readFile(join(directory, name), 'utf8'));
        const { policies } = restored.config;
        assert.deepEqual(restored, JSON.parse(JSON.stringify(runScenarioReplay({ preset, seed, policies }))));
        summaries.push({ preset, departures: result.config.demand.departures.length,
          comparedFrames: result.runs.A.frames.length + result.runs.B.frames.length });
      }
      await writeJson('result.json', summaries);
      return;
    }
    const { multiDemand, multiSettings, runMultiCase } = await server.ssrLoadModule('/src/multiJunctionResearch.ts');
    if (kind === 'junction-review') {
      if (process.argv[3] !== undefined) throw new Error('The junction review uses its frozen seed group');
      const results = [];
      const variants = [{ id: 'original', group: 'original' }, { id: 'combined', group: 'combined' },
        { id: 'candidate-wait-6s', group: 'combined', research: widerWaitGuard }];
      const checks = [];
      for (const scenario of ['turns', 'spillback']) for (const interval of [1.5, 1]) {
        const batch = [];
        for (const seed of turnReviewSeeds) {
          const departures = multiDemand(scenario, seed, interval);
          const rows = variants.map(variant => {
            const { admissions, ...result } = runMultiCase(scenario, seed, variant.group, 'adaptive', {
              interval, demands: departures, captureAdmissions: true, junctionResearch: variant.research,
            });
            const waits = new Map();
            for (const attempt of admissions ?? []) {
              if (attempt.reason !== null) {
                const key = `${attempt.node}/${attempt.incoming}/${attempt.movement}`;
                waits.set(key, (waits.get(key) ?? 0) + attempt.step);
              }
            }
            return { id: variant.id, ...result, stopLineDeniedSeconds: Object.fromEntries(waits) };
          });
          batch.push({ seed, departures, rows });
        }
        results.push({ scenario, interval, batch });
        const mean = (index, field) => batch.reduce((total, item) => total + item.rows[index][field], 0) / batch.length;
        const completed = [0, 1, 2].map(index => mean(index, 'completed'));
        const blocked = [0, 1, 2].map(index => mean(index, 'blockedQueueVehicleSeconds'));
        const safe = batch.every(({ rows }) => rows.every(row =>
          row.gapViolationFrames + row.conflictFrames + row.conservationErrors + row.clearanceErrors === 0));
        const gain = completed[1] - completed[0];
        const accepted = safe && (scenario === 'turns'
          ? completed[2] >= completed[0] && blocked[2] < blocked[1]
          : gain > 0 && completed[2] >= completed[0] + 0.75 * gain);
        checks.push({ scenario, interval, completed, blocked, safe, accepted });
      }
      await writeJson('result.json', { variants, checks, eligible: checks.every(check => check.accepted), results });
      return;
    }
    const mixed = kind === 'mixed-turns';
    const interval = mixed ? 1 : 1.5;
    const variants = mixed ? [
      { id: 'original', group: 'original' },
      { id: 'combined', group: 'combined' },
      { id: 'candidate', group: 'combined', research: historicalGuard },
    ] : [{ id: 'original', group: 'original' }];
    const rows = variants.map(variant => {
      const { admissions, ...result } = runMultiCase('turns', seed, variant.group, 'adaptive', {
        interval, captureAdmissions: mixed, junctionResearch: variant.research,
      });
      for (const key of ['gapViolationFrames', 'conflictFrames', 'conservationErrors', 'clearanceErrors']) assert.equal(result[key], 0);
      return { id: variant.id, ...result, admissions: admissions?.filter(attempt => attempt.node === 11 || attempt.node === 7) };
    });
    await writeJson('result.json', { settings: { ...multiSettings, interval, seed }, variants,
      departures: multiDemand('turns', seed, interval), rows });
  } finally {
    await server.close();
  }
});
console.log(JSON.stringify({ directory, runId: manifest.runId, status: manifest.status, artifacts: manifest.artifacts }));
