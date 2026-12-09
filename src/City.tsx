import {memo, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Html, Line, OrbitControls} from '@react-three/drei';
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Object3D,
  PCFSoftShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Shape as ThreeShape,
  Sphere,
  SphereGeometry,
  Texture,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {SMAAPass} from 'three/examples/jsm/postprocessing/SMAAPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {RoundedBoxGeometry} from 'three-stdlib';
import type {OrbitControls as OrbitControlsType} from 'three-stdlib';
import type {Surface} from './cityLayout';
import {
  getCityScene,
  signalHeadPosition,
  type Kind,
  type Part,
} from './cityModels';
import {dayAtmosphere, dayState, sunDirection, type DaylightMode} from './dayCycle';
import {
  createBranchedTrunkGeo,
  createCrystalPrismGeo,
  createFlutedTowerGeo,
  createLayeredCrownGeo,
  createReuleauxTowerGeo,
  createWaveRoofGeo,
} from './maps/cbdGeometries';
import type {CameraPreset, CameraPresetSpec, CitySceneData, MapId} from './maps/types';
import {activeHeroRoad, CITY_HALF_EXTENT, junctionRadii, names} from './network';
import Ocean from './Ocean';
import {
  createAsphaltTexture,
  createFacadeTextures,
  createGrassTexture,
  createHeadlightBeamTexture,
  createPaverTexture,
  createStoneTexture,
} from './proceduralTextures';
import {routePolyline} from './routeGeometry';
import {carPose, edges, entryProgress, lanePoint, nodes, stopProgress} from './simulation';
import {roadHighlights, selectedVehicle, useCity} from './store';
import {createVehicleGeometrySet, type VehicleClass} from './vehicleGeometries';
import FancySelect from './FancySelect';

type ViewPreset = CameraPreset;

const VEHICLE_CLASSES: VehicleClass[] = ['sedan', 'suv', 'van', 'bus'];
const CLASS_LABELS: Record<VehicleClass, string> = {
  sedan: '轿车',
  suv: 'SUV',
  van: '厢货',
  bus: '巴士',
};

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

