import type {Point} from '../network';
import type {NetworkDefinition, NetworkNodeDef} from './types';

type Cell = {row: number; col: number; x: number; z: number; name: string};

// Coordinates mirror the uploaded Guangzhou Tianhe District (Zhujiang New Town / Zhujiang Park) map:
// North = -z (Huangpu / Jinsui Rd), South = +z (Huacheng Ave / Linjiang Ave / Pearl River),
// West = -x (Liede Ave & Liede Canal), East = +x (Machang Rd & Tancun / Nanguo Garden).
const cells: Cell[] = [
  // r0: Northern edge (Huangpu South / Xicun / Fortune Century / East Tianhe)
  {row: 0, col: 0, x: -204, z: -182, name: '猎德北立交'},
  {row: 0, col: 1, x: -146, z: -180, name: '冼村小学东'},
  {row: 0, col: 2, x: -86, z: -178, name: '高志大厦西'},
  {row: 0, col: 3, x: -22, z: -175, name: '越秀财富世纪'},
  {row: 0, col: 4, x: 40, z: -173, name: '东田大厦'},
  {row: 0, col: 5, x: 100, z: -170, name: '恒大珺睿'},
  {row: 0, col: 6, x: 162, z: -168, name: '联通新时空广场'},

  // r1: Hai'an Rd (Foreign Language School / Shipai / Telecom / Link Plaza)
  {row: 1, col: 0, x: -203, z: -136, name: '丹顿阳光大厦'},
  {row: 1, col: 1, x: -138, z: -134, name: '天河外国语学校'},
  {row: 1, col: 2, x: -82, z: -132, name: '誉峰北口'},
  {row: 1, col: 3, x: -20, z: -130, name: '石牌商住中心'},
  {row: 1, col: 4, x: 40, z: -127, name: '电信大厦'},
  {row: 1, col: 5, x: 100, z: -124, name: '天河领展广场'},
  {row: 1, col: 6, x: 162, z: -121, name: '裕景大厦'},
  {row: 1, col: 7, x: 206, z: -119, name: '领展东路北'},

  // r2: Jinsui Rd (Liede Canal bridge / Zhujiang Park North Gate / R&F Park 28)
  {row: 2, col: 0, x: -202, z: -92, name: '猎德金穗路口'},
  {row: 2, col: 1, x: -124, z: -90, name: '珠江别墅东桥'},
  {row: 2, col: 2, x: -74, z: -87, name: '中海观园南'},
  {row: 2, col: 3, x: -18, z: -84, name: '珠江公园北门'},
  {row: 2, col: 4, x: 40, z: -81, name: '华骏花园南'},
  {row: 2, col: 5, x: 100, z: -78, name: '富力公园28'},
  {row: 2, col: 6, x: 162, z: -74, name: '金穗东广场'},
  {row: 2, col: 7, x: 206, z: -71, name: '金穗路东口'},

  // r3: Mid-park side roads (Zhujiang Food Plaza on West / GF Securities on East)
  {row: 3, col: 0, x: -200, z: -30, name: '华夏银行西'},
  {row: 3, col: 1, x: -130, z: -26, name: '珠江道美食广场'},
  {row: 3, col: 5, x: 101, z: -20, name: '广发证券大厦'},
  {row: 3, col: 6, x: 162, z: -16, name: '马会北街'},

  // r4: Lower-park & Jiazi Garden / Xincheng Int'l notch
  {row: 4, col: 0, x: -198, z: 10, name: '猎德涌中段'},
  {row: 4, col: 1, x: -142, z: 12, name: '珠江道南口'},
  {row: 4, col: 4, x: 42, z: 16, name: '甲子花园北'},
  {row: 4, col: 5, x: 102, z: 20, name: '新城国际'},
  {row: 4, col: 6, x: 162, z: 23, name: '潭村北街'},

  // r5: Huacheng Ave & Metro Line 5 (Main East-West spine)
  {row: 5, col: 0, x: -197, z: 36, name: '猎德花城路口'},
  {row: 5, col: 1, x: -144, z: 40, name: '尚东柏悦府'},
  {row: 5, col: 2, x: -82, z: 45, name: '珠江颐德公馆'},
  {row: 5, col: 3, x: -20, z: 49, name: '珠江公园南门'},
  {row: 5, col: 4, x: 42, z: 54, name: '金碧华府北'},
  {row: 5, col: 5, x: 102, z: 58, name: '潭村枢纽(马场花城)'},
  {row: 5, col: 6, x: 162, z: 62, name: '地铁潭村站(马会)'},
  {row: 5, col: 7, x: 206, z: 65, name: '花城大道东'},

  // r6: Xingmin / Haifeng Rd (Liede Experimental School / Canton Place North / Nanguo School)
  {row: 6, col: 0, x: -196, z: 92, name: '猎德复建房5区'},
  {row: 6, col: 1, x: -146, z: 96, name: '猎德实验学校'},
  {row: 6, col: 2, x: -82, z: 100, name: '三亩尾广场'},
  {row: 6, col: 3, x: -20, z: 103, name: '广粤天地北'},
  {row: 6, col: 4, x: 42, z: 106, name: '今晨体育中心'},
  {row: 6, col: 5, x: 102, z: 109, name: '南国学校小学部'},
  {row: 6, col: 6, x: 162, z: 111, name: '南国学校中学部'},
  {row: 6, col: 7, x: 206, z: 113, name: '江月路北'},

  // r7: Haiyue Rd (Liang Ancestral Hall / Le Chateau / Riviera / Nanguo Hotel)
  {row: 7, col: 0, x: -195, z: 142, name: '梁氏宗祠西'},
  {row: 7, col: 1, x: -148, z: 146, name: '龙母庙东'},
  {row: 7, col: 2, x: -82, z: 149, name: '誉城苑社区'},
  {row: 7, col: 3, x: -20, z: 151, name: '广粤天地南'},
  {row: 7, col: 4, x: 42, z: 153, name: '海滨花园北区'},
  {row: 7, col: 5, x: 102, z: 155, name: '南国花园西'},
  {row: 7, col: 6, x: 162, z: 156, name: '南国酒店'},
  {row: 7, col: 7, x: 206, z: 157, name: '江月园'},

  // r8: Linjiang Ave (Pearl River Waterfront: Liede Paifang -> The Triumph -> Riviera -> The River)
  {row: 8, col: 0, x: -194, z: 186, name: '猎德临江口'},
  {row: 8, col: 1, x: -150, z: 189, name: '猎德牌坊广场'},
  {row: 8, col: 2, x: -82, z: 192, name: '誉城南岸'},
  {row: 8, col: 3, x: -20, z: 194, name: '凯旋新世界广粤尊府'},
  {row: 8, col: 4, x: 42, z: 194, name: '珠江新城海滨花园'},
  {row: 8, col: 5, x: 102, z: 194, name: '马场临江口'},
  {row: 8, col: 6, x: 162, z: 194, name: '汇悦台西'},
  {row: 8, col: 7, x: 206, z: 194, name: '平月园汇悦台'},
];

