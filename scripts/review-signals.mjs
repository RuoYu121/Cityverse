import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { runEvidenceBatch } from './research-evidence.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const seeds = [2026, 2027, 2028];
const corridorOffsetScale = 0.5;
const candidateTiming = { through: 20, left: 4 };
const mean = (rows, key) => rows.reduce((total, row) => total + row[key], 0) / rows.length;
const { directory } = await runEvidenceBatch({
  root, outputRoot: join(root, '.local', 'roadmap', 'retrospective', 'runs'), kind: 'signal-review',
  sourcePaths: ['src', 'package-lock.json', 'scripts/review-signals.mjs'],
  command: ['node', 'scripts/review-signals.mjs'], protocol: { seeds, corridorOffsetScale, candidateTiming },
}, async ({ writeJson }) => {
  const server = await createServer({ root, server: { middlewareMode: true, ws: false }, appType: 'custom' });
  try {
    const { corridorScenarios, runCorridorCase } = await server.ssrLoadModule('/src/corridorResearch.ts');
    const { multiDemand, runMultiCase } = await server.ssrLoadModule('/src/multiJunctionResearch.ts');
    const { generateDemandSchedule } = await server.ssrLoadModule('/src/demandSchedule.ts');
    const { laneAxis } = await server.ssrLoadModule('/src/network.ts');
    const corridor = [];
    for (const scenario of corridorScenarios) {
      const pairs = seeds.map(seed => ({
        seed,
        independent: runCorridorCase(scenario, seed, 'independent'),
        coordinated: runCorridorCase(scenario, seed, 'coordinated'),
        halfOffset: runCorridorCase(scenario, seed, 'coordinated', corridorOffsetScale),
      }));
      const original = pairs.map(pair => pair.independent), candidate = pairs.map(pair => pair.halfOffset);
      const fields = ['completed', 'mainWait', 'sideWait', 'mainStops', 'sideStops', 'blockedOutletSeconds'];
      const deltas = Object.fromEntries(fields.map(field => [field, mean(candidate, field) - mean(original, field)]));
      const safe = candidate.every(row => row.clearanceViolations + row.invalidPassages + row.conservationErrors +
        row.gapViolationFrames + row.conflictFrames === 0);
      corridor.push({ scenario, safe, eligible: safe && deltas.completed >= 0 && deltas.sideWait <= 0 &&
        (deltas.mainWait < 0 || deltas.mainStops < 0), deltas, pairs });
    }
    const junction = [];
    for (const scenario of ['single-junction', 'corridor', 'turns']) {
      const pairs = seeds.map(seed => {
        const single = scenario === 'single-junction';
        const paths = [[11,12,13], [13,12,11], [11,12,7], [7,12,17], [17,12,13], [13,12,17]];
        const departures = single ? generateDemandSchedule([{ start: 0, interval: 1.5, count: 60,
          choices: paths.map(path => ({ start: path[0], end: path.at(-1), path, weight: 1 })) }], seed).departures
          : multiDemand(scenario, seed, 1.5);
        const variants = ['legacy', 'protected', 'protected-20-4'].map(id => {
          const green = new Map();
          const { admissions, ...row } = runMultiCase(single ? 'corridor' : scenario, seed, 'original', 'fixed', {
            demands: departures, captureAdmissions: true,
            onSetup(sim) {
              if (single) for (const path of paths) {
                const destination = path.at(-1);
                sim.signals[destination].axis = laneAxis(12, destination);
                sim.signals[destination].elapsed = -1e9;
              }
              if (id !== 'legacy') sim.configureMovementPhases(12, id === 'protected-20-4' ? candidateTiming : undefined);
            },
            onStep(sim) {
              const signal = sim.signals[12];
              if (signal.yellow > 0 || signal.clearance > 0) return;
              const id = signal.movementPhase ?? String(signal.axis);
              const sample = green.get(id) ?? { ticks: 0, withoutAxisQueue: 0 };
              sample.ticks++;
              if (sim.serviceDemand(12).queue[signal.axis] === 0) sample.withoutAxisQueue++;
              green.set(id, sample);
            },
          });
          const admitted = admissions.filter(attempt => attempt.node === 12 && attempt.reason === null);
          return { ...row, id, green: Object.fromEntries(green),
            phaseAdmissionErrors: admitted.filter(attempt => attempt.phase !== 'green').length, admissions: admitted };
        });
        return { seed, departures, variants };
      });
      const original = pairs.map(pair => pair.variants[0]), candidate = pairs.map(pair => pair.variants[2]);
      const safe = candidate.every(row => row.phaseAdmissionErrors + row.gapViolationFrames + row.conflictFrames +
        row.conservationErrors + row.clearanceErrors === 0);
      const completedDelta = mean(candidate, 'completed') - mean(original, 'completed');
      junction.push({ scenario, safe, completedDelta, eligible: safe && completedDelta >= 0, pairs });
    }
    await writeJson('result.json', { corridor, junction });
  } finally {
    await server.close();
  }
});
console.log(JSON.stringify({ directory }));
