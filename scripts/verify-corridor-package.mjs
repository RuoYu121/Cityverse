import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { readCorridorPackage, writeCorridorPackage } from './corridor-package.mjs';
import { evidenceFingerprint, runEvidenceBatch } from './research-evidence.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const sourcePaths = ['src', 'package-lock.json', 'vite.config.ts', 'scripts/corridor-package.mjs', 'scripts/verify-corridor-package.mjs',
  'scripts/research-evidence.mjs'];
const [input, mode, policy] = process.argv.slice(2);
if (!input || process.argv.length > 5 || (input === '--create' ? (policy !== undefined && policy !== 'pressure-v1')
  : (policy !== undefined || !['--check', '--check-source', '--replay'].includes(mode)))) {
  throw Error('使用 node scripts/verify-corridor-package.mjs --create [seed] [pressure-v1] 或 <包目录> --check|--check-source|--replay');
}
const server = await createServer({ root, server: { middlewareMode: true, ws: false }, appType: 'custom' });
try {
  const { createCorridorPilot, runCorridorPilot, validateCorridorPilot } = await server.ssrLoadModule('/src/corridorPilot.ts');
  if (input === '--create') {
    const seed = Number(mode ?? '2026');
    const { directory } = await runEvidenceBatch({
      root, outputRoot: join(root, '.local', 'roadmap', 'retrospective', 'runs'), kind: 'corridor-pilot',
      command: ['node', 'scripts/verify-corridor-package.mjs', '--create', String(seed), ...(policy ? [policy] : [])],
      sourcePaths,
      protocol: { seed, demandSeconds: 90, drainSeconds: 180, stepSeconds: 0.1, comparison: policy ?? 'fixed' },
    }, async ({ directory, sourceFingerprint }) => {
      const result = runCorridorPilot({ ...createCorridorPilot(seed), comparison: policy });
      await writeCorridorPackage(directory, result.config, result, sourceFingerprint);
    });
    console.log(JSON.stringify({ directory, status: 'created' }));
  } else {
    const { manifest, input: caseInput, result } = await readCorridorPackage(input);
    const checked = validateCorridorPilot(caseInput);
    const sourceMatches = manifest.sourceFingerprint === await evidenceFingerprint(root, sourcePaths);
    if (mode === '--check-source' && !sourceMatches) throw Error('manifest.json.sourceFingerprint：当前源码与生成包时不同');
    if (mode === '--replay') {
      const replayed = runCorridorPilot(checked);
      assert.deepEqual(JSON.parse(JSON.stringify(replayed)), result, 'frames.json：重新计算的结果不一致');
      for (const run of Object.values(replayed.runs)) assert.ok(Object.values(run.safety).every(count => count === 0));
    }
    console.log(JSON.stringify({ runId: manifest.runId, seed: checked.seed, sourceMatches,
      status: mode === '--replay' ? 'exact-replay' : 'validated' }));
  }
} finally {
  await server.close();
}