const grid: Record<string, number> = {};
const nodeDefs: NetworkNodeDef[] = cells.map((c, id) => {
  grid[`${c.row},${c.col}`] = id;
  return {id, x: c.x, z: c.z, name: c.name};
});

const at = (r: number, c: number) => grid[`${r},${c}`];

// Superblock / real-world T-junction exceptions:
// - (1,2)-(1,3): merges Shipai commercial / Zhonghai Guanyuan into a wider block
// - (6,3)-(7,3): merges Guangyue Tiandi (Canton Place) into one central courtyard retail plaza
const omittedPairs = new Set<string>([
  `${at(1, 2)}-${at(1, 3)}`,
  `${at(1, 3)}-${at(1, 2)}`,
  `${at(6, 3)}-${at(7, 3)}`,
  `${at(7, 3)}-${at(6, 3)}`,
]);

const linkSet = new Set<string>();
const links: Array<[number, number]> = [];
function connect(a: number | undefined, b: number | undefined) {
  if (a === undefined || b === undefined || a === b) return;
  const key = a < b ? `${a}-${b}` : `${b}-${a}`;
  if (omittedPairs.has(`${a}-${b}`) || linkSet.has(key)) return;
  linkSet.add(key);
  links.push(a < b ? [a, b] : [b, a]);
}

// Horizontal links along each row (connecting immediate existing neighbors when not crossing the park)
for (let r = 0; r <= 8; r++) {
  for (let c = 0; c < 7; c++) {
    const a = at(r, c);
    const b = at(r, c + 1);
    if (a !== undefined && b !== undefined) connect(a, b);
  }
}

