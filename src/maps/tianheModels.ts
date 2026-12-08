import {computeParcels, type Surface} from '../cityLayout';
import type {Kind, Part} from '../cityModels';
import {pointInPolygon, polygonArea, segmentDistance, segmentsCross, type FittedSite} from '../geometry';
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
  stone: '#d8d1be',
  champagne: '#c9bea6',
  light: '#ece7da',
  edge: '#b4b8ad',
  glass: '#2d687b',
  glassBright: '#418396',
  steel: '#3a4f5b',
  plinth: '#263640',
  bronze: '#6b5e4c',
  path: '#c8bda5',
  gold: '#c8a668',
  wood: '#a57f57',
  heritageRed: '#a13f39',
  slateRoof: '#2c3d47',
  metroRed: '#d14c52',
};

function smoothClosedPoly(points: Point[], steps = 5): Point[] {
  const result: Point[] = [];
  const count = points.length;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const at = (j: number) => points[(j + count) % count];
      const a = at(i - 1);
      const b = at(i);
      const c = at(i + 1);
      const d = at(i + 2);
      const evalKey = (key: 'x' | 'z') =>
        0.5 *
        (2 * b[key] +
          (-a[key] + c[key]) * t +
          (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key]) * t * t +
          (-a[key] + 3 * b[key] - 3 * c[key] + d[key]) * t * t * t);
      result.push({x: evalKey('x'), z: evalKey('z')});
    }
  }
  return result;
}

