import {computeParcels, type Surface} from '../cityLayout';
import type {Kind, Part} from '../cityModels';
import {centroid, pointInPolygon, polygonArea, segmentDistance, segmentsCross, type FittedSite} from '../geometry';
import type {Point} from '../network';
import {
  tianheDefinition,
  TIANHE_BRIDGE_ROWS,
  TIANHE_CANAL_CENTERLINE,
  TIANHE_CANAL_POLY,
  TIANHE_KUAI_LV_LAKE,
  TIANHE_NE_POND,
  TIANHE_PARK_POLY,
} from './tianheNetwork';
import type {CitySceneData} from './types';

const C = {
  stone: '#dcd8cb',
  light: '#eeeae0',
  edge: '#b8bdb2',
  glass: '#3a7f90',
  steel: '#3e5460',
  plinth: '#2b3c46',
  paving: '#8d9c92',
  path: '#c6baa2',
  gold: '#c4a46a',
  wood: '#a6825c',
  heritageRed: '#9e433d',
  metroRed: '#d14c52',
};

export function buildTianheScene(): CitySceneData {
  const netNodes = tianheDefinition.nodes.map(n => ({id: n.id, x: n.x, z: n.z}));
  const netEdges = tianheDefinition.links.flatMap(([a, b]) =>
    [
      [a, b],
      [b, a],
    ].map(([from, to]) => {
      const dx = netNodes[to].x - netNodes[from].x;
      const dz = netNodes[to].z - netNodes[from].z;
      const length = Math.hypot(dx, dz);
      return {from, to, key: `${from}-${to}`, length, dx: dx / length, dz: dz / length};
    }),
  );
  const netOutgoing = netNodes.map(n => netEdges.filter(e => e.from === n.id));
  const netRadii = netOutgoing.map(list => {
    if (list.length < 2) return 6;
    let angle = Math.PI;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        angle = Math.min(
          angle,
          Math.acos(Math.max(-1, Math.min(1, list[i].dx * list[j].dx + list[i].dz * list[j].dz))),
        );
      }
    }
    return Math.min(12, Math.max(6, 4.7 / Math.tan(angle / 2)));
  });

  const roadByKey = new Map(netEdges.map(e => [e.key, e]));
  const lanePt = (from: number, to: number, p: number): Point => {
    const a = netNodes[from];
    const e = roadByKey.get(`${from}-${to}`)!;
    return {x: a.x + e.dx * e.length * p - e.dz * 1.8, z: a.z + e.dz * e.length * p + e.dx * 1.8};
  };
  const stopP = (from: number, to: number) => 1 - netRadii[to] / roadByKey.get(`${from}-${to}`)!.length;

  const districtModels: Record<Kind, Part[]> = {
    box: [],
    stone: [],
    glass: [],
    asphalt: [],
    asphaltDisc: [],
    glow: [],
    glowCool: [],
    lamp: [],
    beacon: [],
    cylinder: [],
    glassCylinder: [],
    cone: [],
    sphere: [],
    foliageWarm: [],
    water: [],
    canopy: [],
    arch: [],
  };
  const terrainOutline: Point[] = [
    {x: -222, z: -198},
    {x: 222, z: -186},
    {x: 224, z: 205},
    {x: -214, z: 205},
  ];
  const citySurfaces: Surface[] = [
    {points: terrainOutline, top: -0.08, depth: 4.5, color: '#283d45', kind: 'terrain'},
    {points: terrainOutline, top: 0.04, depth: 0.15, color: '#6b7d6c', kind: 'grass'},
  ];
  const buildingFootprints: Array<{parcelId: number; points: Point[]}> = [];

  const add = (kind: Kind, x: number, y: number, z: number, w: number, h: number, d: number, color: string, ry = 0, rx = 0, rz = 0) => {
    districtModels[kind].push({p: [x, y, z], s: [w, h, d], color, ry, rx, rz});
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.stone, ry = 0) =>
    add('box', x, y, z, w, h, d, c, ry);
  const stone = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.stone, ry = 0) =>
    add('stone', x, y, z, w, h, d, c, ry);
  const glass = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.glass, ry = 0) =>
    add('glass', x, y, z, w, h, d, c, ry);
  const glow = (x: number, y: number, z: number, w: number, h: number, d: number, c = '#ffdba4', ry = 0) =>
    add('glow', x, y, z, w, h, d, c, ry);
  const glowCool = (x: number, y: number, z: number, w: number, h: number, d: number, c = '#d7f1ff', ry = 0) =>
    add('glowCool', x, y, z, w, h, d, c, ry);
  const beacon = (x: number, y: number, z: number, r = 0.32, c = '#ff5f6d') =>
    add('beacon', x, y, z, r, r, r, c);
  const cylinder = (x: number, y: number, z: number, r: number, h: number, c = C.stone) =>
    add('cylinder', x, y, z, r, h, r, c);
  const line = (a: Point, b: Point, width: number, height: number, y: number, color: string, kind: 'box' | 'glow' = 'box') => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.05) return;
    add(kind, (a.x + b.x) / 2, y, (a.z + b.z) / 2, width, height, length, color, Math.atan2(b.x - a.x, b.z - a.z));
  };
  const tree = (x: number, z: number, size = 1, variant = 0) => {
    cylinder(x, 1.3 * size + 0.65, z, 0.18 * size, 2.6 * size, '#6f5c49');
    if (variant % 4 === 0) {
      add('cone', x, 3.1 * size + 0.65, z, 1.5 * size, 4.0 * size, 1.5 * size, '#3f7665');
      add('cone', x, 4.35 * size + 0.65, z, 1.0 * size, 2.8 * size, 1.0 * size, '#5b9074');
    } else if (variant % 5 === 0) {
      add('foliageWarm', x, 3.15 * size + 0.65, z, 1.65 * size, 2.0 * size, 1.5 * size, '#c7a468');
      add('foliageWarm', x + 0.4 * size, 4.0 * size, z - 0.35 * size, 1.1 * size, 1.3 * size, 1.1 * size, '#dabf83');
    } else {
      add('sphere', x, 3.15 * size + 0.65, z, 1.6 * size, 2.0 * size, 1.5 * size, variant % 2 ? '#6d9973' : '#458367');
      add('sphere', x - 0.55 * size, 3.95 * size, z + 0.35 * size, 1.2 * size, 1.35 * size, 1.15 * size, '#88ab7e');
    }
  };
  const planter = (x: number, z: number, w = 3, d = 3) => {
    stone(x, 0.82, z, w, 0.55, d, C.edge);
    box(x, 1.12, z, w - 0.4, 0.1, d - 0.4, '#435f4e');
  };
  const bench = (x: number, z: number, ry = 0) => {
    stone(x, 0.9, z, 3.2, 0.45, 0.75, C.wood, ry);
    box(x, 1.4, z + 0.25, 3.2, 0.6, 0.12, C.wood, ry);
  };
  const lamp = (x: number, z: number, ry = 0, tall = false) => {
    const h = tall ? 6.8 : 5.4;
    box(x, 0.6 + h / 2, z, 0.13, h, 0.13, C.steel);
    box(x, 0.6 + h + 0.06, z, 1.25, 0.12, 0.36, C.steel, ry);
    add('lamp', x, 0.6 + h - 0.04, z, 1.0, 0.08, 0.28, '#ffe2ad', ry);
  };
  const pergola = (x: number, z: number, w = 9, d = 7, ry = 0) => {
    for (const dx of [-w / 2 + 0.4, w / 2 - 0.4])
      for (const dz of [-d / 2 + 0.4, d / 2 - 0.4]) box(x + dx, 2.45, z + dz, 0.22, 3.7, 0.22, C.wood, ry);
    for (let dx = -w / 2; dx <= w / 2; dx += 1.2) box(x + dx, 4.4, z, 0.26, 0.32, d, C.wood, ry);
  };
  const roofGarden = (x: number, z: number, y: number, w: number, d: number) => {
    box(x, y, z, w, 0.25, d, '#75926b');
    for (const dx of [-w / 2, w / 2]) box(x + dx, y + 0.38, z, 0.18, 0.62, d + 0.35, C.light);
    for (const dz of [-d / 2, d / 2]) box(x, y + 0.38, z + dz, w + 0.35, 0.62, 0.18, C.light);
  };
  const distToNearestEdge = (p: Point) =>
    netEdges.reduce((best, e) => {
      const a = netNodes[e.from];
      const b = netNodes[e.to];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      return Math.min(best, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz));
    }, Infinity);
  const roadClear = (p: Point, radius = 1) => distToNearestEdge(p) > 5.3 + radius;

  const isFootprintClear = (corners: Point[], minClear = 8.1) =>
    corners.every((_, i) =>
      netEdges.every(e => segmentDistance(corners[i], corners[(i + 1) % 4], netNodes[e.from], netNodes[e.to]) > minClear),
    );

  // Sculpted urban skyscrapers & architectural archetypes
  function office(x: number, z: number, w: number, d: number, h: number, base = 1.1, tint = C.glass) {
    stone(x, base + 0.35, z, w + 0.4, 0.7, d + 0.4, C.plinth);
    glass(x, base + h / 2, z, w, h, d, tint);
    for (let yy = base + 2.2; yy < base + h; yy += 3.2) {
      box(x, yy, z, w + 0.2, 0.14, d + 0.2, C.edge);
      for (let k = 0; k < Math.floor(w / 2.2); k++) {
        const dx = -w / 2 + 1.1 + k * 2.2;
        if ((k + Math.round(yy)) % 4 === 0)
          for (const s of [-1, 1]) glow(x + dx, yy + 1, z + s * (d / 2 + 0.05), 1.2, 1.45, 0.035, '#f5d79e');
        else if ((k * 2 + Math.round(yy)) % 7 === 0)
          for (const s of [-1, 1]) glowCool(x + dx, yy + 1, z + s * (d / 2 + 0.05), 1.1, 1.35, 0.035, '#d2eefc');
      }
      for (let k = 0; k < Math.floor(d / 2.2); k++) {
        const dz = -d / 2 + 1.1 + k * 2.2;
        if ((k + Math.round(yy)) % 5 === 0)
          for (const s of [-1, 1]) glow(x + s * (w / 2 + 0.05), yy + 1, z + dz, 0.035, 1.45, 1.2, '#f5d79e');
        else if ((k * 3 + Math.round(yy)) % 7 === 0)
          for (const s of [-1, 1]) glowCool(x + s * (w / 2 + 0.05), yy + 1, z + dz, 0.035, 1.35, 1.1, '#d2eefc');
      }
    }
    stone(x, base + h + 0.2, z, w + 0.45, 0.45, d + 0.45, C.light);
    stone(x, base + h + 1.0, z, w * 0.36, 1.4, d * 0.36, C.steel);
    if (h >= 22) {
      for (const s of [-1, 1]) {
        glowCool(x, base + h + 0.45, z + s * (d / 2 + 0.16), w * 0.8, 0.16, 0.05, '#c7ecff');
        glowCool(x + s * (w / 2 + 0.16), base + h + 0.45, z, 0.05, 0.16, d * 0.8, '#c7ecff');
      }
      cylinder(x, base + h + 2.8, z, 0.09, 2.4, C.steel);
      beacon(x, base + h + 4.1, z, 0.24);
    }
  }

  function residentialTower(x: number, z: number, w: number, d: number, h: number, tone: string) {
    stone(x, 1.0, z, w + 0.35, 0.7, d + 0.35, C.plinth);
    stone(x, 1.1 + h / 2, z, w, h, d, tone);
    for (let y = 3.6; y < h + 0.5; y += 3.1) {
      for (const front of [-1, 1]) {
        glass(x, y, z + front * (d / 2 + 0.03), w * 0.76, 1.8, 0.08, '#55878f');
        stone(x, y - 0.9, z + front * (d / 2 + 0.6), w * 0.92, 0.2, 1.3, C.light);
        glass(x, y - 0.32, z + front * (d / 2 + 1.15), w * 0.88, 0.65, 0.07, '#75b2be');
        if (Math.round(y) % 6 === 0) glow(x, y + 0.1, z + front * (d / 2 + 0.08), w * 0.38, 1.1, 0.04, '#ffdda3');
      }
    }
    roofGarden(x, z, h + 1.15, w * 0.78, d * 0.78);
  }

  // Hero Landmark 1: 广发证券大厦 (GF Securities Supertall)
  function gfTower(x: number, z: number) {
    stone(x, 2.2, z, 24, 3.6, 22, C.plinth);
    glass(x, 2.2, z + 11.1, 20, 2.8, 0.12, '#629ca8');
    glow(x, 2.1, z + 11.2, 16, 0.4, 0.08, '#ffdca3');
    office(x, z, 15, 13, 48, 3.8, '#366f82');
    // Setback upper shaft & glowing diagonal vertical sky-ribs
    office(x - 1, z, 11.5, 10, 18, 51.8, '#4f8ea1');
    glass(x - 1, 71.5, z, 8.6, 3.8, 7.6, '#76bac8');
    stone(x - 1, 73.6, z, 9.0, 0.45, 8.0, C.light);
    for (const dx of [-5.8, 5.8]) glowCool(x + dx, 36, z + 6.7, 0.22, 62, 0.12, '#9ce4ff');
    cylinder(x - 1, 77.5, z, 0.18, 7.6, C.steel);
    beacon(x - 1, 81.6, z, 0.36);
  }

  // Hero Landmark 2: 广州天河领展广场 (Link Plaza Tianhe)
  function linkPlaza(x: number, z: number) {
    stone(x, 3.0, z, 26, 4.8, 22, '#e6e2d5');
    glass(x, 3.0, z + 11.1, 22, 3.6, 0.14, '#508998');
    glow(x, 4.5, z + 11.2, 18, 0.35, 0.08, '#ffe0a8');
    add('canopy', x, 6.2, z, 14, 2.6, 16, '#84c5d1');
    office(x - 7, z - 4, 9, 9, 29, 5.4, '#447d8e');
    office(x + 7, z - 4, 9, 9, 23, 5.4, '#5a94a2');
    roofGarden(x + 1, z + 5, 5.5, 18, 6);
  }

  // Hero Landmark 3: 广粤天地 (Canton Place Open Courtyard Retail Plaza)
  function cantonPlace(x: number, z: number) {
    stone(x, 0.8, z, 28, 0.5, 28, '#c6bba5');
    add('water', x, 1.08, z, 8.5, 0.18, 8.5, '#358899');
    glowCool(x, 1.18, z, 7.2, 0.06, 7.2, '#7ce4e0');
    for (const [bx, bz, w, d] of [
      [-9, -9, 9, 7],
      [9, -9, 9, 7],
      [-9, 9, 9, 7],
      [9, 9, 9, 7],
    ] as const) {
      stone(x + bx, 2.8, z + bz, w, 4.0, d, C.light);
      glass(x + bx, 2.5, z + bz + (bz > 0 ? -d / 2 - 0.05 : d / 2 + 0.05), w * 0.82, 2.4, 0.1, '#4c8694');
      glow(x + bx, 4.2, z + bz + (bz > 0 ? -d / 2 - 0.12 : d / 2 + 0.12), w * 0.72, 0.25, 0.08, '#ffdca0');
    }
    pergola(x, z - 9, 8, 5);
    pergola(x, z + 9, 8, 5);
    for (const [tx, tz] of [
      [-12, 0],
      [12, 0],
      [-4, -12],
      [4, 12],
    ])
      tree(x + tx, z + tz, 0.85, tx + tz);
  }

  // Hero Landmark 4: 汇悦台 / 海滨花园 (Riverfront Curved Luxury Residences)
  function riverfrontResidences(x: number, z: number, index: number) {
    for (const side of [-1, 1]) {
      const tx = x + side * 6.8;
      const h = side === -1 ? 34 : 28;
      add('glassCylinder', tx, 1 + h / 2, z, 5.1, h, 6.2, '#4b8a99');
      for (let y = 3.5; y < h; y += 3.2) {
        cylinder(tx, y, z, 5.28, 0.15, C.light);
        if (Math.round(y) % 6 === 0) glow(tx, y + 0.9, z + 5.9, 2.8, 1.1, 0.1, '#ffdda6');
      }
      cylinder(tx, h + 1.2, z, 5.3, 0.4, C.light);
      beacon(tx, h + 1.8, z, 0.22);
    }
    box(x, 0.85, z + 9, 22, 0.12, 5, C.path);
    tree(x, z + 9, 0.9, index);
  }

  // Hero Landmark 5: 猎德牌坊 + 梁氏宗祠 / 龙母庙 (Lingnan Heritage Courtyard)
  function heritageLiede(x: number, z: number) {
    stone(x, 0.85, z, 24, 0.5, 22, '#c8beaa');
    // Main Ancestral Hall with pitched dark-charcoal eaves & vermilion pillars
    stone(x, 2.8, z - 4, 15, 3.6, 9, '#ebe5d5');
    for (let dx = -6; dx <= 6; dx += 3) cylinder(x + dx, 2.8, z + 0.8, 0.24, 3.5, C.heritageRed);
    box(x, 5.2, z - 4, 17, 1.1, 11, '#36454c');
    box(x, 6.0, z - 4, 13, 0.8, 7.5, '#2b3940');
    glow(x, 2.3, z + 0.6, 9, 0.35, 0.15, '#ffd894');
    // Ceremonial Liede Paifang archway facing Linjiang Ave
    for (const px of [-4.5, -1.6, 1.6, 4.5]) stone(x + px, 3.3, z + 8.5, 0.45, 5.2, 0.45, '#e2ddd0');
    box(x, 5.2, z + 8.5, 11.2, 0.75, 0.95, '#3b4e57');
    box(x, 6.0, z + 8.5, 7.2, 0.65, 0.8, C.heritageRed);
    for (const tx of [-9.5, 9.5]) tree(x + tx, z + 6, 0.9, tx);
  }

  // Hero Landmark 6: Campus / Sports Stadium (`天河外国语`, `猎德实验学校`, `今晨体育`, `南国学校`)
  function sportsCampus(x: number, z: number, hasBuilding = true) {
    stone(x, 0.75, z, 26, 0.25, 24, '#c7c1b0');
    // Terracotta running track oval + emerald soccer pitch
    cylinder(x + 3.5, 0.92, z + 2, 8.2, 0.14, '#b86852');
    cylinder(x + 3.5, 0.98, z + 2, 6.2, 0.14, '#4e8c67');
    box(x + 3.5, 1.06, z + 2, 0.1, 0.04, 10.5, '#e8efe8');
    if (hasBuilding) {
      stone(x - 8, 4.6, z - 2, 6.8, 7.6, 20, C.light);
      for (const y of [3.2, 6.2]) glass(x - 4.5, y, z - 2, 0.12, 1.6, 17.5, '#558c99');
    } else {
      add('canopy', x - 8, 2.6, z + 2, 4.5, 3.2, 15, '#72a8b2');
    }
    tree(x - 10, z + 10, 0.85, 2);
    tree(x + 11, z - 9, 0.85, 3);
  }

  // 1. Place Zhujiang Park + Kuailv Lake + Baozhu Pavilion + Waterfall + Paths
  citySurfaces.push({points: TIANHE_PARK_POLY, top: 0.56, depth: 0.42, color: '#6b8e68', kind: 'grass'});
  citySurfaces.push({points: TIANHE_KUAI_LV_LAKE, top: 0.60, depth: 0.14, color: '#2b8494', kind: 'water'});
  citySurfaces.push({points: TIANHE_NE_POND, top: 0.60, depth: 0.14, color: '#2f8a99', kind: 'water'});
  // Stone lakeside rims & winding central paths inside Zhujiang Park
  for (let i = 0; i < TIANHE_KUAI_LV_LAKE.length; i++) {
    const a = TIANHE_KUAI_LV_LAKE[i];
    const b = TIANHE_KUAI_LV_LAKE[(i + 1) % TIANHE_KUAI_LV_LAKE.length];
    line(a, b, 1.25, 0.24, 0.58, '#c2bda6');
  }
  const parkPaths: Array<[Point, Point]> = [
    [{x: -18, z: -78}, {x: -14, z: -50}],
    [{x: -16, z: 4}, {x: -20, z: 44}],
    [{x: -120, z: -26}, {x: -55, z: -18}],
    [{x: 15, z: -22}, {x: 90, z: -20}],
    [{x: -95, z: -60}, {x: -28, z: -52}],
    [{x: 15, z: -52}, {x: 68, z: -55}],
  ];
  for (const [pa, pb] of parkPaths) line(pa, pb, 2.3, 0.14, 0.62, C.path);
  // Central islet inside Kuailv Lake
  cylinder(-26, 0.66, -22, 6.2, 0.45, '#6e946c');
  tree(-26, -22, 0.95, 0);
  // 跨湖拱桥 (Arched Timber-Stone Bridge)
  stone(-12, 1.15, -24, 2.8, 0.35, 19, C.wood, 0.35);
  glow(-12, 1.35, -24, 2.9, 0.08, 18.5, '#ffdfa8', 0.35);
  // 抱珠楼 (Baozhu Pavilion - multi-tiered Lingnan landmark)
  stone(4, 1.0, -34, 11, 0.8, 11, C.stone);
  stone(4, 3.0, -34, 7.6, 3.4, 7.6, '#ece5d3');
  glow(4, 2.7, -34, 8.0, 1.1, 8.0, '#ffda98');
  add('cone', 4, 5.6, -34, 7.2, 2.1, 7.2, '#354852');
  stone(4, 6.9, -34, 4.6, 2.0, 4.6, '#ece5d3');
  add('cone', 4, 8.6, -34, 4.8, 1.9, 4.8, C.heritageRed);
  // 积石飞泉 (Rockery Waterfall)
  stone(14, 2.2, -14, 7.5, 3.4, 6.0, '#858d88', 0.4);
  stone(12, 3.6, -15, 4.4, 2.8, 4.0, '#757d78', 0.2);
  glowCool(11, 2.1, -13, 1.4, 2.8, 0.25, '#72ecf0', 0.4);
  // 同乐园 & 惜荫亭
  pergola(-64, -54, 10, 7);
  bench(-64, -46);
  lamp(-58, -50, 0);
  stone(66, 1.0, -14, 8, 0.65, 8, C.stone);
  box(66, 3.1, -14, 5.4, 3.2, 5.4, C.wood);
  add('cone', 66, 5.5, -14, 5.2, 1.8, 5.2, '#41555e');
  glow(66, 3.0, -14, 5.7, 0.5, 5.7, '#ffe0a6');
  // Dense organic park tree canopy
  const parkCentroid = centroid(TIANHE_PARK_POLY);
  void parkCentroid;
  for (let px = -118; px <= 88; px += 15) {
    for (let pz = -72; pz <= 38; pz += 14) {
      const pt = {x: px + ((pz * 7) % 5), z: pz + ((px * 3) % 5)};
      if (
        !pointInPolygon(pt, TIANHE_PARK_POLY) ||
        pointInPolygon(pt, TIANHE_KUAI_LV_LAKE) ||
        pointInPolygon(pt, TIANHE_NE_POND) ||
        !roadClear(pt, 3.2) ||
        Math.hypot(pt.x - 4, pt.z + 34) < 9 ||
        Math.hypot(pt.x - 66, pt.z + 14) < 8
      ) {
        continue;
      }
      if ((Math.round(px + pz) & 1) === 0) {
        tree(pt.x, pt.z, 0.85 + (Math.abs(px + pz) % 4) * 0.1, Math.abs(px * 3 + pz));
      }
      if (Math.abs(px) % 30 === 0 && Math.abs(pz) % 28 === 0) lamp(pt.x + 2.2, pt.z);
    }
  }

  // 2. Liede Canal waterway + embankments + bridges
  citySurfaces.push({points: TIANHE_CANAL_POLY, top: 0.14, depth: 0.45, color: '#297c8e', kind: 'water'});
  for (let i = 0; i < TIANHE_CANAL_CENTERLINE.length - 1; i++) {
    const a = TIANHE_CANAL_CENTERLINE[i];
    const b = TIANHE_CANAL_CENTERLINE[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const side of [-1, 1]) {
      line(
        {x: a.x + nx * side * 5.9, z: a.z + nz * side * 5.9},
        {x: b.x + nx * side * 5.9, z: b.z + nz * side * 5.9},
        1.1,
        0.55,
        0.26,
        '#c2baa4',
      );
      const mid = {x: (a.x + b.x) / 2 + nx * side * 8.0, z: (a.z + b.z) / 2 + nz * side * 8.0};
      if (roadClear(mid, 2.2)) {
        tree(mid.x, mid.z, 0.85, i + (side > 0 ? 1 : 0));
        if (i % 2 === 0 && side === 1) lamp(mid.x - nx * 1.6, mid.z - nz * 1.6, Math.atan2(nx, nz));
      }
    }
  }
  for (const br of TIANHE_BRIDGE_ROWS) {
    // Bridge parapets & warm edge light markers framing Liede Canal crossings
    for (const side of [-1, 1]) {
      const ox = Math.cos(br.yaw) * side * 5.1;
      const oz = -Math.sin(br.yaw) * side * 5.1;
      stone(br.x + ox, 0.72, br.z + oz, 0.48, 0.88, 12.6, '#d9d4c4', br.yaw);
      glow(br.x + ox, 1.2, br.z + oz, 0.16, 0.1, 10.6, '#ffdfa8', br.yaw);
    }
  }

  // 3. Compute parcels & place landmark / block architecture across Tianhe
  const parcels = computeParcels(netNodes, netEdges, netOutgoing);
  for (const p of parcels) {
    const isParkParcel = polygonArea(p.points) > 14000 && p.center.z < 30 && p.center.x > -110 && p.center.x < 95;
    if (isParkParcel) continue;

    if (p.curb.length) citySurfaces.push({points: p.curb, top: 0.48, depth: 0.35, color: '#b5b8a6', kind: 'paving'});
    if (p.interior.length) {
      const greenParcel = p.center.x > -90 && p.center.x < 85 && p.center.z > 65 && p.center.z < 125;
      citySurfaces.push({
        points: p.interior,
        top: 0.6,
        depth: 0.14,
        color: greenParcel ? '#73916e' : '#8c9b8f',
        kind: greenParcel ? 'grass' : 'paving',
      });
    }

    // Place primary building if a fitted site clears all roads by > 7.8m
    const placeModelInSite = (site: FittedSite, builder: (scale: number) => void) => {
      const scale = Math.min(1.18, site.width / 30, site.depth / 30);
      if (scale < 0.34) return;
      const side = Math.min(site.width, site.depth) * 0.92;
      const c = Math.cos(site.angle);
      const s = Math.sin(site.angle);
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([dx, dz]) => ({
        x: site.x + ((dx * c - dz * s) * side) / 2,
        z: site.z + ((dx * s + dz * c) * side) / 2,
      }));
      if (!isFootprintClear(corners, 7.9)) return;

      const starts = Object.fromEntries(
        Object.entries(districtModels).map(([k, arr]) => [k, arr.length]),
      ) as Record<Kind, number>;
      builder(scale);
      const hScale = Math.max(0.68, Math.sqrt(scale));
      for (const k of Object.keys(districtModels) as Kind[]) {
        for (let i = starts[k]; i < districtModels[k].length; i++) {
          const part = districtModels[k][i];
          const px = part.p[0] * scale;
          const pz = part.p[2] * scale;
          part.p = [site.x + px * c - pz * s, part.p[1] * hScale + 0.08, site.z + px * s + pz * c];
          part.s = [part.s[0] * scale, part.s[1] * hScale, part.s[2] * scale];
          part.yaw = -site.angle + (part.ry ?? 0);
        }
      }
      if (Math.min(site.width, site.depth) >= 10) {
        buildingFootprints.push({parcelId: p.id, points: corners});
      }
    };

    const {x: cx, z: cz} = p.center;
    if (p.site) {
      placeModelInSite(p.site, () => {
        if (cx > 110 && cx < 155 && cz > -65 && cz < 15) {
          // 广发证券大厦
          gfTower(0, 0);
        } else if (cx > 105 && cx < 160 && cz < -82 && cz > -128) {
          // 天河领展广场
          linkPlaza(0, 0);
        } else if (cx > -80 && cx < 38 && cz > 95 && cz < 155 && p.area > 3500) {
          // 广粤天地中央广场
          cantonPlace(0, 0);
        } else if (cx > -195 && cx < -145 && cz > 110) {
          // 猎德牌坊 + 梁氏宗祠 / 龙母庙
          heritageLiede(0, 0);
        } else if ((cx > -142 && cx < -85 && cz < -125 && cz > -175) || (cx > 50 && cx < 110 && cz > 65 && cz < 115) || (cx > 10 && cx < 75 && cz > 60 && cz < 110)) {
          // 天河外国语 / 南国学校 / 今晨体育中心
          sportsCampus(0, 0, cx < 10 || cx > 75);
        } else if (cz > 152 && cx > -40) {
          // 汇悦台 / 凯旋新世界 / 珠江新城海滨花园
          riverfrontResidences(0, 0, p.id);
        } else if (cx > 115 && cz > -65 && cz < 62) {
          // 马会家居大商业体 + 5号线潭村站光影入口
          stone(0, 4.4, 0, 26, 7.6, 22, '#ddd9cc');
          glass(0, 4.5, 11.1, 22, 5.2, 0.14, '#4e8a99');
          glow(0, 2.2, 11.2, 14, 0.55, 0.1, C.metroRed);
          add('canopy', 0, 8.6, 0, 16, 1.4, 18, '#72adb6');
        } else if (cz < -85) {
          // Northern Tianhe CBD skyline (越秀财富世纪 / 东田大厦 / 恒大珺睿 / 电信大厦 / 联通广场)
          const h1 = 28 + ((p.id * 7) % 24);
          const h2 = 19 + ((p.id * 5) % 16);
          office(-5.5, -2, 11, 13, h1, 1.2, p.id % 2 ? '#3a7587' : '#4a8596');
          office(7.0, 2.5, 10, 11, h2, 1.2, '#5a939c');
        } else if (cx < -145) {
          // Western Liede Canal band (丹顿阳光 / 华夏银行 / 珠江道美食 / 复建房5区)
          if (cz > -80 && cz < 45) {
            stone(0, 3.2, 0, 22, 4.8, 18, '#e6dfd0');
            glow(0, 2.2, 9.2, 18, 0.45, 0.1, '#ffd48a');
            pergola(0, 10, 14, 4);
          } else {
            residentialTower(-5, 0, 10, 14, 22 + (p.id % 3) * 5, '#d5d0c0');
            residentialTower(6.5, 1, 9, 13, 18 + (p.id % 2) * 4, '#c8c3b2');
          }
        } else if (cz > 12 && cz < 60 && cx > 40) {
          // 甲子花园 / 新城国际 / 盈盛大厦
          office(-4, -2, 12, 12, 26, 1.2, '#478090');
          residentialTower(7.5, 2, 9, 12, 18, '#dbd6c6');
        } else {
          // Midtown residential communities (尚东柏悦府 / 颐德公馆 / 金碧华府 / 南国花园 / 南国酒店 / 誉峰)
          residentialTower(-6, -2, 10, 15, 20 + (p.id % 4) * 5, p.id % 2 ? '#dcd7c7' : '#ccc7b6');
          residentialTower(6.5, 1, 9.5, 14, 17 + (p.id % 3) * 4, '#e2ddd0');
        }
      });
    }

    // Secondary trees inside larger Tianhe parcels (clear of building footprints & roads)
    if (p.interior.length) {
      const minX = Math.min(...p.interior.map(v => v.x));
      const maxX = Math.max(...p.interior.map(v => v.x));
      const minZ = Math.min(...p.interior.map(v => v.z));
      const maxZ = Math.max(...p.interior.map(v => v.z));
      for (let x = minX + 5; x < maxX - 4; x += 10) {
        for (let z = minZ + 5; z < maxZ - 4; z += 10) {
          const pt = {x, z};
          const fp = buildingFootprints.find(f => f.parcelId === p.id);
          if (
            (Math.round(x + z) + p.id) % 3 !== 0 ||
            !pointInPolygon(pt, p.interior) ||
            !roadClear(pt, 2.2) ||
            (fp && (pointInPolygon(pt, fp.points) || fp.points.some((v, idx) => segmentDistance(pt, pt, v, fp.points[(idx + 1) % 4]) < 3)))
          ) {
            continue;
          }
          planter(x, z, 2.6, 2.6);
          tree(x, z, 0.72, p.id + Math.round(x));
        }
      }
    }
  }

  // 4. Road geometry, markings, crosswalks, Metro 5 markers, Liede Ave boulevard & signal poles
  const expresswayKeys = new Set(tianheDefinition.expresswayLinks ?? []);
  for (const e of netEdges.filter(edge => edge.from < edge.to)) {
    const a = netNodes[e.from];
    const b = netNodes[e.to];
    const angle = Math.atan2(e.dx, e.dz);
    const isExpress = expresswayKeys.has(e.key);
    const roadW = isExpress ? 10.6 : 9;
    add('asphalt', (a.x + b.x) / 2, 0.13, (a.z + b.z) / 2, roadW, 0.18, e.length, '#2d3d46', angle);

    const start = netRadii[e.from] + 1;
    const end = e.length - netRadii[e.to] - 1;
    for (const side of [-1, 1]) {
      line(
        {x: a.x + e.dx * start - e.dz * side * (roadW * 0.46), z: a.z + e.dz * start + e.dx * side * (roadW * 0.46)},
        {x: a.x + e.dx * end - e.dz * side * (roadW * 0.46), z: a.z + e.dz * end + e.dx * side * (roadW * 0.46)},
        0.08,
        0.025,
        0.235,
        '#b9c5b4',
      );
    }
    if (isExpress) {
      // Twin warm-amber expressway divider along Liede Avenue
      for (const s of [-0.22, 0.22]) {
        line(
          {x: a.x + e.dx * start - e.dz * s, z: a.z + e.dz * start + e.dx * s},
          {x: a.x + e.dx * end - e.dz * s, z: a.z + e.dz * end + e.dx * s},
          0.11,
          0.03,
          0.24,
          '#e3b25a',
        );
      }
    } else {
      for (let d = start + 2; d < end - 1; d += 5) {
        box(a.x + e.dx * d, 0.235, a.z + e.dz * d, 0.1, 0.025, 2.2, '#c4bb93', angle);
      }
    }
    const mid = {x: (a.x + b.x) / 2 - e.dz * (roadW * 0.66), z: (a.z + b.z) / 2 + e.dx * (roadW * 0.66)};
    if (roadClear(mid, 0.3)) lamp(mid.x, mid.z, angle, isExpress);
  }

  for (const n of netNodes) {
    add('asphaltDisc', n.x, 0.13, n.z, netRadii[n.id], 0.18, netRadii[n.id], '#2d3d46');
  }

  for (const e of netEdges) {
    const p = lanePt(e.from, e.to, stopP(e.from, e.to));
    const angle = Math.atan2(e.dx, e.dz);
    const mid = lanePt(e.from, e.to, 0.5);
    if (e.length - netRadii[e.from] - netRadii[e.to] > 13) {
      box(mid.x, 0.255, mid.z, 0.12, 0.025, 1.7, '#c1cdc1', angle);
      for (const side of [-1, 1]) {
        box(
          mid.x + side * 0.27 * Math.cos(angle) + 0.65 * e.dx,
          0.255,
          mid.z - side * 0.27 * Math.sin(angle) + 0.65 * e.dz,
          0.12,
          0.025,
          0.85,
          '#c1cdc1',
          angle - (side * Math.PI) / 4,
        );
      }
    }
    box(p.x, 0.255, p.z, 3, 0.035, 0.25, '#dbe0c9', angle);
    for (let j = -1; j <= 1; j++) {
      box(p.x + e.dx * 1.3 - e.dz * j, 0.26, p.z + e.dz * 1.3 + e.dx * j, 0.5, 0.035, 1.3, '#d4dccc', angle);
    }
    const sx = p.x - e.dz * 3.05;
    const sz = p.z + e.dx * 3.05;
    const hx = p.x - e.dz * 1.25;
    const hz = p.z + e.dx * 1.25;
    box(sx, 2.25, sz, 0.16, 4.5, 0.16, C.steel);
    box((sx + hx) / 2, 4.45, (sz + hz) / 2, 1.95, 0.13, 0.13, C.steel, angle);
    box(hx, 4.35, hz, 1.5, 0.55, 0.32, '#162630', angle);
  }

  // 5. Southern Pearl River Promenade (临江大道 seawall overlooking Zhujiang River)
  for (let x = -205; x <= 212; x += 14) {
    box(x, 0.42, 200.5, 14, 0.2, 6, '#b8b09a');
    box(x, -0.4, 204.2, 14, 1.4, 1.1, '#58686f');
    box(x, 0.88, 203.9, 14, 0.12, 0.14, C.wood);
    if (Math.abs(x + 172) > 9) {
      tree(x + 3, 199.5, 0.92, x);
      if ((Math.round(x) & 1) === 0) lamp(x - 3, 201.5, Math.PI);
    }
  }

  // 6. Subtle Surrounding Metropolis Context Silhouette outside core map perimeter
  for (const [bx, bz, w, d, h] of [
    [-255, -165, 22, 18, 28],
    [-255, -85, 24, 22, 42],
    [-255, 15, 22, 24, 36],
    [-255, 115, 20, 20, 26],
    [255, -135, 22, 22, 30],
    [255, -35, 24, 20, 38],
    [255, 65, 22, 22, 32],
    [255, 145, 20, 20, 24],
    [-145, -238, 24, 18, 44],
    [-45, -236, 26, 18, 54],
    [65, -232, 24, 18, 48],
    [165, -226, 22, 18, 36],
  ]) {
    box(bx, -0.5 + h / 2, bz, w, h, d, '#253944');
    box(bx, -0.5 + h + 0.3, bz, w + 0.5, 0.4, d + 0.5, '#334d5a');
  }

  // Re-usable guard against accidental cross of segments in imports
  void segmentsCross;

  return {
    mapId: 'tianhe',
    districtModels,
    citySurfaces,
    buildingFootprints,
    terrainOutline,
    underlays: [
      {points: TIANHE_PARK_POLY, kind: 'park'},
      {points: TIANHE_CANAL_POLY, kind: 'water'},
      {points: TIANHE_KUAI_LV_LAKE, kind: 'water'},
      {points: TIANHE_NE_POND, kind: 'water'},
    ],
    cameraPresets: {
      perspective: {pos: [198, 148, 242], target: [-6, 8, 8], fitBase: 1.05},
      overview: {pos: [305, 268, 315], target: [0, 0, 8], fitBase: 1.16},
      top: {pos: [0, 445, 18], target: [0, 0, 6], fitBase: 1.16},
      closeup: {pos: [62, 48, 72], target: [-10, 4, -18], fitBase: 1.0},
    },
    presetLabels: {
      perspective: '默认视角',
      overview: '天河全景',
      top: '俯视路网',
      closeup: '珠江公园',
    },
    expresswayKeys,
  };
}
