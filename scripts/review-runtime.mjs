import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { runEvidenceBatch } from './research-evidence.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const protocol = { seed: 2026, stepSeconds: 0.1, simulationSeconds: 1800, sampleSeconds: 300, resets: 3 };
const { directory } = await runEvidenceBatch({
  root, outputRoot: join(root, '.local', 'roadmap', 'retrospective', 'runs'), kind: 'runtime-review',
  command: ['node', 'scripts/review-runtime.mjs'], sourcePaths: ['src', 'scripts/review-runtime.mjs', 'package-lock.json'],
  protocol,
}, async ({ writeJson }) => {
  const server = await createServer({ root, server: { middlewareMode: true, ws: false }, appType: 'custom' });
  try {
    const { Simulation } = await server.ssrLoadModule('/src/simulation.ts');
    const makeSimulation = () => new Simulation('peak', 'adaptive', protocol.seed, 'dynamic');
    const started = performance.now();
    const ticksPerSample = protocol.sampleSeconds / protocol.stepSeconds;
    const ticks = protocol.simulationSeconds / protocol.stepSeconds;
    let sim = makeSimulation();
    const rows = [];
    let stepTimes = [];
    for (let tick = 1; tick <= ticks; tick++) {
      const before = performance.now();
      sim.step(protocol.stepSeconds);
      stepTimes.push(performance.now() - before);
      const metrics = sim.metrics();
      if (metrics.generated !== metrics.completed + metrics.count + metrics.pending) throw Error(`Demand balance failed at tick ${tick}`);
      if (tick % ticksPerSample !== 0) continue;
      stepTimes.sort((left, right) => left - right);
      rows.push({ simulationSeconds: tick * protocol.stepSeconds, elapsedMs: performance.now() - started,
        p95StepMs: stepTimes[Math.ceil(stepTimes.length * .95) - 1], memory: process.memoryUsage(),
        model: { agents: metrics.count, completed: metrics.completed, pending: metrics.pending, demand: metrics.generated,
          historySamples: sim.history.length, admittedRecords: sim.demands.length, completedSamples: sim.completedTripTimes.length } });
      stepTimes = [];
    }
    const resets = [];
    for (let index = 0; index < protocol.resets; index++) {
      sim = makeSimulation();
      const initial = sim.metrics();
      if (initial.time || initial.count || initial.generated || initial.completed || initial.pending || sim.history.length) {
        throw Error(`Simulation reset ${index + 1} retained state`);
      }
      resets.push({ reset: index + 1, initial, heapUsed: process.memoryUsage().heapUsed });
      for (let tick = 0; tick < 100; tick++) sim.step(protocol.stepSeconds);
    }
    await writeJson('result.json', { protocol, rows, resets });
  } finally {
    await server.close();
  }
});
console.log(JSON.stringify({ directory }));
