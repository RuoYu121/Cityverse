import {BufferGeometry, CylinderGeometry, ExtrudeGeometry, Shape} from 'three';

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
  bevelSize = 0.06,
  bevelThickness = 0.06,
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

export function createVehicleGeometrySet() {
  // 1. Sedan (3.45m sleek fastback silhouette)
  const sedanBody = makeProfile(
    [
      [-1.65, 0.22],
      [1.64, 0.22],
      [1.68, 0.44],
      [1.56, 0.64],
      [0.72, 0.72],
      [0.24, 1.06],
      [-0.78, 1.06],
      [-1.32, 0.76],
      [-1.64, 0.70],
      [-1.68, 0.42],
    ],
    1.62,
    0.06,
    0.08,
  );
  const sedanCabin = makeProfile(
    [
      [-1.12, 0.74],
      [0.64, 0.74],
      [0.22, 1.02],
      [-0.74, 1.02],
    ],
    1.38,
    0.03,
    0.05,
  );
  const sedanSpoiler = makeProfile(
    [
      [-1.64, 0.72],
      [-1.44, 0.72],
      [-1.48, 0.80],
      [-1.66, 0.80],
    ],
    1.42,
    0.015,
    0.02,
  );

  // 2. SUV (3.55m sculpted upright silhouette + roof rails)
  const suvBody = makeProfile(
    [
      [-1.70, 0.24],
      [1.68, 0.24],
      [1.72, 0.50],
      [1.60, 0.78],
      [0.74, 0.84],
      [0.34, 1.28],
      [-1.28, 1.28],
      [-1.66, 0.86],
      [-1.72, 0.52],
    ],
    1.70,
    0.06,
    0.08,
  );
  const suvCabin = makeProfile(
    [
      [-1.48, 0.84],
      [0.66, 0.84],
      [0.30, 1.22],
      [-1.22, 1.22],
    ],
    1.48,
    0.03,
    0.05,
  );
  const suvRails = makeProfile(
    [
      [-1.15, 1.32],
      [0.22, 1.32],
      [0.16, 1.39],
      [-1.10, 1.39],
    ],
    1.16,
    0.015,
    0.02,
  );

  // 3. Van / EV Shuttle (3.7m aerodynamic urban van)
  const vanBody = makeProfile(
    [
      [-1.78, 0.22],
      [1.76, 0.22],
      [1.82, 0.54],
      [1.66, 0.94],
      [1.06, 1.44],
      [-1.58, 1.44],
      [-1.78, 1.02],
      [-1.80, 0.48],
    ],
    1.70,
    0.06,
    0.08,
  );
  const vanCabin = makeProfile(
    [
      [-1.54, 0.86],
      [1.56, 0.86],
      [1.04, 1.38],
      [-1.44, 1.38],
    ],
    1.54,
    0.025,
    0.04,
  );
  const vanRack = makeProfile(
    [
      [-1.2, 1.48],
      [0.5, 1.48],
      [0.44, 1.56],
      [-1.14, 1.56],
    ],
    1.18,
    0.015,
    0.02,
  );

  // 4. City Bus (4.45m chamfered transit coach + panoramic glass + rooftop battery pod)
  const busBody = makeProfile(
    [
      [-2.16, 0.22],
      [2.14, 0.22],
      [2.20, 0.58],
      [2.16, 1.66],
      [1.96, 1.78],
      [-2.04, 1.78],
      [-2.18, 1.62],
      [-2.18, 0.50],
    ],
    1.80,
    0.06,
    0.07,
  );
  const busCabin = makeProfile(
    [
      [-1.96, 0.88],
      [2.04, 0.88],
      [2.02, 1.58],
      [-1.96, 1.58],
    ],
    1.72,
    0.02,
    0.03,
  );
  const busPod = makeProfile(
    [
      [-1.35, 1.82],
      [0.95, 1.82],
      [0.82, 1.98],
      [-1.22, 1.98],
    ],
    1.12,
    0.025,
    0.03,
  );

  // Shared detailed wheels (tire + alloy hubcap)
  const wheelTireGeo = new CylinderGeometry(0.33, 0.33, 0.22, 14);
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = new CylinderGeometry(0.19, 0.19, 0.24, 10);
  wheelRimGeo.rotateZ(Math.PI / 2);

  const classes: Record<VehicleClass, VehicleClassSpec> = {
    sedan: {
      width: 1.74,
      length: 3.48,
      roofY: 1.12,
      wheelX: 0.80,
      wheelZ: 1.06,
      wheelR: 0.32,
      lightY: 0.52,
      headSpread: 0.56,
      bodyGeo: sedanBody,
      cabinGeo: sedanCabin,
      accentGeo: sedanSpoiler,
    },
    suv: {
      width: 1.82,
      length: 3.56,
      roofY: 1.38,
      wheelX: 0.84,
      wheelZ: 1.10,
      wheelR: 0.35,
      lightY: 0.62,
      headSpread: 0.58,
      bodyGeo: suvBody,
      cabinGeo: suvCabin,
      accentGeo: suvRails,
    },
    van: {
      width: 1.82,
      length: 3.74,
      roofY: 1.54,
      wheelX: 0.84,
      wheelZ: 1.16,
      wheelR: 0.34,
      lightY: 0.60,
      headSpread: 0.58,
      bodyGeo: vanBody,
      cabinGeo: vanCabin,
      accentGeo: vanRack,
    },
    bus: {
      width: 1.92,
      length: 4.50,
      roofY: 1.98,
      wheelX: 0.89,
      wheelZ: 1.42,
      wheelR: 0.38,
      lightY: 0.58,
      headSpread: 0.64,
      bodyGeo: busBody,
      cabinGeo: busCabin,
      accentGeo: busPod,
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
