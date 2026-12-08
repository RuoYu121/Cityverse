import type {Point} from '../network';
import type {NetworkDefinition, NetworkNodeDef} from './types';
import {
  HUACHENG_AVE_KEYS,
  HUAXIA_SPINE_KEYS,
  pxToWorld,
  ROUNDABOUT_ISLAND_PX,
  TRACED_LINKS,
  TRACED_NODES,
  TRACED_PARK_LAWNS_PX,
  TRACED_POOLS_PX,
} from './zhujiangTrace';

const nodeByKey = new Map(TRACED_NODES.map((n, id) => [n.key, id]));

const nodeDefs: NetworkNodeDef[] = TRACED_NODES.map((n, id) => {
  const {x, z} = pxToWorld(n.px, n.py);
  return {id, x, z, name: n.name};
});

// Expressways / Primary Boulevards: Huaxia Rd (Metro Line 3 spine) & Huacheng Ave (Metro Line 5)
const expresswayLinks: string[] = [];
const hxSet = new Set(HUAXIA_SPINE_KEYS.map(k => nodeByKey.get(k)!));
const hcSet = new Set(HUACHENG_AVE_KEYS.map(k => nodeByKey.get(k)!));
for (const [a, b] of TRACED_LINKS) {
  if ((hxSet.has(a) && hxSet.has(b)) || (hcSet.has(a) && hcSet.has(b))) {
    expresswayLinks.push(`${a}-${b}`, `${b}-${a}`);
  }
}

const bidir = (aKey: string, bKey: string): [string, string] => {
  const a = nodeByKey.get(aKey)!;
  const b = nodeByKey.get(bKey)!;
  return [`${a}-${b}`, `${b}-${a}`];
};

const heroNode = nodeByKey.get('hx_hc')!; // 珠江新城站(地铁)
const heroEast = nodeByKey.get('me_hc')!; // 广州友谊商店北
const heroRoad = `${heroNode}-${heroEast}`;

export const zhujiangDefinition: NetworkDefinition = {
  id: 'zhujiang',
  label: '广州珠江新城 CBD',
  subtitle: '1:1 实景描图 · 花城广场 · 西塔 IFC · 东塔 K11',
  headingTitle: '珠江新城，气象万千',
  headingSub: '基于实景矢量化路网：礼顿环岛、倾斜花城大道与花城广场中轴实时孪生。',
  version: 'zhujiang-cbd-v1',
  halfExtent: 335,
  nodes: nodeDefs,
  links: TRACED_LINKS,
  heroNode,
  heroRoad,
  incidentRoads: [heroRoad, `${heroEast}-${heroNode}`],
  incidentLabel: '花城大道（珠江新城段）',
  closureCorridorRoads: [
    ...bidir('jy_hc', 'hx_hc'),
    ...bidir('hx_hc', 'me_hc'),
    ...bidir('me_hc', 'zw_hc'),
    ...bidir('zw_hc', 'ze_hc'),
    ...bidir('zw_4', 'zw_5'),
  ],
  warningCorridorRoads: [
    ...bidir('me_hc', 'zw_hc'),
    ...bidir('zw_hc', 'ze_hc'),
    ...bidir('hx_3', 'hx_hc'),
    ...bidir('hx_hc', 'hx_4'),
  ],
  defaultRoute: [nodeByKey.get('w_nt_w')!, nodeByKey.get('ee_7')!],
  expresswayLinks,
};

export const HUACHENG_LAWNS_WORLD: Point[][] = TRACED_PARK_LAWNS_PX.map(poly =>
  poly.map(([px, py]) => pxToWorld(px, py)),
);

export const HUACHENG_POOLS_WORLD: Point[][] = TRACED_POOLS_PX.map(poly =>
  poly.map(([px, py]) => pxToWorld(px, py)),
);

export const ROUNDABOUT_CENTER_WORLD = {
  ...pxToWorld(ROUNDABOUT_ISLAND_PX.cx, ROUNDABOUT_ISLAND_PX.cy),
  r: ROUNDABOUT_ISLAND_PX.r * 0.56,
};

export const HUACHENG_AXIS_NORTH_WORLD: Point[] = [
  pxToWorld(708, 122),
  pxToWorld(906, 134),
  pxToWorld(916, 366),
  pxToWorld(696, 344),
];

export const HUACHENG_AXIS_SOUTH_WORLD: Point[] = [
  pxToWorld(698, 360),
  pxToWorld(912, 380),
  pxToWorld(884, 674),
  pxToWorld(728, 674),
];
