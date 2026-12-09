import {describe, expect, it} from 'vitest';
import {ExtrudeGeometry, Shape, Vector2} from 'three';
import {getCityScene} from './cityModels';
import {nodes, setActiveNetwork} from './network';
import {routePolyline} from './routeGeometry';
import {carPose, Simulation} from './simulation';

describe('City surface geometry integrity', () => {
  it('produces valid finite positions and non-zero normals for all extruded surfaces in both maps', () => {
    for (const mapId of ['organic', 'zhujiang'] as const) {
      const scene = getCityScene(mapId);
      for (const s of scene.citySurfaces) {
        const shape = new Shape(s.points.map(p => new Vector2(p.x, -p.z)));
        const useBevel = s.kind === 'grass' || s.kind === 'paving';
        const g = new ExtrudeGeometry(shape, {
          depth: s.depth,
          bevelEnabled: useBevel,
          bevelThickness: s.kind === 'grass' ? 0.028 : s.kind === 'paving' ? 0.016 : 0,
          bevelSize: s.kind === 'grass' ? 0.24 : s.kind === 'paving' ? 0.09 : 0,
          bevelSegments: s.kind === 'grass' ? 2 : 1,
          steps: 1,
        });
        g.rotateX(-Math.PI / 2);

        const pos = g.getAttribute('position');
        const norm = g.getAttribute('normal');
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i))).toBe(true);
          expect(Number.isFinite(pos.getY(i))).toBe(true);
          expect(Number.isFinite(pos.getZ(i))).toBe(true);
          if (norm) {
            const nx = norm.getX(i);
            const ny = norm.getY(i);
            const nz = norm.getZ(i);
            expect(Number.isFinite(nx + ny + nz)).toBe(true);
            expect(Math.hypot(nx, ny, nz)).toBeGreaterThanOrEqual(0.01);
          }
        }
        g.dispose();
      }
    }
  });

  it('builds complete origin-to-destination polylines ahead of mid-route vehicles', () => {
    setActiveNetwork('zhujiang');
    const sim = new Simulation('normal', 'adaptive', 2026, 'dynamic');
    for (let i = 0; i < 450; i++) sim.step(0.1);
    const midCar = sim.cars.find(c => c.leg >= 1 && c.leg < c.path.length - 2 && c.path.length >= 5);
    expect(midCar).toBeDefined();
    const pts = routePolyline(midCar!.path);
    expect(pts.length).toBeGreaterThan(20);
    const pose = carPose(midCar!);
    const endNode = nodes[midCar!.path[midCar!.path.length - 1]];
    const lastPt = pts[pts.length - 1];
    expect(Math.hypot(lastPt[0] - endNode.x, lastPt[2] - endNode.z)).toBeLessThan(8);
    expect(Math.hypot(pose.x - lastPt[0], pose.z - lastPt[2])).toBeGreaterThan(20);
    setActiveNetwork('organic');
  });
});
