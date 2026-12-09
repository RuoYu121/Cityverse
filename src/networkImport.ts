import { organicNetworkSnapshot, type Point } from './network';

export const CORRIDOR_NETWORK_VERSION = 'organic-corridor-v1';
const geometryByRoad = organicNetworkSnapshot.edgeMap;
const corridorLinks = [[10, 11], [11, 12], [12, 13], [13, 14], [6, 11], [11, 16], [7, 12], [12, 17], [8, 13], [13, 18]];

type CorridorNode = Point & { id: number; name: string };
type CorridorEdge = { id: string; from: number; to: number; length: number; speed: number; line: [Point, Point] };
type CorridorTurn = { incoming: string; outgoing: string };
export type CorridorNetworkData = {
  id: 'cityverse-corridor';
  version: typeof CORRIDOR_NETWORK_VERSION;
  baseVersion: typeof organicNetworkSnapshot.version;
  units: 'm';
  nodes: CorridorNode[];
  edges: CorridorEdge[];
  turns: CorridorTurn[];
};

export function createCorridorNetwork(): CorridorNetworkData {
  const { nodes: orgNodes, names: orgNames, version: orgVersion } = organicNetworkSnapshot;
  const selected = new Set(corridorLinks.flat());
  const corridorEdges = corridorLinks.flatMap(([a, b]) => [[a, b], [b, a]].map(([from, to]): CorridorEdge => {
    const key = `${from}-${to}`;
    return { id: key, from, to, length: geometryByRoad.get(key)!.length, speed: 10,
      line: [{ x: orgNodes[from].x, z: orgNodes[from].z }, { x: orgNodes[to].x, z: orgNodes[to].z }] };
  }));
  return { id: 'cityverse-corridor', version: CORRIDOR_NETWORK_VERSION, baseVersion: orgVersion, units: 'm',
    nodes: orgNodes.filter(node => selected.has(node.id)).map(node => ({ ...node, name: orgNames[node.id] })),
    edges: corridorEdges,
    turns: corridorEdges.flatMap(incoming => corridorEdges.filter(outgoing =>
      incoming.to === outgoing.from && incoming.from !== outgoing.to).map(outgoing => ({ incoming: incoming.id, outgoing: outgoing.id }))),
  };
}

const knownCorridor = createCorridorNetwork();
const knownNodes = new Set(knownCorridor.nodes.map(node => node.id));
const knownEdges = new Set(knownCorridor.edges.map(edge => edge.id));
const turnKey = (incoming: string, outgoing: string) => `${incoming}>${outgoing}`;

function fail(field: string, reason: string): never {
  throw new Error(`network.json.${field}：${reason}`);
}

function record(input: unknown, field: string): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(field, '应为对象');
  return input as Record<string, unknown>;
}

function list(input: unknown, field: string, maximum: number): unknown[] {
  if (!Array.isArray(input) || input.length > maximum) fail(field, '应为在试点规模内的数组');
  return input;
}

