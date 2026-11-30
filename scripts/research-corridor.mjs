import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';

const server = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom'});
const colors = {main: '#6fc8ab', side: '#5c82b0', yellow: '#e4b840', 'all-red': '#d86b67'};
const policyName = {independent: '独立固定', coordinated: '协调固定', capacity: '下游容量感知'};
const scenarioName = {tidal: '潮汐', 'side-heavy': '侧路高需求', spillback: '下游回堵'};
const columns = ['scenario', 'seed', 'policy', 'generated', 'completed', 'unfinished', 'mainCompleted', 'sideCompleted',
  'mainStops', 'sideStops', 'mainWait', 'sideWait', 'totalWait', 'outletQueuePeak', 'blockedOutletSeconds', 'downstreamGreenAt', 'maxOffsetDrift',
  'clearedAt', 'clearanceViolations', 'invalidPassages', 'conservationErrors', 'gapViolationFrames', 'conflictFrames'];

function spaceTimeSvg(rows, settings) {
  const width = 1110, panelHeight = 155, height = rows.length * panelHeight + 85;
  const duration = settings.demandSeconds + settings.drainSeconds;
  const x = time => 160 + time / duration * (width - 205);
  const nodes = new Map(settings.corridors.map((entry, index) => [entry.node, {...entry, index}]));
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title">`,
    '<rect width="100%" height="100%" fill="#fff"/>',
    `<title id="title">${scenarioName[rows[0].scenario]}走廊信号时空图，种子 ${rows[0].seed}</title>`,
    '<g fill="#162536" font-family="sans-serif" font-size="13">',
    `<text x="20" y="27" font-size="20" font-weight="bold">${scenarioName[rows[0].scenario]}走廊 · 种子 ${rows[0].seed}</text>`,
    `<text x="20" y="53">相位：<tspan fill="${colors.main}">主路绿</tspan> / <tspan fill="${colors.side}">侧路绿</tspan> / <tspan fill="${colors.yellow}">黄灯</tspan> / <tspan fill="${colors['all-red']}">全红</tspan> · 折线：同一主路车辆 · 紫点：侧路车辆 · 虚线：预计绿灯起点</text>`];
  for (const [index, row] of rows.entries()) {
    const top = 85 + panelHeight * index;
    const y = node => top + 24 + nodes.get(node).index * 33;
    parts.push(`<text x="20" y="${top}" font-weight="bold">${policyName[row.policy]} · 完成 ${row.completed} / ${row.generated}</text>`);
    for (let time = 0; time <= duration; time += 30) {
      parts.push(`<line x1="${x(time)}" x2="${x(time)}" y1="${top + 12}" y2="${top + 105}" stroke="#d7dfe5"/>`,
        `<text x="${x(time)}" y="${top + 123}" text-anchor="middle">${time}</text>`);
    }
    for (const {node, name} of settings.corridors) parts.push(`<text x="20" y="${y(node) + 4}">${name} (${node})</text>`);
    for (const window of row.windows) {
      const mode = window.phase === 'green' ? window.axis === nodes.get(window.node).mainAxis ? 'main' : 'side' : window.phase;
      parts.push(`<rect x="${x(window.start)}" y="${y(window.node) - 7}" width="${x(window.end) - x(window.start)}" height="14" fill="${colors[mode]}"><title>${window.start}–${window.end} s · ${mode}${window.offsetDrift === null ? '' : ` · 偏差 ${window.offsetDrift} s`}</title></rect>`);
    }
    for (const window of row.windows) if (window.plannedStart !== null && window.plannedStart >= 0 && window.plannedStart <= duration) {
      const mark = x(window.plannedStart);
      parts.push(`<line x1="${mark}" x2="${mark}" y1="${y(window.node) - 11}" y2="${y(window.node) + 11}" stroke="#253745" stroke-dasharray="2 2"/>`);
    }
    const tracks = new Map();
    for (const point of row.passages) {
      const track = tracks.get(point.vehicleId) ?? [];
      track.push(point);
      tracks.set(point.vehicleId, track);
    }
    for (const track of tracks.values()) {
      const main = track[0].stream === 'main';
      if (main && track.length > 1) parts.push(`<polyline points="${track.map(point => `${x(point.time)},${y(point.node)}`).join(' ')}" fill="none" stroke="#1b2f43" opacity=".45"/>`);
      for (const point of track) parts.push(`<circle cx="${x(point.time)}" cy="${y(point.node)}" r="${main ? 2 : 2.8}" fill="${main ? '#1b2f43' : '#652777'}"><title>#${point.vehicleId} · ${point.time} s</title></circle>`);
    }
  }
  parts.push(`<text x="${width - 45}" y="${height - 4}" text-anchor="end">仿真时间 (s)</text></g></svg>`);
  return parts.join('\n') + '\n';
}

try {
  const {corridorScenarios, runCorridorResearch} = await server.ssrLoadModule('/src/corridorResearch.ts');
  const result = runCorridorResearch();
  const outputRoot = '.local/roadmap/CV-15';
  await mkdir(outputRoot, {recursive: true});
  const output = await mkdtemp(join(outputRoot, 'run-'));
  await writeFile(join(output, 'traces.json'), JSON.stringify(result, null, 2) + '\n');
  const csv = [columns.join(','), ...result.rows.map(row => columns.map(key => row[key] ?? '').join(','))];
  await writeFile(join(output, 'comparison.csv'), csv.join('\n') + '\n');
  for (const scenario of corridorScenarios) {
    const rows = result.rows.filter(row => row.scenario === scenario && row.seed === result.seeds[0]);
    await writeFile(join(output, `${scenario}.svg`), spaceTimeSvg(rows, result.settings));
  }
  const violations = result.rows.filter(row => row.clearanceViolations || row.invalidPassages || row.conservationErrors ||
    row.gapViolationFrames || row.conflictFrames);
  console.log(JSON.stringify({runs: result.rows.length, validated: result.rows.length - violations.length, output}, null, 2));
  if (violations.length) throw new Error(`${violations.length} runs failed a signal or simulation invariant. Inspect ${output}`);
} finally {
  await server.close();
}