const SMOOTH_KUAI_LV_LAKE = smoothClosedPoly(TIANHE_KUAI_LV_LAKE, 5);
const SMOOTH_NE_POND = smoothClosedPoly(TIANHE_NE_POND, 5);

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
    chamferTower: [],
    pitchedRoof: [],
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
    {x: 224, z: 204},
    {x: -214, z: 204},
  ];
  const citySurfaces: Surface[] = [
    {points: terrainOutline, top: -0.08, depth: 4.5, color: '#273c44', kind: 'terrain'},
    {points: terrainOutline, top: 0.04, depth: 0.15, color: '#6b7e6d', kind: 'grass'},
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
  const chamferGlass = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.glass, ry = 0) =>
    add('chamferTower', x, y, z, w, h, d, c, ry);
  const pitchedRoof = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.slateRoof, ry = 0) =>
    add('pitchedRoof', x, y, z, w, h, d, c, ry);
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

  // Multi-lobe organic trees for lush botanical canopy variation
  const tree = (x: number, z: number, size = 1, variant = 0) => {
    cylinder(x, 1.35 * size + 0.65, z, 0.18 * size, 2.7 * size, '#6c5846');
    if (variant % 5 === 0) {
      add('cone', x, 3.05 * size + 0.65, z, 1.45 * size, 3.8 * size, 1.45 * size, '#3b7361');
      add('cone', x, 4.35 * size + 0.65, z, 0.98 * size, 2.7 * size, 0.98 * size, '#568c70');
    } else if (variant % 6 === 0) {
      add('foliageWarm', x, 3.1 * size + 0.65, z, 1.6 * size, 1.9 * size, 1.5 * size, '#c7a467');
      add('foliageWarm', x + 0.55 * size, 3.85 * size, z - 0.35 * size, 1.15 * size, 1.3 * size, 1.1 * size, '#d9bd82');
    } else {
      const c1 = variant % 2 ? '#598d66' : '#3f7e60';
      const c2 = variant % 2 ? '#72a376' : '#559472';
      add('sphere', x, 3.15 * size + 0.65, z, 1.65 * size, 1.95 * size, 1.55 * size, c1);
      add('sphere', x - 0.6 * size, 3.7 * size + 0.5, z + 0.45 * size, 1.15 * size, 1.3 * size, 1.1 * size, c2);
      add('sphere', x + 0.52 * size, 3.5 * size + 0.45, z - 0.42 * size, 1.05 * size, 1.2 * size, 1.0 * size, c1);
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
    box(x, y, z, w, 0.25, d, '#719168');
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

  // Sculpted urban skyscrapers (chamfered octagonal curtain-wall shafts + bronze/silver fins + sky lobbies)
  function chamferOffice(x: number, z: number, w: number, d: number, h: number, base = 1.2, tint = C.glass) {
    stone(x, base + 0.4, z, w + 0.6, 0.8, d + 0.6, C.plinth);
    chamferGlass(x, base + h / 2, z, w, h, d, tint);
    // Horizontal structural slab rings & lit office bay strips
    for (let yy = base + 3.4; yy < base + h; yy += 3.4) {
      box(x, yy, z, w * 0.96, 0.18, d * 0.96, C.champagne);
      for (let k = 0; k < Math.floor(w / 2.4); k++) {
        const dx = -w * 0.34 + k * 2.2;
        if ((k + Math.round(yy)) % 4 === 0)
          for (const s of [-1, 1]) glow(x + dx, yy + 1.1, z + s * (d / 2 + 0.04), 1.15, 1.5, 0.04, '#f6d89f');
        else if ((k * 2 + Math.round(yy)) % 6 === 0)
          for (const s of [-1, 1]) glowCool(x + dx, yy + 1.1, z + s * (d / 2 + 0.04), 1.05, 1.4, 0.04, '#d0eeff');
      }
    }
    // Vertical architectural curtain-wall fins along front & rear faces
    for (const dx of [-w * 0.28, 0, w * 0.28]) {
      box(x + dx, base + h / 2, z + d / 2 + 0.06, 0.22, h, 0.22, C.light);
      box(x + dx, base + h / 2, z - d / 2 - 0.06, 0.22, h, 0.22, C.light);
    }
    // Crown mechanical parapet + recessed sky lantern + spire
    stone(x, base + h + 0.35, z, w * 0.92, 0.65, d * 0.92, C.steel);
    if (h >= 20) {
      chamferGlass(x, base + h + 1.9, z, w * 0.66, 2.6, d * 0.66, C.glassBright);
      stone(x, base + h + 3.4, z, w * 0.68, 0.4, d * 0.68, C.light);
      for (const s of [-1, 1]) {
        glowCool(x, base + h + 0.8, z + s * (d / 2 + 0.08), w * 0.68, 0.22, 0.06, '#a8e8ff');
        glowCool(x + s * (w / 2 + 0.08), base + h + 0.8, z, 0.06, 0.22, d * 0.68, '#a8e8ff');
      }
      cylinder(x, base + h + 4.8, z, 0.1, 2.8, C.steel);
      beacon(x, base + h + 6.3, z, 0.26);
    }
  }

  // Commercial street-level glass podium with bronze overhang & interior warm lobby glow
  function retailPodium(x: number, z: number, w: number, d: number, h = 4.2) {
    stone(x, 0.9, z, w + 0.5, 0.6, d + 0.5, C.plinth);
    stone(x, 1.2 + h / 2, z, w, h, d, C.champagne);
    for (const front of [-1, 1]) {
      glass(x, 1.2 + h * 0.45, z + front * (d / 2 + 0.04), w * 0.86, h * 0.68, 0.1, C.glass);
      glow(x, 1.6, z + front * (d / 2 + 0.09), w * 0.72, 0.45, 0.06, '#ffdfa3');
      box(x, h + 0.85, z + front * (d / 2 + 0.55), w * 0.94, 0.22, 1.1, C.bronze);
    }
    roofGarden(x, z, h + 1.28, w * 0.86, d * 0.86);
  }

  // Sculpted luxury residential tower with warm stone pilasters, deep recessed glazing bays & overhanging balconies
  function sculptedResidence(x: number, z: number, w: number, d: number, h: number, tone: string) {
    stone(x, 1.0, z, w + 0.45, 0.75, d + 0.45, C.plinth);
    stone(x, 1.15 + h / 2, z, w, h, d, tone);
    // Corner pilasters & bronze vertical mullions
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) box(x + sx * (w / 2 - 0.25), 1.15 + h / 2, z + sz * (d / 2 - 0.25), 0.72, h + 0.4, 0.72, C.champagne);
    }
    for (let y = 3.6; y < h + 0.5; y += 3.1) {
      for (const front of [-1, 1]) {
        glass(x, y + 0.15, z + front * (d / 2 + 0.04), w * 0.74, 1.95, 0.1, '#2d5e6b');
        stone(x, y - 0.88, z + front * (d / 2 + 0.68), w * 0.88, 0.22, 1.4, C.light);
        glass(x, y - 0.28, z + front * (d / 2 + 1.3), w * 0.84, 0.68, 0.07, '#75b2be');
        if (Math.round(y) % 6 === 0) glow(x, y + 0.2, z + front * (d / 2 + 0.1), w * 0.36, 1.05, 0.04, '#ffdda3');
      }
    }
    // Crown structural pergola frame + rooftop terrace
    stone(x, h + 1.3, z, w + 0.4, 0.45, d + 0.4, C.steel);
    roofGarden(x, z, h + 1.6, w * 0.8, d * 0.8);
    stone(x, h + 3.0, z, w * 0.68, 0.24, d * 0.68, C.light);
    for (const dx of [-w * 0.3, w * 0.3])
      for (const dz of [-d * 0.3, d * 0.3]) box(x + dx, h + 2.3, z + dz, 0.22, 1.4, 0.22, C.steel);
  }

  // Hero Landmark 1: 广发证券大厦 (GF Securities Supertall — sculpted stepped chamfered glass tower)
  function gfTower(x: number, z: number) {
    retailPodium(x, z + 1.5, 25, 22, 4.6);
    chamferOffice(x, z - 1.5, 16.5, 14.5, 52, 5.4, '#2d687b');
    chamferOffice(x - 0.6, z - 1.5, 12.2, 10.8, 22, 57.4, '#46879b');
    for (const dx of [-6.4, 6.4]) glowCool(x + dx, 42, z + 5.9, 0.26, 68, 0.14, '#9ee5ff');
    cylinder(x - 0.6, 86.2, z - 1.5, 0.2, 8.8, C.steel);
    beacon(x - 0.6, 91.0, z - 1.5, 0.38);
  }

  // Hero Landmark 2: 广州天河领展广场 (Link Plaza Tianhe — Grand Shopping Atrium + Twin Glass Towers)
  function linkPlaza(x: number, z: number) {
    retailPodium(x, z + 2, 26, 22, 5.0);
    add('canopy', x, 6.8, z + 2, 13, 2.8, 17, '#82c4d0');
    glowCool(x, 6.5, z + 2, 10.5, 0.14, 15, '#c2f0ff');
    chamferOffice(x - 6.8, z - 4.5, 9.6, 9.6, 32, 6.0, '#3a7587');
    chamferOffice(x + 6.8, z - 4.5, 9.6, 9.6, 25, 6.0, '#518c9c');
  }

  // Hero Landmark 3: 广粤天地 (Canton Place Open Courtyard Retail Plaza)
  function cantonPlace(x: number, z: number) {
    stone(x, 0.82, z, 28, 0.55, 28, '#c5bba4');
    add('water', x, 1.12, z, 8.8, 0.18, 8.8, '#2d8496');
    glowCool(x, 1.22, z, 7.4, 0.06, 7.4, '#7ce4e0');
    for (const [bx, bz, w, d] of [
      [-9, -9, 9.2, 7.2],
      [9, -9, 9.2, 7.2],
      [-9, 9, 9.2, 7.2],
      [9, 9, 9.2, 7.2],
    ] as const) {
      stone(x + bx, 2.9, z + bz, w, 4.2, d, C.light);
      pitchedRoof(x + bx, 5.5, z + bz, w + 0.8, 1.2, d + 0.8, C.slateRoof);
      glass(x + bx, 2.6, z + bz + (bz > 0 ? -d / 2 - 0.05 : d / 2 + 0.05), w * 0.82, 2.4, 0.1, '#417c8b');
      glow(x + bx, 4.3, z + bz + (bz > 0 ? -d / 2 - 0.12 : d / 2 + 0.12), w * 0.72, 0.25, 0.08, '#ffdca0');
    }
    pergola(x, z - 9, 8, 5);
    pergola(x, z + 9, 8, 5);
    for (const [tx, tz] of [
      [-12, 0],
      [12, 0],
      [-4, -12],
      [4, 12],
    ])
      tree(x + tx, z + tz, 0.88, tx + tz);
  }

  // Hero Landmark 4: 汇悦台 / 海滨花园 (Riverfront Sculpted Elliptical Glass Residences)
  function riverfrontResidences(x: number, z: number, index: number) {
    retailPodium(x, z - 2, 24, 14, 3.2);
    for (const side of [-1, 1]) {
      const tx = x + side * 6.8;
      const h = side === -1 ? 38 : 31;
      add('glassCylinder', tx, 4.2 + h / 2, z - 2, 5.2, h, 6.2, '#3a7a8a');
      for (let y = 6.2; y < 4.2 + h; y += 3.2) {
        cylinder(tx, y, z - 2, 5.4, 0.18, C.champagne);
        if (Math.round(y) % 6 === 0) glow(tx, y + 0.9, z + 3.9, 2.8, 1.1, 0.1, '#ffdda6');
      }
      cylinder(tx, 4.4 + h, z - 2, 5.5, 0.5, C.light);
      beacon(tx, 5.1 + h, z - 2, 0.24);
    }
    tree(x, z + 8.5, 0.92, index);
    tree(x - 10, z + 8.5, 0.82, index + 2);
    tree(x + 10, z + 8.5, 0.82, index + 3);
  }

  // Hero Landmark 5: 猎德牌坊 + 梁氏宗祠 / 龙母庙 (Lingnan Heritage Courtyard with Flared Hipped Roofs)
  function heritageLiede(x: number, z: number) {
    stone(x, 0.85, z, 24, 0.5, 22, '#c8beaa');
    stone(x, 2.8, z - 4, 15, 3.6, 9, '#eae4d4');
    for (let dx = -6; dx <= 6; dx += 3) cylinder(x + dx, 2.8, z + 0.8, 0.24, 3.5, C.heritageRed);
    pitchedRoof(x, 5.6, z - 4, 17.5, 2.2, 11.5, C.slateRoof);
    pitchedRoof(x, 6.6, z - 4, 11.5, 1.4, 7.2, '#3e525d');
    glow(x, 2.3, z + 0.6, 9, 0.35, 0.15, '#ffd894');
    // Ceremonial Liede Paifang archway facing Linjiang Ave
    for (const px of [-4.5, -1.6, 1.6, 4.5]) stone(x + px, 3.3, z + 8.5, 0.45, 5.2, 0.45, '#e2ddd0');
    pitchedRoof(x, 6.2, z + 8.5, 11.8, 1.3, 2.4, C.heritageRed);
    for (const tx of [-9.5, 9.5]) tree(x + tx, z + 6, 0.95, tx);
  }

  // Hero Landmark 6: Campus / Sports Stadium (`天河外国语`, `猎德实验学校`, `今晨体育`, `南国学校`)
  function sportsCampus(x: number, z: number, hasBuilding = true) {
    stone(x, 0.75, z, 26, 0.25, 24, '#c7c1b0');
    cylinder(x + 3.5, 0.92, z + 2, 8.2, 0.14, '#b86852');
    cylinder(x + 3.5, 0.98, z + 2, 6.2, 0.14, '#4e8c67');
    box(x + 3.5, 1.06, z + 2, 0.1, 0.04, 10.5, '#e8efe8');
    if (hasBuilding) {
      stone(x - 8, 4.6, z - 2, 7.0, 7.6, 20, C.champagne);
      for (const y of [3.2, 6.2]) glass(x - 4.45, y, z - 2, 0.12, 1.6, 17.5, '#467c8a');
      pitchedRoof(x - 8, 9.1, z - 2, 7.6, 1.3, 20.6, C.slateRoof);
    } else {
      add('canopy', x - 8, 2.6, z + 2, 4.5, 3.2, 15, '#72a8b2');
    }
    tree(x - 10, z + 10, 0.85, 2);
    tree(x + 11, z - 9, 0.85, 3);
  }

  // 1. Place Zhujiang Park + Smooth Organic Kuailv Lake + Baozhu Pavilion + Waterfall + Boardwalks
  citySurfaces.push({points: TIANHE_PARK_POLY, top: 0.54, depth: 0.42, color: '#648b63', kind: 'grass'});
  citySurfaces.push({points: SMOOTH_KUAI_LV_LAKE, top: 0.63, depth: 0.14, color: '#278294', kind: 'water'});
  citySurfaces.push({points: SMOOTH_NE_POND, top: 0.63, depth: 0.14, color: '#2b8898', kind: 'water'});
  for (let i = 0; i < SMOOTH_KUAI_LV_LAKE.length; i++) {
    const a = SMOOTH_KUAI_LV_LAKE[i];
    const b = SMOOTH_KUAI_LV_LAKE[(i + 1) % SMOOTH_KUAI_LV_LAKE.length];
    line(a, b, 1.1, 0.22, 0.6, '#c2bda6');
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
  // Central islet + lakeside boardwalk deck
  cylinder(-26, 0.69, -22, 6.2, 0.46, '#6a9368');
  tree(-26, -22, 1.0, 0);
  stone(-12, 1.18, -24, 2.9, 0.35, 19.5, C.wood, 0.35);
  glow(-12, 1.38, -24, 3.0, 0.08, 19.0, '#ffdfa8', 0.35);
  // 抱珠楼 (Baozhu Pavilion with flared octagonal-feel Lingnan pitched roofs)
  stone(4, 1.02, -34, 11.5, 0.85, 11.5, C.stone);
  stone(4, 3.0, -34, 7.6, 3.2, 7.6, '#ece5d3');
  glow(4, 2.7, -34, 8.0, 1.1, 8.0, '#ffda98');
  pitchedRoof(4, 5.5, -34, 10.6, 2.0, 10.6, C.slateRoof);
  stone(4, 6.8, -34, 4.8, 2.0, 4.8, '#ece5d3');
  pitchedRoof(4, 8.7, -34, 7.2, 2.1, 7.2, C.heritageRed);
  // 积石飞泉 (Rockery Waterfall)
  stone(14, 2.2, -14, 7.5, 3.4, 6.0, '#858d88', 0.4);
  stone(12, 3.6, -15, 4.4, 2.8, 4.0, '#757d78', 0.2);
  glowCool(11, 2.1, -13, 1.4, 2.8, 0.25, '#72ecf0', 0.4);
  // 同乐园 & 惜荫亭
  pergola(-64, -54, 10, 7);
  bench(-64, -46);
  lamp(-58, -50, 0);
  stone(66, 1.02, -14, 8.4, 0.65, 8.4, C.stone);
  box(66, 3.0, -14, 5.4, 3.0, 5.4, C.wood);
  pitchedRoof(66, 5.4, -14, 7.6, 2.0, 7.6, C.slateRoof);
  glow(66, 3.0, -14, 5.7, 0.5, 5.7, '#ffe0a6');
  // Rich botanical forest groves inside Zhujiang Park
  for (let px = -120; px <= 90; px += 12) {
    for (let pz = -74; pz <= 40; pz += 12) {
      const pt = {x: px + ((pz * 7) % 5), z: pz + ((px * 3) % 5)};
      if (
        !pointInPolygon(pt, TIANHE_PARK_POLY) ||
        pointInPolygon(pt, SMOOTH_KUAI_LV_LAKE) ||
        pointInPolygon(pt, SMOOTH_NE_POND) ||
        !roadClear(pt, 3.2) ||
        Math.hypot(pt.x - 4, pt.z + 34) < 9.5 ||
        Math.hypot(pt.x - 66, pt.z + 14) < 8.5
      ) {
        continue;
      }
      if ((Math.round(px + pz) & 1) === 0 || (Math.abs(px * 5 + pz) % 3 === 0)) {
        tree(pt.x, pt.z, 0.85 + (Math.abs(px + pz) % 4) * 0.1, Math.abs(px * 3 + pz));
      }
      if (Math.abs(px) % 24 === 0 && Math.abs(pz) % 24 === 0) lamp(pt.x + 2.2, pt.z);
    }
  }

  // 2. Liede Canal waterway + embankments + bridges
  citySurfaces.push({points: TIANHE_CANAL_POLY, top: 0.18, depth: 0.45, color: '#277d90', kind: 'water'});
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
        tree(mid.x, mid.z, 0.88, i + (side > 0 ? 1 : 0));
        if (i % 2 === 0 && side === 1) lamp(mid.x - nx * 1.6, mid.z - nz * 1.6, Math.atan2(nx, nz));
      }
    }
  }
  for (const br of TIANHE_BRIDGE_ROWS) {
    for (const side of [-1, 1]) {
      const ox = Math.cos(br.yaw) * side * 5.1;
      const oz = -Math.sin(br.yaw) * side * 5.1;
      stone(br.x + ox, 0.72, br.z + oz, 0.48, 0.88, 12.6, '#d9d4c4', br.yaw);
      glow(br.x + ox, 1.2, br.z + oz, 0.16, 0.1, 10.6, '#ffdfa8', br.yaw);
    }
  }

  // 3. Compute parcels & compose multi-building architectural city blocks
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
        color: greenParcel ? '#6f8e6b' : '#8a998e',
        kind: greenParcel ? 'grass' : 'paving',
      });
    }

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
          gfTower(0, 0);
        } else if (cx > 105 && cx < 160 && cz < -82 && cz > -128) {
          linkPlaza(0, 0);
        } else if (cx > -80 && cx < 38 && cz > 95 && cz < 155 && p.area > 3500) {
          cantonPlace(0, 0);
        } else if (cx > -195 && cx < -145 && cz > 110) {
          heritageLiede(0, 0);
        } else if (
          (cx > -142 && cx < -85 && cz < -125 && cz > -175) ||
          (cx > 50 && cx < 110 && cz > 65 && cz < 115) ||
          (cx > 10 && cx < 75 && cz > 60 && cz < 110)
        ) {
          sportsCampus(0, 0, cx < 10 || cx > 75);
        } else if (cz > 152 && cx > -40) {
          riverfrontResidences(0, 0, p.id);
        } else if (cx > 115 && cz > -65 && cz < 62) {
          // 马会家居 + 5号线潭村站光影雨棚 + 副楼商务塔
          retailPodium(0, 1.5, 26, 22, 6.2);
          glow(0, 2.3, 12.7, 15, 0.58, 0.12, C.metroRed);
          chamferOffice(7, -5, 9, 9, 22, 7.2, '#418090');
        } else if (cz < -85) {
          // Northern Tianhe CBD Skyline: chamfered skyscrapers + retail podium + paired office tower
          const h1 = 30 + ((p.id * 7) % 24);
          const h2 = 20 + ((p.id * 5) % 16);
          retailPodium(0, 2, 25, 21, 3.8);
          chamferOffice(-5.8, -2.5, 11.2, 12.2, h1, 4.6, p.id % 2 ? '#2c687c' : '#3a798c');
          chamferOffice(7.2, 2.0, 9.4, 9.8, h2, 4.6, '#4b8a99');
        } else if (cx < -145) {
          if (cz > -80 && cz < 45) {
            // 聚味珠江道美食广场: Lingnan food pavilions along Liede Canal
            stone(-6, 3.2, 0, 10, 4.4, 15, C.light);
            pitchedRoof(-6, 6.1, 0, 11.2, 1.5, 16.2, C.slateRoof);
            stone(6, 3.2, -1, 10, 4.4, 14, C.champagne);
            pitchedRoof(6, 6.1, -1, 11.2, 1.5, 15.2, C.heritageRed);
            glow(0, 2.2, 8.2, 20, 0.48, 0.1, '#ffd48a');
            pergola(0, 10, 14, 4);
          } else {
            sculptedResidence(-5.5, 0, 10.5, 14.5, 22 + (p.id % 3) * 5, C.champagne);
            sculptedResidence(6.5, 1, 9.2, 13, 18 + (p.id % 2) * 4, '#d6ceb9');
          }
        } else if (cz > 12 && cz < 60 && cx > 40) {
          // 甲子花园 / 新城国际 / 盈盛大厦
          retailPodium(0, 2, 25, 20, 3.6);
          chamferOffice(-4.8, -2.5, 11.8, 11.8, 28, 4.4, '#3c778a');
          sculptedResidence(7.2, 2.0, 9.2, 12, 19, C.champagne);
        } else {
          // Midtown luxury compounds (尚东柏悦府 / 颐德公馆 / 金碧华府 / 南国花园 / 誉峰)
          sculptedResidence(-6, -1.5, 10.2, 14.5, 21 + (p.id % 4) * 5, p.id % 2 ? C.champagne : '#d3cbb8');
          sculptedResidence(6.4, 1.5, 9.5, 13.5, 17 + (p.id % 3) * 4, C.light);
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
          tree(x, z, 0.74, p.id + Math.round(x));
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

  // 5. Southern Pearl River Promenade (临江大道 seawall overlooking Zhujiang River — zero outer dark monoliths)
  for (let x = -205; x <= 212; x += 14) {
    box(x, 0.42, 200.5, 14, 0.2, 6, '#b8b09a');
    box(x, -0.4, 204.0, 14, 1.4, 1.1, '#58686f');
    box(x, 0.88, 203.7, 14, 0.12, 0.14, C.wood);
    if (Math.abs(x + 172) > 9) {
      tree(x + 3, 199.5, 0.94, x);
      if ((Math.round(x) & 1) === 0) lamp(x - 3, 201.5, Math.PI);
    }
  }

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
      {points: SMOOTH_KUAI_LV_LAKE, kind: 'water'},
      {points: SMOOTH_NE_POND, kind: 'water'},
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
