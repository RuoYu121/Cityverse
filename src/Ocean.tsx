import {memo, useEffect, useMemo, useRef} from 'react';
import {useFrame, useThree} from '@react-three/fiber';
import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  Vector3,
} from 'three';
import {getCityScene} from './cityModels';
import {dayAtmosphere, dayState, sunDirection} from './dayCycle';
import {createCoastDistanceTexture} from './proceduralTextures';
import {useCity} from './store';

const SEA_LEVEL = -1.2;
const SEA_SIZE = 24000;
const FOLLOW_STEP = 128;
const COAST_EXTENT = 280;
const SEAWALL_Z = 204;

const OCEAN_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uDaylight;
  uniform float uTwilight;
  uniform float uCoastExtent;
  uniform float uTianheMode;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform sampler2D uCoastMap;

  varying vec3 vWorldPos;

  // Non-periodic multi-directional wave height & gradient with strong distance attenuation
  vec3 waveNormal(vec2 p, float t, float dist) {
    float fade = exp(-dist * 0.0042);
    vec2 grad = vec2(0.0);

    vec2 d1 = vec2(0.86, 0.51);
    float ph1 = dot(p, d1) * 0.085 + t * 1.05;
    grad += d1 * cos(ph1) * 0.038;

    vec2 d2 = vec2(-0.62, 0.78);
    float ph2 = dot(p, d2) * 0.135 - t * 0.85;
    grad += d2 * cos(ph2) * 0.028 * exp(-dist * 0.0055);

    vec2 d3 = vec2(0.31, -0.95);
    float ph3 = dot(p, d3) * 0.215 + t * 1.32;
    grad += d3 * cos(ph3) * 0.016 * exp(-dist * 0.012);

    vec2 d4 = vec2(-0.94, -0.34);
    float ph4 = dot(p, d4) * 0.345 - t * 1.65;
    grad += d4 * cos(ph4) * 0.009 * exp(-dist * 0.018);

    vec2 d5 = vec2(0.49, 0.87);
    float ph5 = dot(p, d5) * 0.525 + t * 2.05;
    grad += d5 * cos(ph5) * 0.005 * exp(-dist * 0.028);

    grad *= fade;
    return normalize(vec3(-grad.x, 1.0, -grad.y));
  }

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.0001);
    vec3 N = waveNormal(vWorldPos.xz, uTime, dist);

    // Sample coastal signed distance field
    vec2 uv = (vWorldPos.xz / uCoastExtent) * 0.5 + 0.5;
    float inBounds = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec4 coastSample = texture2D(uCoastMap, clamp(uv, 0.0, 1.0));
    float coastDist = mix(1.0, coastSample.r, inBounds);

    // Shallow turquoise near coast blending to deep water slate-teal
    float shallowFactor = smoothstep(0.62, 0.04, coastDist);
    vec3 waterBase = mix(uDeepColor, uShallowColor, shallowFactor);

    // Fresnel sky reflection
    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.03 + 0.97 * pow(max(1.0 - cosTheta, 1e-4), 4.2);
    vec3 R = reflect(-V, N);
    vec3 skyReflect = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.4, 0.0, 1.0));
    vec3 color = mix(waterBase, skyReflect, fresnel * 0.72);

    // Distance-filtered smooth sun / moon specular highlight (no aliasing shimmer)
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 1e-4);
    float specExp = max(mix(28.0, 68.0, uDaylight) * exp(-dist * 0.0018), 14.0);
    float spec = pow(nh, specExp);
    float broadSpec = pow(nh, 16.0) * 0.12;
    float sunGlow = mix(0.24, 1.05, uDaylight) + uTwilight * 0.55;
    color += uSunColor * (spec * 0.72 + broadSpec) * sunGlow * exp(-dist * 0.0011);

    // Gentle animated shoreline foam (restricted south of seawall in Tianhe mode)
    float foamMask = mix(1.0, smoothstep(202.0, 206.0, vWorldPos.z), uTianheMode);
    float waveBreak = sin(coastDist * 32.0 - uTime * 1.65 + sin(vWorldPos.x * 0.07 + vWorldPos.z * 0.06) * 1.2);
    float foamBand = smoothstep(0.18, 0.02, coastDist) * smoothstep(0.4, 0.95, waveBreak) * inBounds;
    float shoreEdge = smoothstep(0.06, 0.0, coastDist) * inBounds * 0.45;
    vec3 foamColor = mix(vec3(0.45, 0.62, 0.72), vec3(0.92, 0.97, 0.99), 0.35 + 0.65 * uDaylight);
    color = mix(color, foamColor, clamp((foamBand * 0.38 + shoreEdge) * (1.0 - coastSample.g * 0.5) * foamMask, 0.0, 0.65));

    // Seamless horizon fog blend
    float fogFactor = smoothstep(520.0, 1380.0, dist);
    color = mix(color, uSkyHorizon, fogFactor);

    gl_FragColor = vec4(color, 1.0);
  }
