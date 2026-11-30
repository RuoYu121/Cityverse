import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = join(root, '.local', 'roadmap', 'following');
await mkdir(output, {recursive: true});
const writeJson = (filename, value) => writeFile(join(output, filename), JSON.stringify(value, null, 2) + '\n');
const cell = value => value == null ? '' : typeof value === 'number' ? String(value)
  : '"' + (typeof value === 'string' ? value : JSON.stringify(value)).replaceAll('"', '""') + '"';
const writeCsv = (filename, rows) => {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const values = rows.map(row => columns.map(column => cell(row[column])).join(','));
  return writeFile(join(output, filename), '\ufeff' + [columns.join(','), ...values].join('\n') + '\n');
};

await writeJson('execution.json', {status: 'running'});
const server = await createServer({root, server: {middlewareMode: true, ws: false}, appType: 'custom'});
try {
  const {runFollowingCalibration} = await server.ssrLoadModule('/src/followingCalibration.ts');
  const {fixtureRuns, validationRows, ...protocol} = runFollowingCalibration();
  const fixtures = fixtureRuns.map(run => ({...run.row, initialCars: run.initialCars}));
  const safety = ['gapViolationFrames', 'conflictFrames', 'conservationErrors', 'clearanceErrors',
    'signalAdmissionErrors', 'prematureAdmissions'];
  const issues = [...fixtures, ...validationRows].flatMap(row => safety.filter(field => row[field] > 0)
    .map(field => ({fixture: row.fixture, scenario: row.scenario, seed: row.seed, interval: row.interval,
      candidate: row.candidate, field, value: row[field]})));
  await Promise.all([
    writeJson('protocol.json', protocol),
    writeJson('results.json', {fixtures, validationRows, issues}),
    writeCsv('fixture-summary.csv', fixtures.map(({initialCars, ...row}) => row)),
    writeCsv('fixture-traces.csv', fixtureRuns.flatMap(run => run.trace.map(point => ({fixture: run.row.fixture,
      candidate: run.row.candidate, ...point})))),
    writeCsv('validation-pairs.csv', validationRows),
  ]);
  await writeJson('execution.json', {status: 'complete', fixtureRuns: fixtures.length, validationRuns: validationRows.length,
    safetyViolationCount: issues.length});
  console.log(`Ran ${fixtures.length} controlled fixtures and ${validationRows.length} network cases. Safety violations: ${issues.length}. ${output}`);
} catch (error) {
  await writeJson('execution.json', {status: 'failed', message: String(error)});
  throw error;
} finally {
  await server.close();
}
