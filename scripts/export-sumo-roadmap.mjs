import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const [flag, destination] = process.argv.slice(2);
if (flag && (flag !== '--output-dir' || !destination || process.argv.length !== 4)) throw Error('Use --output-dir <new directory>');
const output = destination ? resolve(destination) : join(root, '.local', 'roadmap', 'sumo');
await mkdir(output, {recursive: !destination});
const writeJson = (filename, value) => writeFile(join(output, filename), JSON.stringify(value, null, 2) + '\n');
await writeJson('execution.json', {status: 'preparing'});

const server = await createServer({root, server: {middlewareMode: true, ws: false}, appType: 'custom'});
try {
  const {sumoRoadmapFixture, runRoadmapCity} = await server.ssrLoadModule('/src/sumoRoadmap.ts');
  const fixture = sumoRoadmapFixture();
  const manifest = JSON.stringify(fixture, null, 2) + '\n';
  await writeFile(join(output, 'fixture.json'), manifest);
  const rows = [];
  for (const experiment of fixture.cases) {
    for (const run of experiment.runs) {
      const name = `${experiment.id}-${run.seed}`;
      const runDir = join(output, name);
      await mkdir(runDir, {recursive: true});
      const lines = [];
      const row = runRoadmapCity(fixture.settings, experiment, run, frame => lines.push(JSON.stringify(frame)));
      await writeFile(join(runDir, 'cityverse-frames.jsonl'), lines.join('\n') + '\n');
      rows.push(row);
    }
  }
  await writeJson('cityverse-index.json', {fixtureSha256: createHash('sha256').update(manifest).digest('hex'), rows});
  await writeJson('execution.json', {status: 'cityverse_complete', cityverseRuns: rows.length});
  console.log(`Prepared ${rows.length} CITYVERSE runs in ${output}`);
} catch (error) {
  await writeJson('execution.json', {status: 'failed', message: String(error)});
  throw error;
} finally {
  await server.close();
}