export function loadCorridorNetwork(input: unknown) {
  const { nodes: orgNodes, version: orgVersion } = organicNetworkSnapshot;
  const raw = record(input, 'root');
  if (raw.id !== 'cityverse-corridor') fail('id', '未知的走廊');
  if (raw.version !== CORRIDOR_NETWORK_VERSION) fail('version', '不支持的走廊版本');
  if (raw.baseVersion !== orgVersion) fail('baseVersion', '基础几何版本不一致');
  if (raw.units !== 'm') fail('units', '坐标和道路长度须以米计');

  const nodeById = new Map<number, CorridorNode>();
  list(raw.nodes, 'nodes', knownNodes.size).forEach((value, index) => {
    const field = `nodes[${index}]`;
    const node = record(value, field);
    if (typeof node.id !== 'number' || !knownNodes.has(node.id) || nodeById.has(node.id)) fail(`${field}.id`, '须为走廊内唯一节点');
    const geometry = orgNodes[node.id];
    if (node.x !== geometry.x || node.z !== geometry.z) fail(field, '坐标与基础几何不一致');
    if (typeof node.name !== 'string' || !node.name.trim()) fail(`${field}.name`, '须填写节点名');
    nodeById.set(node.id, { ...geometry, name: node.name });
  });
  if ([11, 12, 13].some(id => !nodeById.has(id))) fail('nodes', '须包含 11、12、13 三个路口');

  const edgeById = new Map<string, CorridorEdge>();
  const outgoing = new Map<number, CorridorEdge[]>();
  list(raw.edges, 'edges', knownEdges.size).forEach((value, index) => {
    const field = `edges[${index}]`;
    const edge = record(value, field);
    if (typeof edge.id !== 'string' || !knownEdges.has(edge.id) || edgeById.has(edge.id)) fail(`${field}.id`, '须为走廊内唯一有向道路');
    const geometry = geometryByRoad.get(edge.id)!;
    const from = nodeById.get(geometry.from), to = nodeById.get(geometry.to);
    if (!from || !to || edge.from !== from.id || edge.to !== to.id) fail(field, '有向道路端点不匹配');
    if (edge.length !== geometry.length) fail(`${field}.length`, '长度与基础几何不一致');
    if (typeof edge.speed !== 'number' || !Number.isFinite(edge.speed) || edge.speed < 1 || edge.speed > 10) fail(`${field}.speed`, '限速须为 1–10 m/s');
    const line = list(edge.line, `${field}.line`, 2);
    if (line.length !== 2) fail(`${field}.line`, '试点道路由两个端点构成');
    const expected = [from, to].map(({ x, z }) => ({ x, z })) as [Point, Point];
    expected.forEach((point, i) => {
      const coordinate = record(line[i], `${field}.line[${i}]`);
      if (point.x !== coordinate.x || point.z !== coordinate.z) fail(`${field}.line[${i}]`, '坐标与道路端点不一致');
    });
    const accepted = { id: edge.id, from: from.id, to: to.id, line: expected, length: geometry.length, speed: edge.speed };
    edgeById.set(edge.id, accepted);
    const exits = outgoing.get(from.id) ?? [];
    exits.push(accepted);
    outgoing.set(from.id, exits);
  });
  if (!edgeById.size) fail('edges', '须提供至少一条有向道路');

  const turns = new Map<string, CorridorTurn>();
  list(raw.turns, 'turns', knownCorridor.turns.length).forEach((value, index) => {
    const field = `turns[${index}]`;
    const turn = record(value, field);
    const incoming = typeof turn.incoming === 'string' ? edgeById.get(turn.incoming) : undefined;
    const next = typeof turn.outgoing === 'string' ? edgeById.get(turn.outgoing) : undefined;
    if (!incoming || !next || incoming.to !== next.from || incoming.from === next.to) fail(field, '转向须由相接的有向道路组成');
    const key = turnKey(incoming.id, next.id);
    if (turns.has(key)) fail(field, '转向重复');
    turns.set(key, { incoming: incoming.id, outgoing: next.id });
  });

  const data: CorridorNetworkData = { id: 'cityverse-corridor', version: CORRIDOR_NETWORK_VERSION, baseVersion: orgVersion,
    units: 'm', nodes: [...nodeById.values()], edges: [...edgeById.values()], turns: [...turns.values()] };
  return {
    data,
    checkPath(path: number[], field: string) {
      if (path.length < 2 || !nodeById.has(path[0])) throw new Error(`${field}[0]：须为走廊节点，且路线至少有两点`);
      let previous: string | null = null;
      for (let i = 1; i < path.length; i++) {
        const key = `${path[i - 1]}-${path[i]}`;
        if (!edgeById.has(key) || (previous && !turns.has(turnKey(previous, key)))) throw new Error(`${field}[${i}]：道路或转向不可用`);
        previous = key;
      }
    },
    path(start: number, end: number, closed = new Set<string>()) {
      if (!nodeById.has(start) || !nodeById.has(end)) return [];
      const open = [{ nodes: [start], edge: '', cost: 0 }];
      const bestCost = new Map<string, number>();
      while (open.length) {
        open.sort((left, right) => right.cost - left.cost);
        const current = open.pop()!;
        if (current.edge && current.cost !== bestCost.get(current.edge)) continue;
        const node = current.nodes.at(-1)!;
        if (node === end) return current.nodes;
        for (const edge of outgoing.get(node) ?? []) {
          if (closed.has(edge.id) || (current.edge && !turns.has(turnKey(current.edge, edge.id)))) continue;
          const cost = current.cost + edge.length;
          if (cost >= (bestCost.get(edge.id) ?? Infinity)) continue;
          bestCost.set(edge.id, cost);
          open.push({ nodes: [...current.nodes, edge.to], edge: edge.id, cost });
        }
      }
      return [];
    },
  };
}