`;

const BOAT_ROUTES = [
  {rx: 212, rz: 196, speed: 0.052, phase: 0.4, scale: 1.0, dir: 1},
  {rx: 238, rz: 222, speed: 0.038, phase: 2.6, scale: 1.25, dir: -1},
  {rx: 196, rz: 216, speed: 0.044, phase: 4.5, scale: 0.9, dir: 1},
];

function CoastalBoats({reducedMotion}: {reducedMotion: boolean}) {
  const refs = useRef<Array<Group | null>>([]);
  const simTimeRef = useRef(0);

  useFrame((_, delta) => {
    const state = useCity.getState();
    if (state.running && !reducedMotion) {
      simTimeRef.current += Math.min(delta, 0.05);
    }
    const t = simTimeRef.current;
    BOAT_ROUTES.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const angle = b.phase + t * b.speed * b.dir;
      const x = Math.cos(angle) * b.rx;
      const z = Math.sin(angle) * b.rz;
      const dx = -Math.sin(angle) * b.rx * b.dir;
      const dz = Math.cos(angle) * b.rz * b.dir;
      const bob = reducedMotion ? 0 : Math.sin(t * 2.1 + i * 1.7) * 0.12;
      const roll = reducedMotion ? 0 : Math.sin(t * 1.7 + i * 2.3) * 0.04;
      g.position.set(x, SEA_LEVEL + 0.16 + bob, z);
      g.rotation.set(0, Math.atan2(dx, dz), roll);
    });
  });

  return (
    <group name="coastal-boats">
      {BOAT_ROUTES.map((b, i) => (
        <group
          key={i}
          ref={el => { refs.current[i] = el; }}
          scale={b.scale}
        >
          {/* Sleek white hull */}
          <mesh position={[0, 0.28, 0]} castShadow>
            <boxGeometry args={[1.55, 0.55, 4.6]} />
            <meshStandardMaterial color="#edf3f7" roughness={0.35} metalness={0.1} />
          </mesh>
          {/* Tapered bow */}
          <mesh position={[0, 0.34, 2.55]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.78, 1.35, 4]} />
            <meshStandardMaterial color="#edf3f7" roughness={0.35} />
          </mesh>
          {/* Cabin + warm cabin glow */}
          <mesh position={[0, 0.78, -0.25]}>
            <boxGeometry args={[1.1, 0.52, 1.9]} />
            <meshStandardMaterial color="#2a4558" roughness={0.25} metalness={0.35} />
          </mesh>
          <mesh position={[0, 0.82, -0.25]}>
            <boxGeometry args={[1.14, 0.22, 1.35]} />
            <meshBasicMaterial color={[1.4, 1.15, 0.7]} toneMapped={false} />
          </mesh>
          {/* Mast / Sail */}
          <mesh position={[0, 2.2, 0.35]}>
            <cylinderGeometry args={[0.04, 0.05, 2.9, 6]} />
            <meshStandardMaterial color="#d4dee6" roughness={0.4} metalness={0.4} />
          </mesh>
          <mesh position={[0, 2.25, 0.05]} rotation={[0, Math.PI / 2, 0]}>
            <coneGeometry args={[0.95, 2.35, 3]} />
            <meshStandardMaterial color="#f4f8fa" roughness={0.65} side={DoubleSide} />
          </mesh>
          {/* Subtle stern wake */}
          <mesh position={[0, -0.1, -3.5]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[1.1, 3.6]} />
            <meshBasicMaterial color="#9cdbe3" transparent opacity={0.22} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

const BEAM_VERTEX = /* glsl */ `
  varying float vAxial;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vAxial = clamp(position.z / 42.0, 0.0, 1.0);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalMatrix * normal;
    vViewDir = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  uniform vec3 uColor;
  varying float vAxial;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float nLen = length(vNormalView);
    float vLen = length(vViewDir);
    if (nLen < 1e-4 || vLen < 1e-4) discard;
    float axialFade = smoothstep(0.0, 0.06, vAxial) * pow(max(1.0 - vAxial, 1e-4), 1.85);
    float nv = max(abs(dot(vNormalView / nLen, vViewDir / vLen)), 1e-4);
    float edgeFade = pow(nv, 1.7);
    float alpha = clamp(axialFade * edgeFade * uIntensity, 0.0, 1.0);
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

