import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';

const manifestName = 'run-manifest.json';
const json = value => JSON.stringify(value, null, 2) + '\n';
const hash = contents => createHash('sha256').update(contents).digest('hex');

async function fingerprint(root, paths) {
  const records = new Map();
  async function add(path) {
    const absolutePath = resolve(root, path);
    const localPath = relative(root, absolutePath);
    if (isAbsolute(localPath) || localPath.startsWith('..' + sep) || localPath === '..') {
      throw new Error(`File is outside the batch root: ${path}`);
    }
    const info = await stat(absolutePath);
    if (info.isDirectory()) {
      for (const entry of await readdir(absolutePath, { withFileTypes: true })) {
        if (entry.isDirectory() || entry.isFile()) await add(join(localPath, entry.name));
      }
      return;
    }
    if (!info.isFile()) throw new Error(`Expected a regular file: ${path}`);
    records.set(localPath.split(sep).join('/'), hash(await readFile(absolutePath)));
  }
  for (const path of paths) await add(path);
  return [...records].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([path, sha256]) => ({ path, sha256 }));
}

export async function evidenceFingerprint(root, paths) {
  return hash(json(await fingerprint(root, paths)));
}

export async function runEvidenceBatch({ root, outputRoot, kind, command, sourcePaths, protocol }, execute) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(kind)) throw new Error(`Invalid batch kind: ${kind}`);
  await mkdir(outputRoot, { recursive: true });
  const directory = await mkdtemp(join(resolve(outputRoot), `${kind}-`));
  const manifest = {
    schema: 'cityverse-run-manifest-v1',
    runId: basename(directory),
    kind,
    status: 'incomplete',
    exitCode: null,
    startedAt: new Date().toISOString(),
    node: process.version,
    command,
    protocol,
    sourceFiles: [],
    sourceFingerprint: null,
    artifacts: [],
  };
  async function saveManifest() {
    const pending = join(directory, `${manifestName}.tmp`);
    await writeFile(pending, json(manifest));
    await rename(pending, join(directory, manifestName));
  }
  await saveManifest();
  try {
    manifest.sourceFiles = await fingerprint(root, sourcePaths);
    manifest.sourceFingerprint = hash(json(manifest.sourceFiles));
    await saveManifest();
    await execute({
      directory,
      sourceFingerprint: manifest.sourceFingerprint,
      async writeJson(path, value) {
        if (basename(path) !== path || path === '.' || path === '..' || path === manifestName || path === `${manifestName}.tmp`) {
          throw new Error(`Invalid artifact filename: ${path}`);
        }
        await writeFile(join(directory, path), json(value));
      },
    });
    if (await evidenceFingerprint(root, sourcePaths) !== manifest.sourceFingerprint) {
      throw new Error('Source or input files changed during the batch');
    }
    manifest.status = 'complete';
    manifest.exitCode = 0;
  } catch (error) {
    manifest.status = 'failed';
    manifest.exitCode = 1;
    manifest.error = error instanceof Error ? error.message : String(error);
    throw error;
  } finally {
    manifest.finishedAt = new Date().toISOString();
    const artifacts = (await readdir(directory)).filter(name => name !== manifestName && name !== `${manifestName}.tmp`);
    manifest.artifacts = await fingerprint(directory, artifacts);
    await saveManifest();
  }
  return { directory, manifest };
}
