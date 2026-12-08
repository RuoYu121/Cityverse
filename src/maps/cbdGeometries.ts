import {
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  PlaneGeometry,
  Shape,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

function combine(parts: BufferGeometry[]): BufferGeometry {
  const nonIndexed = parts.map(g => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(nonIndexed)!;
  parts.forEach(g => g.dispose());
  nonIndexed.forEach(g => g.dispose());
  return merged;
}

/** Smooth curved-triangle Reuleaux prism (signature silhouette of Guangzhou IFC West Tower). */
export function createReuleauxTowerGeo(): BufferGeometry {
  const shape = new Shape();
  const r = 0.5;
  const bulge = 0.64;
  const angles = [Math.PI / 2, Math.PI / 2 + (Math.PI * 2) / 3, Math.PI / 2 + (Math.PI * 4) / 3];
  const verts = angles.map(a => [Math.cos(a) * r, Math.sin(a) * r] as const);

  shape.moveTo(verts[0][0], verts[0][1]);
  for (let i = 0; i < 3; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % 3];
    const midAngle = (angles[i] + (i === 2 ? angles[0] + Math.PI * 2 : angles[i + 1])) / 2;
    const ctrlX = Math.cos(midAngle) * bulge;
    const ctrlY = Math.sin(midAngle) * bulge;
    shape.quadraticCurveTo(ctrlX, ctrlY, b[0], b[1]);
    void a;
  }
  shape.closePath();

  const g = new ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 14,
  });
  g.translate(0, 0, -0.5);
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Architectural fluted/stepped-corner skyscraper shaft (signature Chow Tai Fook East Tower & CBD slabs). */
export function createFlutedTowerGeo(): BufferGeometry {
  const s = new Shape();
  const a = 0.5;
  const b = 0.37;
  const c = 0.19;
  const pts: Array<[number, number]> = [
    [-b, -a],
    [b, -a],
    [b, -b],
    [a, -b],
    [a, -c],
    [b + 0.06, -c],
    [b + 0.06, c],
    [a, c],
    [a, b],
    [b, b],
    [b, a],
    [-b, a],
    [-b, b],
    [-a, b],
    [-a, c],
    [-b - 0.06, c],
    [-b - 0.06, -c],
    [-a, -c],
    [-a, -b],
    [-b, -b],
  ];
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();

  const g = new ExtrudeGeometry(s, {depth: 1, bevelEnabled: false, steps: 1});
  g.translate(0, 0, -0.5);
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Faceted slanted diamond crystal glass pavilion (Huacheng Square / Mall of the World skylights). */
export function createCrystalPrismGeo(): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.5, -0.35);
  s.lineTo(0.32, -0.35);
  s.lineTo(0.5, 0.35);
  s.lineTo(-0.18, 0.35);
  s.closePath();
  const g = new ExtrudeGeometry(s, {
    depth: 1,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.06,
    bevelThickness: 0.08,
    steps: 1,
  });
  g.translate(0, 0, -0.5);
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Flowing sculpted double-curved wave roof canopy (Children's Palace & GT Land Spring/Autumn). */
export function createWaveRoofGeo(): BufferGeometry {
  const g = new PlaneGeometry(1, 1, 14, 10);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = Math.sin(x * Math.PI * 1.4) * 0.32 + Math.cos(z * Math.PI) * 0.24 - 0.06;
    pos.setY(i, y);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Tapered multi-limb tree trunk (main stem + 3 diverging upper branches). */
export function createBranchedTrunkGeo(): BufferGeometry {
  const stem = new CylinderGeometry(0.11, 0.2, 0.72, 7);
  stem.translate(0, -0.14, 0);

  const branchA = new CylinderGeometry(0.055, 0.095, 0.44, 6);
  branchA.rotateZ(0.42);
  branchA.translate(-0.1, 0.28, 0.05);

  const branchB = new CylinderGeometry(0.05, 0.09, 0.42, 6);
  branchB.rotateZ(-0.38);
  branchB.rotateX(0.24);
  branchB.translate(0.11, 0.26, -0.04);

  const branchC = new CylinderGeometry(0.05, 0.085, 0.4, 6);
  branchC.rotateX(-0.44);
  branchC.translate(0.02, 0.27, 0.1);

  return combine([stem, branchA, branchB, branchC]);
}

/** Rich 7-lobe asymmetric architectural-maquette botanical tree crown (unit diameter ~1). */
export function createLayeredCrownGeo(): BufferGeometry {
  const lobes: Array<[number, number, number, number, number]> = [
    [0, 0.14, 0, 0.36, 1],
    [-0.24, 0.04, 0.16, 0.27, 0],
    [0.25, 0.02, -0.15, 0.28, 0],
    [0.14, 0.18, 0.22, 0.24, 0],
    [-0.18, 0.16, -0.2, 0.25, 0],
    [0.02, -0.08, -0.25, 0.23, 0],
    [-0.08, -0.06, 0.26, 0.22, 0],
  ];
  const parts = lobes.map(([lx, ly, lz, r, detail]) => {
    const g = new IcosahedronGeometry(r, detail);
    g.scale(1.12, 0.86, 1.08);
    g.translate(lx, ly, lz);
    return g;
  });
  return combine(parts);
}
