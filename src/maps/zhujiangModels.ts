import {computeParcels, type Surface} from '../cityLayout';
import type {Kind, Part} from '../cityModels';
import {pointInPolygon, polygonArea, segmentDistance, type FittedSite} from '../geometry';
import type {Point} from '../network';
import {
  HUACHENG_NORTH_POLY,
  HUACHENG_POOLS,
  HUACHENG_SOUTH_POLY,
  zhujiangDefinition,
} from './zhujiangNetwork';
import type {CitySceneData} from './types';

const C = {
  stone: '#dad3c1',
  champagne: '#cabfa8',
  light: '#efeae0',
  edge: '#b4b8ad',
  glass: '#296578',
  glassDeep: '#1d4c5e',
  glassSilver: '#4c8899',
  steel: '#374c57',
  plinth: '#23323b',
  bronze: '#74634c',
  path: '#cbc1aa',
  gold: '#c8a668',
  wood: '#a57f57',
  terracotta: '#9d433d',
  slateRoof: '#2c3d47',
  metroRed: '#d14c52',
};

export function buildZhujiangScene(): CitySceneData {
  const netNodes = zhujiangDefinition.nodes.map(n => ({id: n.id, x: n.x, z: n.z}));
  const netEdges = zhujiangDefinition.links.flatMap(([a, b]) =>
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
    reuleauxTower: [],
    flutedTower: [],
    crystalPrism: [],
    waveRoof: [],
    pitchedRoof: [],
    treeTrunk: [],
    treeCrown: [],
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
    {x: -278, z: -208},
    {x: 276, z: -208},
    {x: 276, z: 208},
    {x: -278, z: 208},
  ];
  const citySurfaces: Surface[] = [
    {points: terrainOutline, top: -0.06, depth: 1.5, color: '#2b3d44', kind: 'terrain'},
    {points: terrainOutline, top: 0.04, depth: 0.12, color: '#586862', kind: 'grass'},
  ];
  const buildingFootprints: Array<{parcelId: number; points: Point[]}> = [];

  const add = (
    kind: Kind,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    ry = 0,
    rx = 0,
    rz = 0,
  ) => {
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
  const flutedGlass = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.glass, ry = 0) =>
    add('flutedTower', x, y, z, w, h, d, c, ry);
  const reuleauxGlass = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.glassSilver, ry = 0) =>
    add('reuleauxTower', x, y, z, w, h, d, c, ry);
  const crystal = (x: number, y: number, z: number, w: number, h: number, d: number, c = '#8bd4e4', ry = 0) =>
    add('crystalPrism', x, y, z, w, h, d, c, ry);
  const waveRoof = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.light, ry = 0) =>
    add('waveRoof', x, y, z, w, h, d, c, ry);
  const pitchedRoof = (x: number, y: number, z: number, w: number, h: number, d: number, c = C.slateRoof, ry = 0) =>
    add('pitchedRoof', x, y, z, w, h, d, c, ry);
  const glow = (x: number, y: number, z: number, w: number, h: number, d: number, c = '#ffdba4', ry = 0) =>
    add('glow', x, y, z, w, h, d, c, ry);
  const glowCool = (x: number, y: number, z: number, w: number, h: number, d: number, c = '#d2f0ff', ry = 0) =>
    add('glowCool', x, y, z, w, h, d, c, ry);
  const beacon = (x: number, y: number, z: number, r = 0.34, c = '#ff5f6d') => add('beacon', x, y, z, r, r, r, c);
  const cylinder = (x: number, y: number, z: number, r: number, h: number, c = C.stone) =>
    add('cylinder', x, y, z, r, h, r, c);
  const line = (a: Point, b: Point, width: number, height: number, y: number, color: string, kind: 'box' | 'glow' = 'box') => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.05) return;
    add(kind, (a.x + b.x) / 2, y, (a.z + b.z) / 2, width, height, length, color, Math.atan2(b.x - a.x, b.z - a.z));
  };

  // High-sincerity branched urban maquette tree (multi-branch trunk + 7-lobe organic foliage crown + stone grate)
  const tree = (x: number, z: number, size = 1, variant = 0, withGrate = false) => {
    if (withGrate) stone(x, 0.66, z, 2.1, 0.14, 2.1, '#a9afa8');
    const tones = ['#3d7a58', '#4f8b63', '#5c946b', '#47846c', '#b89658'];
    const crownColor = variant % 7 === 0 ? tones[4] : tones[Math.abs(variant) % 4];
    const trunkH = 3.2 * size;
    const crownScale = 3.1 * size;
    add('treeTrunk', x, 0.65 + trunkH * 0.45, z, trunkH, trunkH, trunkH, '#614d3d', variant * 0.9);
    add(
      'treeCrown',
      x,
      0.65 + trunkH * 0.92 + crownScale * 0.2,
      z,
      crownScale * 1.08,
      crownScale * 0.9,
      crownScale,
      crownColor,
      variant * 1.15,
    );
  };

  const planter = (x: number, z: number, w = 2.8, d = 2.8) => {
    stone(x, 0.78, z, w, 0.5, d, C.edge);
    box(x, 1.06, z, w - 0.35, 0.1, d - 0.35, '#435f4e');
  };
  const bench = (x: number, z: number, ry = 0) => {
    stone(x, 0.88, z, 3.0, 0.42, 0.7, C.wood, ry);
    box(x, 1.32, z + 0.24, 3.0, 0.52, 0.12, C.wood, ry);
  };
  const lamp = (x: number, z: number, ry = 0, twin = false) => {
    const h = twin ? 6.8 : 5.4;
    box(x, 0.6 + h / 2, z, 0.14, h, 0.14, C.steel);
    box(x, 0.6 + h + 0.06, z, twin ? 2.1 : 1.2, 0.12, 0.36, C.steel, ry);
    add('lamp', x, 0.6 + h - 0.04, z, twin ? 1.85 : 0.95, 0.08, 0.28, '#ffe2ad', ry);
  };
  const pergola = (x: number, z: number, w = 8, d = 6, ry = 0) => {
    for (const dx of [-w / 2 + 0.4, w / 2 - 0.4])
      for (const dz of [-d / 2 + 0.4, d / 2 - 0.4]) box(x + dx, 2.35, z + dz, 0.2, 3.5, 0.2, C.wood, ry);
    for (let dx = -w / 2; dx <= w / 2; dx += 1.15) box(x + dx, 4.2, z, 0.24, 0.28, d, C.wood, ry);
  };
  const roofGarden = (x: number, z: number, y: number, w: number, d: number) => {
    box(x, y, z, w, 0.24, d, '#628a5e');
    for (const dx of [-w / 2, w / 2]) box(x + dx, y + 0.36, z, 0.16, 0.56, d + 0.3, C.light);
    for (const dz of [-d / 2, d / 2]) box(x, y + 0.36, z + dz, w + 0.3, 0.56, 0.16, C.light);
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

  const isFootprintClear = (corners: Point[], minClear = 8.0) =>
    corners.every((_, i) =>
      netEdges.every(e => segmentDistance(corners[i], corners[(i + 1) % 4], netNodes[e.from], netNodes[e.to]) > minClear),
    );

  // Reusable architectural tower primitives
  function podium(x: number, z: number, w: number, d: number, h = 4.4) {
    stone(x, 0.9, z, w + 0.5, 0.65, d + 0.5, C.plinth);
    stone(x, 1.2 + h / 2, z, w, h, d, C.champagne);
    for (const front of [-1, 1]) {
      glass(x, 1.2 + h * 0.45, z + front * (d / 2 + 0.04), w * 0.86, h * 0.66, 0.1, C.glass);
      glow(x, 1.65, z + front * (d / 2 + 0.09), w * 0.72, 0.42, 0.06, '#ffe0a3');
      box(x, h + 0.82, z + front * (d / 2 + 0.55), w * 0.94, 0.22, 1.05, C.bronze);
    }
    roofGarden(x, z, h + 1.25, w * 0.86, d * 0.86);
  }

  function cbdTower(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    base = 1.2,
    style: 'fluted' | 'chamfer' | 'cylinder' = 'fluted',
    tint = C.glass,
  ) {
    stone(x, base + 0.4, z, w + 0.6, 0.8, d + 0.6, C.plinth);
    if (style === 'fluted') flutedGlass(x, base + h / 2, z, w, h, d, tint);
    else if (style === 'cylinder') add('glassCylinder', x, base + h / 2, z, w * 0.5, h, d * 0.5, tint);
    else chamferGlass(x, base + h / 2, z, w, h, d, tint);

    for (let yy = base + 3.8; yy < base + h; yy += 3.8) {
      if (style === 'cylinder') {
        add('cylinder', x, yy, z, w * 0.515, 0.16, d * 0.515, C.champagne);
      } else {
        box(x, yy, z, w * 0.94, 0.16, d * 0.94, C.champagne);
      }
      if (Math.round(yy) % 7 === 0) {
        for (const s of [-1, 1]) {
          glow(x, yy + 1.1, z + s * (d * 0.49), w * 0.42, 1.1, 0.06, '#f6d89f');
        }
      } else if (Math.round(yy) % 11 === 0) {
        for (const s of [-1, 1]) {
          glowCool(x + s * (w * 0.49), yy + 1.1, z, 0.06, 1.1, d * 0.42, '#cdeeff');
        }
      }
    }

    if (style !== 'cylinder') {
      for (const dx of [-w * 0.25, w * 0.25]) {
        box(x + dx, base + h / 2, z + d / 2 + 0.06, 0.22, h, 0.22, C.light);
        box(x + dx, base + h / 2, z - d / 2 - 0.06, 0.22, h, 0.22, C.light);
      }
    }
    stone(x, base + h + 0.35, z, w * 0.88, 0.65, d * 0.88, C.steel);
    if (h >= 24) {
      chamferGlass(x, base + h + 1.9, z, w * 0.62, 2.5, d * 0.62, C.glassSilver);
      glowCool(x, base + h + 0.8, z + d * 0.46, w * 0.65, 0.22, 0.08, '#9be4ff');
      cylinder(x, base + h + 4.4, z, 0.12, 2.8, C.steel);
      beacon(x, base + h + 5.9, z, 0.26);
    }
  }

  function residentialPair(x: number, z: number, w: number, d: number, h: number, tone: string) {
    stone(x, 0.95, z, w + 0.4, 0.7, d + 0.4, C.plinth);
    stone(x, 1.1 + h / 2, z, w, h, d, tone);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) box(x + sx * (w / 2 - 0.25), 1.1 + h / 2, z + sz * (d / 2 - 0.25), 0.7, h + 0.3, 0.7, C.champagne);
    for (let y = 3.5; y < h + 0.4; y += 3.1) {
      for (const f of [-1, 1]) {
        glass(x, y + 0.15, z + f * (d / 2 + 0.04), w * 0.74, 1.85, 0.1, C.glassDeep);
        stone(x, y - 0.85, z + f * (d / 2 + 0.65), w * 0.88, 0.2, 1.35, C.light);
        glass(x, y - 0.28, z + f * (d / 2 + 1.25), w * 0.84, 0.62, 0.07, '#75b2be');
        if (Math.round(y) % 6 === 0) glow(x, y + 0.2, z + f * (d / 2 + 0.1), w * 0.34, 1.0, 0.04, '#ffdda3');
      }
    }
    stone(x, h + 1.3, z, w + 0.35, 0.42, d + 0.35, C.steel);
    roofGarden(x, z, h + 1.58, w * 0.78, d * 0.78);
  }

  // Hero 1: 广州国际金融中心 西塔 IFC (Reuleaux curved triangle + diagrid lattice tapering to 118m)
  function ifcWestTower(x: number, z: number) {
    stone(x, 2.2, z + 3, 28, 3.6, 26, C.plinth);
    glass(x, 2.3, z + 16.1, 24, 2.8, 0.14, C.glass);
    glow(x, 2.1, z + 16.2, 18, 0.4, 0.08, '#ffdca3');
    reuleauxGlass(x, 21, z - 1, 21.5, 34, 21.5, '#3b798d');
    reuleauxGlass(x, 51, z - 1, 19.2, 28, 19.2, '#458599');
    reuleauxGlass(x, 76, z - 1, 16.8, 24, 16.8, '#5393a6');
    reuleauxGlass(x, 99, z - 1, 14.2, 24, 14.2, '#62a2b5');
    // Diagrid lattice structural rings & vertical facade highlights
    for (let y = 10; y <= 106; y += 9.5) {
      const rScale = 1 - ((y - 10) / 110) * 0.36;
      add('reuleauxTower', x, y, z - 1, 22.0 * rScale, 0.55, 22.0 * rScale, '#d8e3e8');
      if (Math.round(y) % 19 === 0) glowCool(x, y + 1.4, z + 8 * rScale, 7 * rScale, 0.25, 0.15, '#a8ecff');
    }
    cylinder(x, 112.5, z - 1, 5.2, 2.6, '#d9e3e8');
    glowCool(x, 113.8, z - 1, 6.2, 0.25, 6.2, '#99e6ff');
    cylinder(x, 119, z - 1, 0.2, 9, C.steel);
    beacon(x, 124, z - 1, 0.42);
  }

  // Hero 2: 周大福金融中心 东塔 CTF & K11 艺术中心 (4 asymmetric crystalline setbacks rising to 136m)
  function ctfEastTower(x: number, z: number) {
    podium(x, z + 2, 28, 25, 5.2);
    crystal(x - 6, 7.6, z + 11, 7, 3.2, 5, '#8dd8e8', 0.25);
    flutedGlass(x - 1, 31, z - 1.5, 19.5, 48, 18.5, '#2b6679');
    flutedGlass(x + 0.5, 68, z - 2.0, 16.0, 28, 15.5, '#3b788c');
    flutedGlass(x - 0.5, 95, z - 1.5, 13.0, 28, 12.8, '#4e8ea2');
    flutedGlass(x + 0.2, 119, z - 1.0, 10.2, 24, 10.0, '#64a3b5');
    for (const [yy, w] of [
      [55.2, 19.8],
      [82.2, 16.3],
      [109.2, 13.3],
      [131.2, 10.5],
    ]) {
      stone(x, yy, z - 1.5, w, 0.5, w, C.champagne);
      glowCool(x, yy + 0.4, z + w * 0.44, w * 0.72, 0.22, 0.1, '#aef0ff');
    }
    cylinder(x + 0.2, 136.5, z - 1.0, 0.22, 9.5, C.steel);
    beacon(x + 0.2, 141.6, z - 1.0, 0.44);
  }

  // Hero 3: 广州图书馆 (Stacked cantilevered travertine "Beautiful Books" + reading court)
  function guangzhouLibrary(x: number, z: number) {
    stone(x, 1.2, z, 28, 1.2, 24, C.plinth);
    stone(x - 3, 4.4, z - 2, 20, 5.2, 16, C.stone);
    stone(x + 3, 9.4, z + 1, 21, 4.6, 15, C.light);
    stone(x - 1, 14.2, z - 1, 19, 4.6, 17, C.champagne);
    stone(x + 2, 19.0, z + 2, 17, 4.4, 14, C.light);
    for (const yy of [7.0, 11.8, 16.6]) glow(x, yy, z + 8.5, 16, 0.42, 0.1, '#ffd999');
    glass(x, 10.5, z + 8.1, 14, 14, 0.14, C.glass);
    roofGarden(x + 2, z + 2, 21.4, 14, 11);
  }

  // Hero 4: 广州市第二少年宫 & 高德置地春/秋广场 (Sculpted Wave Roofs + Twin Towers)
  function waveCivicPalace(x: number, z: number, withTowers = false) {
    podium(x, z, 27, 22, 4.8);
    waveRoof(x, 8.2, z, 26, 3.8, 22, C.light, 0);
    glow(x, 3.2, z + 11.2, 20, 0.6, 0.1, '#ffdfa8');
    if (withTowers) {
      cbdTower(x - 6.5, z - 3, 9.8, 10.2, 44, 6.2, 'fluted', '#377386');
      cbdTower(x + 6.5, z - 3, 9.2, 9.8, 34, 6.2, 'chamfer', '#4b8a9b');
    }
  }

  // Hero 5: 广州海关 (Symmetrical neoclassical stone palace + pediment dome)
  function customsPalace(x: number, z: number) {
    stone(x, 1.1, z, 27, 0.9, 22, C.stone);
    stone(x, 5.2, z - 2, 24, 7.2, 15, C.light);
    glass(x, 5.0, z + 5.6, 20, 4.8, 0.12, C.glass);
    for (let dx = -10; dx <= 10; dx += 3.3) cylinder(x + dx, 5.2, z + 6.8, 0.42, 6.8, C.light);
    stone(x, 9.0, z - 1, 26, 0.75, 18, C.champagne);
    pitchedRoof(x, 10.8, z - 1, 14, 2.2, 11, C.slateRoof);
    glow(x, 8.2, z + 7.2, 3.4, 0.9, 0.15, C.terracotta);
  }

  // Hero 6: 天河中学（珠江新城区高中部）
  function schoolCampus(x: number, z: number) {
    stone(x, 0.75, z, 27, 0.26, 25, '#c8c2b0');
    cylinder(x + 4, 0.92, z + 2, 8.4, 0.14, '#b86852');
    cylinder(x + 4, 0.98, z + 2, 6.4, 0.14, '#4b8d64');
    box(x + 4, 1.06, z + 2, 0.12, 0.04, 11, '#e8efe8');
    stone(x - 7.5, 4.6, z - 2, 7.2, 7.6, 21, C.champagne);
    for (const y of [3.2, 6.2]) glass(x - 3.85, y, z - 2, 0.12, 1.6, 18, C.glass);
    pitchedRoof(x - 7.5, 9.1, z - 2, 7.8, 1.4, 21.6, C.slateRoof);
  }

  // 1. Compose 花城广场 Central Axial Plazas (Huacheng North + South)
  for (const poly of [HUACHENG_NORTH_POLY, HUACHENG_SOUTH_POLY]) {
    citySurfaces.push({points: poly, top: 0.56, depth: 0.4, color: '#bcb59e', kind: 'paving'});
    const minX = Math.min(...poly.map(p => p.x));
    const maxX = Math.max(...poly.map(p => p.x));
    const minZ = Math.min(...poly.map(p => p.z));
    const maxZ = Math.max(...poly.map(p => p.z));
    // Central sunken grass lawn strips inside Huacheng Square
    citySurfaces.push({
      points: [
        {x: minX + 9, z: minZ + 8},
        {x: maxX - 9, z: minZ + 8},
        {x: maxX - 9, z: maxZ - 8},
        {x: minX + 9, z: maxZ - 8},
      ],
      top: 0.6,
      depth: 0.12,
      color: '#5f8b5f',
      kind: 'grass',
    });
    // Symmetrical double avenues of branched architectural trees + lamps
    for (let z = minZ + 12; z <= maxZ - 10; z += 14) {
      tree(minX + 5.5, z, 0.92, z, true);
      tree(maxX - 5.5, z, 0.92, z + 3, true);
      if (Math.abs(z) % 28 < 14) {
        lamp(minX + 10.5, z, Math.PI / 2);
        lamp(maxX - 10.5, z, -Math.PI / 2);
      }
    }
  }

  // Reflecting pools + marble coping + underwater aqua accents + crystal skylights along Huacheng Axis
  for (const pool of HUACHENG_POOLS) {
    citySurfaces.push({points: pool, top: 0.65, depth: 0.16, color: '#247f94', kind: 'water'});
    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      const b = pool[(i + 1) % pool.length];
      line(a, b, 1.15, 0.24, 0.62, '#d9d3c3');
    }
    const cx = (pool[0].x + pool[2].x) / 2;
    const cz = (pool[0].z + pool[2].z) / 2;
    glowCool(cx, 0.67, cz, 2.2, 0.06, 26, '#7cecf2');
  }

  for (const [kx, kz, ang] of [
    [164, -104, 0.15],
    [164, -44, -0.15],
    [164, 24, 0.1],
  ]) {
    stone(kx, 0.9, kz, 12, 0.6, 12, C.champagne, ang);
    crystal(kx, 2.8, kz, 9.4, 3.6, 8.6, '#7cd4e6', ang);
    glow(kx, 1.5, kz, 6.2, 0.4, 6.2, '#ffdba0', ang);
  }
  pergola(164, -133, 14, 6);
  pergola(164, 174, 14, 6);
  bench(148, 102, Math.PI / 2);
  bench(180, 102, -Math.PI / 2);

  // 2. Compute all parcels & build dense Zhujiang New Town blocks
  const parcels = computeParcels(netNodes, netEdges, netOutgoing);
  for (const p of parcels) {
    // Skip Huacheng Square central axial parcels (x between 124 and 204), already sculpted above
    if (p.center.x > 130 && p.center.x < 198 && polygonArea(p.points) > 4500) continue;

    if (p.curb.length) citySurfaces.push({points: p.curb, top: 0.48, depth: 0.35, color: '#b5b8a6', kind: 'paving'});
    if (p.interior.length) {
      citySurfaces.push({points: p.interior, top: 0.6, depth: 0.14, color: '#86968c', kind: 'paving'});
    }

    const placeModelInSite = (site: FittedSite, builder: () => void) => {
      const scale = Math.min(1.22, site.width / 30, site.depth / 30);
      if (scale < 0.32) return;
      const wSide = Math.min(site.width, site.depth) * 0.92;
      const c = Math.cos(site.angle);
      const s = Math.sin(site.angle);
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([dx, dz]) => ({
        x: site.x + ((dx * c - dz * s) * wSide) / 2,
        z: site.z + ((dx * s + dz * c) * wSide) / 2,
      }));
      if (!isFootprintClear(corners, 7.9)) return;

      const starts = Object.fromEntries(
        Object.entries(districtModels).map(([k, arr]) => [k, arr.length]),
      ) as Record<Kind, number>;
      builder();
      const hScale = Math.max(0.72, Math.sqrt(scale));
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
      if (Math.min(site.width, site.depth) >= 10) buildingFootprints.push({parcelId: p.id, points: corners});
    };

    const {x: cx, z: cz} = p.center;
    if (p.site) {
      placeModelInSite(p.site, () => {
        if (cx > 68 && cx < 124 && cz > 30 && cz < 115) {
          // 广州国际金融中心 西塔 IFC
          ifcWestTower(0, 0);
        } else if (cx > 204 && cz > 30 && cz < 115) {
          // 周大福金融中心 东塔 CTF & K11
          ctfEastTower(0, 0);
        } else if (cx > 204 && cz > 130) {
          // 广州图书馆
          guangzhouLibrary(0, 0);
        } else if (cx > 68 && cx < 124 && cz > 130) {
          // 广州市第二少年宫
          waveCivicPalace(0, 0, false);
        } else if ((cx > 68 && cx < 124 && cz > -110 && cz < -20) || (cx > 204 && cz > -110 && cz < -20)) {
          // 高德置地春广场 / 秋广场
          waveCivicPalace(0, 0, true);
        } else if (cx > -95 && cx < 10 && cz > -105 && cz < -50) {
          // 中华人民共和国广州海关
          customsPalace(0, 0);
        } else if (cx > -152 && cx < -36 && cz > -165 && cz < -95) {
          // 广州市天河中学（珠江新城区高中部）
          schoolCampus(0, 0);
        } else if (cx > 5 && cx < 124 && cz > -170 && cz < -105) {
          // 广州富力君悦大酒店 & 广东全球通大厦
          podium(0, 2, 26, 22, 4.8);
          cbdTower(-6, -2, 11.5, 11.5, 62, 6.0, 'cylinder', '#2f6b7e');
          cbdTower(6.5, 1, 10.5, 11.5, 48, 6.0, 'fluted', '#408092');
        } else if (cx > -36 && cx < 68 && cz > 20 && cz < 120) {
          // 富力盈凯广场 / 富力中心 / 广州友谊商店
          podium(0, 2, 26, 22, 4.8);
          cbdTower(-5.5, -2, 12.2, 12.2, 68 + (p.id % 3) * 8, 6.0, 'fluted', '#255e72');
          cbdTower(7.2, 2, 9.5, 10.0, 42, 6.0, 'chamfer', '#4b8a9b');
        } else if (cz > -30 && cz < 45 && Math.abs(cx - 10) < 60) {
          // 珠江新城地铁站上盖 & 商业综合体
          podium(0, 0, 26, 22, 5.0);
          glow(0, 2.2, 11.2, 16, 0.5, 0.1, C.metroRed);
          cbdTower(0, -2, 12.8, 12.8, 54, 6.2, 'chamfer', C.glass);
        } else if (cz > 125 && cx < 60) {
          // Southern Residential Skyline (保利香槟花园 / 合景国际金融广场)
          residentialPair(-6.2, -1.5, 10.5, 14.5, 28 + (p.id % 4) * 6, C.champagne);
          cbdTower(6.6, 1.5, 9.8, 11.5, 34 + (p.id % 3) * 6, 1.2, 'chamfer', '#3c778a');
        } else {
          // High-density mixed CBD corporate & residential towers
          const h1 = 30 + ((p.id * 9) % 34);
          const h2 = 20 + ((p.id * 5) % 18);
          const styles: Array<'fluted' | 'chamfer' | 'cylinder'> = ['fluted', 'chamfer', 'cylinder'];
          podium(0, 1.5, 25, 21, 3.8);
          cbdTower(-5.8, -2.2, 10.8, 11.2, h1, 5.0, styles[p.id % 3], p.id % 2 ? '#296578' : '#3a7a8d');
          if (p.id % 3 === 0) {
            residentialPair(6.8, 1.8, 9.2, 12.5, h2, C.champagne);
          } else {
            cbdTower(6.8, 2.0, 9.2, 9.6, h2, 5.0, styles[(p.id + 1) % 3], '#4f8c9c');
          }
        }
      });
    }

    // Secondary companion blocks & street-corner branched trees inside wider parcels
    if (p.interior.length) {
      const minX = Math.min(...p.interior.map(v => v.x));
      const maxX = Math.max(...p.interior.map(v => v.x));
      const minZ = Math.min(...p.interior.map(v => v.z));
      const maxZ = Math.max(...p.interior.map(v => v.z));
      for (let x = minX + 5; x < maxX - 4; x += 11) {
        for (let z = minZ + 5; z < maxZ - 4; z += 11) {
          const pt = {x, z};
          const fp = buildingFootprints.find(f => f.parcelId === p.id);
          if (
            (Math.round(x + z) + p.id) % 3 !== 0 ||
            !pointInPolygon(pt, p.interior) ||
            !roadClear(pt, 2.0) ||
            (fp &&
              (pointInPolygon(pt, fp.points) ||
                fp.points.some((v, idx) => segmentDistance(pt, pt, v, fp.points[(idx + 1) % 4]) < 3.2)))
          ) {
            continue;
          }
          planter(x, z, 2.6, 2.6);
          tree(x, z, 0.78, p.id + Math.round(x));
        }
      }
    }
  }

  // 3. Dense CBD Roadway Mesh, Crosswalks, Boulevard Medians & Cantilever Traffic Signals
  const expresswayKeys = new Set(zhujiangDefinition.expresswayLinks ?? []);
  for (const e of netEdges.filter(edge => edge.from < edge.to)) {
    const a = netNodes[e.from];
    const b = netNodes[e.to];
    const angle = Math.atan2(e.dx, e.dz);
    const isBlvd = expresswayKeys.has(e.key);
    const roadW = isBlvd ? 10.6 : 9;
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
    if (isBlvd) {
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
    if (roadClear(mid, 0.3)) lamp(mid.x, mid.z, angle, isBlvd);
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

  return {
    mapId: 'zhujiang',
    districtModels,
    citySurfaces,
    buildingFootprints,
    terrainOutline,
    underlays: [
      {points: HUACHENG_NORTH_POLY, kind: 'park'},
      {points: HUACHENG_SOUTH_POLY, kind: 'park'},
      ...HUACHENG_POOLS.map(points => ({points, kind: 'water' as const})),
    ],
    cameraPresets: {
      perspective: {pos: [248, 178, 286], target: [42, 24, 18], fitBase: 1.05},
      overview: {pos: [395, 315, 385], target: [10, 12, 4], fitBase: 1.15},
      top: {pos: [0, 565, 22], target: [0, 0, 0], fitBase: 1.15},
      closeup: {pos: [90, 44, 126], target: [154, 24, 34], fitBase: 1.0},
    },
    presetLabels: {
      perspective: '默认视角',
      overview: '珠江新城全景',
      top: '俯视路网',
      closeup: '花城广场近景',
    },
    expresswayKeys,
  };
}
