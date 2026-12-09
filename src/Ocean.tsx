import {memo, useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {useFrame, useThree} from '@react-three/fiber';
import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
  Vector3,
} from 'three';
import {getCityScene} from './cityModels';
import {dayAtmosphere, dayState, sunDirection} from './dayCycle';
import {zhujiangDefinition} from './maps/zhujiangNetwork';
import {createCoastDistanceTexture} from './proceduralTextures';
import {useCity} from './store';

const SEA_LEVEL = -1.2;
const SEA_SIZE = 24000;
const FOLLOW_STEP = 128;
const COAST_EXTENT = 280;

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

    // Distance-filtered smooth sun / moon specular highlight (zero shimmer)
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 1e-4);
    float specExp = max(mix(28.0, 68.0, uDaylight) * exp(-dist * 0.0018), 14.0);
    float spec = pow(nh, specExp);
    float broadSpec = pow(nh, 16.0) * 0.12;
    float sunGlow = mix(0.24, 1.05, uDaylight) + uTwilight * 0.55;
    color += uSunColor * (spec * 0.72 + broadSpec) * sunGlow * exp(-dist * 0.0011);

    // Gentle animated shoreline foam along island perimeter
    float waveBreak = sin(coastDist * 32.0 - uTime * 1.65 + sin(vWorldPos.x * 0.07 + vWorldPos.z * 0.06) * 1.2);
    float foamBand = smoothstep(0.18, 0.02, coastDist) * smoothstep(0.4, 0.95, waveBreak) * inBounds;
    float shoreEdge = smoothstep(0.06, 0.0, coastDist) * inBounds * 0.45;
    vec3 foamColor = mix(vec3(0.45, 0.62, 0.72), vec3(0.92, 0.97, 0.99), 0.35 + 0.65 * uDaylight);
    color = mix(color, foamColor, clamp((foamBand * 0.38 + shoreEdge) * (1.0 - coastSample.g * 0.5), 0.0, 0.65));

    // Seamless horizon fog blend
    float fogFactor = smoothstep(520.0, 1380.0, dist);
    color = mix(color, uSkyHorizon, fogFactor);

    gl_FragColor = vec4(color, 1.0);
  }