type RoadLaneItem = (typeof edges)[number] & {
  start: {x: number; z: number};
  end: {x: number; z: number};
};

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform float uDaylight;
  uniform float uGolden;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
    col = mix(col, uZenith, smoothstep(0.18, 0.78, h));

    float sunDot = max(dot(dir, normalize(uSunDir)), 1e-4);
    float horizonBand = exp(-h * 5.2) * uGolden;
    col += uSunColor * horizonBand * (0.25 + 0.55 * pow(sunDot, 2.0));

    float halo = pow(sunDot, mix(10.0, 18.0, uDaylight)) * (0.16 + 0.45 * uGolden + 0.2 * uDaylight);
    float disc = smoothstep(0.9985, 0.9996, sunDot) * mix(0.65, 1.45, uDaylight);
    col += uSunColor * (halo + disc);

    float nightMask = smoothstep(0.42, 0.05, uDaylight) * smoothstep(0.04, 0.28, dir.y);
    if (nightMask > 0.01) {
      vec3 cell = floor(dir * 260.0);
      float rnd = hash31(cell);
      if (rnd > 0.993) {
        vec3 center = normalize(cell + 0.5);
        float d = length(dir - center) * 260.0;
        float twinkle = 0.7 + 0.3 * sin(uTime * 1.8 + rnd * 120.0);
        float star = smoothstep(0.45, 0.05, d) * twinkle * nightMask;
        col += vec3(0.84, 0.92, 1.0) * star * 1.35;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

function SkyDome({reducedMotion}: {reducedMotion: boolean}) {
  const {invalidate} = useThree();
  const palette = useMemo(
    () => ({
      zenithDay: new Color('#296482'),
      zenithBlue: new Color('#1a2d4d'),
      zenithGolden: new Color('#3f4c70'),
      zenithNight: new Color('#050d17'),
      midDay: new Color('#4d8da6'),
      midBlue: new Color('#2c3f63'),
      midGolden: new Color('#b5685a'),
      midNight: new Color('#091524'),
      horizonDay: new Color('#7ab3c4'),
      horizonBlue: new Color('#3b4e6e'),
      horizonGolden: new Color('#e59b67'),
      horizonNight: new Color('#0c1b2c'),
      sunDay: new Color('#fff3d9'),
      sunGolden: new Color('#ff8f4d'),
      sunNight: new Color('#b7d5f5'),
      tmp: new Color(),
    }),
    [],
  );

  const uniforms = useMemo(
    () => ({
      uSunDir: {value: new Vector3(-0.3, 0.75, 0.55)},
      uZenith: {value: new Color('#296482')},
      uMid: {value: new Color('#4d8da6')},
      uHorizon: {value: new Color('#7ab3c4')},
      uSunColor: {value: new Color('#fff3d9')},
      uDaylight: {value: 0.7},
      uGolden: {value: 0},
      uTime: {value: 0},
    }),
    [],
  );

  useFrame((_, delta) => {
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const atm = dayAtmosphere(day.hour);
    const dir = sunDirection(day.hour);
    uniforms.uSunDir.value.set(dir[0], dir[1], dir[2]);
    if (!reducedMotion && state.running) {
      uniforms.uTime.value += Math.min(delta, 0.05);
    }
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-6 * delta);
    uniforms.uDaylight.value += (day.daylight - uniforms.uDaylight.value) * alpha;
    uniforms.uGolden.value += (atm.golden - uniforms.uGolden.value) * alpha;

    palette.tmp
      .copy(palette.zenithNight)
      .lerp(palette.zenithBlue, atm.blueHour * 0.75)
      .lerp(palette.zenithDay, day.daylight)
      .lerp(palette.zenithGolden, atm.golden * 0.6);
    uniforms.uZenith.value.lerp(palette.tmp, alpha);

    palette.tmp
      .copy(palette.midNight)
      .lerp(palette.midBlue, atm.blueHour * 0.75)
      .lerp(palette.midDay, day.daylight)
      .lerp(palette.midGolden, atm.golden * 0.65);
    uniforms.uMid.value.lerp(palette.tmp, alpha);

    palette.tmp
      .copy(palette.horizonNight)
      .lerp(palette.horizonBlue, atm.blueHour * 0.75)
      .lerp(palette.horizonDay, day.daylight)
      .lerp(palette.horizonGolden, atm.golden * 0.82);
    uniforms.uHorizon.value.lerp(palette.tmp, alpha);

    palette.tmp
      .copy(palette.sunNight)
      .lerp(palette.sunDay, day.daylight)
      .lerp(palette.sunGolden, atm.golden * 0.88);
    uniforms.uSunColor.value.lerp(palette.tmp, alpha);

    if (!reducedMotion && state.running) invalidate();
  });

  return (
    <mesh name="sky-dome" frustumCulled={false}>
      <sphereGeometry args={[1450, 32, 24]} />
      <shaderMaterial
        vertexShader={SKY_VERTEX}
        fragmentShader={SKY_FRAGMENT}
        uniforms={uniforms}
        side={BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
}

function Shape({kind}: {kind: Kind}) {
  const geometry = useMemo(() => {
    if (kind === 'stone') return new RoundedBoxGeometry(1, 1, 1, 2, 0.035);
    if (kind === 'reuleauxTower') return createReuleauxTowerGeo();
    if (kind === 'flutedTower') return createFlutedTowerGeo();
    if (kind === 'crystalPrism') return createCrystalPrismGeo();
    if (kind === 'waveRoof') return createWaveRoofGeo();
    if (kind === 'treeTrunk') return createBranchedTrunkGeo();
    if (kind === 'treeCrown') return createLayeredCrownGeo();
    if (kind === 'chamferTower') {
      const c = 0.14;
      const shape = new ThreeShape();
      shape.moveTo(-0.5 + c, -0.5);
      shape.lineTo(0.5 - c, -0.5);
      shape.lineTo(0.5, -0.5 + c);
      shape.lineTo(0.5, 0.5 - c);
      shape.lineTo(0.5 - c, 0.5);
      shape.lineTo(-0.5 + c, 0.5);
      shape.lineTo(-0.5, 0.5 - c);
      shape.lineTo(-0.5, -0.5 + c);
      shape.closePath();
      const g = new ExtrudeGeometry(shape, {depth: 1, bevelEnabled: false, steps: 1});
      g.translate(0, 0, -0.5);
      g.rotateX(-Math.PI / 2);
      g.computeVertexNormals();
      return g;
    }
    if (kind === 'pitchedRoof') {
      const g = new ConeGeometry(0.72, 1, 4);
      g.rotateY(Math.PI / 4);
      g.computeVertexNormals();
      return g;
    }
    if (kind === 'canopy')
      return new CylinderGeometry(1, 1, 1, 28, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
    if (kind === 'arch') return new TorusGeometry(1, 0.018, 4, 32, Math.PI);
    if (['cylinder', 'glassCylinder', 'water', 'asphaltDisc'].includes(kind))
      return new CylinderGeometry(1, 1, 1, 32);
    if (kind === 'cone') return new ConeGeometry(1, 1, 12);
    if (kind === 'sphere' || kind === 'foliageWarm') return new IcosahedronGeometry(1, 2);
    if (kind === 'beacon') return new IcosahedronGeometry(1, 1);
    return new BoxGeometry();
  }, [kind]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

type TextureBundle = {
  facadeMap: Texture;
  facadeRough: Texture;
  stoneMap: Texture;
  asphaltMap: Texture;
};

const StaticBatch = memo(function StaticBatch({
  kind,
  parts,
  textures,
  reducedMotion,
}: {
  kind: Kind;
  parts: Part[];
  textures: TextureBundle;
  reducedMotion: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const yaw = useMemo(() => new Quaternion(), []);
  const axis = useMemo(() => new Vector3(0, 1, 0), []);
  const lightMaterial = useRef<MeshBasicMaterial>(null);
  const palette = useMemo(
    () => ({
      warmDay: new Color('#6d7a7b'),
      warmNight: new Color('#ffdf9e'),
      coolDay: new Color('#778c98'),
      coolNight: new Color('#ccecff'),
      offLamp: new Color('#4d5f66'),
      onLamp: new Color('#ffe2a8'),
      beaconOff: new Color('#5c2b33'),
      beaconOn: new Color('#ff4a5e'),
      target: new Color(),
    }),
    [],
  );

  useFrame(({clock}, delta) => {
    if (!lightMaterial.current) return;
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const atm = dayAtmosphere(day.hour);
    const night = state.daylightMode === 'night' ? 1 : state.daylightMode === 'day' ? 0 : atm.nightLights;
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-8 * delta);

    if (kind === 'lamp') {
      const target = palette.target
        .copy(palette.offLamp)
        .lerp(palette.onLamp, night)
        .multiplyScalar(1 + 1.15 * night);
      lightMaterial.current.color.lerp(target, alpha);
    } else if (kind === 'glow') {
      const target = palette.target
        .copy(palette.warmDay)
        .lerp(palette.warmNight, night)
        .multiplyScalar(1 + 0.45 * night);
      lightMaterial.current.color.lerp(target, alpha);
    } else if (kind === 'glowCool') {
      const target = palette.target
        .copy(palette.coolDay)
        .lerp(palette.coolNight, night)
        .multiplyScalar(1 + 0.38 * night);
      lightMaterial.current.color.lerp(target, alpha);
    } else if (kind === 'beacon') {
      const pulse = reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(clock.elapsedTime * 2.6);
      lightMaterial.current.color
        .copy(palette.beaconOff)
        .lerp(palette.beaconOn, (0.25 + 0.75 * night) * pulse)
        .multiplyScalar(1 + night * (1.8 * pulse));
    }
  });

  useLayoutEffect(() => {
    const mesh = ref.current!;
    parts.forEach((p, i) => {
      dummy.position.set(...p.p);
      dummy.scale.set(...p.s);
      dummy.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
      dummy.quaternion.premultiply(yaw.setFromAxisAngle(axis, p.yaw ?? 0));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, new Color(p.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts, dummy, yaw, axis]);

  const glazing = ['glass', 'glassCylinder', 'chamferTower', 'reuleauxTower', 'flutedTower', 'crystalPrism', 'canopy'].includes(kind);
  const emissiveKind = ['glow', 'glowCool', 'lamp', 'beacon'].includes(kind);
  const isAsphalt = kind === 'asphalt' || kind === 'asphaltDisc';
  const untexturedGlass = kind === 'canopy' || kind === 'crystalPrism';

  return (
    <instancedMesh
      name={`city-${kind}`}
      ref={ref}
      args={[undefined, undefined, parts.length]}
      castShadow={!emissiveKind && kind !== 'water' && !isAsphalt}
      receiveShadow={!emissiveKind}
    >
      <Shape kind={kind} />
      {emissiveKind ? (
        <meshBasicMaterial
          ref={lightMaterial}
          color={kind === 'lamp' ? '#4d5f66' : kind === 'beacon' ? '#ff4a5e' : '#778c98'}
          toneMapped={false}
        />
      ) : glazing ? (
        <meshPhysicalMaterial
          map={untexturedGlass ? undefined : textures.facadeMap}
          roughnessMap={untexturedGlass ? undefined : textures.facadeRough}
          roughness={kind === 'crystalPrism' ? 0.12 : 0.22}
          metalness={kind === 'crystalPrism' ? 0.32 : 0.48}
          clearcoat={0.85}
          clearcoatRoughness={0.1}
          envMapIntensity={1.35}
          side={untexturedGlass ? DoubleSide : undefined}
        />
      ) : kind === 'waveRoof' ? (
        <meshPhysicalMaterial roughness={0.32} metalness={0.44} clearcoat={0.5} side={DoubleSide} />
      ) : kind === 'treeTrunk' ? (
        <meshStandardMaterial roughness={0.94} metalness={0.02} />
      ) : kind === 'treeCrown' ? (
        <meshStandardMaterial roughness={0.82} metalness={0.02} />
      ) : kind === 'pitchedRoof' ? (
        <meshStandardMaterial roughness={0.62} metalness={0.14} />
      ) : kind === 'water' ? (
        <meshPhysicalMaterial roughness={0.1} metalness={0.28} clearcoat={1} clearcoatRoughness={0.08} />
      ) : isAsphalt ? (
        <meshStandardMaterial map={textures.asphaltMap} roughness={0.86} metalness={0.08} />
      ) : kind === 'stone' ? (
        <meshStandardMaterial map={textures.stoneMap} roughness={0.78} metalness={0.05} />
      ) : (
        <meshStandardMaterial roughness={0.86} metalness={0.04} />
      )}
    </instancedMesh>
  );
});

const SurfaceBatch = memo(function SurfaceBatch({
  kind,
  surfaces,
  grassMap,
  paverMap,
}: {
  kind: Surface['kind'];
  surfaces: Surface[];
  grassMap: Texture;
  paverMap: Texture;
}) {
  const geometry = useMemo(() => {
    const uvScale = kind === 'grass' ? 18 : kind === 'paving' ? 14 : 24;
    const rimTone = new Color(kind === 'grass' ? '#8f9b7e' : '#8b8779');
    const rimMix = kind === 'grass' ? 0.58 : 0.22;
    const pieces = surfaces
      .filter(s => s.kind === kind)
      .map(s => {
        const shape = new ThreeShape(s.points.map(p => new Vector2(p.x, -p.z)));
        const useBevel = kind === 'grass' || kind === 'paving';
        const g = new ExtrudeGeometry(shape, {
          depth: s.depth,
          bevelEnabled: useBevel,
          bevelThickness: kind === 'grass' ? 0.028 : kind === 'paving' ? 0.016 : 0,
          bevelSize: kind === 'grass' ? 0.24 : kind === 'paving' ? 0.09 : 0,
          bevelSegments: kind === 'grass' ? 2 : 1,
          steps: 1,
        });
        g.rotateX(-Math.PI / 2);
        g.computeBoundingBox();
        const maxY = g.boundingBox?.max.y ?? s.depth;
        g.translate(0, s.top - maxY, 0);

        const norm = g.getAttribute('normal');
        if (norm) {
          for (let i = 0; i < norm.count; i++) {
            const nx = norm.getX(i);
            const ny = norm.getY(i);
            const nz = norm.getZ(i);
            const len = Math.hypot(nx, ny, nz);
            if (!Number.isFinite(nx + ny + nz) || len < 0.01) {
              norm.setXYZ(i, 0, 1, 0);
            } else {
              norm.setXYZ(i, nx / len, ny / len, nz / len);
            }
          }
          norm.needsUpdate = true;
        }

        const pos = g.getAttribute('position');
        const count = pos.count;
        const uvs = new Float32Array(count * 2);
        const color = new Color(s.color);
        const colors = new Float32Array(count * 3);
        const blended = new Color();
        for (let i = 0; i < count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          uvs[i * 2] = vx / uvScale;
          uvs[i * 2 + 1] = vz / uvScale;
          if (useBevel && vy < s.top - 0.006) {
            blended.copy(color).lerp(rimTone, rimMix);
          } else {
            blended.copy(color);
          }
          colors[i * 3] = blended.r;
          colors[i * 3 + 1] = blended.g;
          colors[i * 3 + 2] = blended.b;
        }
        g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
        g.setAttribute('color', new Float32BufferAttribute(colors, 3));
        return g;
      });
    if (!pieces.length) return null;
    const merged = mergeGeometries(pieces)!;
    pieces.forEach(g => g.dispose());
    return merged;
  }, [kind, surfaces]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  if (kind === 'water') {
    return (
      <mesh geometry={geometry} receiveShadow>
        <meshPhysicalMaterial
          vertexColors
          roughness={0.12}
          metalness={0.16}
          clearcoat={0.78}
          clearcoatRoughness={0.08}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>
    );
  }
  const map = kind === 'grass' ? grassMap : kind === 'paving' ? paverMap : undefined;
  return (
    <mesh geometry={geometry} receiveShadow castShadow={kind === 'terrain'}>
      <meshStandardMaterial
        vertexColors
        map={map}
        roughness={kind === 'grass' ? 0.94 : 0.88}
        metalness={0.03}
      />
    </mesh>
  );
});

const Town = memo(function Town({scene, reducedMotion}: {scene: CitySceneData; reducedMotion: boolean}) {
  const gl = useThree(s => s.gl);
  const textures = useMemo(() => {
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const facade = createFacadeTextures(aniso);
    return {
      facadeMap: facade.map,
      facadeRough: facade.roughnessMap,
      stoneMap: createStoneTexture(aniso),
      asphaltMap: createAsphaltTexture(aniso),
      grassMap: createGrassTexture(aniso),
      paverMap: createPaverTexture(aniso),
    };
  }, [gl]);
  useEffect(
    () => () => {
      textures.facadeMap.dispose();
      textures.facadeRough.dispose();
      textures.stoneMap.dispose();
      textures.asphaltMap.dispose();
      textures.grassMap.dispose();
      textures.paverMap.dispose();
    },
    [textures],
  );

  return (
    <>
      {(['terrain', 'paving', 'grass', 'water'] as const).map(k => (
        <SurfaceBatch
          key={k}
          kind={k}
          surfaces={scene.citySurfaces}
          grassMap={textures.grassMap}
          paverMap={textures.paverMap}
        />
      ))}
      {(Object.keys(scene.districtModels) as Kind[])
        .filter(k => scene.districtModels[k].length)
        .map(k => (
          <StaticBatch
            key={k}
            kind={k}
            parts={scene.districtModels[k]}
            textures={textures}
            reducedMotion={reducedMotion}
          />
        ))}
      <StreetLightPools lamps={scene.districtModels.lamp} />
    </>
  );
});

function StreetLightPools({lamps}: {lamps: Part[]}) {
  const ref = useRef<InstancedMesh>(null);
  const material = useRef<MeshBasicMaterial>(null);
  const texture = useMemo(() => {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const r = Math.hypot(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1);
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(Math.max(0, 1 - r) ** 2.2 * 255);
      }
    const t = new DataTexture(data, size, size, RGBAFormat);
    t.needsUpdate = true;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!lamps.length || !ref.current) return;
    const dummy = new Object3D();
    lamps.forEach((p, i) => {
      dummy.position.set(p.p[0], 0.44, p.p[2]);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(8.2, 8.2, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [lamps]);
  useFrame(() => {
    if (!ref.current || !material.current) return;
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const night =
      state.daylightMode === 'night'
        ? 1
        : state.daylightMode === 'day'
          ? 0
          : dayAtmosphere(day.hour).nightLights;
    ref.current.visible = night > 0.02;
    material.current.opacity = night * 0.36;
  });
  if (!lamps.length) return null;
  return (
    <instancedMesh name="streetlight-pools" ref={ref} args={[undefined, undefined, lamps.length]} visible={false}>
      <planeGeometry />
      <meshBasicMaterial
        ref={material}
        map={texture}
        color="#ffd28c"
        transparent
        opacity={0}
        blending={AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

function buildSkyEnv(generator: PMREMGenerator, zenithHex: string, horizonHex: string) {
  const envScene = new Scene();
  const mat = new ShaderMaterial({
    uniforms: {
      uTop: {value: new Color(zenithHex)},
      uBot: {value: new Color(horizonHex)},
    },
    vertexShader: `varying vec3 vP; void main(){vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uBot; varying vec3 vP; void main(){gl_FragColor=vec4(mix(uBot,uTop,smoothstep(-0.1,0.75,vP.y)),1.0);}`,
    side: BackSide,
  });
  const geo = new SphereGeometry(10, 16, 12);
  const mesh = new Mesh(geo, mat);
  envScene.add(mesh);
  const target = generator.fromScene(envScene, 0.04);
  geo.dispose();
  mat.dispose();
  return target;
}

const Lighting = memo(function Lighting({
  lowQuality,
  reducedMotion,
}: {
  lowQuality: boolean;
  reducedMotion: boolean;
}) {
  const {gl, scene, invalidate} = useThree();
  const mode = useCity(s => s.daylightMode);
  const mapId = useCity(s => s.mapId);
  const dayElapsed = useCity(s => s.dayElapsed);
  const hemisphere = useRef<HemisphereLight>(null);
  const sun = useRef<DirectionalLight>(null);
  const sunTarget = useRef<Object3D>(null);
  const fill = useRef<DirectionalLight>(null);
  const sunDirRef = useRef(new Vector3(-0.42, 0.84, 0.37).normalize());
  const targetDirVec = useMemo(() => new Vector3(), []);

  useEffect(() => {
    if (sun.current && sunTarget.current) {
      sunTarget.current.position.set(0, 0, 0);
      sunTarget.current.updateMatrixWorld();
      sun.current.target = sunTarget.current;
    }
  }, [mapId]);

  const palette = useMemo(
    () => ({
      night: new Color('#0c1b2c'),
      day: new Color('#7ab3c4'),
      dusk: new Color('#e59b67'),
      hemiSkyDay: new Color('#cfeaf2'),
      hemiSkyDusk: new Color('#ffb996'),
      hemiSkyNight: new Color('#294b6b'),
      hemiGroundDay: new Color('#586b66'),
      hemiGroundNight: new Color('#131e2b'),
      moon: new Color('#9cc2e6'),
      sun: new Color('#fff3dc'),
      warm: new Color('#ff924f'),
      target: new Color(),
    }),
    [],
  );

  useEffect(() => {
    gl.shadowMap.autoUpdate = true;
    gl.shadowMap.needsUpdate = true;
    if (sun.current) {
      const radius = mapId === 'zhujiang' ? 320 : 210;
      const cam = sun.current.shadow.camera;
      cam.left = -radius;
      cam.right = radius;
      cam.top = radius;
      cam.bottom = -radius;
      cam.near = 20;
      cam.far = 920;
      cam.updateProjectionMatrix();
    }
    invalidate();
  }, [gl, invalidate, mapId, lowQuality]);

  const envMap = useMemo(() => {
    if (lowQuality) return null;
    const generator = new PMREMGenerator(gl);
    const target = buildSkyEnv(generator, '#3d7c9e', '#b5d6e0');
    generator.dispose();
    return target;
  }, [gl, lowQuality]);

  useEffect(() => {
    if (!envMap) return;
    const previous = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    scene.environment = envMap.texture;
    scene.environmentIntensity = 0.55;
    invalidate();
    return () => {
      scene.environment = previous;
      scene.environmentIntensity = previousIntensity;
      envMap.dispose();
    };
  }, [envMap, scene, invalidate]);

  useEffect(() => invalidate(), [mode, dayElapsed, reducedMotion, invalidate]);

  useFrame((_, delta) => {
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const atm = dayAtmosphere(day.hour);
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-7 * delta);
    let pending = false;

    const scalar = (value: number, target: number) => {
      if (Math.abs(value - target) > 0.001) pending = true;
      return value + (target - value) * alpha;
    };
    const color = (value: Color, target: Color) => {
      if (Math.max(Math.abs(value.r - target.r), Math.abs(value.g - target.g), Math.abs(value.b - target.b)) > 0.001)
        pending = true;
      value.lerp(target, alpha);
    };

    const sky = palette.target
      .copy(palette.night)
      .lerp(palette.day, day.daylight)
      .lerp(palette.dusk, atm.golden * 0.72);
    if (scene.background instanceof Color) {
      color(scene.background, sky);
      scene.fog?.color.copy(scene.background);
    }

    if (envMap) {
      scene.environmentIntensity = scalar(scene.environmentIntensity, 0.22 + 0.58 * day.daylight + 0.14 * atm.golden);
    }

    const dir = sunDirection(day.hour);
    targetDirVec.set(dir[0], dir[1], dir[2]).normalize();
    if (sunDirRef.current.distanceTo(targetDirVec) > 0.0008) pending = true;
    sunDirRef.current.lerp(targetDirVec, alpha).normalize();
    sun.current!.position.copy(sunDirRef.current).multiplyScalar(380);

    color(
      hemisphere.current!.color,
      palette.target.copy(palette.hemiSkyNight).lerp(palette.hemiSkyDay, day.daylight).lerp(palette.hemiSkyDusk, atm.golden * 0.55),
    );
    color(
      hemisphere.current!.groundColor,
      palette.target.copy(palette.hemiGroundNight).lerp(palette.hemiGroundDay, day.daylight),
    );
    hemisphere.current!.intensity = scalar(hemisphere.current!.intensity, 0.28 + 0.65 * day.daylight + 0.1 * atm.golden);
    sun.current!.intensity = scalar(sun.current!.intensity, 0.34 + 2.32 * atm.sunDirect + 0.45 * atm.golden);
    color(
      sun.current!.color,
      palette.target.copy(palette.moon).lerp(palette.sun, day.daylight).lerp(palette.warm, atm.golden * 0.88),
    );
    fill.current!.intensity = scalar(fill.current!.intensity, 0.32 + 0.28 * day.daylight + 0.12 * atm.golden);

    if (!reducedMotion && ((state.running && !state.replay) || state.timelapse || pending)) invalidate();
  });

  return (
    <>
      <object3D ref={sunTarget} />
      <hemisphereLight name="ambient-sky" ref={hemisphere} args={['#cfeaf2', '#586b66', 0.85]} />
      <directionalLight
        name="sun-light"
        ref={sun}
        castShadow
        position={[-145, 290, 128]}
        intensity={2.4}
        color="#fff3dc"
        shadow-mapSize={lowQuality ? [2048, 2048] : [4096, 4096]}
        shadow-camera-left={-280}
        shadow-camera-right={280}
        shadow-camera-top={280}
        shadow-camera-bottom={-280}
        shadow-camera-near={10}
        shadow-camera-far={960}
        shadow-bias={-0.00018}
        shadow-normalBias={0.035}
      />
      <directionalLight ref={fill} position={[80, 75, -110]} intensity={0.5} color="#9bcde3" />
    </>
  );
});

function PostProcessing({lowQuality}: {lowQuality: boolean}) {
  const {gl, scene, camera, size, invalidate} = useThree();
  const bundle = useMemo(() => {
    if (lowQuality) return null;
    const pr = gl.getPixelRatio();
    const target = new WebGLRenderTarget(
      Math.max(1, Math.floor(size.width * pr)),
      Math.max(1, Math.floor(size.height * pr)),
      {type: HalfFloatType, samples: gl.capabilities.isWebGL2 ? 4 : 0},
    );
    const composer = new EffectComposer(gl, target);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(new Vector2(size.width, size.height), 0.12, 0.4, 0.98);
    const smaaPass = new SMAAPass();
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(smaaPass);
    composer.addPass(outputPass);
    return {composer, bloomPass, target};
  }, [gl, scene, camera, lowQuality]);

  useEffect(() => {
    if (!bundle) return;
    bundle.composer.setPixelRatio(gl.getPixelRatio());
    bundle.composer.setSize(size.width, size.height);
    bundle.bloomPass.resolution.set(size.width, size.height);
    invalidate();
  }, [bundle, gl, size.width, size.height, invalidate]);

  useEffect(
    () => () => {
      bundle?.composer.dispose();
      bundle?.target.dispose();
    },
    [bundle],
  );

  useFrame((_, delta) => {
    if (!bundle) return;
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const atm = dayAtmosphere(day.hour);
    const night = state.daylightMode === 'night' ? 1 : state.daylightMode === 'day' ? 0 : atm.nightLights;
    bundle.bloomPass.threshold = 1.02 - 0.24 * night;
    bundle.bloomPass.strength = 0.08 + 0.36 * night + 0.08 * atm.golden;
    bundle.composer.render(delta);
  }, 1);

  return null;
}

function vehicleClassFor(id: number): VehicleClass {
  const mod = id % 10;
  if (mod === 9) return 'bus';
  if (mod >= 7) return 'van';
  if (mod >= 5) return 'suv';
  return 'sedan';
}

type VisualCarState = {
  x: number;
  z: number;
  angle: number;
  speed: number;
  pitch: number;
  spawnT: number;
  cls: VehicleClass;
  colorIdx: number;
};

type ExitingCarState = VisualCarState & {life: number};

const VEHICLE_COLORS = [
  '#eef3f7',
  '#7fb7d4',
  '#66c7b4',
  '#d8c3a5',
  '#9fb1c4',
  '#e08e79',
  '#3f7f9c',
  '#8fd6c5',
];

function Traffic({lowQuality, reducedMotion}: {lowQuality: boolean; reducedMotion: boolean}) {
  const invalidate = useThree(s => s.invalidate);
  useEffect(
    () =>
      useCity.subscribe((state, last) => {
        if (
          state.sim !== last.sim ||
          state.revision !== last.revision ||
          state.running !== last.running ||
          state.inspection !== last.inspection ||
          state.following !== last.following ||
          state.replay !== last.replay ||
          state.heatmap3D !== last.heatmap3D
        )
          invalidate();
      }),
    [invalidate],
  );

  const vehicleSet = useMemo(() => createVehicleGeometrySet(), []);
  useEffect(() => () => vehicleSet.dispose(), [vehicleSet]);

  const bodyRefs = useRef<Record<VehicleClass, InstancedMesh | null>>({
    sedan: null,
    suv: null,
    van: null,
    bus: null,
  });
  const cabinRefs = useRef<Record<VehicleClass, InstancedMesh | null>>({
    sedan: null,
    suv: null,
    van: null,
    bus: null,
  });
  const accentRefs = useRef<Record<VehicleClass, InstancedMesh | null>>({
    sedan: null,
    suv: null,
    van: null,
    bus: null,
  });
  const wheelTires = useRef<InstancedMesh>(null);
  const wheelRims = useRef<InstancedMesh>(null);
  const carShadows = useRef<InstancedMesh>(null);
  const carShadowMat = useRef<MeshBasicMaterial>(null);
  const head = useRef<InstancedMesh>(null);
  const tail = useRef<InstancedMesh>(null);
  const headCones = useRef<InstancedMesh>(null);
  const headConesMat = useRef<MeshBasicMaterial>(null);
  const hitProxyRef = useRef<InstancedMesh>(null);
  const signals = useRef<InstancedMesh>(null);
  const stopBars = useRef<InstancedMesh>(null);

  const proxyIds = useRef<number[]>([]);
  const classIds = useRef<Record<VehicleClass, number[]>>({
    sedan: [],
    suv: [],
    van: [],
    bus: [],
  });
  const trafficBounds = useMemo(() => new Sphere(new Vector3(), 460), []);
  const headlightTex = useMemo(() => createHeadlightBeamTexture(), []);
  const shadowTex = useMemo(() => {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) / size) * 2 - 1;
        const v = ((y + 0.5) / size) * 2 - 1;
        const d = Math.hypot(u * 1.15, v * 0.95);
        const a = Math.max(0, 1 - d) ** 1.75;
        const i = (y * size + x) * 4;
        data[i] = 8;
        data[i + 1] = 16;
        data[i + 2] = 22;
        data[i + 3] = Math.round(a * 225);
      }
    }
    const tex = new DataTexture(data, size, size, RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }, []);
  const coneGeo = useMemo(() => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  useEffect(
    () => () => {
      headlightTex.dispose();
      shadowTex.dispose();
      coneGeo.dispose();
    },
    [headlightTex, shadowTex, coneGeo],
  );

  const colors = useMemo(() => VEHICLE_COLORS.map(c => new Color(c)), []);
  const busColor = useMemo(() => new Color('#58b4ff'), []);
  const cabinTint = useMemo(() => new Color('#1c384a'), []);
  const roofTint = useMemo(() => new Color('#dce6ea'), []);
  const busGlowTint = useMemo(() => new Color(1.4, 1.25, 0.9), []);
  const signalColors = useMemo(
    () => ({
      redOn: new Color(1.9, 0.42, 0.48),
      amberOn: new Color(1.95, 1.35, 0.35),
      greenOn: new Color(0.35, 1.85, 1.15),
      off: new Color('#1c2d36'),
      stopRed: new Color('#fb7185'),
      stopAmber: new Color('#f59e0b'),
      stopGreen: new Color('#34d399'),
    }),
    [],
  );
  const headNightColor = useMemo(() => new Color(1.85, 1.72, 1.38), []);
  const headDayColor = useMemo(() => new Color('#eef4f7'), []);
  const tailBrakeColor = useMemo(() => new Color(2.4, 0.32, 0.42), []);
  const tailIdleColor = useMemo(() => new Color('#8c2f3b'), []);

  const dummy = useMemo(() => new Object3D(), []);
  const visualCars = useRef(new Map<number, VisualCarState>());
  const exitingCars = useRef(new Map<number, ExitingCarState>());
  const lastSimRef = useRef<unknown>(null);

  useFrame((_, delta) => {
    const state = useCity.getState();
    const sim = state.sim;
    if (lastSimRef.current !== sim) {
      lastSimRef.current = sim;
      visualCars.current.clear();
      exitingCars.current.clear();
    }

    const replay = state.replay?.frame;
    const vehicles = replay?.vehicles ?? sim.cars;
    const day = dayState(state.dayElapsed, state.daylightMode);
    const nightStrength =
      state.daylightMode === 'night'
        ? 1
        : state.daylightMode === 'day'
          ? 0
          : dayAtmosphere(day.hour).nightLights;
    const active = new Set<number>();

    if (state.running && !reducedMotion && !replay) invalidate();

    const dt = Math.min(delta, 0.05);
    let anyAnimatingLifecycle = false;

    vehicles.forEach(c => {
      active.add(c.id);
      const target = 'x' in c ? c : carPose(c);
      let v = visualCars.current.get(c.id);
      if (!v || Math.hypot(v.x - target.x, v.z - target.z) > 10) {
        const freshSpawn = !replay && !reducedMotion && state.sim.time > 0.25 ? 0 : 1;
        v = {
          x: target.x,
          z: target.z,
          angle: target.angle,
          speed: c.speed,
          pitch: 0,
          spawnT: freshSpawn,
          cls: vehicleClassFor(c.id),
          colorIdx: c.id % colors.length,
        };
        visualCars.current.set(c.id, v);
      } else {
        const factor = state.running && !reducedMotion && !replay ? Math.min(1, dt * 18) : 1;
        v.x += (target.x - v.x) * factor;
        v.z += (target.z - v.z) * factor;
        v.angle += Math.atan2(Math.sin(target.angle - v.angle), Math.cos(target.angle - v.angle)) * factor;
        const accel = (c.speed - v.speed) / Math.max(dt, 0.016);
        const targetPitch = reducedMotion ? 0 : Math.max(-0.04, Math.min(0.04, -accel * 0.0038));
        v.pitch += (targetPitch - v.pitch) * Math.min(1, dt * 10);
        v.speed = c.speed;
        if (v.spawnT < 1) {
          v.spawnT = reducedMotion ? 1 : Math.min(1, v.spawnT + dt / 0.45);
          anyAnimatingLifecycle = true;
        }
      }
    });

    for (const [id, v] of visualCars.current.entries()) {
      if (!active.has(id)) {
        if (!replay && !reducedMotion) {
          exitingCars.current.set(id, {...v, life: 1});
          anyAnimatingLifecycle = true;
        }
        visualCars.current.delete(id);
      }
    }

    for (const [id, ex] of exitingCars.current.entries()) {
      ex.life -= dt / 0.38;
      if (ex.life <= 0) {
        exitingCars.current.delete(id);
      } else {
        const coast = Math.max(1.8, ex.speed) * dt * 0.5;
        ex.x += Math.sin(ex.angle) * coast;
        ex.z += Math.cos(ex.angle) * coast;
        anyAnimatingLifecycle = true;
      }
    }

    if (anyAnimatingLifecycle) invalidate();

    const place = (
      mesh: InstancedMesh,
      i: number,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      angle: number,
      pitch = 0,
      roll = 0,
    ) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(pitch, angle, roll);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    };

    const classCount: Record<VehicleClass, number> = {sedan: 0, suv: 0, van: 0, bus: 0};
    let sharedCount = 0;
    let coneCount = 0;
    let proxyCount = 0;
    const maxPerClass = 640;
    const maxShared = 640;

    const emitCar = (id: number, v: VisualCarState, s: number, isExiting: boolean) => {
      const ci = classCount[v.cls];
      if (ci >= maxPerClass || sharedCount >= maxShared) return;

      const siIdx = sharedCount++;
      classCount[v.cls] = ci + 1;
      classIds.current[v.cls][ci] = isExiting ? -1 : id;

      const spec = vehicleSet.classes[v.cls];
      const {x, z, angle, pitch, cls} = v;
      const co = Math.cos(angle);
      const si = Math.sin(angle);
      const roadY = 0.24;

      if (!isExiting && hitProxyRef.current && proxyCount < maxShared) {
        const hitH = Math.max(1.85, (cls === 'bus' ? 2.25 : 1.75) * s);
        proxyIds.current[proxyCount] = id;
        place(
          hitProxyRef.current,
          proxyCount++,
          x,
          roadY + hitH * 0.5,
          z,
          spec.width * 1.55 * s,
          hitH,
          spec.length * 1.32 * s,
          angle,
          0,
          0,
        );
      }

      const bodyMesh = bodyRefs.current[cls]!;
      place(bodyMesh, ci, x, roadY, z, s, s, s, angle, pitch);
      bodyMesh.setColorAt(ci, cls === 'bus' ? busColor : colors[v.colorIdx]);

      if (lowQuality) return;

      if (carShadows.current) {
        place(carShadows.current, siIdx, x, 0.244, z, spec.width * 1.48 * s, 1, spec.length * 1.24 * s, angle, 0, 0);
      }

      const cabinMesh = cabinRefs.current[cls];
      if (cabinMesh) {
        place(cabinMesh, ci, x, roadY, z, s, s, s, angle, pitch);
        cabinMesh.setColorAt(ci, cls === 'bus' && nightStrength > 0.35 ? busGlowTint : cabinTint);
      }

      const accentMesh = accentRefs.current[cls];
      if (accentMesh && spec.accentGeo) {
        place(accentMesh, ci, x, roadY, z, s, s, s, angle, pitch);
        accentMesh.setColorAt(ci, cls === 'bus' ? roofTint : colors[v.colorIdx]);
      }

      const wScale = (spec.wheelR / 0.33) * s;
      const wheelY = roadY + spec.wheelR * s;
      for (let w = 0; w < 4; w++) {
        const lx = (w % 2 ? spec.wheelX : -spec.wheelX) * s;
        const lz = (w > 1 ? spec.wheelZ : -spec.wheelZ) * s;
        const wx = x + lx * co + lz * si;
        const wz = z - lx * si + lz * co;
        place(wheelTires.current!, siIdx * 4 + w, wx, wheelY, wz, wScale, wScale, wScale, angle, 0, 0);
        place(wheelRims.current!, siIdx * 4 + w, wx, wheelY, wz, wScale, wScale, wScale, angle, 0, 0);
      }

      const frontZ = spec.length * 0.485 * s;
      const rearZ = -spec.length * 0.485 * s;
      const lightY = roadY + spec.lightY * s;
      const spread = spec.headSpread * s;
      const braking = v.speed < 1.2 || v.pitch > 0.012;

      for (let k = 0; k < 2; k++) {
        const lx = k ? spread : -spread;
        place(head.current!, siIdx * 2 + k, x + lx * co + frontZ * si, lightY, z - lx * si + frontZ * co, 0.32 * s, 0.14 * s, 0.1 * s, angle, pitch);
        head.current!.setColorAt(siIdx * 2 + k, nightStrength > 0.2 ? headNightColor : headDayColor);

        place(tail.current!, siIdx * 2 + k, x + lx * co + rearZ * si, lightY, z - lx * si + rearZ * co, 0.36 * s, 0.14 * s, 0.1 * s, angle, pitch);
        tail.current!.setColorAt(siIdx * 2 + k, braking ? tailBrakeColor : tailIdleColor);
      }

      if (nightStrength > 0.08 && !isExiting && coneCount < maxShared) {
        const coneLen = 5.4 * s;
        const coneDist = frontZ + coneLen * 0.48;
        place(headCones.current!, coneCount++, x + si * coneDist, 0.265, z + co * coneDist, 2.65 * s, 1, coneLen, angle, 0, 0);
      }
    };

    vehicles.forEach(c => {
      const v = visualCars.current.get(c.id);
      if (!v) return;
      const s = 0.14 + 0.86 * easeOutCubic(v.spawnT);
      emitCar(c.id, v, s, false);
    });

    exitingCars.current.forEach((ex, id) => {
      const s = Math.max(0.04, easeOutCubic(ex.life));
      emitCar(id, ex, s, true);
    });

    for (const cls of VEHICLE_CLASSES) {
      const n = classCount[cls];
      classIds.current[cls].length = n;
      for (const map of [bodyRefs.current, cabinRefs.current, accentRefs.current]) {
        const m = map[cls];
        if (!m) continue;
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }

    for (const [ref, mult] of [
      [carShadows, 1],
      [wheelTires, 4],
      [wheelRims, 4],
      [head, 2],
      [tail, 2],
    ] as const) {
      const mesh = ref.current;
      if (!mesh) continue;
      mesh.count = sharedCount * mult;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (carShadowMat.current) {
      carShadowMat.current.opacity = 0.44 * (0.45 + 0.55 * day.daylight);
    }

    if (headCones.current && headConesMat.current) {
      headCones.current.count = coneCount;
      headCones.current.instanceMatrix.needsUpdate = true;
      headConesMat.current.opacity = nightStrength * 0.36;
    }

    if (hitProxyRef.current) {
      proxyIds.current.length = proxyCount;
      hitProxyRef.current.count = proxyCount;
      hitProxyRef.current.instanceMatrix.needsUpdate = true;
    }

    edges.forEach((e, i) => {
      const s = replay?.signals[e.to] ?? sim.signals[e.to];
      const axisIdx = Math.abs(e.dx) >= Math.abs(e.dz) ? 0 : 1;
      const activeLight = s.clearance || s.axis !== axisIdx ? 0 : s.yellow ? 1 : 2;
      const hp = signalHeadPosition(e);
      for (let j = 0; j < 3; j++) {
        const lat = (j - 1) * 0.42;
        place(signals.current!, i * 3 + j, hp.x - e.dz * lat, hp.y, hp.z + e.dx * lat, 0.21, 0.21, 0.21, 0);
        const c =
          j === activeLight
            ? j === 0
              ? signalColors.redOn
              : j === 1
                ? signalColors.amberOn
                : signalColors.greenOn
            : signalColors.off;
        signals.current!.setColorAt(i * 3 + j, c);
      }

      const sp = lanePoint(e.from, e.to, stopProgress(e.from, e.to));
      place(stopBars.current!, i, sp.x - e.dx * 0.25, 0.265, sp.z - e.dz * 0.25, 2.8, 0.04, 0.22, Math.atan2(e.dx, e.dz));
      stopBars.current!.setColorAt(
        i,
        activeLight === 0 ? signalColors.stopRed : activeLight === 1 ? signalColors.stopAmber : signalColors.stopGreen,
      );
    });
    signals.current!.instanceMatrix.needsUpdate = true;
    signals.current!.instanceColor!.needsUpdate = true;
    stopBars.current!.instanceMatrix.needsUpdate = true;
    stopBars.current!.instanceColor!.needsUpdate = true;
  });

  return (
    <>
      {VEHICLE_CLASSES.map(cls => {
        const spec = vehicleSet.classes[cls];
        const handlePick = (event: {instanceId?: number; delta?: number; stopPropagation: () => void}) => {
          if ((event.delta ?? 0) > 6) return;
          if (event.instanceId === undefined || useCity.getState().replay) return;
          const id = classIds.current[cls][event.instanceId];
          if (id === undefined || id < 0) return;
          event.stopPropagation();
          const state = useCity.getState();
          if (state.junctionCardOpen) state.setJunctionCardOpen(false);
          state.selectVehicle(id);
        };
        return (
          <group key={cls}>
            <instancedMesh
              name={`traffic-${cls}`}
              ref={el => {
                bodyRefs.current[cls] = el;
              }}
              geometry={spec.bodyGeo}
              boundingSphere={trafficBounds}
              castShadow
              receiveShadow
              onClick={handlePick}
              args={[undefined, undefined, 640]}
              frustumCulled={false}
            >
              <meshPhysicalMaterial roughness={0.18} metalness={0.44} clearcoat={0.95} clearcoatRoughness={0.08} />
            </instancedMesh>
            {!lowQuality && (
              <>
                <instancedMesh
                  ref={el => {
                    cabinRefs.current[cls] = el;
                  }}
                  geometry={spec.cabinGeo}
                  boundingSphere={trafficBounds}
                  onClick={handlePick}
                  args={[undefined, undefined, 640]}
                  frustumCulled={false}
                >
                  <meshPhysicalMaterial roughness={0.08} metalness={0.78} clearcoat={1} clearcoatRoughness={0.05} envMapIntensity={1.65} />
                </instancedMesh>
                {spec.accentGeo && (
                  <instancedMesh
                    ref={el => {
                      accentRefs.current[cls] = el;
                    }}
                    geometry={spec.accentGeo}
                    boundingSphere={trafficBounds}
                    onClick={handlePick}
                    args={[undefined, undefined, 640]}
                    frustumCulled={false}
                  >
                    <meshPhysicalMaterial roughness={0.22} metalness={0.38} clearcoat={0.85} />
                  </instancedMesh>
                )}
              </>
            )}
          </group>
        );
      })}
      {!lowQuality && (
        <>
          <instancedMesh ref={carShadows} geometry={coneGeo} args={[undefined, undefined, 640]} frustumCulled={false} raycast={() => null}>
            <meshBasicMaterial ref={carShadowMat} map={shadowTex} transparent opacity={0.42} depthWrite={false} />
          </instancedMesh>
          <instancedMesh ref={wheelTires} geometry={vehicleSet.wheelTireGeo} args={[undefined, undefined, 2560]} frustumCulled={false} raycast={() => null}>
            <meshStandardMaterial color="#182026" roughness={0.85} />
          </instancedMesh>
          <instancedMesh ref={wheelRims} geometry={vehicleSet.wheelRimGeo} args={[undefined, undefined, 2560]} frustumCulled={false} raycast={() => null}>
            <meshStandardMaterial color="#cfdbe3" roughness={0.28} metalness={0.78} />
          </instancedMesh>
          <instancedMesh ref={head} args={[undefined, undefined, 1280]} frustumCulled={false} raycast={() => null}>
            <boxGeometry />
            <meshBasicMaterial toneMapped={false} />
          </instancedMesh>
          <instancedMesh ref={tail} args={[undefined, undefined, 1280]} frustumCulled={false} raycast={() => null}>
            <boxGeometry />
            <meshBasicMaterial toneMapped={false} />
          </instancedMesh>
          <instancedMesh ref={headCones} geometry={coneGeo} args={[undefined, undefined, 640]} frustumCulled={false} raycast={() => null}>
            <meshBasicMaterial
              ref={headConesMat}
              map={headlightTex}
              transparent
              opacity={0}
              blending={AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </instancedMesh>
        </>
      )}
      <instancedMesh
        ref={hitProxyRef}
        name="traffic-hit-proxies"
        boundingSphere={trafficBounds}
        args={[undefined, undefined, 640]}
        frustumCulled={false}
        onClick={event => {
          if ((event.delta ?? 0) > 6) return;
          if (event.instanceId === undefined || useCity.getState().replay) return;
          const id = proxyIds.current[event.instanceId];
          if (id === undefined || id < 0) return;
          event.stopPropagation();
          const state = useCity.getState();
          if (state.junctionCardOpen) state.setJunctionCardOpen(false);
          state.selectVehicle(id);
        }}
      >
        <boxGeometry />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </instancedMesh>
      <instancedMesh ref={signals} args={[undefined, undefined, edges.length * 3]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={stopBars} args={[undefined, undefined, edges.length]} frustumCulled={false}>
        <boxGeometry />
        <meshBasicMaterial transparent opacity={0.55} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

/** 4-Corner Architectural Precision Reticle (replaces low-poly rings). */
function CornerBracketReticle({
  halfW,
  halfL,
  color = '#58b4ff',
  opacity = 0.92,
}: {
  halfW: number;
  halfL: number;
  color?: string;
  opacity?: number;
}) {
  const arm = Math.min(0.55, halfW * 0.48);
  const t = 0.085;
  const corners: Array<[number, number, number, number]> = [
    [-1, -1, 1, 1],
    [1, -1, -1, 1],
    [-1, 1, 1, -1],
    [1, 1, -1, -1],
  ];
  return (
    <group>
      {corners.map(([sx, sz, dx, dz], idx) => (
        <group key={idx} position={[sx * halfW, 0.31, sz * halfL]}>
          <mesh position={[(dx * arm) / 2, 0, 0]} raycast={() => null}>
            <boxGeometry args={[arm, 0.045, t]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, (dz * arm) / 2]} raycast={() => null}>
            <boxGeometry args={[t, 0.045, arm]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Floating translucent octahedron waypoint pin (replaces flat ring endpoints). */
function WaypointPin({
  position,
  color,
  scale = 1,
  reducedMotion,
}: {
  position: [number, number, number];
  color: string;
  scale?: number;
  reducedMotion: boolean;
}) {
  const pinRef = useRef<Mesh>(null);
  useFrame(({clock}) => {
    if (!pinRef.current) return;
    const bob = reducedMotion ? 0 : Math.sin(clock.elapsedTime * 2.8) * 0.16;
    pinRef.current.position.y = 1.45 + bob;
    if (!reducedMotion) pinRef.current.rotation.y = clock.elapsedTime * 1.1;
  });
  return (
    <group position={[position[0], 0.3, position[2]]} scale={scale}>
      <mesh ref={pinRef} position={[0, 1.45, 0]} raycast={() => null}>
        <octahedronGeometry args={[0.52, 0]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.72, 0]} raycast={() => null}>
        <cylinderGeometry args={[0.025, 0.025, 1.25, 6]} />
        <meshBasicMaterial color={color} transparent opacity={0.45} toneMapped={false} />
      </mesh>
    </group>
  );
}

function buildRibbonGeometry(rawPoints: Array<[number, number, number]>, halfWidth = 1.75): BufferGeometry {
  const points: Array<[number, number, number]> = [];
  if (rawPoints.length) {
    points.push(rawPoints[0]);
    for (let i = 1; i < rawPoints.length; i++) {
      const a = rawPoints[i - 1];
      const b = rawPoints[i];
      const segLen = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const steps = segLen > 4.5 ? Math.min(24, Math.ceil(segLen / 4.0)) : 1;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        points.push([a[0] + (b[0] - a[0]) * t, b[1], a[2] + (b[2] - a[2]) * t]);
      }
    }
  }
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  const arcLens = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    arcLens[i] = arcLens[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]);
  }
  const totalLen = Math.max(0.001, arcLens[n - 1]);

  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[2] - prev[2];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;

    const p = points[i];
    const u = arcLens[i] / totalLen;
    const vi = i * 2;
    positions[vi * 3] = p[0] - nx * halfWidth;
    positions[vi * 3 + 1] = 0.40;
    positions[vi * 3 + 2] = p[2] - nz * halfWidth;

    positions[(vi + 1) * 3] = p[0] + nx * halfWidth;
    positions[(vi + 1) * 3 + 1] = 0.40;
    positions[(vi + 1) * 3 + 2] = p[2] + nz * halfWidth;

    uvs[vi * 2] = u;
    uvs[vi * 2 + 1] = 0;
    uvs[(vi + 1) * 2] = u;
    uvs[(vi + 1) * 2 + 1] = 1;

    if (i < n - 1) {
      indices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function closestRouteFraction(points: Array<[number, number, number]>, px: number, pz: number): number {
  if (points.length < 2) return 0;
  let total = 0;
  const cum = new Float32Array(points.length);
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]);
    cum[i] = total;
  }
  if (total < 0.001) return 0;
  let bestDist2 = Infinity;
  let bestArc = 0;
  for (let i = 1; i < points.length; i++) {
    const ax = points[i - 1][0];
    const az = points[i - 1][2];
    const vx = points[i][0] - ax;
    const vz = points[i][2] - az;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len2)) : 0;
    const dx = px - (ax + vx * t);
    const dz = pz - (az + vz * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      bestArc = cum[i - 1] + (cum[i] - cum[i - 1]) * t;
    }
  }
  return Math.max(0, Math.min(1, bestArc / total));
}

const RIBBON_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uCarU;
  uniform float uOpacity;
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    if (vUv.x > uProgress + 0.006) discard;
    float headMask = 1.0 - smoothstep(max(0.0, uProgress - 0.04), uProgress + 0.006, vUv.x);
    float distAcross = abs(vUv.y - 0.5) * 2.0;
    float outerAlpha = 1.0 - smoothstep(0.84, 1.0, distAcross);
    float edgeHighlight = smoothstep(0.66, 0.88, distAcross) * (1.0 - smoothstep(0.90, 1.0, distAcross));
    float isAhead = smoothstep(uCarU - 0.015, uCarU + 0.012, vUv.x);
    float flowWave = 0.5 + 0.5 * sin(vUv.x * 36.0 - uTime * 5.2);
    float tipPulse = (1.0 - smoothstep(0.92, 1.0, uProgress)) * exp(-abs(vUv.x - uProgress) * 22.0) * 0.55;
    vec3 trailCol = vec3(0.24, 0.64, 0.98);
    vec3 aheadCol = uColor + vec3(0.08, 0.24, 0.22) * flowWave;
    vec3 baseCol = mix(trailCol, aheadCol, isAhead);
    vec3 col = mix(baseCol, vec3(0.86, 1.48, 1.42), edgeHighlight * (0.28 + 0.42 * isAhead) + tipPulse * isAhead);
    float segAlpha = mix(0.46, 0.98, isAhead);
    gl_FragColor = vec4(col, outerAlpha * headMask * segAlpha * uOpacity);
  }
`;

function GrowingGpuRibbon({
  points,
  carU,
  reducedMotion,
  exiting,
}: {
  points: Array<[number, number, number]>;
  carU: number;
  reducedMotion: boolean;
  exiting: boolean;
}) {
  const {invalidate} = useThree();
  const matRef = useRef<ShaderMaterial>(null);
  const geometry = useMemo(() => buildRibbonGeometry(points, 1.75), [points]);
  const initialUniforms = useMemo(
    () => ({
      uProgress: {value: reducedMotion ? 1 : 0},
      uCarU: {value: carU},
      uOpacity: {value: 0.84},
      uTime: {value: 0},
      uColor: {value: new Color(0.10, 1.28, 1.15)},
    }),
    [],
  );
  const progressRef = useRef(reducedMotion ? 1 : 0);
  const exitRef = useRef(0);

  useEffect(() => {
    progressRef.current = reducedMotion ? 1 : 0;
    exitRef.current = 0;
    if (matRef.current) {
      matRef.current.uniforms.uProgress.value = reducedMotion ? 1 : 0;
      matRef.current.uniforms.uCarU.value = carU;
      matRef.current.uniforms.uOpacity.value = 0.84;
    }
    invalidate();
    return () => geometry.dispose();
  }, [geometry, reducedMotion, invalidate]);

  useEffect(() => {
    if (matRef.current) {
      matRef.current.uniforms.uCarU.value = carU;
    }
    invalidate();
  }, [carU, invalidate]);

  useEffect(() => {
    if (exiting) invalidate();
  }, [exiting, invalidate]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!exiting && progressRef.current < 1) {
      progressRef.current = reducedMotion ? 1 : Math.min(1, progressRef.current + dt / 0.65);
    } else if (exiting && exitRef.current < 1) {
      exitRef.current = reducedMotion ? 1 : Math.min(1, exitRef.current + dt / 0.32);
    }
    const progress = reducedMotion ? 1 : easeOutExpo(progressRef.current);
    const exitFade = exiting ? 1 - exitRef.current * exitRef.current : 1;

    if (matRef.current) {
      const u = matRef.current.uniforms;
      u.uProgress.value = progress;
      u.uCarU.value = carU;
      u.uOpacity.value = 0.84 * exitFade;
      if (!reducedMotion) u.uTime.value += dt;
    }

    if (progressRef.current < 1 || (exiting && exitRef.current < 1) || (!reducedMotion && !exiting)) {
      invalidate();
    }
  });

  return (
    <mesh geometry={geometry} renderOrder={9} frustumCulled={false} raycast={() => null}>
      <shaderMaterial
        ref={matRef}
        vertexShader={RIBBON_VERTEX}
        fragmentShader={RIBBON_FRAGMENT}
        uniforms={initialUniforms}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-4}
        polygonOffsetUnits={-4}
        side={DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

type VisualSelectionState = {
  carId: number;
  pathKey: string;
  points: Array<[number, number, number]>;
  pose: {x: number; z: number; angle: number};
  boxDims: {hw: number; hl: number; roofY: number};
  exiting: boolean;
};

/** Selected vehicle: 4-corner precision bracket reticle + non-blocking projected compact chip + animated GPU trajectory. */
function SelectedVehicleVisuals({
  reducedMotion,
  badgeRef,
}: {
  reducedMotion: boolean;
  badgeRef: React.RefObject<HTMLDivElement | null>;
}) {
  const inspection = useCity(selectedVehicle);
  const replay = useCity(s => Boolean(s.replay));
  const hudHidden = useCity(s => s.hudHidden);
  const spawnMode = useCity(s => s.spawnMode);
  const revision = useCity(s => s.revision);
  const sim = useCity(s => s.sim);
  const {camera, size, invalidate} = useThree();

  const reticleRef = useRef<Group>(null);
  const projVec = useMemo(() => new Vector3(), []);
  const animT = useRef(0);
  const exitT = useRef(0);
  const lastSelId = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const [visualState, setVisualState] = useState<VisualSelectionState | null>(null);

  const liveCar = !replay && inspection && !inspection.arrived ? sim.cars.find(c => c.id === inspection.id) : undefined;
  const pose = useMemo(() => (liveCar ? carPose(liveCar) : null), [liveCar, revision]);
  const pathKey = liveCar ? `${liveCar.id}:${liveCar.path.join('-')}` : '';
  const activePoints = useMemo(() => (liveCar ? routePolyline(liveCar.path) : []), [pathKey]);

  const selCls = liveCar ? vehicleClassFor(liveCar.id) : 'sedan';
  const boxDims =
    selCls === 'bus'
      ? {hw: 1.18, hl: 2.48, roofY: 2.25}
      : selCls === 'van'
        ? {hw: 1.12, hl: 2.08, roofY: 1.8}
        : selCls === 'suv'
          ? {hw: 1.12, hl: 2.0, roofY: 1.65}
          : {hw: 1.06, hl: 1.95, roofY: 1.4};

  useEffect(() => {
    if (liveCar && pose) {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (lastSelId.current !== liveCar.id) {
        animT.current = reducedMotion ? 1 : 0;
        lastSelId.current = liveCar.id;
      }
      exitT.current = 0;
      setVisualState({
        carId: liveCar.id,
        pathKey,
        points: activePoints,
        pose,
        boxDims,
        exiting: false,
      });
    } else {
      lastSelId.current = null;
      setVisualState(prev => {
        if (!prev || prev.exiting) return prev;
        if (reducedMotion) return null;
        if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = window.setTimeout(() => {
          setVisualState(null);
          exitTimerRef.current = null;
        }, 340);
        return {...prev, exiting: true};
      });
    }
    invalidate();
  }, [liveCar?.id, pathKey, pose?.x, pose?.z, pose?.angle, activePoints, reducedMotion, invalidate]);

  useEffect(
    () => () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    },
    [],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const el = badgeRef.current;
    if (visualState) {
      if (!visualState.exiting && animT.current < 1) {
        animT.current = reducedMotion ? 1 : Math.min(1, animT.current + dt / 0.42);
        invalidate();
      } else if (visualState.exiting && exitT.current < 1) {
        exitT.current = reducedMotion ? 1 : Math.min(1, exitT.current + dt / 0.32);
        invalidate();
      }
      const e = easeOutExpo(animT.current);
      const shrink = visualState.exiting ? 1 - 0.28 * exitT.current * exitT.current : 1;
      if (reticleRef.current) {
        reticleRef.current.position.set(visualState.pose.x, 0, visualState.pose.z);
        reticleRef.current.rotation.set(0, visualState.pose.angle, 0);
        reticleRef.current.scale.setScalar((1.38 - 0.32 * e) * shrink);
      }
      if (el) {
        if (hudHidden || spawnMode) {
          el.style.opacity = '0';
        } else {
          projVec.set(visualState.pose.x, visualState.boxDims.roofY + 0.55, visualState.pose.z).project(camera);
          if (projVec.z < -1 || projVec.z > 1) {
            el.style.opacity = '0';
          } else {
            const px = (projVec.x * 0.5 + 0.5) * size.width;
            const py = (-projVec.y * 0.5 + 0.5) * size.height;
            el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, calc(-100% - 24px))`;
            el.style.opacity = '1';
          }
        }
      }
    } else if (el) {
      el.style.opacity = '0';
    }
  });

  const startPt = visualState?.points[0];
  const endPt = visualState?.points.at(-1);
  const carU = visualState ? closestRouteFraction(visualState.points, visualState.pose.x, visualState.pose.z) : 0;

  return (
    <>
      {visualState && visualState.points.length >= 2 && (
        <>
          <GrowingGpuRibbon
            key={visualState.pathKey}
            points={visualState.points}
            carU={carU}
            reducedMotion={reducedMotion}
            exiting={visualState.exiting}
          />
          {startPt && !visualState.exiting && <WaypointPin position={startPt} color="#34d399" scale={0.95} reducedMotion={reducedMotion} />}
          {endPt && !visualState.exiting && <WaypointPin position={endPt} color="#58b4ff" scale={1.18} reducedMotion={reducedMotion} />}
        </>
      )}
      {visualState && (
        <group ref={reticleRef} position={[visualState.pose.x, 0, visualState.pose.z]} rotation={[0, visualState.pose.angle, 0]}>
          <CornerBracketReticle halfW={visualState.boxDims.hw} halfL={visualState.boxDims.hl} color="#38d9c0" opacity={visualState.exiting ? 0.35 : 0.96} />
          <mesh position={[0, 0.32, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[Math.max(visualState.boxDims.hw, visualState.boxDims.hl) + 0.45, Math.max(visualState.boxDims.hw, visualState.boxDims.hl) + 0.72, 32]} />
            <meshBasicMaterial color="#38f5e0" transparent opacity={visualState.exiting ? 0.25 : 0.75} toneMapped={false} side={DoubleSide} />
          </mesh>
        </group>
      )}
    </>
  );
}

/** Junction markers: quiet precision dots + architectural 4-corner bracket & leader pin on selected junction. */
const JunctionMarkers = memo(function JunctionMarkers() {
  const selected = useCity(s => s.selected);
  const junctionCardOpen = useCity(s => s.junctionCardOpen);
  const spawnMode = useCity(s => s.spawnMode);
  const spawnStart = useCity(s => s.spawnStart);
  const hudHidden = useCity(s => s.hudHidden);
  const sim = useCity(s => s.sim);
  const frame = useCity(s => s.replay?.frame);
  useCity(s => (s.replay ? 0 : s.revision));
  const [hovered, setHovered] = useState<number | null>(null);

  const signal = frame?.signals[selected] ?? sim.signals[selected];
  const queues = frame ? [0, 0] : sim.queues(selected);
  const phaseLabel =
    signal.clearance > 0 ? '全红清空' : signal.yellow > 0 ? '黄灯' : signal.axis === 0 ? 'A 组绿灯' : 'B 组绿灯';
  const selNode = nodes[selected];

  return (
    <>
      {nodes.map(n => {
        const isStart = spawnMode && spawnStart === n.id;
        const isSel = !spawnMode && selected === n.id;
        const isHover = hovered === n.id;
        return (
          <group key={n.id} position={[n.x, 0, n.z]}>
            <mesh
              name={`junction-${n.id}`}
              position={[0, 0.28, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              onPointerOver={e => {
                if (!spawnMode) return;
                e.stopPropagation();
                setHovered(n.id);
              }}
              onPointerOut={() => {
                if (hovered === n.id) setHovered(null);
              }}
              onClick={e => {
                e.stopPropagation();
                const state = useCity.getState();
                if (state.spawnMode) {
                  if (state.spawnStart === null) {
                    state.setSpawnStart(n.id);
                  } else if (state.spawnStart === n.id) {
                    state.setSpawnStart(null);
                  } else {
                    state.spawnManualCar(state.spawnStart, n.id);
                  }
                  return;
                }
                if (state.inspection) state.selectVehicle(null);
                useCity.setState(s => ({
                  selected: n.id,
                  junctionCardOpen: true,
                  uiSyncPulse: {panel: 'junction', nonce: (s.uiSyncPulse?.nonce ?? 0) + 1},
                }));
              }}
            >
              <circleGeometry args={[3.6, 24]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              {spawnMode ? (
                <mesh>
                  <ringGeometry args={[isStart ? 2.4 : isHover ? 2.0 : 1.1, isStart ? 3.0 : isHover ? 2.6 : 1.5, 24]} />
                  <meshBasicMaterial
                    color={isStart ? '#34d399' : '#58b4ff'}
                    transparent
                    opacity={isStart || isHover ? 0.92 : 0.62}
                    toneMapped={false}
                  />
                </mesh>
              ) : (
                !isSel && (
                  <mesh>
                    <circleGeometry args={[0.85, 16]} />
                    <meshBasicMaterial color="#5c889e" transparent opacity={0.32} />
                  </mesh>
                )
              )}
            </mesh>
            {isSel && <CornerBracketReticle halfW={2.8} halfL={2.8} color="#f5cc8a" opacity={0.85} />}
          </group>
        );
      })}

      {spawnMode && hovered !== null && !hudHidden && (
        <Html position={[nodes[hovered].x, 4.2, nodes[hovered].z]} center zIndexRange={[20, 0]} style={{pointerEvents: 'none'}}>
          <div className="hud-card-3d hud-card-compact">
            <strong>{names[hovered]}</strong>
            <span>{spawnStart === null ? '点击设为起点' : spawnStart === hovered ? '已选起点（再点取消）' : '点击投放至此终点'}</span>
          </div>
        </Html>
      )}

      {!spawnMode && junctionCardOpen && !hudHidden && selNode && (
        <>
          <mesh position={[selNode.x, 2.8, selNode.z]} raycast={() => null}>
            <cylinderGeometry args={[0.022, 0.022, 4.8, 6]} />
            <meshBasicMaterial color="#f5cc8a" transparent opacity={0.45} toneMapped={false} />
          </mesh>
          <Html position={[selNode.x, 5.4, selNode.z]} center zIndexRange={[20, 0]} style={{pointerEvents: 'none'}}>
            <div className="hud-card-3d" style={{pointerEvents: 'auto'}}>
              <div className="hud-card-head">
                <strong>{names[selected]}</strong>
                <span className={signal.yellow > 0 ? 'badge-warn' : signal.clearance > 0 ? 'badge-danger' : 'badge-ok'}>
                  {phaseLabel}
                </span>
              </div>
              <div className="hud-card-meta">
                <span>A 组排队 {queues[0]}</span>
                <span>B 组排队 {queues[1]}</span>
                <button className="hud-mini-close" onClick={() => useCity.getState().setJunctionCardOpen(false)}>✕</button>
              </div>
            </div>
          </Html>
        </>
      )}
    </>
  );
});

/** Subtle double-ring ground pulse when outer UI focuses or clicks a node/road/route in 3D. */
function MapFocusBeacon({reducedMotion}: {reducedMotion: boolean}) {
  const pulse = useCity(s => s.mapFocusPulse);
  const {invalidate} = useThree();
  const groupRef = useRef<Group>(null);
  const ring1Ref = useRef<Mesh>(null);
  const ring2Ref = useRef<Mesh>(null);
  const needleRef = useRef<Mesh>(null);
  const progressRef = useRef(1);
  const lastNonceRef = useRef(0);

  useEffect(() => {
    if (!pulse || pulse.nonce === lastNonceRef.current) return;
    lastNonceRef.current = pulse.nonce;
    progressRef.current = reducedMotion ? 0.65 : 0;
    invalidate();
  }, [pulse?.nonce, reducedMotion, invalidate]);

  useFrame((_, delta) => {
    const grp = groupRef.current;
    if (!grp || !pulse) return;
    if (progressRef.current >= 1) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    progressRef.current = reducedMotion
      ? Math.min(1, progressRef.current + delta / 0.45)
      : Math.min(1, progressRef.current + Math.min(delta, 0.05) / 1.1);
    const t = progressRef.current;
    const ease = easeOutExpo(t);
    const fade = 1 - t * t;
    if (ring1Ref.current) {
      const s1 = 1 + ease * 15;
      ring1Ref.current.scale.set(s1, s1, 1);
      (ring1Ref.current.material as MeshBasicMaterial).opacity = 0.85 * fade;
    }
    if (ring2Ref.current) {
      const e2 = Math.max(0, ease - 0.16) / 0.84;
      const s2 = 1 + e2 * 22;
      ring2Ref.current.scale.set(s2, s2, 1);
      (ring2Ref.current.material as MeshBasicMaterial).opacity = 0.55 * fade;
    }
    if (needleRef.current) {
      needleRef.current.scale.set(1, 0.25 + (1 - t) * 0.75, 1);
      (needleRef.current.material as MeshBasicMaterial).opacity = 0.7 * fade;
    }
    invalidate();
  });

  if (!pulse) return null;
  return (
    <group ref={groupRef} position={[pulse.x, 0.42, pulse.z]} visible={false}>
      <mesh ref={ring1Ref} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[0.85, 1.05, 36]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.8} toneMapped={false} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh ref={ring2Ref} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[0.72, 0.84, 36]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.5} toneMapped={false} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh ref={needleRef} position={[0, 12, 0]} raycast={() => null}>
        <cylinderGeometry args={[0.14, 0.36, 24, 10, 1, true]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.6} toneMapped={false} depthWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}

const RoadHitTargets = memo(function RoadHitTargets({roadLanes}: {roadLanes: RoadLaneItem[]}) {
  return (
    <>
      {roadLanes.map(({key, start, end, dx, dz}) => (
        <mesh
          key={key}
          name={`road-${key}`}
          position={[(start.x + end.x) / 2, 0.225, (start.z + end.z) / 2]}
          rotation={[0, Math.atan2(dx, dz), 0]}
          onClick={event => {
            if (event.delta > 5) return;
            event.stopPropagation();
            const state = useCity.getState();
            if (state.inspection) state.selectVehicle(null);
            if (state.junctionCardOpen) state.setJunctionCardOpen(false);
            useCity.setState({selectedRoad: key});
          }}
        >
          <boxGeometry args={[3.2, 0.03, Math.hypot(end.x - start.x, end.z - start.z)]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      ))}
    </>
  );
});

function CorridorBadgeProjector({
  anchor,
  targetRef,
}: {
  anchor: [number, number, number] | null;
  targetRef: React.RefObject<HTMLDivElement | null>;
}) {
  const {camera, size, invalidate} = useThree();
  const vec = useMemo(() => new Vector3(), []);

  useEffect(() => {
    invalidate();
  }, [anchor, invalidate]);

  useFrame(() => {
    const el = targetRef.current;
    if (!el) return;
    if (!anchor) {
      el.style.opacity = '0';
      return;
    }
    vec.set(anchor[0], anchor[1], anchor[2]).project(camera);
    if (vec.z < -1 || vec.z > 1) {
      el.style.opacity = '0';
      return;
    }
    const px = (vec.x * 0.5 + 0.5) * size.width;
    const py = (-vec.y * 0.5 + 0.5) * size.height;
    el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`;
    el.style.opacity = '1';
  });

  return null;
}

function RoadHighlights({roadLanes, reducedMotion}: {roadLanes: RoadLaneItem[]; reducedMotion: boolean}) {
  const selected = useCity(s => s.selectedRoad);
  const replayEvents = useCity(s => s.replay?.frame.events);
  const signature = useCity(s => (s.replay ? '' : roadHighlights(s.sim)));

  const materials = useMemo(
    () => ({
      closureStrobe: new MeshBasicMaterial({color: new Color(2.8, 0.36, 0.55), toneMapped: false}),
      closurePillar: new MeshBasicMaterial({
        color: '#ff3b63',
        transparent: true,
        opacity: 0.34,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
      warnStrobe: new MeshBasicMaterial({color: new Color(2.3, 1.5, 0.22), toneMapped: false}),
    }),
    [],
  );
  useEffect(
    () => () => {
      materials.closureStrobe.dispose();
      materials.closurePillar.dispose();
      materials.warnStrobe.dispose();
    },
    [materials],
  );

  const textures = useMemo(() => {
    const width = 64;
    const height = 128;
    const stripeHeight = 256;
    const surface = new Uint8Array(width * height * 4);
    const halo = new Uint8Array(width * height * 4);
    const closureStripe = new Uint8Array(width * stripeHeight * 4);
    const warnStripe = new Uint8Array(width * stripeHeight * 4);

    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const across = Math.abs(((x + 0.5) / width) * 2 - 1);
        const along = Math.abs(((y + 0.5) / height) * 2 - 1);
        surface[i] = surface[i + 1] = surface[i + 2] = halo[i] = halo[i + 1] = halo[i + 2] = 255;
        surface[i + 3] = Math.round(Math.min(1, (1 - across) * 8) * Math.min(1, (1 - along) * 20) * 255);
        halo[i + 3] = Math.round((1 - across * across) ** 2 * Math.min(1, (1 - along) * 10) * 255);
      }

    for (let y = 0; y < stripeHeight; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const across = Math.abs(((x + 0.5) / width) * 2 - 1);
        const along = Math.abs(((y + 0.5) / stripeHeight) * 2 - 1);
        const edgeAlpha = Math.min(1, (1 - across) * 9) * Math.min(1, (1 - along) * 22);
        const isFirst = Math.floor((x / width) * 2 + (y / stripeHeight) * 14) % 2 === 0;

        // High-contrast red & white chevron deck for closed lanes
        closureStripe[i] = isFirst ? 255 : 252;
        closureStripe[i + 1] = isFirst ? 56 : 244;
        closureStripe[i + 2] = isFirst ? 92 : 248;
        closureStripe[i + 3] = Math.round(edgeAlpha * (isFirst ? 255 : 238));

        // High-contrast amber & dark slate caution stripe for speed-limited lanes
        warnStripe[i] = isFirst ? 251 : 46;
        warnStripe[i + 1] = isFirst ? 191 : 40;
        warnStripe[i + 2] = isFirst ? 36 : 32;
        warnStripe[i + 3] = Math.round(edgeAlpha * (isFirst ? 252 : 210));
      }

    const make = (data: Uint8Array, w: number, h: number) => {
      const map = new DataTexture(data, w, h, RGBAFormat);
      map.needsUpdate = true;
      return map;
    };
    return {
      surface: make(surface, width, height),
      halo: make(halo, width, height),
      closureStripe: make(closureStripe, width, stripeHeight),
      warnStripe: make(warnStripe, width, stripeHeight),
    };
  }, []);
  useEffect(
    () => () => {
      textures.surface.dispose();
      textures.halo.dispose();
      textures.closureStripe.dispose();
      textures.warnStripe.dispose();
    },
    [textures],
  );

  const events = replayEvents ?? Object.fromEntries(signature.split(',').filter(Boolean).map(entry => entry.split(':')));
  const eventKeys = Object.keys(events);
  const primaryEventKey = eventKeys.find(k => events[k] === 'closure') ?? eventKeys[0];

  useFrame(({clock}) => {
    if (!eventKeys.length) return;
    const pulse = reducedMotion ? 0.88 : 0.65 + 0.35 * Math.sin(clock.getElapsedTime() * 5.2);
    materials.closureStrobe.color.setRGB(2.9 * pulse, 0.38 * pulse, 0.58 * pulse);
    materials.closurePillar.opacity = reducedMotion ? 0.3 : 0.22 + 0.24 * pulse;
    materials.warnStrobe.color.setRGB(2.4 * pulse, 1.55 * pulse, 0.24 * pulse);
  });

  return (
    <>
      {roadLanes
        .filter(e => e.key === selected || events[e.key])
        .map(({key, from, to, start, end, dx, dz}) => {
          const kind = events[key];
          const color = kind === 'closure' ? '#ff2e55' : kind === 'hold' ? '#a78bfa' : kind ? '#f59e0b' : '#38d9c0';
          const active = key === selected;
          const length = Math.hypot(end.x - start.x, end.z - start.z);
          const cx = (start.x + end.x) / 2;
          const cz = (start.z + end.z) / 2;
          const yaw = Math.atan2(dx, dz);
          const isPrimaryDir = from < to;
          const surfaceMap = kind === 'closure' ? textures.closureStripe : kind === 'speed' ? textures.warnStripe : textures.surface;
          const barricadeOffsets = kind === 'closure' ? (length > 42 ? [-length * 0.4, 0, length * 0.4] : [-length * 0.36, length * 0.36]) : [];

          return (
            <group key={key} name={`road-highlight-${key}`} position={[cx, 0.225, cz]} rotation={[0, yaw, 0]}>
              <mesh
                name="road-surface-halo"
                position={[0, -0.002, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[kind === 'closure' ? 9.4 : kind === 'speed' ? 8.2 : 6.8, length, 1]}
                renderOrder={1}
                raycast={() => null}
              >
                <planeGeometry />
                <meshBasicMaterial
                  map={textures.halo}
                  color={color}
                  transparent
                  opacity={kind === 'closure' ? 0.44 : kind === 'speed' ? 0.34 : active ? 0.36 : 0.24}
                  blending={AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
              <mesh
                name="road-surface-glow"
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[kind === 'closure' ? 4.8 : kind === 'speed' ? 4.5 : 4.1, length, 1]}
                renderOrder={2}
                raycast={() => null}
              >
                <planeGeometry />
                <meshStandardMaterial
                  map={surfaceMap}
                  color={kind === 'closure' || kind === 'speed' ? '#ffffff' : color}
                  emissive={color}
                  emissiveIntensity={kind === 'closure' ? 1.45 : kind === 'speed' ? 1.15 : kind ? 1.5 : active ? 1.5 : 0.9}
                  roughness={1}
                  metalness={0}
                  transparent
                  opacity={kind === 'closure' ? 0.95 : kind ? 0.88 : active ? 0.84 : 0.68}
                  depthWrite={false}
                />
              </mesh>
              {kind === 'closure' &&
                barricadeOffsets.map((offsetZ, idx) => (
                  <group key={idx} position={[0, 0.02, offsetZ]}>
                    {[-1.25, 1.25].map((lx, legIdx) => (
                      <mesh key={legIdx} position={[lx, 0.5, 0]}>
                        <boxGeometry args={[0.16, 1.0, 0.36]} />
                        <meshStandardMaterial color="#1f2937" roughness={0.6} />
                      </mesh>
                    ))}
                    <mesh position={[0, 0.92, 0]}>
                      <boxGeometry args={[3.6, 0.62, 0.34]} />
                      <meshBasicMaterial color={[2.5, 0.26, 0.42]} toneMapped={false} />
                    </mesh>
                    {[-1.15, 0, 1.15].map((bx, j) => (
                      <mesh key={j} position={[bx, 0.93, 0]}>
                        <boxGeometry args={[0.48, 0.66, 0.38]} />
                        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
                      </mesh>
                    ))}
                    {[-1.68, 1.68].map((cxCone, coneIdx) => (
                      <mesh key={`cone-${coneIdx}`} position={[cxCone, 0.48, 0.55]}>
                        <coneGeometry args={[0.32, 0.9, 8]} />
                        <meshStandardMaterial color="#ff6b2b" emissive="#ff521b" emissiveIntensity={0.7} roughness={0.45} />
                      </mesh>
                    ))}
                    {(idx === 0 || idx === barricadeOffsets.length - 1) && (
                      <group position={[1.75, 0, 0]}>
                        <mesh position={[0, 1.65, 0]}>
                          <cylinderGeometry args={[0.09, 0.11, 3.3, 8]} />
                          <meshStandardMaterial color="#273644" roughness={0.5} metalness={0.4} />
                        </mesh>
                        <mesh position={[0, 3.45, 0]} material={materials.closureStrobe}>
                          <sphereGeometry args={[0.5, 12, 10]} />
                        </mesh>
                        <mesh position={[0, 6.1, 0]} renderOrder={4} raycast={() => null} material={materials.closurePillar}>
                          <cylinderGeometry args={[0.16, 0.58, 5.4, 12, 1, true]} />
                        </mesh>
                      </group>
                    )}
                  </group>
                ))}
              {kind === 'closure' && isPrimaryDir && (
                <group position={[0, 0.02, 0]}>
                  {[-1.35, 1.35].map((px, i) => (
                    <mesh key={i} position={[px, 2.1, 0]}>
                      <cylinderGeometry args={[0.07, 0.09, 4.2, 8]} />
                      <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.5} />
                    </mesh>
                  ))}
                  <mesh position={[0, 3.85, 0]}>
                    <boxGeometry args={[3.1, 1.28, 0.22]} />
                    <meshBasicMaterial color={[2.3, 0.24, 0.38]} toneMapped={false} />
                  </mesh>
                  <mesh position={[0, 3.85, 0]}>
                    <boxGeometry args={[2.1, 0.34, 0.26]} />
                    <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.65} roughness={0.3} />
                  </mesh>
                </group>
              )}
              {kind === 'speed' &&
                [-length * 0.4, length * 0.4].map((offsetZ, idx) => (
                  <group key={`warn-${idx}`} position={[1.72, 0.02, offsetZ]}>
                    <mesh position={[0, 1.25, 0]}>
                      <cylinderGeometry args={[0.08, 0.1, 2.5, 8]} />
                      <meshStandardMaterial color="#273644" roughness={0.5} metalness={0.4} />
                    </mesh>
                    <mesh position={[0, 2.68, 0]} material={materials.warnStrobe}>
                      <sphereGeometry args={[0.4, 10, 8]} />
                    </mesh>
                  </group>
                ))}
              {kind === 'speed' && isPrimaryDir && (
                <group position={[0, 2.95, 0]} rotation={[0, 0, Math.PI / 4]}>
                  <mesh>
                    <boxGeometry args={[1.2, 1.2, 0.2]} />
                    <meshBasicMaterial color={[2.2, 1.42, 0.22]} toneMapped={false} />
                  </mesh>
                </group>
              )}
            </group>
          );
        })}
    </>
  );
}

function HeatmapOverlay3D({roadLanes}: {roadLanes: RoadLaneItem[]}) {
  const enabled = useCity(s => s.heatmap3D);
  const ref = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const colors = useMemo(
    () => ({
      clear: new Color('#34d399'),
      slow: new Color('#f59e0b'),
      jam: new Color('#fb7185'),
      tmp: new Color(),
    }),
    [],
  );

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const state = useCity.getState();
    mesh.visible = state.heatmap3D;
    if (!state.heatmap3D) return;

    const vehicles = state.replay?.frame.vehicles ?? state.sim.cars;
    const stats = new Map<string, {count: number; speedSum: number; slow: number}>();
    for (const c of vehicles) {
      const k = 'road' in c ? c.road : c.crossing ? null : `${c.path[c.leg]}-${c.path[c.leg + 1]}`;
      if (!k) continue;
      const entry = stats.get(k) ?? {count: 0, speedSum: 0, slow: 0};
      entry.count++;
      entry.speedSum += c.speed;
      if (c.speed < 1.2) entry.slow++;
      stats.set(k, entry);
    }

    let count = 0;
    roadLanes.forEach(lane => {
      const s = stats.get(lane.key);
      if (!s) return;
      const avg = s.speedSum / s.count;
      const len = Math.hypot(lane.end.x - lane.start.x, lane.end.z - lane.start.z);
      dummy.position.set((lane.start.x + lane.end.x) / 2, 0.25, (lane.start.z + lane.end.z) / 2);
      dummy.rotation.set(0, Math.atan2(lane.dx, lane.dz), 0);
      dummy.scale.set(2.4, 1, len);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);

      if (s.slow >= 2 || avg < 2.2) colors.tmp.copy(colors.jam);
      else if (avg < 5.5) colors.tmp.copy(colors.slow);
      else colors.tmp.copy(colors.clear);
      mesh.setColorAt(count, colors.tmp);
      count++;
    });
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} name="heatmap-3d" visible={enabled} args={[undefined, undefined, roadLanes.length]} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial transparent opacity={0.48} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
}

function NavigationRoute({reducedMotion}: {reducedMotion: boolean}) {
  const live = useCity(s => !s.replay);
  const route = useCity(s => s.route);
  const points = useMemo(() => routePolyline(route), [route]);
  const pulseRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);

  useFrame(({clock}) => {
    const mesh = pulseRef.current;
    if (!mesh || !live || points.length < 2) return;
    const t = reducedMotion ? 0 : clock.elapsedTime * 0.35;
    const beadCount = 5;
    for (let i = 0; i < beadCount; i++) {
      const frac = ((t + i / beadCount) % 1) * (points.length - 1);
      const idx = Math.floor(frac);
      const fracSub = frac - idx;
      const a = points[idx];
      const b = points[Math.min(idx + 1, points.length - 1)];
      dummy.position.set(
        a[0] + (b[0] - a[0]) * fracSub,
        0.62,
        a[2] + (b[2] - a[2]) * fracSub,
      );
      dummy.scale.setScalar(0.5);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = beadCount;
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (!live || points.length < 2) return null;
  const start = points[0];
  const end = points[points.length - 1];
  return (
    <>
      <Line name="navigation-route" points={points} color="#38d9c0" lineWidth={4.2} raycast={() => null} />
      <instancedMesh ref={pulseRef} args={[undefined, undefined, 5]} raycast={() => null}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial color={[0.6, 2.0, 1.7]} toneMapped={false} />
      </instancedMesh>
      <WaypointPin position={start} color="#38d9c0" scale={0.95} reducedMotion={reducedMotion} />
      <WaypointPin position={end} color="#f59e0b" scale={1.1} reducedMotion={reducedMotion} />
    </>
  );
}

function CameraRig({
  viewRequest,
  presets,
  mapId,
  reducedMotion,
}: {
  viewRequest: {preset: ViewPreset; nonce: number};
  presets: Record<CameraPreset, CameraPresetSpec>;
  mapId: MapId;
  reducedMotion: boolean;
}) {
  const controls = useRef<OrbitControlsType>(null);
  const {camera, size, invalidate} = useThree();
  const autoOrbit = useCity(s => s.autoOrbit);
  const following = useCity(s => s.following);
  const cameraTargetRequest = useCity(s => s.cameraTargetRequest);
  const position = useMemo(() => new Vector3(), []);

  const fly = useRef<{
    active: boolean;
    t: number;
    duration: number;
    fromPos: Vector3;
    toPos: Vector3;
    fromTarget: Vector3;
    toTarget: Vector3;
  }>({
    active: false,
    t: 0,
    duration: 0.85,
    fromPos: new Vector3(),
    toPos: new Vector3(),
    fromTarget: new Vector3(),
    toTarget: new Vector3(),
  });

  useEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    const cancelFly = () => {
      fly.current.active = false;
    };
    orbit.addEventListener('start', cancelFly);
    return () => orbit.removeEventListener('start', cancelFly);
  }, []);

  const triggerFly = (toPos: Vector3, toTarget: Vector3, instant: boolean) => {
    if (instant) {
      fly.current.active = false;
      camera.position.copy(toPos);
      controls.current?.target.copy(toTarget);
      controls.current?.update();
      invalidate();
      return;
    }
    fly.current.active = true;
    fly.current.t = 0;
    fly.current.duration = 0.85;
    fly.current.fromPos.copy(camera.position);
    fly.current.toPos.copy(toPos);
    fly.current.fromTarget.copy(controls.current?.target ?? toTarget);
    fly.current.toTarget.copy(toTarget);
    invalidate();
  };

  useEffect(() => {
    const cfg = presets[viewRequest.preset];
    const aspect = size.width / Math.max(1, size.height);
    const fit = Math.max(1, cfg.fitBase / aspect);
    triggerFly(
      new Vector3(...cfg.pos).multiplyScalar(fit),
      new Vector3(...cfg.target),
      viewRequest.nonce === 0 || reducedMotion,
    );
  }, [viewRequest.preset, viewRequest.nonce, presets, mapId, camera, size.width, size.height, reducedMotion, invalidate]);

  useEffect(() => {
    if (!cameraTargetRequest) return;
    triggerFly(
      new Vector3(...cameraTargetRequest.pos),
      new Vector3(...cameraTargetRequest.target),
      reducedMotion,
    );
  }, [cameraTargetRequest?.nonce]);

  useFrame((_, delta) => {
    const orbit = controls.current;
    if (!orbit) return;

    if (fly.current.active) {
      fly.current.t = Math.min(1, fly.current.t + Math.min(delta, 0.05) / fly.current.duration);
      const k = easeInOutCubic(fly.current.t);
      camera.position.lerpVectors(fly.current.fromPos, fly.current.toPos, k);
      orbit.target.lerpVectors(fly.current.fromTarget, fly.current.toTarget, k);
      orbit.update();
      if (fly.current.t >= 1) fly.current.active = false;
      else invalidate();
      return;
    }

    const state = useCity.getState();
    const inspection = selectedVehicle(state);
    if (!state.replay && state.following && inspection) {
      const car = state.sim.cars.find(c => c.id === inspection.id);
      if (car) {
        const pose = carPose(car);
        position
          .set(pose.x, 0, pose.z)
          .sub(orbit.target)
          .multiplyScalar(reducedMotion || !state.running ? 1 : Math.min(1, delta * 8));
        orbit.target.add(position);
        camera.position.add(position);
      }
    }

    const bound = Math.max(165, CITY_HALF_EXTENT - 20);
    orbit.target.x = Math.max(-bound, Math.min(bound, orbit.target.x));
    orbit.target.z = Math.max(-bound, Math.min(bound, orbit.target.z));
    orbit.target.y = Math.max(0, Math.min(35, orbit.target.y));
    if (camera.position.y < 14) camera.position.y = 14;

    if (state.autoOrbit && !reducedMotion && !state.following) invalidate();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      minDistance={38}
      maxDistance={mapId === 'zhujiang' ? 840 : 480}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI * 0.43}
      autoRotate={autoOrbit && !reducedMotion && !following}
      autoRotateSpeed={0.45}
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
    />
  );
}

function CityClock() {
  const replay = useCity(s => s.replay?.frame.time);
  const mode = useCity(s => s.daylightMode);
  const time = useCity(s => dayState(s.dayElapsed, s.daylightMode).time);
  const lampsOn = useCity(s => dayState(s.dayElapsed, s.daylightMode).lampsOn);
  if (replay !== undefined)
    return (
      <span className="city-clock">
        回放时间 <b>{replay} 秒</b>
      </span>
    );
  return (
    <span className="city-clock" title="运行 5 分钟为一天；支持下方快速跳转时刻或拖动滑块">
      <span>{mode === 'auto' ? '城市时间' : '预览时间'}</span>
      <b data-testid="city-clock">{time}</b>
      <small>{lampsOn ? '路灯开' : '路灯关'}</small>
    </span>
  );
}

const City = memo(function City({lowQuality, reducedMotion}: {lowQuality: boolean; reducedMotion: boolean}) {
  const mapId = useCity(s => s.mapId);
  const mode = useCity(s => s.daylightMode);
  const autoOrbit = useCity(s => s.autoOrbit);
  const timelapse = useCity(s => s.timelapse);
  const spawnMode = useCity(s => s.spawnMode);
  const spawnStart = useCity(s => s.spawnStart);
  const heatmap3D = useCity(s => s.heatmap3D);
  const activeDemo = useCity(s => s.activeDemo);
  const hudHidden = useCity(s => s.hudHidden);
  const inspection = useCity(selectedVehicle);
  const following = useCity(s => s.following);
  const isReplay = useCity(s => Boolean(s.replay));
  const replayEvents = useCity(s => s.replay?.frame.events);
  const eventSignature = useCity(s => (s.replay ? '' : roadHighlights(s.sim)));
  const sim = useCity(s => s.sim);
  const eventBadgeRef = useRef<HTMLDivElement>(null);
  const vehicleBadgeRef = useRef<HTMLDivElement>(null);
  const pointerDownRef = useRef<{x: number; y: number} | null>(null);
  const chipExitTimerRef = useRef<number | null>(null);
  const [displayChip, setDisplayChip] = useState<{
    id: number;
    cls: VehicleClass;
    speedKmh: string;
    destName: string;
    isWait: boolean;
    closing: boolean;
  } | null>(null);
  const liveSelCar = !isReplay && inspection && !inspection.arrived ? sim.cars.find(c => c.id === inspection.id) : undefined;

  useEffect(() => {
    if (liveSelCar && !hudHidden && !spawnMode) {
      if (chipExitTimerRef.current !== null) {
        window.clearTimeout(chipExitTimerRef.current);
        chipExitTimerRef.current = null;
      }
      setDisplayChip({
        id: liveSelCar.id,
        cls: vehicleClassFor(liveSelCar.id),
        speedKmh: (liveSelCar.speed * 3.6).toFixed(0),
        destName: names[liveSelCar.path[liveSelCar.path.length - 1]],
        isWait: liveSelCar.speed < 1,
        closing: false,
      });
    } else {
      setDisplayChip(prev => {
        if (!prev || prev.closing) return prev;
        if (reducedMotion || hudHidden || spawnMode) return null;
        if (chipExitTimerRef.current !== null) window.clearTimeout(chipExitTimerRef.current);
        chipExitTimerRef.current = window.setTimeout(() => {
          setDisplayChip(null);
          chipExitTimerRef.current = null;
        }, 270);
        return {...prev, closing: true};
      });
    }
  }, [liveSelCar?.id, inspection?.speed, inspection?.path, hudHidden, spawnMode, reducedMotion]);

  useEffect(
    () => () => {
      if (chipExitTimerRef.current !== null) window.clearTimeout(chipExitTimerRef.current);
    },
    [],
  );
  const hour = useCity(s => dayState(s.dayElapsed, s.daylightMode).hour);
  const metrics = useCity(s => s.replay?.frame.metrics ?? s.sim.history.at(-1));
  const scene = useMemo(() => getCityScene(mapId), [mapId]);
  const roadLanes = useMemo<RoadLaneItem[]>(
    () =>
      edges.map(edge => ({
        ...edge,
        start: lanePoint(edge.from, edge.to, entryProgress(edge.from, edge.to)),
        end: lanePoint(edge.from, edge.to, stopProgress(edge.from, edge.to)),
      })),
    [mapId],
  );
  const eventSummary = useMemo(() => {
    const events = replayEvents ?? Object.fromEntries(eventSignature.split(',').filter(Boolean).map(e => e.split(':')));
    const eventKeys = Object.keys(events);
    if (!eventKeys.length) return null;
    const closedPairKeys = new Set<string>();
    const speedPairKeys = new Set<string>();
    for (const k of eventKeys) {
      const [a, b] = k.split('-').map(Number);
      const pk = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (events[k] === 'closure') closedPairKeys.add(pk);
      else if (events[k] === 'speed') speedPairKeys.add(pk);
    }
    const primaryKey =
      (events[activeHeroRoad] ? activeHeroRoad : undefined) ??
      eventKeys.find(k => events[k] === 'closure') ??
      eventKeys[0];
    const lane = roadLanes.find(l => l.key === primaryKey);
    if (!lane) return null;
    const kind = events[primaryKey];
    const x = (lane.start.x + lane.end.x) / 2;
    const z = (lane.start.z + lane.end.z) / 2;
    const speedKmh = kind === 'speed' ? (sim.roadSpeed(primaryKey) * 3.6).toFixed(0) : '';
    return {
      kind,
      closedCount: closedPairKeys.size,
      speedCount: speedPairKeys.size,
      fromName: names[lane.from],
      toName: names[lane.to],
      speedKmh,
      anchor: [x, 9.2, z] as [number, number, number],
    };
  }, [replayEvents, eventSignature, roadLanes, sim]);

  const [viewRequest, setViewRequest] = useState<{preset: ViewPreset; nonce: number}>({
    preset: 'perspective',
    nonce: 0,
  });

  useEffect(() => {
    setViewRequest({preset: 'perspective', nonce: 0});
  }, [mapId]);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const flyTo = (preset: ViewPreset) => setViewRequest(v => ({preset, nonce: v.nonce + 1}));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'r' || e.key === 'R') flyTo('perspective');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function exportPng() {
    const canvas = stageRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `cityverse-${dayState(useCity.getState().dayElapsed, useCity.getState().daylightMode).time.replace(':', '')}.png`;
    a.click();
  }

  function toggleRecord() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    const canvas = stageRef.current?.querySelector('canvas');
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    const stream = canvas.captureStream(60);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const rec = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 8_000_000});
    const chunks: Blob[] = [];
    rec.ondataavailable = e => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, {type: 'video/webm'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cityverse-demo-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    };
    recorderRef.current = rec;
    rec.start();
    setRecording(true);
  }

  return (
    <div
      ref={stageRef}
      onPointerDown={e => {
        pointerDownRef.current = {x: e.clientX, y: e.clientY};
      }}
      style={{width: '100%', height: '100%', position: 'relative'}}
    >
      <div className="city-hud-top-left">
        <div className="city-hud-time-head">
          <CityClock />
          <FancySelect
            ariaLabel="昼夜模式"
            pill
            compact
            value={mode}
            options={[
              {value: 'auto', label: '自动昼夜'},
              {value: 'day', label: '日景预览'},
              {value: 'night', label: '夜景预览'},
            ]}
            onChange={v => useCity.getState().setDaylightMode(v)}
          />
        </div>
        <div className="city-time-pills" role="group" aria-label="快速跳转城市时刻">
          {(
            [
              [6.5, '🌅 06:30'],
              [12, '☀️ 12:00'],
              [17.75, '🌇 17:45'],
              [23, '🌙 23:00'],
            ] as const
          ).map(([h, label]) => (
            <button
              key={h}
              className={Math.abs(hour - h) < 0.35 && mode === 'auto' ? 'active' : ''}
              onClick={() => useCity.getState().setCityHour(h)}
            >
              {label}
            </button>
          ))}
          <button
            className={timelapse ? 'active' : ''}
            onClick={() => useCity.getState().setTimelapse(!timelapse)}
            title="15 秒快速演示昼夜光影变化（不影响交通物理流速）"
          >
            ⏱ 延时
          </button>
        </div>
        <input
          aria-label="城市时刻滑块"
          className="city-time-slider"
          type="range"
          min={0}
          max={23.9}
          step={0.1}
          value={Number(hour.toFixed(1))}
          onChange={e => useCity.getState().setCityHour(parseFloat(e.target.value))}
        />
      </div>

      <div className="city-hud-bottom-dock">
        <div className="city-dock-group">
          <button className={viewRequest.preset === 'perspective' ? 'active' : ''} onClick={() => flyTo('perspective')}>
            {scene.presetLabels.perspective}
          </button>
          <button className={viewRequest.preset === 'overview' ? 'active' : ''} onClick={() => flyTo('overview')}>
            {scene.presetLabels.overview}
          </button>
          <button className={viewRequest.preset === 'top' ? 'active' : ''} onClick={() => flyTo('top')}>
            {scene.presetLabels.top}
          </button>
          <button className={viewRequest.preset === 'closeup' ? 'active' : ''} onClick={() => flyTo('closeup')}>
            {scene.presetLabels.closeup}
          </button>
        </div>
        <span className="city-dock-divider" aria-hidden="true" />
        <div className="city-dock-group">
          <button
            className={autoOrbit ? 'active' : ''}
            aria-pressed={autoOrbit}
            onClick={() => useCity.getState().setAutoOrbit(!autoOrbit)}
          >
            {autoOrbit ? '⏸ 巡航' : '⟳ 巡航'}
          </button>
          <button
            className={heatmap3D ? 'active' : ''}
            aria-pressed={heatmap3D}
            onClick={() => useCity.getState().setHeatmap3D(!heatmap3D)}
          >
            🔥 热力
          </button>
          <button
            className={spawnMode ? 'active' : ''}
            aria-pressed={spawnMode}
            onClick={() => useCity.getState().setSpawnMode(!spawnMode)}
          >
            🚗 放车
          </button>
          <button onClick={exportPng} title="导出高清 PNG 静图，适合贴入 Word 学习报告">
            📸 静图
          </button>
          <button className={recording ? 'active' : ''} onClick={toggleRecord} title="一键录制纯净 3D 镜头视频 (.webm)">
            {recording ? '⏹ 停止' : '⏺ 录屏'}
          </button>
        </div>
      </div>

      {spawnMode && (
        <div className="spawn-banner">
          <span>
            {spawnStart === null
              ? '🚗 投放模式：请在 3D 城市中点击一个路口作为起点'
              : `已选起点【${names[spawnStart]}】→ 请点击终点路口投放车辆`}
          </span>
          {spawnStart !== null && (
            <button
              onClick={() => {
                const others = nodes.filter(n => n.id !== spawnStart);
                const end = others[Math.floor(Math.random() * others.length)].id;
                useCity.getState().spawnManualCar(spawnStart, end);
              }}
            >
              🎲 随机终点投放
            </button>
          )}
          <button onClick={() => useCity.getState().setSpawnMode(false)}>完成</button>
        </div>
      )}

      {activeDemo && !spawnMode && (
        <div className="demo-subtitle-bar">
          <div className="demo-subtitle-text">
            <strong>{activeDemo.title}</strong>
            <span>{activeDemo.subtitle}</span>
          </div>
          <div className="demo-subtitle-meta">
            {metrics && (
              <em>
                在途 {metrics.count.toFixed(0)} 辆 · 均速 {metrics.speed.toFixed(1)} km/h
              </em>
            )}
            {activeDemo.focusRoad && (
              <button
                onClick={() => {
                  const [f, t] = activeDemo.focusRoad!.split('-').map(Number);
                  const a = nodes[f];
                  const b = nodes[t];
                  if (a && b) {
                    const cx = (a.x + b.x) / 2;
                    const cz = (a.z + b.z) / 2;
                    useCity.getState().focusCamera([cx + 42, 42, cz + 56], [cx, 2, cz]);
                  }
                }}
              >
                🎯 聚焦事发路段
              </button>
            )}
            <button onClick={() => useCity.getState().setActiveDemo(null)}>✕</button>
          </div>
        </div>
      )}

      {displayChip && !hudHidden && !spawnMode && (
        <div ref={vehicleBadgeRef} className="hud-vehicle-chip" style={{opacity: 0}}>
          <div key={displayChip.id} className={`hud-vehicle-chip-inner${displayChip.closing ? ' is-closing' : ''}`}>
            <div className="hud-vehicle-row">
              <strong>#{displayChip.id} {CLASS_LABELS[displayChip.cls]}</strong>
              <span className={displayChip.isWait ? 'is-wait' : 'is-go'}>
                {displayChip.speedKmh} km/h
              </span>
              <button onClick={() => useCity.getState().setFollowing(!following)}>
                {following ? '停跟' : '跟随'}
              </button>
              <button onClick={() => useCity.getState().selectVehicle(null)} aria-label="取消选中">✕</button>
            </div>
            <div className="hud-vehicle-dest">
              → {displayChip.destName}
            </div>
          </div>
        </div>
      )}

      {eventSummary && !hudHidden && (
        <div
          ref={eventBadgeRef}
          className={`hud-card-3d hud-event-badge hud-projected-event ${eventSummary.kind === 'closure' ? 'is-closure' : 'is-warn'}`}
          style={{opacity: 0}}
        >
          <strong>
            {eventSummary.kind === 'closure'
              ? eventSummary.closedCount > 1
                ? `⛔ 联合封路管制 · ${eventSummary.closedCount} 段双向封控`
                : '⛔ 封路中'
              : eventSummary.kind === 'hold'
                ? '⏳ 下游保持'
                : eventSummary.speedCount > 1
                  ? `⚠ 走廊预警限流 · ${eventSummary.speedCount} 段双向限速`
                  : '⚠ 限速预警'}
          </strong>
          <span>
            {eventSummary.fromName} ↔ {eventSummary.toName}
            {eventSummary.kind === 'closure' && eventSummary.closedCount > 1 ? ' 等主干道 · 自动改道' : ''}
            {eventSummary.kind === 'speed' ? ` · ${eventSummary.speedKmh} km/h` : ''}
          </span>
        </div>
      )}

      <Canvas
        key={String(lowQuality)}
        frameloop="demand"
        shadows={!lowQuality}
        camera={{position: scene.cameraPresets.perspective.pos, fov: 44, near: 2.5, far: 2400}}
        dpr={lowQuality ? 1 : [1, 2]}
        gl={{
          antialias: true,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
          toneMapping: ACESFilmicToneMapping,
        }}
        onCreated={({gl}) => {
          gl.shadowMap.type = PCFSoftShadowMap;
          gl.toneMappingExposure = 0.96;
        }}
        onPointerMissed={e => {
          const down = pointerDownRef.current;
          if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
          const state = useCity.getState();
          if (state.inspection) state.selectVehicle(null);
          if (state.junctionCardOpen) state.setJunctionCardOpen(false);
        }}
      >
        <color attach="background" args={['#1d3a4d']} />
        <fog attach="fog" args={['#7ab3c4', 760, 1850]} />
        <SkyDome reducedMotion={reducedMotion} />
        <Lighting lowQuality={lowQuality} reducedMotion={reducedMotion} />
        <Ocean key={`ocean-${mapId}`} reducedMotion={reducedMotion} />
        <Town key={`town-${mapId}`} scene={scene} reducedMotion={reducedMotion} />
        <Traffic key={`traffic-${mapId}`} lowQuality={lowQuality} reducedMotion={reducedMotion} />
        <HeatmapOverlay3D key={`heat-${mapId}`} roadLanes={roadLanes} />
        <JunctionMarkers key={`junc-${mapId}`} />
        <RoadHitTargets key={`hit-${mapId}`} roadLanes={roadLanes} />
        <RoadHighlights key={`hl-${mapId}`} roadLanes={roadLanes} reducedMotion={reducedMotion} />
        <CorridorBadgeProjector anchor={eventSummary && !hudHidden ? eventSummary.anchor : null} targetRef={eventBadgeRef} />
        <NavigationRoute reducedMotion={reducedMotion} />
        <SelectedVehicleVisuals reducedMotion={reducedMotion} badgeRef={vehicleBadgeRef} />
        <MapFocusBeacon reducedMotion={reducedMotion} />
        <CameraRig viewRequest={viewRequest} presets={scene.cameraPresets} mapId={mapId} reducedMotion={reducedMotion} />
        <PostProcessing lowQuality={lowQuality} />
      </Canvas>
    </div>
  );
});

export default City;
