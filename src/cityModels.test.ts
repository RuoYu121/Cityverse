import {describe, expect, it} from 'vitest';
import {ExtrudeGeometry, Shape, Vector2} from 'three';
import {getCityScene} from './cityModels';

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
});