`;

// Unified 360-degree Guangzhou metropolitan plinth + calm Pearl River (珠江) channel
const URBAN_GROUND_FRAGMENT = /* glsl */ `
  uniform float uDaylight;
  uniform float uTwilight;
  uniform vec3 uSkyHorizon;
  varying vec3 vWorldPos;

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  void main() {
    float dist = length(cameraPosition - vWorldPos);
    vec3 dayBase = toLinear(vec3(0.41, 0.46, 0.44));
    vec3 duskBase = toLinear(vec3(0.24, 0.24, 0.30));
    vec3 nightBase = toLinear(vec3(0.075, 0.11, 0.145));
    vec3 ground = mix(nightBase, dayBase, uDaylight);
    ground = mix(ground, duskBase, uTwilight * 0.45);

    // Subtle distant urban block grid with smooth distance fade (zero moire)
    float cell = 56.0;
    vec2 f = abs(fract(vWorldPos.xz / cell - 0.5) - 0.5) * cell;
    float gridLine = 1.0 - smoothstep(0.0, 1.5, min(f.x, f.y));
    float gridFade = exp(-dist * 0.0024) * smoothstep(1050.0, 320.0, length(vWorldPos.xz));
    vec3 gridTint = mix(toLinear(vec3(0.14, 0.21, 0.27)), toLinear(vec3(0.49, 0.54, 0.53)), uDaylight);
    ground = mix(ground, gridTint, gridLine * gridFade * 0.45);

    // Calm southern Pearl River channel (z ~ 268..378 with gentle organic meander)
    float riverCurve = sin(vWorldPos.x * 0.0022) * 16.0;
    float rStart = 268.0 + riverCurve;
    float rEnd = 378.0 + riverCurve;
    float riverMask = smoothstep(rStart, rStart + 5.0, vWorldPos.z) * (1.0 - smoothstep(rEnd - 5.0, rEnd, vWorldPos.z));
    float embankment = smoothstep(4.5, 0.0, abs(vWorldPos.z - rStart)) + smoothstep(4.5, 0.0, abs(vWorldPos.z - rEnd));

    vec3 riverNight = toLinear(vec3(0.06, 0.14, 0.21));
    vec3 riverDay = toLinear(vec3(0.18, 0.43, 0.50));
    vec3 riverCol = mix(riverNight, riverDay, uDaylight);
    riverCol = mix(riverCol, uSkyHorizon, 0.42 + 0.18 * uTwilight);
    vec3 quayCol = mix(toLinear(vec3(0.19, 0.23, 0.28)), toLinear(vec3(0.62, 0.60, 0.55)), uDaylight);

    ground = mix(ground, quayCol, clamp(embankment * 0.6, 0.0, 0.6));
    ground = mix(ground, riverCol, riverMask);

    float fogFactor = smoothstep(680.0, 1820.0, dist);
    vec3 finalColor = mix(ground, uSkyHorizon, fogFactor);
    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

function pointToSegDistXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len2));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function ZhujiangMetropolisContext({
  daylightRef,
}: {
  daylightRef: React.RefObject<number>;
}) {
  const bldgRef = useRef<InstancedMesh>(null);
  const glowRef = useRef<InstancedMesh>(null);
  const glowMatRef = useRef<MeshBasicMaterial>(null);
  const roadRef = useRef<InstancedMesh>(null);
  const lawnRef = useRef<InstancedMesh>(null);
  const trunkRef = useRef<InstancedMesh>(null);
  const crownRef = useRef<InstancedMesh>(null);
  const cantonGlowRef = useRef<MeshBasicMaterial>(null);
  const cantonBeaconRef = useRef<MeshBasicMaterial>(null);

  const layout = useMemo(() => {
    const netNodes = zhujiangDefinition.nodes;
    const adj = netNodes.map(() => [] as number[]);
    for (const [a, b] of zhujiangDefinition.links) {
      adj[a].push(b);
      adj[b].push(a);
    }
    const expSet = new Set(zhujiangDefinition.expresswayLinks ?? []);
    const isExpNodeEdge = (a: number, b: number) => expSet.has(`${a}-${b}`) || expSet.has(`${b}-${a}`);

    type ExtRoad = {
      ax: number;
      az: number;
      bx: number;
      bz: number;
      cx: number;
      cz: number;
      len: number;
      angle: number;
      w: number;
      y: number;
    };
    const roads: ExtRoad[] = [];
    const pushSeg = (ax: number, az: number, bx: number, bz: number, w: number, y = 0.125) => {
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1) return;
      roads.push({
        ax,
        az,
        bx,
        bz,
        cx: (ax + bx) / 2,
        cz: (az + bz) / 2,
        len,
        angle: Math.atan2(dx, dz),
        w,
        y,
      });
    };

    // Derive exact outer continuations directly from zhujiangDefinition border nodes & incoming tangents
    const eastBorderZ: number[] = [];
    for (const n of netNodes) {
      const nbrs = adj[n.id].map(id => ({id, node: netNodes[id]}));
      if (n.z < -170) {
        const inner = nbrs.slice().sort((a, b) => b.node.z - a.node.z)[0];
        if (inner && inner.node.z > n.z + 8) {
          let vx = n.x - inner.node.x;
          let vz = n.z - inner.node.z;
          const vl = Math.hypot(vx, vz) || 1;
          vx /= vl;
          vz /= vl;
          const targetZ = isExpNodeEdge(n.id, inner.id) || Math.abs(n.x + 277.8) < 4 || Math.abs(n.x - 117.6) < 4 ? -415 : -296;
          const t = (targetZ - n.z) / Math.min(-0.2, vz);
          pushSeg(n.x, n.z, n.x + vx * t, n.z + vz * t, isExpNodeEdge(n.id, inner.id) ? 10.6 : 9.0);
        }
      }
      if (n.z > 180) {
        const inner = nbrs.slice().sort((a, b) => a.node.z - b.node.z)[0];
        if (inner && inner.node.z < n.z - 8) {
          let vx = n.x - inner.node.x;
          let vz = n.z - inner.node.z;
          const vl = Math.hypot(vx, vz) || 1;
          vx /= vl;
          vz /= vl;
          const t = (224 - n.z) / Math.max(0.2, vz);
          pushSeg(n.x, n.z, n.x + vx * t, n.z + vz * t, isExpNodeEdge(n.id, inner.id) ? 10.6 : 9.0);
        }
      }
      if (n.x < -270) {
        const inner = nbrs.slice().sort((a, b) => b.node.x - a.node.x)[0];
        if (inner && inner.node.x > n.x + 10) {
          let vx = n.x - inner.node.x;
          let vz = n.z - inner.node.z;
          const vl = Math.hypot(vx, vz) || 1;
          vx /= vl;
          vz /= vl;
          const targetX = isExpNodeEdge(n.id, inner.id) || Math.abs(n.z + 122.4) < 8 ? -540 : -405;
          const t = (targetX - n.x) / Math.min(-0.2, vx);
          pushSeg(n.x, n.z, n.x + vx * t, n.z + vz * t, isExpNodeEdge(n.id, inner.id) ? 10.6 : 9.0);
        }
      }
      if (n.x > 270) {
        const inner = nbrs.slice().sort((a, b) => a.node.x - b.node.x)[0];
        if (inner && inner.node.x < n.x - 10) {
          let vx = n.x - inner.node.x;
          let vz = n.z - inner.node.z;
          const vl = Math.hypot(vx, vz) || 1;
          vx /= vl;
          vz /= vl;
          const isArterial = isExpNodeEdge(n.id, inner.id) || Math.abs(n.z + 119) < 8 || Math.abs(n.z - 17.6) < 8;
          const targetX = isArterial ? 540 : 395;
          const t = (targetX - n.x) / Math.max(0.2, vx);
          pushSeg(n.x, n.z, n.x + vx * t, n.z + vz * t, isExpNodeEdge(n.id, inner.id) ? 10.6 : 9.0);
          eastBorderZ.push(n.z);
        }
      }
    }

    // Perimeter ring collectors & south-bank Haizhu arterials
    pushSeg(-560, 224, 560, 224, 12.5, 0.13); // Linjiang Blvd
    pushSeg(-530, -296, 530, -296, 10.5); // Tianhe North collector
    pushSeg(-405, -405, -405, 224, 11.0); // West Guangzhou Ave outer collector
    pushSeg(395, -405, 395, 224, 11.5); // East Liede Ave collector
    pushSeg(-540, 412, 540, 412, 11.5); // Haizhu Yuejiang Rd
    pushSeg(-277.8, 412, -277.8, 565, 11.5); // Guangzhou Bridge South continuation
    pushSeg(395, 412, 395, 565, 11.5); // Liede Bridge South continuation

    // Pearl River Bridges (广州大桥 aligned to x=-277.8, 猎德大桥 aligned to x=395)
    pushSeg(-277.8, 224, -277.8, 412, 13.5, 3.2);
    pushSeg(395, 224, 395, 412, 13.5, 3.5);

    // Split outer park lawns strictly between extended roads & bridges so zero clipping occurs
    const sortedEastZ = [...eastBorderZ].sort((a, b) => a - b);
    const lawns: Array<{x: number; z: number; w: number; d: number; tone: string}> = [];
    const parkEastCandidates: Array<[number, number]> = [
      [-165, -126],
      [-110, -68],
      [-50, 8],
      [28, 58],
      [78, 112],
      [130, 174],
    ];
    for (const [z0, z1] of parkEastCandidates) {
      const midZ = (z0 + z1) / 2;
      const d = z1 - z0;
      if (d < 16) continue;
      // Check against actual East roads in [296, 382]
      const blockedByEastRoad = sortedEastZ.some(ez => Math.abs(midZ - ez) < d * 0.5 + 8);
      if (blockedByEastRoad) {
        // Still allow clean strip inside sub-gap around road lines
        const safeSubD = Math.min(d, 26);
        if (safeSubD >= 16) lawns.push({x: 336, z: midZ, w: 80, d: safeSubD, tone: '#4e8154'});
      } else {
        lawns.push({x: 336, z: midZ, w: 82, d: d - 4, tone: '#4e8154'});
      }
    }
    // Additional Zhujiang Park east of Liede Ave (x in [414, 505], away from arterial strips)
    lawns.push(
      {x: 458, z: -48, w: 82, d: 96, tone: '#4a7c50'},
      {x: 458, z: 96, w: 82, d: 108, tone: '#518456'},
    );
    // South riverside parkway split cleanly around Guangzhou Bridge (-277.8) & Liede Bridge (395)
    lawns.push(
      {x: -410, z: 245, w: 205, d: 18, tone: '#528457'},
      {x: 58, z: 245, w: 620, d: 18, tone: '#528457'},
      {x: 482, z: 245, w: 120, d: 18, tone: '#528457'},
    );
    // Canton Tower South-bank plaza greenbelt
    lawns.push(
      {x: 112, z: 456, w: 42, d: 52, tone: '#4d7e55'},
      {x: 208, z: 456, w: 42, d: 52, tone: '#4d7e55'},
    );

    const buildings: Array<{x: number; z: number; w: number; h: number; d: number; tone: string}> = [];
    const glows: Array<{x: number; y: number; z: number; w: number; d: number}> = [];
    const TONES = ['#6e7c83', '#7d898e', '#5d6c75', '#878d86', '#536471'];
    let seed = 137;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const isBuildingClear = (bx: number, bz: number, w: number, d: number) => {
      // Keep core CBD interior parcel boundary & border roads completely clear
      if (bx > -296 && bx < 294 && bz > -206 && bz < 204) return false;
      // Keep Linjiang Ave + Pearl River + Riverside Parkway + Haizhu Yuejiang Rd clear
      if (bz > 208 && bz < 428) return false;
      // Keep Canton Tower plaza radial clearance
      if (Math.hypot(bx - 160, bz - 456) < 62) return false;
      // Zero overlap with outer lawns
      const hw = w * 0.5;
      const hd = d * 0.5;
      for (const l of lawns) {
        if (Math.abs(bx - l.x) < hw + l.w * 0.5 + 4 && Math.abs(bz - l.z) < hd + l.d * 0.5 + 4) return false;
      }
      // Zero overlap with all outer continuation roads & bridges
      const rad = Math.hypot(hw, hd) + 3.8;
      for (const r of roads) {
        if (pointToSegDistXZ(bx, bz, r.ax, r.az, r.bx, r.bz) < r.w * 0.5 + rad) return false;
      }
      // Zero overlap with already placed sibling outer buildings
      for (const o of buildings) {
        if (Math.abs(bx - o.x) < hw + o.w * 0.5 + 5.5 && Math.abs(bz - o.z) < hd + o.d * 0.5 + 5.5) return false;
      }
      return true;
    };

    const addCluster = (x0: number, x1: number, z0: number, z1: number, step: number, hMin: number, hMax: number) => {
      for (let x = x0; x <= x1; x += step) {
        for (let z = z0; z <= z1; z += step) {
          if (rnd() < 0.18) continue;
          const bx = x + (rnd() - 0.5) * 14;
          const bz = z + (rnd() - 0.5) * 14;
          const w = 13 + rnd() * 13;
          const d = 13 + rnd() * 13;
          if (!isBuildingClear(bx, bz, w, d)) continue;
          const h = hMin + rnd() * (hMax - hMin);
          buildings.push({x: bx, z: bz, w, h, d, tone: TONES[Math.floor(rnd() * TONES.length)]});
          if (h > 20) {
            glows.push({x: bx, y: h * 0.78, z: bz, w: w + 0.22, d: d + 0.22});
          }
        }
      }
    };

    // Stepped framing urban districts on West, North, East & South-bank Haizhu (strictly collision-checked!)
    addCluster(-520, -315, -380, 200, 38, 13, 38);
    addCluster(318, 520, -380, 200, 38, 14, 42);
    addCluster(-480, 480, -400, -218, 38, 13, 36);
    addCluster(-480, 480, 434, 560, 40, 12, 34);

    const trees: Array<{x: number; z: number; s: number; tone: string}> = [];
    const TREE_TONES = ['#366e4d', '#49825a', '#5a9165', '#c89b44'];
    const isTreeClear = (tx: number, tz: number) => {
      if (Math.hypot(tx - 160, tz - 456) < 42) return false;
      for (const r of roads) {
        if (pointToSegDistXZ(tx, tz, r.ax, r.az, r.bx, r.bz) < r.w * 0.5 + 4.2) return false;
      }
      for (const b of buildings) {
        if (Math.abs(tx - b.x) < b.w * 0.5 + 4.2 && Math.abs(tz - b.z) < b.d * 0.5 + 4.2) return false;
      }
      return true;
    };
    for (const l of lawns) {
      for (let x = l.x - l.w * 0.5 + 7; x <= l.x + l.w * 0.5 - 7; x += 22) {
        for (let z = l.z - l.d * 0.5 + 6; z <= l.z + l.d * 0.5 - 6; z += 20) {
          const tx = x + (rnd() - 0.5) * 7;
          const tz = z + (rnd() - 0.5) * 6;
          if (!isTreeClear(tx, tz)) continue;
          trees.push({x: tx, z: tz, s: 0.95 + rnd() * 0.42, tone: TREE_TONES[trees.length % 4]});
        }
      }
    }

    return {buildings, glows, roads, lawns, trees};
  }, []);

  useLayoutEffect(() => {
    const dummy = new Object3D();
    const color = new Color();

    if (bldgRef.current) {
      layout.buildings.forEach((b, i) => {
        dummy.position.set(b.x, b.h / 2 - 0.1, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        bldgRef.current!.setMatrixAt(i, dummy.matrix);
        bldgRef.current!.setColorAt(i, color.set(b.tone));
      });
      bldgRef.current.count = layout.buildings.length;
      bldgRef.current.instanceMatrix.needsUpdate = true;
      if (bldgRef.current.instanceColor) bldgRef.current.instanceColor.needsUpdate = true;
    }

    if (glowRef.current) {
      layout.glows.forEach((g, i) => {
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(g.w, 0.55, g.d);
        dummy.updateMatrix();
        glowRef.current!.setMatrixAt(i, dummy.matrix);
      });
      glowRef.current.count = layout.glows.length;
      glowRef.current.instanceMatrix.needsUpdate = true;
    }

    if (roadRef.current) {
      layout.roads.forEach((r, i) => {
        dummy.position.set(r.cx, r.y, r.cz);
        dummy.rotation.set(0, r.angle, 0);
        dummy.scale.set(r.w, 0.18, r.len);
        dummy.updateMatrix();
        roadRef.current!.setMatrixAt(i, dummy.matrix);
      });
      roadRef.current.count = layout.roads.length;
      roadRef.current.instanceMatrix.needsUpdate = true;
    }

    if (lawnRef.current) {
      layout.lawns.forEach((l, i) => {
        dummy.position.set(l.x, 0.04, l.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(l.w, 0.10, l.d);
        dummy.updateMatrix();
        lawnRef.current!.setMatrixAt(i, dummy.matrix);
        lawnRef.current!.setColorAt(i, color.set(l.tone));
      });
      lawnRef.current.count = layout.lawns.length;
      lawnRef.current.instanceMatrix.needsUpdate = true;
      if (lawnRef.current.instanceColor) lawnRef.current.instanceColor.needsUpdate = true;
    }

    if (trunkRef.current && crownRef.current) {
      layout.trees.forEach((t, i) => {
        dummy.position.set(t.x, 1.4 * t.s, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.32 * t.s, 2.8 * t.s, 0.32 * t.s);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 3.6 * t.s, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(2.4 * t.s, 2.1 * t.s, 2.3 * t.s);
        dummy.updateMatrix();
        crownRef.current!.setMatrixAt(i, dummy.matrix);
        crownRef.current!.setColorAt(i, color.set(t.tone));
      });
      trunkRef.current.count = layout.trees.length;
      crownRef.current.count = layout.trees.length;
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
      if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
    }
  }, [layout]);

  useFrame(({clock}) => {
    const dl = daylightRef.current ?? 0.7;
    const night = Math.max(0, 1 - dl * 1.15);
    if (glowMatRef.current) {
      glowMatRef.current.opacity = 0.05 + night * 0.65;
    }
    if (cantonGlowRef.current) {
      const pulse = 0.72 + 0.28 * Math.sin(clock.elapsedTime * 1.8);
      cantonGlowRef.current.opacity = 0.28 + night * 0.68 * pulse;
    }
    if (cantonBeaconRef.current) {
      const bPulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 3.2);
      cantonBeaconRef.current.color.setRGB(1.8 * (0.45 + bPulse), 0.25, 0.36);
    }
  });

  return (
    <group name="zhujiang-metropolis-context">
      <instancedMesh ref={bldgRef} args={[undefined, undefined, layout.buildings.length]} receiveShadow frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.86} metalness={0.12} />
      </instancedMesh>
      <instancedMesh ref={glowRef} args={[undefined, undefined, Math.max(1, layout.glows.length)]} frustumCulled={false}>
        <boxGeometry />
        <meshBasicMaterial ref={glowMatRef} color="#ffd89c" transparent opacity={0.15} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={roadRef} args={[undefined, undefined, layout.roads.length]} receiveShadow frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial color="#273138" roughness={0.92} metalness={0.04} />
      </instancedMesh>
      <instancedMesh ref={lawnRef} args={[undefined, undefined, layout.lawns.length]} receiveShadow frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.95} metalness={0.02} />
      </instancedMesh>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, layout.trees.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.85, 1.15, 1, 6]} />
        <meshStandardMaterial color="#5e4b3c" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[undefined, undefined, layout.trees.length]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.88} metalness={0.02} />
      </instancedMesh>

      {/* Liede Bridge Iconic White Curved Arch (x = 395, z = 318) */}
      <group position={[395, 3.5, 318]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 14, 0]}>
          <torusGeometry args={[28, 1.4, 8, 24, Math.PI]} />
          <meshStandardMaterial color="#e8edf0" roughness={0.45} metalness={0.25} />
        </mesh>
      </group>

      {/* Hero South-Bank Landmark: Canton Tower (广州塔) on Huacheng Square Axis */}
      <group position={[160, 0, 456]}>
        <mesh position={[0, 2.2, 0]}>
          <cylinderGeometry args={[18, 22, 4.4, 16]} />
          <meshStandardMaterial color="#aba89c" roughness={0.8} />
        </mesh>
        {/* Lower hyperboloid skirt tapering to slim waist */}
        <mesh position={[0, 38, 0]}>
          <cylinderGeometry args={[6.4, 13.5, 68, 18, 1, true]} />
          <meshStandardMaterial color="#5d7280" roughness={0.45} metalness={0.45} wireframe />
        </mesh>
        <mesh position={[0, 38, 0]}>
          <cylinderGeometry args={[5.4, 11.4, 68, 16]} />
          <meshStandardMaterial color="#344a59" roughness={0.35} metalness={0.55} transparent opacity={0.82} />
        </mesh>
        {/* Upper flaring crown from slim waist */}
        <mesh position={[0, 96, 0]}>
          <cylinderGeometry args={[9.2, 6.4, 48, 18, 1, true]} />
          <meshStandardMaterial color="#687e8c" roughness={0.4} metalness={0.5} wireframe />
        </mesh>
        <mesh position={[0, 96, 0]}>
          <cylinderGeometry args={[7.8, 5.4, 48, 16]} />
          <meshStandardMaterial color="#3d5768" roughness={0.3} metalness={0.6} transparent opacity={0.84} />
        </mesh>
        {/* Illuminated Observation & Waist Rings */}
        {[34, 58, 72, 92, 118].map((yy, idx) => (
          <mesh key={idx} position={[0, yy, 0]}>
            <cylinderGeometry args={[yy === 72 ? 6.8 : 9.4, yy === 72 ? 6.8 : 9.4, 1.35, 18]} />
            <meshBasicMaterial
              ref={idx === 2 ? cantonGlowRef : undefined}
              color={idx % 2 === 0 ? '#6bf0ff' : '#ff8ec7'}
              transparent
              opacity={0.72}
              toneMapped={false}
            />
          </mesh>
        ))}
        {/* Sky Spire + Aviation Beacon */}
        <mesh position={[0, 144, 0]}>
          <cylinderGeometry args={[0.35, 1.5, 48, 8]} />
          <meshStandardMaterial color="#cdd8de" roughness={0.3} metalness={0.75} />
        </mesh>
        <mesh position={[0, 169, 0]}>
          <sphereGeometry args={[1.1, 10, 8]} />
          <meshBasicMaterial ref={cantonBeaconRef} color={[1.9, 0.28, 0.36]} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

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
          <mesh position={[0, 0.28, 0]} castShadow>
            <boxGeometry args={[1.55, 0.55, 4.6]} />
            <meshStandardMaterial color="#edf3f7" roughness={0.35} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.34, 2.55]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.78, 1.35, 4]} />
            <meshStandardMaterial color="#edf3f7" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.78, -0.25]}>
            <boxGeometry args={[1.1, 0.52, 1.9]} />
            <meshStandardMaterial color="#2a4558" roughness={0.25} metalness={0.35} />
          </mesh>
          <mesh position={[0, 0.82, -0.25]}>
            <boxGeometry args={[1.14, 0.22, 1.35]} />
            <meshBasicMaterial color={[1.4, 1.15, 0.7]} toneMapped={false} />
          </mesh>
          <mesh position={[0, 2.2, 0.35]}>
            <cylinderGeometry args={[0.04, 0.05, 2.9, 6]} />
            <meshStandardMaterial color="#d4dee6" roughness={0.4} metalness={0.4} />
          </mesh>
          <mesh position={[0, 2.25, 0.05]} rotation={[0, Math.PI / 2, 0]}>
            <coneGeometry args={[0.95, 2.35, 3]} />
            <meshStandardMaterial color="#f4f8fa" roughness={0.65} side={DoubleSide} />
          </mesh>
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
      <mesh position={[0, 0.45, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[5.8, 7.6, 1.3, 12]} />
        <meshStandardMaterial color="#59686e" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.35, 0]} castShadow>
        <cylinderGeometry args={[2.2, 2.6, 1.0, 12]} />
        <meshStandardMaterial color="#d2d5ce" roughness={0.8} />
      </mesh>
      <mesh position={[0, 3.4, 0]} castShadow>
        <cylinderGeometry args={[1.45, 1.9, 3.2, 16]} />
        <meshStandardMaterial color="#eef2f3" roughness={0.7} />
      </mesh>
      <mesh position={[0, 6.2, 0]} castShadow>
        <cylinderGeometry args={[1.15, 1.45, 2.5, 16]} />
        <meshStandardMaterial color="#c95b56" roughness={0.65} />
      </mesh>
      <mesh position={[0, 7.7, 0]}>
        <cylinderGeometry args={[1.5, 1.2, 0.45, 16]} />
        <meshStandardMaterial color="#344954" roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh ref={lanternRef} position={[0, 8.5, 0]}>
        <cylinderGeometry args={[0.85, 0.85, 1.15, 12]} />
        <meshBasicMaterial color={[1.6, 1.35, 0.78]} toneMapped={false} />
      </mesh>
      <mesh position={[0, 9.45, 0]}>
        <coneGeometry args={[1.1, 1.0, 12]} />
        <meshStandardMaterial color="#344954" roughness={0.5} metalness={0.35} />
      </mesh>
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