// Vertical links along each column (allowing Machang Rd & c7 to span continuously across park/mall gaps)
for (let c = 0; c <= 7; c++) {
  let prev: number | undefined;
  for (let r = 0; r <= 8; r++) {
    const cur = at(r, c);
    if (cur === undefined) continue;
    // Do not bridge c2/c3 across Zhujiang Park (r2 -> r5) or c4 across NE park wing (r2 -> r4)
    const skipsPark =
      prev !== undefined &&
      ((c === 2 && r === 5) || (c === 3 && r === 5) || (c === 4 && r === 4));
    if (prev !== undefined && !skipsPark) {
      connect(prev, cur);
    }
    prev = cur;
  }
}

// Liede Avenue expressway edges (Col 0 from North to Linjiang Ave)
const expresswayLinks: string[] = [];
for (let r = 0; r < 8; r++) {
  const a = at(r, 0);
  const b = at(r + 1, 0);
  if (a !== undefined && b !== undefined) {
    expresswayLinks.push(`${a}-${b}`, `${b}-${a}`);
  }
}

const heroNode = at(5, 5)!; // 潭村枢纽(马场花城)
const westNeighbor = at(5, 4)!; // 金碧华府北 (on 花城大道)
const heroRoad = `${westNeighbor}-${heroNode}`;

export const tianheDefinition: NetworkDefinition = {
  id: 'tianhe',
  label: '广州天河中心区',
  subtitle: '珠江新城 · 珠江公园 · 猎德—马场路网',
  headingTitle: '广州天河，脉络尽显',
  headingSub: '珠江公园绿心、猎德涌与花城大道高密度路网实时数字孪生。',
  version: 'tianhe-cbd-v1',
  halfExtent: 255,
  nodes: nodeDefs,
  links,
  heroNode,
  heroRoad,
  incidentRoads: [heroRoad, `${heroNode}-${westNeighbor}`],
  incidentLabel: '花城大道（马场段）',
  defaultRoute: [at(2, 0)!, at(8, 7)!],
  expresswayLinks,
};

// Geographic landmarks derived directly from the grid above
export const TIANHE_PARK_POLY: Point[] = [
  {x: -120, z: -83},
  {x: 94, z: -72},
  {x: 95, z: 14},
  {x: 36, z: 11},
  {x: 36, z: 47},
  {x: -136, z: 34},
  {x: -124, z: -26},
];

export const TIANHE_KUAI_LV_LAKE: Point[] = [
  {x: -44, z: -48},
  {x: -14, z: -53},
  {x: 10, z: -42},
  {x: 16, z: -18},
  {x: 2, z: 2},
  {x: -28, z: 12},
  {x: -54, z: -3},
  {x: -58, z: -26},
];

export const TIANHE_NE_POND: Point[] = [
  {x: 42, z: -52},
  {x: 58, z: -48},
  {x: 62, z: -34},
  {x: 46, z: -29},
  {x: 36, z: -40},
];

// Winding Liede Canal centerline flowing N->S between Liede Ave (c0) and the Park/Liede blocks (c1)
export const TIANHE_CANAL_CENTERLINE: Point[] = [
  {x: -175, z: -204},
  {x: -175, z: -181},
  {x: -170, z: -135},
  {x: -158, z: -91},
  {x: -157, z: -58},
  {x: -165, z: -28},
  {x: -170, z: 11},
  {x: -171, z: 38},
  {x: -171, z: 94},
  {x: -172, z: 144},
  {x: -172, z: 188},
  {x: -172, z: 212},
];

// Left and right polygon ribbon around Liede Canal centerline for 2D/3D water surfaces
export const TIANHE_CANAL_POLY: Point[] = (() => {
  const halfW = 5.4;
  const left: Point[] = [];
  const right: Point[] = [];
  const pts = TIANHE_CANAL_CENTERLINE;
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    left.push({x: pts[i].x + nx * halfW, z: pts[i].z + nz * halfW});
    right.push({x: pts[i].x - nx * halfW, z: pts[i].z - nz * halfW});
  }
  return [...left, ...right.reverse()];
})();

// Bridge crossings where East-West roads (c0 -> c1) span Liede Canal
export const TIANHE_BRIDGE_ROWS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(r => {
  const a = nodeDefs[at(r, 0)!];
  const b = nodeDefs[at(r, 1)!];
  const cPt = TIANHE_CANAL_CENTERLINE.reduce((best, p) =>
    Math.abs(p.z - (a.z + b.z) / 2) < Math.abs(best.z - (a.z + b.z) / 2) ? p : best,
  );
  const t = Math.max(0.25, Math.min(0.75, (cPt.x - a.x) / (b.x - a.x)));
  return {
    row: r,
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
  };
});

export const TIANHE_GRID = {at};