function CoastalLighthouse({reducedMotion}: {reducedMotion: boolean}) {
  const beamRef = useRef<Group>(null);
  const lanternRef = useRef<Mesh>(null);
  const beamGeo = useMemo(() => {
    const g = new ConeGeometry(5.2, 42, 24, 1, true);
    g.translate(0, -21, 0);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const beamUniforms = useMemo(
    () => ({
      uIntensity: {value: 0},
      uColor: {value: new Color('#ffe6a6')},
    }),
    [],
  );
  useEffect(() => () => beamGeo.dispose(), [beamGeo]);

  useFrame((_, delta) => {
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const nightWeight =
      state.daylightMode === 'night'
        ? 1
        : state.daylightMode === 'day'
          ? 0
          : dayAtmosphere(day.hour).nightLights;

    if (beamRef.current) {
      beamRef.current.visible = nightWeight > 0.04;
      beamUniforms.uIntensity.value = nightWeight * 0.24;
      if (state.running && !reducedMotion && nightWeight > 0.04) {
        beamRef.current.rotation.y += delta * 0.42;
      }
    }
    if (lanternRef.current) {
      const mat = lanternRef.current.material as MeshBasicMaterial;
      const glow = 0.45 + nightWeight * 1.95;
      mat.color.setRGB(glow * 1.0, glow * 0.86, glow * 0.52);
    }
  });

  return (
    <group name="coastal-lighthouse" position={[196, SEA_LEVEL, 64]}>
      {/* Stone shoal island */}
      <mesh position={[0, 0.45, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[5.8, 7.6, 1.3, 12]} />
        <meshStandardMaterial color="#59686e" roughness={0.9} />
      </mesh>
      {/* Plinth */}
      <mesh position={[0, 1.35, 0]} castShadow>
        <cylinderGeometry args={[2.2, 2.6, 1.0, 12]} />
        <meshStandardMaterial color="#d2d5ce" roughness={0.8} />
      </mesh>
      {/* Lower white band */}
      <mesh position={[0, 3.4, 0]} castShadow>
        <cylinderGeometry args={[1.45, 1.9, 3.2, 16]} />
        <meshStandardMaterial color="#eef2f3" roughness={0.7} />
      </mesh>
      {/* Middle coral-red band */}
      <mesh position={[0, 6.2, 0]} castShadow>
        <cylinderGeometry args={[1.15, 1.45, 2.5, 16]} />
        <meshStandardMaterial color="#c95b56" roughness={0.65} />
      </mesh>
      {/* Upper gallery */}
      <mesh position={[0, 7.7, 0]}>
        <cylinderGeometry args={[1.5, 1.2, 0.45, 16]} />
        <meshStandardMaterial color="#344954" roughness={0.5} metalness={0.3} />
      </mesh>
      {/* Lantern glow */}
      <mesh ref={lanternRef} position={[0, 8.5, 0]}>
        <cylinderGeometry args={[0.85, 0.85, 1.15, 12]} />
        <meshBasicMaterial color={[1.6, 1.35, 0.78]} toneMapped={false} />
      </mesh>
      {/* Cap */}
      <mesh position={[0, 9.45, 0]}>
        <coneGeometry args={[1.1, 1.0, 12]} />
        <meshStandardMaterial color="#344954" roughness={0.5} metalness={0.35} />
      </mesh>
      {/* Volumetric dual opposing sea-mist beams radiating from the lantern room */}
      <group ref={beamRef} position={[0, 8.5, 0]} visible={false}>
        {[0, Math.PI].map((yaw, i) => (
          <mesh key={i} geometry={beamGeo} rotation={[0.05, yaw, 0]} raycast={() => null}>
            <shaderMaterial
              vertexShader={BEAM_VERTEX}
              fragmentShader={BEAM_FRAGMENT}
              uniforms={beamUniforms}
              transparent
              blending={AdditiveBlending}
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function PearlRiverCruises({reducedMotion}: {reducedMotion: boolean}) {
  const refs = useRef<Array<Group | null>>([]);
  const simTimeRef = useRef(0);
  const cruises = useMemo(
    () => [
      {z: 236, speed: 6.8, phase: -140, dir: 1, scale: 1.35},
      {z: 262, speed: 5.2, phase: 110, dir: -1, scale: 1.15},
      {z: 288, speed: 6.1, phase: -40, dir: 1, scale: 1.5},
    ],
    [],
  );

  useFrame((_, delta) => {
    const state = useCity.getState();
    if (state.running && !reducedMotion) {
      simTimeRef.current += Math.min(delta, 0.05);
    }
    const t = simTimeRef.current;
    cruises.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const span = 560;
      const raw = (b.phase + t * b.speed * b.dir + span * 1.5) % span;
      const x = raw - span * 0.5;
      const bob = reducedMotion ? 0 : Math.sin(t * 1.9 + i * 1.4) * 0.1;
      g.position.set(x, SEA_LEVEL + 0.18 + bob, b.z);
      g.rotation.set(0, b.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    });
  });

  return (
    <group name="pearl-river-cruises">
      {cruises.map((b, i) => (
        <group key={i} ref={el => { refs.current[i] = el; }} scale={b.scale}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <boxGeometry args={[2.1, 0.7, 7.6]} />
            <meshStandardMaterial color="#edf3f7" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.95, 0]}>
            <boxGeometry args={[1.65, 0.55, 5.2]} />
            <meshStandardMaterial color="#274254" roughness={0.25} metalness={0.3} />
          </mesh>
          <mesh position={[0, 1.0, 0]}>
            <boxGeometry args={[1.7, 0.24, 4.6]} />
            <meshBasicMaterial color={[1.5, 1.25, 0.72]} toneMapped={false} />
          </mesh>
          <mesh position={[0, 1.45, -0.4]}>
            <boxGeometry args={[1.4, 0.35, 2.8]} />
            <meshBasicMaterial color={[0.45, 1.45, 1.65]} toneMapped={false} />
          </mesh>
          <mesh position={[0, -0.08, -5.8]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[1.6, 5.4]} />
            <meshBasicMaterial color="#9cdbe3" transparent opacity={0.24} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CantonTowerDistant() {
  const spireRef = useRef<Mesh>(null);
  useFrame(() => {
    const state = useCity.getState();
    const day = dayState(state.dayElapsed, state.daylightMode);
    const nightWeight =
      state.daylightMode === 'night' ? 1 : state.daylightMode === 'day' ? 0 : dayAtmosphere(day.hour).nightLights;
    if (spireRef.current) {
      const m = spireRef.current.material as MeshBasicMaterial;
      const g = 0.55 + nightWeight * 1.45;
      m.color.setRGB(g * 0.7, g * 1.15, g * 1.35);
    }
  });
  return (
    <group name="canton-tower-distant" position={[-28, SEA_LEVEL + 0.5, 430]}>
      {/* South Pearl River bank promenade */}
      <mesh position={[0, 0.4, 14]} receiveShadow>
        <boxGeometry args={[1200, 1.6, 120]} />
        <meshStandardMaterial color="#2b3d46" roughness={0.95} />
      </mesh>
      {/* Stylized Canton Tower hyperboloid core & spire across Pearl River */}
      <mesh position={[0, 34, 0]}>
        <cylinderGeometry args={[4.4, 9.2, 68, 16, 1, true]} />
        <meshStandardMaterial color="#8fb5c4" metalness={0.5} roughness={0.35} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 78, 0]}>
        <cylinderGeometry args={[6.4, 4.4, 24, 16, 1, true]} />
        <meshStandardMaterial color="#a6cad6" metalness={0.45} roughness={0.32} side={DoubleSide} />
      </mesh>
      <mesh ref={spireRef} position={[0, 108, 0]}>
        <cylinderGeometry args={[0.35, 1.4, 40, 10]} />
        <meshBasicMaterial color={[0.9, 1.45, 1.7]} toneMapped={false} />
      </mesh>
      <mesh position={[0, 130, 0]}>
        <sphereGeometry args={[0.95, 10, 10]} />
        <meshBasicMaterial color={[1.8, 0.55, 0.72]} toneMapped={false} />
      </mesh>
    </group>
  );
}

const Ocean = memo(function Ocean({reducedMotion}: {reducedMotion: boolean}) {
  const mapId = useCity(s => s.mapId);
  const ref = useRef<Mesh>(null);
  const groundRef = useRef<Mesh>(null);
  const {invalidate} = useThree();
  const coastOutline = useMemo(() => getCityScene(mapId).terrainOutline, [mapId]);
  const coastMap = useMemo(() => createCoastDistanceTexture(coastOutline, COAST_EXTENT, 256), [coastOutline]);
  useEffect(() => () => coastMap.dispose(), [coastMap]);

  const palette = useMemo(
    () => ({
      deepDay: new Color('#16546d'),
      deepNight: new Color('#071725'),
      shallowDay: new Color('#2d9398'),
      shallowNight: new Color('#0e2f3d'),
      skyHorizonDay: new Color('#7ab3c4'),
      skyHorizonDusk: new Color('#c27b5e'),
      skyHorizonNight: new Color('#0c1b2c'),
      skyZenithDay: new Color('#296482'),
      skyZenithDusk: new Color('#36415c'),
      skyZenithNight: new Color('#050d17'),
      sunDay: new Color('#fff3d9'),
      sunDusk: new Color('#ffab66'),
      sunNight: new Color('#9ec4e8'),
      tmpA: new Color(),
      tmpB: new Color(),
    }),
    [],
  );

  const uniforms = useMemo(
    () => ({
      uTime: {value: 0},
      uDaylight: {value: 0.7},
      uTwilight: {value: 0},
      uCoastExtent: {value: COAST_EXTENT},
      uTianheMode: {value: mapId === 'tianhe' ? 1 : 0},
      uSunDir: {value: new Vector3(-0.3, 0.75, 0.55)},
      uSunColor: {value: new Color('#fff3d9')},
      uSkyHorizon: {value: new Color('#7ab3c4')},
      uSkyZenith: {value: new Color('#296482')},
      uDeepColor: {value: new Color('#16546d')},
      uShallowColor: {value: new Color('#2d9398')},
      uCoastMap: {value: coastMap},
    }),
    [coastMap, mapId],
  );

  const shaderRef = useRef<ShaderMaterial>(null);

  useFrame(({camera}, delta) => {
    const state = useCity.getState();
    if (ref.current && state.mapId !== 'tianhe') {
      ref.current.position.set(
        Math.floor(camera.position.x / FOLLOW_STEP) * FOLLOW_STEP,
        SEA_LEVEL,
        Math.floor(camera.position.z / FOLLOW_STEP) * FOLLOW_STEP,
      );
    }
    const day = dayState(state.dayElapsed, state.daylightMode);
    const atm = dayAtmosphere(day.hour);
    if (!reducedMotion && state.running) {
      uniforms.uTime.value += Math.min(delta, 0.05);
      invalidate();
    }
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-5 * delta);
    uniforms.uDaylight.value += (day.daylight - uniforms.uDaylight.value) * alpha;
    uniforms.uTwilight.value += (atm.golden - uniforms.uTwilight.value) * alpha;

    const dir = sunDirection(day.hour);
    uniforms.uSunDir.value.set(dir[0], dir[1], dir[2]);

    palette.tmpA.copy(palette.deepNight).lerp(palette.deepDay, day.daylight);
    uniforms.uDeepColor.value.lerp(palette.tmpA, alpha);

    palette.tmpA.copy(palette.shallowNight).lerp(palette.shallowDay, day.daylight);
    uniforms.uShallowColor.value.lerp(palette.tmpA, alpha);

    palette.tmpA
      .copy(palette.skyHorizonNight)
      .lerp(palette.skyHorizonDay, day.daylight)
      .lerp(palette.skyHorizonDusk, atm.golden * 0.65);
    uniforms.uSkyHorizon.value.lerp(palette.tmpA, alpha);

    palette.tmpB
      .copy(palette.skyZenithNight)
      .lerp(palette.skyZenithDay, day.daylight)
      .lerp(palette.skyZenithDusk, atm.golden * 0.45 + atm.blueHour * 0.25);
    uniforms.uSkyZenith.value.lerp(palette.tmpB, alpha);

    palette.tmpA
      .copy(palette.sunNight)
      .lerp(palette.sunDay, day.daylight)
      .lerp(palette.sunDusk, atm.golden * 0.8);
    uniforms.uSunColor.value.lerp(palette.tmpA, alpha);

    if (groundRef.current) {
      const m = groundRef.current.material as MeshStandardMaterial;
      m.color.set('#384a4d').lerp(palette.tmpB.set('#5e6f68'), day.daylight);
    }
  });

  return (
    <>
      {mapId === 'tianhe' ? (
        <>
          {/* Non-overlapping split at SEAWALL_Z (z = 204): zero Z-fighting anywhere */}
          <mesh
            name="pearl-river-water"
            position={[0, SEA_LEVEL, SEAWALL_Z + 6000]}
            rotation={[-Math.PI / 2, 0, 0]}
            frustumCulled={false}
          >
            <planeGeometry args={[16000, 12000]} />
            <shaderMaterial
              ref={shaderRef}
              vertexShader={OCEAN_VERTEX}
              fragmentShader={OCEAN_FRAGMENT}
              uniforms={uniforms}
            />
          </mesh>
          <mesh
            ref={groundRef}
            name="tianhe-metropolitan-ground"
            position={[0, SEA_LEVEL, SEAWALL_Z - 6000]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
            frustumCulled={false}
          >
            <planeGeometry args={[16000, 12000]} />
            <meshStandardMaterial color="#586962" roughness={0.95} metalness={0.02} />
          </mesh>
          <PearlRiverCruises reducedMotion={reducedMotion} />
          <CantonTowerDistant />
        </>
      ) : (
        <>
          <mesh
            name="infinite-ocean"
            ref={ref}
            position={[0, SEA_LEVEL, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            frustumCulled={false}
          >
            <planeGeometry args={[SEA_SIZE, SEA_SIZE]} />
            <shaderMaterial
              ref={shaderRef}
              vertexShader={OCEAN_VERTEX}
              fragmentShader={OCEAN_FRAGMENT}
              uniforms={uniforms}
            />
          </mesh>
          <CoastalBoats reducedMotion={reducedMotion} />
          <CoastalLighthouse reducedMotion={reducedMotion} />
        </>
      )}
    </>
  );
});

export default Ocean;