const Ocean = memo(function Ocean({reducedMotion}: {reducedMotion: boolean}) {
  const mapId = useCity(s => s.mapId);
  const ref = useRef<Mesh>(null);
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
      uSunDir: {value: new Vector3(-0.3, 0.75, 0.55)},
      uSunColor: {value: new Color('#fff3d9')},
      uSkyHorizon: {value: new Color('#7ab3c4')},
      uSkyZenith: {value: new Color('#296482')},
      uDeepColor: {value: new Color('#16546d')},
      uShallowColor: {value: new Color('#2d9398')},
      uCoastMap: {value: coastMap},
    }),
    [coastMap],
  );

  const urbanDaylightRef = useRef(0.7);
  const urbanUniforms = useMemo(
    () => ({
      uDaylight: {value: 0.7},
      uTwilight: {value: 0},
      uSkyHorizon: {value: new Color('#7ab3c4')},
    }),
    [],
  );

  useFrame(({camera}, delta) => {
    const state = useCity.getState();
    if (ref.current && state.mapId === 'organic') {
      ref.current.position.set(
        Math.floor(camera.position.x / FOLLOW_STEP) * FOLLOW_STEP,
        SEA_LEVEL,
        Math.floor(camera.position.z / FOLLOW_STEP) * FOLLOW_STEP,
      );
    }
    const day = dayState(state.dayElapsed, state.daylightMode);
    const atm = dayAtmosphere(day.hour);
    if (!reducedMotion && state.running && state.mapId === 'organic') {
      uniforms.uTime.value += Math.min(delta, 0.05);
      invalidate();
    }
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-5 * delta);
    uniforms.uDaylight.value += (day.daylight - uniforms.uDaylight.value) * alpha;
    uniforms.uTwilight.value += (atm.golden - uniforms.uTwilight.value) * alpha;
    urbanUniforms.uDaylight.value = uniforms.uDaylight.value;
    urbanUniforms.uTwilight.value = uniforms.uTwilight.value;
    urbanDaylightRef.current = uniforms.uDaylight.value;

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
    urbanUniforms.uSkyHorizon.value.copy(uniforms.uSkyHorizon.value);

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
  });

  if (mapId === 'zhujiang') {
    return (
      <>
        <mesh
          name="zhujiang-metropolitan-ground"
          position={[0, -0.18, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          frustumCulled={false}
        >
          <planeGeometry args={[SEA_SIZE, SEA_SIZE]} />
          <shaderMaterial
            vertexShader={OCEAN_VERTEX}
            fragmentShader={URBAN_GROUND_FRAGMENT}
            uniforms={urbanUniforms}
          />
        </mesh>
        <ZhujiangMetropolisContext daylightRef={urbanDaylightRef} />
      </>
    );
  }

  return (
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
          vertexShader={OCEAN_VERTEX}
          fragmentShader={OCEAN_FRAGMENT}
          uniforms={uniforms}
        />
      </mesh>
      <CoastalBoats reducedMotion={reducedMotion} />
      <CoastalLighthouse reducedMotion={reducedMotion} />
    </>
  );
});

export default Ocean;
