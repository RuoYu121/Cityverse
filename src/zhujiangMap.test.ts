import {afterAll, describe, expect, it} from 'vitest';
import {getCityScene} from './cityModels';
import {createCorridorPilot, runCorridorPilot} from './corridorPilot';
import {applySimScene} from './demoScenePresets';
import {chamferPolygon, pointInPolygon, segmentDistance, segmentsCross} from './geometry';
import {zhujiangDefinition} from './maps/zhujiangNetwork';
import {
  activeClosureCorridorRoads,
  activeMapId,
  astar,
  edges,
  junctionRadii,
  names,
  NETWORK_VERSION,
  nodes,
  routeCost,
  setActiveNetwork,
} from './network';
import {Simulation} from './simulation';
import {useCity} from './store';

describe('Guangzhou Zhujiang New Town CBD map', () => {
  afterAll(() => {
    useCity.getState().setMap('organic');
    setActiveNetwork('organic');
  });

  it('builds a traced non-boxy 82-node Zhujiang CBD network with roundabout and zero crossing edges', () => {
    setActiveNetwork('zhujiang');
    expect(NETWORK_VERSION).toBe('zhujiang-cbd-v1');
    expect(nodes.length).toBeGreaterThanOrEqual(80);
    expect(new Set(names).size).toBe(nodes.length);
    expect(edges.length).toBeGreaterThanOrEqual(250);
    expect(new Set(edges.map(e => e.key)).size).toBe(edges.length);

    for (const e of edges) {
      expect(edges.some(r => r.from === e.to && r.to === e.from)).toBe(true);
      expect(e.length - junctionRadii[e.from] - junctionRadii[e.to]).toBeGreaterThan(5);
    }

    const links = edges.filter(e => e.from < e.to);
    for (let i = 0; i < links.length; i++) {
      for (let j = i + 1; j < links.length; j++) {
        const a = links[i];
        const b = links[j];
        if ([a.from, a.to].some(n => n === b.from || n === b.to)) continue;
        expect(segmentsCross(nodes[a.from], nodes[a.to], nodes[b.from], nodes[b.to])).toBe(false);
      }
    }

    for (const n of nodes) {
      const path = astar(0, n.id);
      expect(path.at(-1)).toBe(n.id);
      expect(Number.isFinite(routeCost(path))).toBe(true);
    }
  });

  it('keeps all Zhujiang CBD building footprints safely clear of roads and includes Huacheng Square + custom models', () => {
    setActiveNetwork('zhujiang');
    const scene = getCityScene('zhujiang');
    expect(scene.underlays.some(u => u.kind === 'park')).toBe(true);
    expect(scene.underlays.some(u => u.kind === 'water')).toBe(true);
    expect(scene.districtModels.reuleauxTower.length).toBeGreaterThan(0);
    expect(scene.districtModels.flutedTower.length).toBeGreaterThan(0);
    expect(scene.districtModels.crystalPrism.length).toBeGreaterThan(0);
    expect(scene.districtModels.treeTrunk.length).toBeGreaterThan(90);
    expect(scene.districtModels.canopy.length).toBeGreaterThan(0);
    expect(scene.districtModels.arch.length).toBeGreaterThan(0);
    expect(scene.districtModels.cone.length).toBeGreaterThan(0);
    expect(scene.buildingFootprints.length).toBeGreaterThan(45);

    const elevatedParkSurfaces = scene.citySurfaces.filter(
      s => s.top > 0.25 && (s.kind === 'grass' || s.kind === 'water'),
    );
    expect(elevatedParkSurfaces.length).toBeGreaterThanOrEqual(14);
    for (const s of elevatedParkSurfaces) {
      for (let i = 0; i < s.points.length; i++) {
        for (const e of edges) {
          expect(
            segmentDistance(s.points[i], s.points[(i + 1) % s.points.length], nodes[e.from], nodes[e.to]),
          ).toBeGreaterThan(4.9);
        }
      }
      for (const e of edges) {
        const mid = {
          x: (nodes[e.from].x + nodes[e.to].x) / 2,
          z: (nodes[e.from].z + nodes[e.to].z) / 2,
        };
        expect(pointInPolygon(mid, s.points)).toBe(false);
      }
    }

    const elevatedSurfaces = scene.citySurfaces.filter(s => s.top > 0.35);
    for (let i = 0; i < elevatedSurfaces.length; i++) {
      for (let j = i + 1; j < elevatedSurfaces.length; j++) {
        const a = elevatedSurfaces[i];
        const b = elevatedSurfaces[j];
        if (Math.abs(a.top - b.top) >= 0.039) continue;
        const overlaps =
          a.points.some(pt => pointInPolygon(pt, b.points)) ||
          b.points.some(pt => pointInPolygon(pt, a.points));
        expect(overlaps).toBe(false);
      }
    }

    for (const f of scene.buildingFootprints) {
      for (let i = 0; i < 4; i++) {
        for (const e of edges) {
          expect(
            segmentDistance(f.points[i], f.points[(i + 1) % 4], nodes[e.from], nodes[e.to]),
          ).toBeGreaterThan(7.8);
        }
      }
    }
  });

  it('runs dense traffic simulation over Zhujiang CBD with demand conservation and preserves organic island intact', () => {
    setActiveNetwork('zhujiang');
    const sim = new Simulation('normal', 'adaptive', 2026, 'dynamic');
    for (let i = 0; i < 300; i++) sim.step(0.1);
    const m = sim.metrics();
    expect(m.generated).toBe(m.completed + m.count + m.pending);
    expect(m.count).toBeGreaterThan(45);

    setActiveNetwork('organic');
    expect(NETWORK_VERSION).toBe('organic-v1');
    expect(nodes).toHaveLength(49);
    expect(edges).toHaveLength(162);
  });

  it('keeps standard 3-junction corridor pilot working even when Zhujiang map is active', () => {
    setActiveNetwork('zhujiang');
    const pilot = createCorridorPilot(2026);
    expect(pilot.network.version).toBe('organic-corridor-v1');
    expect(pilot.demand.departures).toHaveLength(60);
    const res = runCorridorPilot(pilot);
    expect(res.runs.A.frames.length).toBeGreaterThan(200);
    expect(res.runs.B.frames.length).toBeGreaterThan(200);
    expect(activeMapId).toBe('zhujiang');
  });

  it('closes multi-road CBD corridor cleanly in closure preset while keeping all 82 Zhujiang nodes connected', () => {
    useCity.getState().setMap('zhujiang');
    const corridor = zhujiangDefinition.closureCorridorRoads ?? [];
    expect(corridor.length).toBeGreaterThanOrEqual(8);
    expect(corridor.every(key => edges.some(e => e.key === key))).toBe(true);
    expect(activeClosureCorridorRoads).toEqual(corridor);

    applySimScene('closure');
    const {sim} = useCity.getState();
    const closedKeys = new Set(sim.events.filter(e => e.type === 'closure' && e.duration === 240).map(e => e.key));
    for (const key of corridor) {
      expect(closedKeys.has(key)).toBe(true);
      expect(sim.roadClosed(key)).toBe(true);
    }

    const visited = new Set<number>([0]);
    const queue = [0];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const e of edges) {
        if (e.from !== cur || sim.roadClosed(e.key) || visited.has(e.to)) continue;
        visited.add(e.to);
        queue.push(e.to);
      }
    }
    expect(visited.size).toBe(nodes.length);
  });

  it('chamfers convex corners cleanly inward and syncs 3D focus pulses from outer UI actions', () => {
    setActiveNetwork('zhujiang');
    const square = [
      {x: 0, z: 0},
      {x: 40, z: 0},
      {x: 40, z: 40},
      {x: 0, z: 40},
    ];
    const filleted = chamferPolygon(square, 4, 3);
    expect(filleted.length).toBe(16);
    for (const pt of filleted) {
      expect(pt.x).toBeGreaterThanOrEqual(-1e-6);
      expect(pt.x).toBeLessThanOrEqual(40 + 1e-6);
      expect(pt.z).toBeGreaterThanOrEqual(-1e-6);
      expect(pt.z).toBeLessThanOrEqual(40 + 1e-6);
    }

    useCity.getState().focusNodeIn3D(10, '#0ea5e9');
    const s1 = useCity.getState();
    expect(s1.selected).toBe(10);
    expect(s1.mapFocusPulse?.color).toBe('#0ea5e9');
    expect(s1.cameraTargetRequest).not.toBeNull();

    useCity.getState().focusRoadIn3D(edges[0].key, '#f59e0b');
    const s2 = useCity.getState();
    expect(s2.selectedRoad).toBe(edges[0].key);
    expect(s2.mapFocusPulse?.color).toBe('#f59e0b');
  });
});
