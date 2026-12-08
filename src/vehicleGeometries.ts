import {BufferGeometry, CylinderGeometry, ExtrudeGeometry, Shape} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export type VehicleClass = 'sedan' | 'suv' | 'van' | 'bus';

export type VehicleClassSpec = {
  width: number;
  length: number;
  roofY: number;
  wheelX: number;
  wheelZ: number;
  wheelR: number;
  lightY: number;
  headSpread: number;
  bodyGeo: BufferGeometry;
  cabinGeo: BufferGeometry;
  accentGeo: BufferGeometry | null;
};

function makeProfile(
  pts: ReadonlyArray<readonly [number, number]>,
  width: number,
  bevelSize = 0.05,
  bevelThickness = 0.05,
): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - bevelThickness * 2);
  const geo = new ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  geo.translate(0, 0, -innerDepth / 2);
  // Map +X_2d (front) -> +Z_3d (vehicle heading), extrusion depth -> X_3d (width)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function combine(parts: BufferGeometry[]): BufferGeometry {
  const nonIndexed = parts.map(g => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(nonIndexed)!;
  parts.forEach(g => g.dispose());
  nonIndexed.forEach(g => g.dispose());
  return merged;
}

export function createVehicleGeometrySet() {
  // 1. Sedan (3.76m sleek fastback: lower body stops at y=0.72 so wrap-around glass cabin is 100% exposed)
  const sedanBody = makeProfile(
    [
      [-1.80, 0.24],
      [1.76, 0.24],
      [1.84, 0.44],
      [1.68, 0.66],
      [0.82, 0.74],
      [-1.34, 0.74],
      [-1.78, 0.70],
      [-1.84, 0.44],
    ],
    1.74,
    0.05,
    0.07,
  );
  const sedanCabin = makeProfile(
    [
      [-1.22, 0.72],
      [0.74, 0.72],
      [0.24, 1.14],
      [-0.82, 1.14],
    ],
    1.54,
    0.03,
    0.04,
  );
  const sedanAccent = combine([
    // Sculpted painted roof cap sitting flush on top of the exposed glass greenhouse
    makeProfile(
      [
        [-0.86, 1.12],
        [0.26, 1.12],
        [0.14, 1.21],
        [-0.74, 1.21],
      ],
      1.44,
      0.02,
      0.03,
    ),
    // Sporty rear lip spoiler
    makeProfile(
      [
        [-1.78, 0.74],
        [-1.56, 0.74],
        [-1.60, 0.83],
        [-1.80, 0.83],
      ],
      1.50,
      0.015,
      0.02,
    ),
  ]);

  // 2. SUV (3.84m bold crossover: lower body stops at y=0.84, exposed upright glass greenhouse above)
  const suvBody = makeProfile(
    [
      [-1.84, 0.26],
      [1.82, 0.26],
      [1.90, 0.52],
      [1.74, 0.80],
      [0.86, 0.86],
      [-1.66, 0.86],
      [-1.88, 0.54],
    ],
    1.84,
    0.06,
    0.08,
  );
  const suvCabin = makeProfile(
    [
      [-1.54, 0.84],
      [0.78, 0.84],
      [0.36, 1.36],
      [-1.34, 1.36],
    ],
    1.62,
    0.03,
    0.04,
  );
  const suvAccent = combine([
    makeProfile(
      [
        [-1.38, 1.34],
        [0.38, 1.34],
        [0.28, 1.43],
        [-1.28, 1.43],
      ],
      1.52,
      0.02,
      0.03,
    ),
    makeProfile(
      [
        [-1.18, 1.43],
        [0.20, 1.43],
        [0.14, 1.51],
        [-1.12, 1.51],
      ],
      1.20,
      0.015,
      0.02,
    ),
  ]);

  // 3. Van / EV Shuttle (4.0m aerodynamic MPV/van with sloped panorama windshield & roof pod)
  const vanBody = makeProfile(
    [
      [-1.92, 0.24],
      [1.90, 0.24],
      [1.98, 0.54],
      [1.78, 0.90],
      [-1.78, 0.90],
      [-1.94, 0.52],
    ],
    1.84,
    0.06,
    0.07,
  );
  const vanCabin = makeProfile(
    [
      [-1.68, 0.88],
      [1.68, 0.88],
      [1.12, 1.50],
      [-1.56, 1.50],
    ],
    1.68,
    0.025,
    0.04,
  );
  const vanAccent = combine([
    makeProfile(
      [
        [-1.60, 1.48],
        [1.14, 1.48],
        [1.04, 1.58],
        [-1.52, 1.58],
      ],
      1.58,
      0.02,
      0.03,
    ),
    makeProfile(
      [
        [-1.24, 1.58],
        [0.52, 1.58],
        [0.44, 1.67],
        [-1.18, 1.67],
      ],
      1.22,
      0.015,
      0.02,
    ),
  ]);

  // 4. City Bus (4.86m panoramic transit coach: lower apron to 0.92, tall wrap-around glass 0.90..1.72, roof cap + battery pod)
  const busBody = makeProfile(
    [
      [-2.36, 0.24],
      [2.34, 0.24],
      [2.42, 0.58],
      [2.34, 0.92],
      [-2.34, 0.92],
      [-2.40, 0.54],
    ],
    1.94,
    0.05,
    0.07,
  );
  const busCabin = makeProfile(
    [
      [-2.22, 0.90],
      [2.26, 0.90],
      [2.16, 1.72],
      [-2.20, 1.72],
    ],
    1.84,
    0.025,
    0.035,
  );
  const busAccent = combine([
    makeProfile(
      [
        [-2.24, 1.70],
        [2.20, 1.70],
        [2.06, 1.88],
        [-2.14, 1.88],
      ],
      1.86,
      0.03,
      0.04,
    ),
    makeProfile(
      [
        [-1.42, 1.88],
        [1.05, 1.88],
        [0.92, 2.08],
        [-1.30, 2.08],
      ],
      1.18,
      0.025,
      0.03,
    ),
  ]);

  // Detailed wheels (deep dark tire + bright alloy rim protruding noticeably)
  const wheelTireGeo = new CylinderGeometry(0.36, 0.36, 0.24, 14);
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = new CylinderGeometry(0.22, 0.22, 0.26, 10);
  wheelRimGeo.rotateZ(Math.PI / 2);

  const classes: Record<VehicleClass, VehicleClassSpec> = {
    sedan: {
      width: 1.82,
      length: 3.74,
      roofY: 1.24,
      wheelX: 0.85,
      wheelZ: 1.14,
      wheelR: 0.35,
      lightY: 0.54,
      headSpread: 0.58,
      bodyGeo: sedanBody,
      cabinGeo: sedanCabin,
      accentGeo: sedanAccent,
    },
    suv: {
      width: 1.90,
      length: 3.82,
      roofY: 1.50,
      wheelX: 0.89,
      wheelZ: 1.18,
      wheelR: 0.38,
      lightY: 0.62,
      headSpread: 0.62,
      bodyGeo: suvBody,
      cabinGeo: suvCabin,
      accentGeo: suvAccent,
    },
    van: {
      width: 1.90,
      length: 3.98,
      roofY: 1.66,
      wheelX: 0.89,
      wheelZ: 1.22,
      wheelR: 0.37,
      lightY: 0.60,
      headSpread: 0.62,
      bodyGeo: vanBody,
      cabinGeo: vanCabin,
      accentGeo: vanAccent,
    },
    bus: {
      width: 2.00,
      length: 4.84,
      roofY: 2.10,
      wheelX: 0.94,
      wheelZ: 1.52,
      wheelR: 0.41,
      lightY: 0.62,
      headSpread: 0.68,
      bodyGeo: busBody,
      cabinGeo: busCabin,
      accentGeo: busAccent,
    },
  };

  const dispose = () => {
    wheelTireGeo.dispose();
    wheelRimGeo.dispose();
    Object.values(classes).forEach(spec => {
      spec.bodyGeo.dispose();
      spec.cabinGeo.dispose();
      spec.accentGeo?.dispose();
    });
  };

  return {classes, wheelTireGeo, wheelRimGeo, dispose};
}
