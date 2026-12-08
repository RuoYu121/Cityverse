import type {Point} from '../network';
import type {NetworkDefinition, NetworkNodeDef} from './types';

// Dense 10-column x 9-row (90 intersections) Guangzhou Zhujiang New Town CBD road network
// modeled after the uploaded map: Guangzhou Ave -> Huasui Rd -> Huaxia Rd ->
// Huacheng Square Central Axis (Zhujiang W/E) -> Xiancun Rd, intersected by Jinsui,
// Huacheng Ave (Metro Line 5), Huali Rd, and Linjiang Ave.
const colX = [-262, -208, -152, -92, -36, 10, 68, 124, 204, 260];
const rowZ = [-194, -150, -102, -54, -4, 48, 100, 148, 194];

const cellNames: string[][] = [
  ['越秀星汇云锦', '黄埔华明北', '礼顿北口', '天河中学北', '广州海关北', '富力君悦北', '全球通北', '花城汇北西', '妇儿中心', '珠江投资北'],
  ['南天北广场', '礼顿阳光西', '礼顿阳光大厦', '天河中学(高中)', '广发海关口', '富力君悦酒店', '广东全球通大厦', '花城汇北口', '珠江投资大厦', '高德置地秋北'],
  ['南天广场', '慢云双城公寓', '嘉裕北口', '嘉裕君玥公馆', '中华人民共和国广州海关', '浦发信用卡中心', '高德置地春北', '花城汇中庭', '珠江东路北', '高德置地秋广场'],
  ['名门北街', '建滔北广场', '华穗华明口', '南岳北街', '海关南广场', '华夏华明口', '春广场西', '花城汇南庭', '珠江东路中', '万联证券广场'],
  ['名门大厦', '建滔广场', '农行信贷中心', '南岳大厦', '广州海关南门', '珠江新城站(地铁)', '广州友谊商店北', '花城大道西口', '花城大道APM', '高德秋广场南'],
  ['远洋明珠北', '兴业银行北', '华穗华就口', '星辰大厦', '富力盈凯西', '富力盈凯广场', '广州友谊商店', '西塔IFC北', 'K11艺术中心北', '摩根大通大厦'],
  ['远洋明珠大厦', '兴业银行大厦', '华穗华利口', '华利星辰南', '富力中心西', '富力中心', 'IFC西门', '广州国际金融中心IFC', '周大福金融中心K11', 'K11东广场'],
  ['保利香槟西', '保利香槟花园', '华穗南广场', '华成嘉苑', '合景国际西', '合景国际金融广场', '第二少年宫', '花城南广场西', '广州图书馆西', '广州图书馆'],
  ['保利临江西', '临江香槟口', '华穗临江口', '合景临江口', '华夏临江口', '临江广场西', '少年宫临江口', '花城广场南门', '海心沙东桥', '临江冼村口'],
];

const nodeDefs: NetworkNodeDef[] = [];
const grid: number[][] = Array.from({length: 9}, () => Array(10).fill(-1));

for (let r = 0; r < 9; r++) {
  for (let c = 0; c < 10; c++) {
    const id = nodeDefs.length;
    // Authentic WNW->ESE tilt along Huacheng Ave (r=4), plus gentle organic curve on outer boulevards
    const zTilt = r === 4 ? -8 + (c / 9) * 18 : r === 3 ? -3 + (c / 9) * 8 : (c / 9 - 0.5) * 3;
    const xNudge = c === 0 ? (r - 4) * 0.6 : c === 9 ? (4 - r) * 0.6 : 0;
    nodeDefs.push({
      id,
      x: Math.round(colX[c] + xNudge),
      z: Math.round(rowZ[r] + zTilt),
      name: cellNames[r][c],
    });
    grid[r][c] = id;
  }
}

const at = (r: number, c: number) => grid[r][c];
const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// Superblocks and unbroken Huacheng Square central axial plaza (c7-c8 omits cross streets on r2, r3, r5, r6, r7)
const omitted = new Set<string>([
  pairKey(at(2, 7), at(2, 8)),
  pairKey(at(3, 7), at(3, 8)),
  pairKey(at(5, 7), at(5, 8)),
  pairKey(at(6, 7), at(6, 8)),
  pairKey(at(7, 7), at(7, 8)),
  // Tianhe High School superblock & GT Land Spring superblock
  pairKey(at(1, 3), at(2, 3)),
  pairKey(at(2, 6), at(3, 6)),
]);

const links: Array<[number, number]> = [];
for (let r = 0; r < 9; r++) {
  for (let c = 0; c < 10; c++) {
    if (c + 1 < 10) {
      const a = at(r, c);
      const b = at(r, c + 1);
      if (!omitted.has(pairKey(a, b))) links.push([a, b]);
    }
    if (r + 1 < 9) {
      const a = at(r, c);
      const b = at(r + 1, c);
      if (!omitted.has(pairKey(a, b))) links.push([a, b]);
    }
  }
}

// Primary CBD Boulevards: Huaxia Rd (c=5) & Huacheng Ave (r=4)
const expresswayLinks: string[] = [];
for (let r = 0; r < 8; r++) {
  const a = at(r, 5);
  const b = at(r + 1, 5);
  if (!omitted.has(pairKey(a, b))) expresswayLinks.push(`${a}-${b}`, `${b}-${a}`);
}
for (let c = 0; c < 9; c++) {
  const a = at(4, c);
  const b = at(4, c + 1);
  if (!omitted.has(pairKey(a, b))) expresswayLinks.push(`${a}-${b}`, `${b}-${a}`);
}

const heroNode = at(4, 5); // 珠江新城站(地铁)
const heroEast = at(4, 6); // 广州友谊商店北
const heroRoad = `${heroNode}-${heroEast}`;

export const zhujiangDefinition: NetworkDefinition = {
  id: 'zhujiang',
  label: '广州珠江新城 CBD',
  subtitle: '花城广场 · 西塔 IFC · 东塔 K11 · 90 路口高密路网',
  headingTitle: '珠江新城，气象万千',
  headingSub: '花城广场中轴双塔地标与高密度都会路网实时数字孪生。',
  version: 'zhujiang-cbd-v1',
  halfExtent: 315,
  nodes: nodeDefs,
  links,
  heroNode,
  heroRoad,
  incidentRoads: [heroRoad, `${heroEast}-${heroNode}`],
  incidentLabel: '花城大道（珠江新城段）',
  defaultRoute: [at(1, 0), at(7, 9)],
  expresswayLinks,
};

// Axial Huacheng Square civic plazas & geometric reflecting pools
export const HUACHENG_NORTH_POLY: Point[] = [
  {x: 132, z: -143},
  {x: 196, z: -143},
  {x: 196, z: -3},
  {x: 132, z: -5},
];

export const HUACHENG_SOUTH_POLY: Point[] = [
  {x: 132, z: 12},
  {x: 196, z: 15},
  {x: 196, z: 188},
  {x: 132, z: 188},
];

export const HUACHENG_POOLS: Point[][] = [
  [
    {x: 152, z: -124},
    {x: 176, z: -124},
    {x: 176, z: -84},
    {x: 152, z: -84},
  ],
  [
    {x: 152, z: -64},
    {x: 176, z: -64},
    {x: 176, z: -24},
    {x: 152, z: -24},
  ],
  [
    {x: 150, z: 36},
    {x: 178, z: 36},
    {x: 178, z: 88},
    {x: 150, z: 88},
  ],
  [
    {x: 150, z: 118},
    {x: 178, z: 118},
    {x: 178, z: 164},
    {x: 150, z: 164},
  ],
];

export const ZHUJIANG_GRID = {at, colX, rowZ};
