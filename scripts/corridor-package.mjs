import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const packageSchema = 'cityverse-corridor-package';
const requiredFiles = ['network.json', 'demand.json', 'events.json', 'case.json', 'frames.json', 'decisions.csv', 'metrics.csv'];
const toJson = value => JSON.stringify(value, null, 2) + '\n';
const sha256 = value => createHash('sha256').update(value).digest('hex');

async function read(directory, name) {
  try {
    return await readFile(join(directory, name));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`${name}：缺失`, { cause: error });
    throw error;
  }
}

function parse(contents, name) {
  try {
    return JSON.parse(contents.toString('utf8'));
  } catch (error) {
    throw new Error(`${name}：JSON 格式错误`, { cause: error });
  }
}

function table(columns, rows) {
  return columns.join(',') + '\n' + rows.map(row => columns.map(column => {
    const value = row[column];
    return value == null ? '' : typeof value === 'number' ? String(value) : '"' + String(value).replaceAll('"', '""') + '"';
  }).join(',')).join('\n') + '\n';
}

export async function writeCorridorPackage(directory, input, result, sourceFingerprint = null) {
  const runId = basename(directory);
  const sides = ['A', 'B'];
  const files = {
    'network.json': toJson(input.network),
    'demand.json': toJson(input.demand),
    'events.json': toJson([result.hold]),
    'case.json': toJson(input),
    'frames.json': toJson(result),
    'decisions.csv': table(['runId', 'side', 'kind', 'time', 'node', 'vehicleId', 'incoming', 'outgoing', 'phase', 'axis', 'reason',
      'mode', 'current', 'requested', 'scoreA', 'scoreB', 'originalWouldSwitch', 'switched'],
      sides.flatMap(side => [
        ...result.runs[side].decisions.map(item => ({ runId, side, kind: 'admission', ...item })),
        ...(result.runs[side].phaseTransitions ?? []).map(item => ({ runId, side, kind: 'phase-transition', ...item })),
        ...(result.runs[side].pressureDecisions ?? []).map(item => ({ runId, side, kind: 'phase-request', ...item,
          scoreA: item.scores?.[0], scoreB: item.scores?.[1] })),
      ])),
    'metrics.csv': table(['runId', 'side', 'time', 'generated', 'completed', 'count', 'pending', 'totalWait'],
      sides.flatMap(side => result.runs[side].frames.map(frame => ({ runId, side, ...frame.metrics })))),
  };
  for (const [name, contents] of Object.entries(files)) await writeFile(join(directory, name), contents, { flag: 'wx' });
  const manifest = { schema: packageSchema, schemaVersion: 1, runId, sourceKind: 'synthetic',
    networkId: input.network.id, networkVersion: input.network.version, seed: input.seed, modelVersion: 'corridor-pilot-v1',
    sourceFingerprint, stepSeconds: 0.1, demandSeconds: 90, drainSeconds: 180, policies: result.policies,
    files: requiredFiles.map(path => ({ path, sha256: sha256(files[path]) })) };
  await writeFile(join(directory, 'manifest.json'), toJson(manifest), { flag: 'wx' });
  return manifest;
}

export async function readCorridorPackage(directory) {
  const manifest = parse(await read(directory, 'manifest.json'), 'manifest.json');
  if (!manifest || manifest.schema !== packageSchema || manifest.schemaVersion !== 1) throw Error('manifest.json.schemaVersion：不支持的格式');
  if (manifest.modelVersion !== 'corridor-pilot-v1') throw Error('manifest.json.modelVersion：不支持的模型版本');
  if (!Array.isArray(manifest.files) || manifest.files.length !== requiredFiles.length) throw Error('manifest.json.files：文件清单不齐');
  const content = new Map();
  for (const name of requiredFiles) {
    const entries = manifest.files.filter(item => item?.path === name);
    if (entries.length !== 1 || !/^[a-f0-9]{64}$/.test(entries[0].sha256)) throw Error(`manifest.json.files：${name} 的 SHA-256 无效`);
    const contents = await read(directory, name);
    if (sha256(contents) !== entries[0].sha256) throw Error(`${name}：SHA-256 校验失败`);
    content.set(name, contents);
  }
  const input = parse(content.get('case.json'), 'case.json');
  const result = parse(content.get('frames.json'), 'frames.json');
  if (input?.schema !== 'cityverse-corridor-case-v1' || result?.schema !== 'cityverse-corridor-result-v1' ||
      !isDeepStrictEqual(input, result.config)) throw Error('frames.json.config：与案例配置不一致');
  const policies = { A: 'capacity', B: input.comparison ?? 'fixed' };
  if (!isDeepStrictEqual(manifest.policies, policies) || !isDeepStrictEqual(result.policies, policies)) {
    throw Error('manifest.json.policies：与案例策略不一致');
  }
  if (manifest.stepSeconds !== 0.1 || result.step !== manifest.stepSeconds ||
      manifest.demandSeconds !== 90 || manifest.drainSeconds !== 180 ||
      result.duration !== manifest.demandSeconds + manifest.drainSeconds) {
    throw Error('manifest.json：步长或观测窗口不一致');
  }
  if (manifest.sourceFingerprint !== null && !/^[a-f0-9]{64}$/.test(manifest.sourceFingerprint)) {
    throw Error('manifest.json.sourceFingerprint：需要有效的 SHA-256');
  }
  if (manifest.sourceKind !== 'synthetic' || !input.network || input.seed !== manifest.seed || input.network.id !== manifest.networkId ||
      input.network.version !== manifest.networkVersion || !content.get('network.json').equals(Buffer.from(toJson(input.network))) ||
      !content.get('demand.json').equals(Buffer.from(toJson(input.demand))) ||
      !content.get('events.json').equals(Buffer.from(toJson([result.hold])))) {
    throw Error('manifest.json：版本、种子或案例附件内容不一致');
  }
  return { manifest, input, result };
}
