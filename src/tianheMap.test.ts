import {afterAll, describe, expect, it} from 'vitest';
import {getCityScene} from './cityModels';
import {segmentDistance, segmentsCross} from './geometry';
import {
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

describe('Guangzhou Tianhe central district map', () => {
  afterAll(() => {
    setActiveNetwork('organic');
  });

  it('builds a 64-node planar Tianhe network with zero crossing edges and full connectivity', () => {
    setActiveNetwork('tianhe');
    expect(NETWORK_VERSION).toBe('tianhe-cbd-v1');
    expect(nodes.length).toBeGreaterThanOrEqual(60);
    expect(new Set(names).size).toBe(nodes.length);
    expect(edges.length).toBeGreaterThanOrEqual(180);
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

  it('keeps all Tianhe building footprints safely clear of roads and models Zhujiang Park + waterways', () => {
    setActiveNetwork('tianhe');
    const scene = getCityScene('tianhe');
    expect(scene.underlays.some(u => u.kind === 'park')).toBe(true);
    expect(scene.underlays.some(u => u.kind === 'water')).toBe(true);
    expect(scene.citySurfaces.some(s => s.kind === 'water')).toBe(true);
    expect(scene.buildingFootprints.length).toBeGreaterThan(25);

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

  it('runs traffic simulation over Tianhe with demand conservation and restores organic cleanly', () => {
    setActiveNetwork('tianhe');
    const sim = new Simulation('normal', 'adaptive', 2026, 'dynamic');
    for (let i = 0; i < 300; i++) sim.step(0.1);
    const m = sim.metrics();
    expect(m.generated).toBe(m.completed + m.count + m.pending);
    expect(m.count).toBeGreaterThan(0);

    setActiveNetwork('organic');
    expect(NETWORK_VERSION).toBe('organic-v1');
    expect(nodes).toHaveLength(49);
    expect(edges).toHaveLength(162);
  });
});
