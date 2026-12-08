import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  ClampToEdgeWrapping,
} from 'three';
import {distanceToSegment, pointInPolygon} from './geometry';
import type {Point} from './network';

function makeCanvas(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return {canvas, ctx: canvas.getContext('2d')!};
}

/** Architectural glass curtain-wall color + roughness contrast maps. */
export function createFacadeTextures(anisotropy = 4) {
  const size = 256;
  const {canvas: colCanvas, ctx: col} = makeCanvas(size);
  const {canvas: roughCanvas, ctx: rough} = makeCanvas(size);

  col.fillStyle = '#d4e4ea';
  col.fillRect(0, 0, size, size);
  rough.fillStyle = '#383838';
  rough.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = Math.sin(r * 19.3 + c * 37.7) * 0.5 + 0.5;
      const v = Math.round(218 + hash * 18);
      col.fillStyle = `rgb(${v - 12}, ${v}, ${Math.min(255, v + 6)})`;
      col.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

      // Subtle vertical sky reflection gradient per pane
      const grad = col.createLinearGradient(0, r * ch, 0, (r + 1) * ch);
      grad.addColorStop(0, 'rgba(255,255,255,0.1)');
      grad.addColorStop(1, 'rgba(12,34,48,0.08)');
      col.fillStyle = grad;
      col.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

      const rv = Math.round(48 + hash * 18);
      rough.fillStyle = `rgb(${rv},${rv},${rv})`;
      rough.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
    }
  }

  // Softer mullions & spandrel bands to prevent grazing-angle moire shimmer
  col.fillStyle = 'rgba(155, 178, 188, 0.55)';
  rough.fillStyle = '#848484';
  for (let c = 0; c <= cols; c++) {
    col.fillRect(c * cw - 1, 0, 2, size);
    rough.fillRect(c * cw - 1, 0, 2, size);
  }
  for (let r = 0; r <= rows; r++) {
    col.fillRect(0, r * ch - 1.5, size, 3);
    rough.fillRect(0, r * ch - 1.5, size, 3);
  }

  const map = new CanvasTexture(colCanvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;

  const roughnessMap = new CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = RepeatWrapping;
  roughnessMap.generateMipmaps = true;
  roughnessMap.anisotropy = anisotropy;
  roughnessMap.minFilter = LinearMipmapLinearFilter;
  roughnessMap.magFilter = LinearFilter;

  return {map, roughnessMap};
}

/** Subtle architectural limestone/concrete grain with panel seams. */
export function createStoneTexture(anisotropy = 4) {
  const size = 256;
  const {canvas, ctx} = makeCanvas(size);
  ctx.fillStyle = '#ecebe2';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    const grain = ((n - Math.floor(n)) - 0.5) * 10;
    const seam = x % 64 < 1 || y % 32 < 1 ? -8 : 0;
    const delta = grain + seam;
    d[i * 4] = Math.max(0, Math.min(255, d[i * 4] + delta));
    d[i * 4 + 1] = Math.max(0, Math.min(255, d[i * 4 + 1] + delta));
    d[i * 4 + 2] = Math.max(0, Math.min(255, d[i * 4 + 2] + delta));
  }
  ctx.putImageData(img, 0, 0);

  const tex = new CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  return tex;
}

/** Fine asphalt mineral grain for road surfaces. */
export function createAsphaltTexture(anisotropy = 4) {
  const size = 256;
  const {canvas, ctx} = makeCanvas(size);
  ctx.fillStyle = '#c8d1d4';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const n = Math.sin(x * 41.3 + y * 91.7) * 19453.21;
    const speckle = ((n - Math.floor(n)) - 0.5) * 12;
    const streak = Math.sin(x * 0.25) * 2;
    const delta = speckle + streak;
    d[i * 4] = Math.max(0, Math.min(255, d[i * 4] + delta));
    d[i * 4 + 1] = Math.max(0, Math.min(255, d[i * 4 + 1] + delta));
    d[i * 4 + 2] = Math.max(0, Math.min(255, d[i * 4 + 2] + delta));
  }
  ctx.putImageData(img, 0, 0);

  const tex = new CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  return tex;
}

/** Soft dual projector headlight ground beams (top=car bumper -> bottom=forward road). */
export function createHeadlightBeamTexture() {
  const size = 128;
  const {canvas, ctx} = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);

  for (const cx of [size * 0.34, size * 0.66]) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.035, size * 0.04);
    ctx.lineTo(cx - size * 0.25, size * 0.96);
    ctx.quadraticCurveTo(cx, size * 1.02, cx + size * 0.25, size * 0.96);
    ctx.lineTo(cx + size * 0.035, size * 0.04);
    ctx.closePath();
    ctx.clip();

    const grad = ctx.createLinearGradient(0, size * 0.04, 0, size * 0.98);
    grad.addColorStop(0, 'rgba(255, 245, 212, 0.68)');
    grad.addColorStop(0.22, 'rgba(255, 238, 192, 0.36)');
    grad.addColorStop(0.62, 'rgba(255, 228, 174, 0.11)');
    grad.addColorStop(1, 'rgba(255, 224, 160, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Feathered lateral falloff
    const lat = ctx.createRadialGradient(cx, size * 0.36, 2, cx, size * 0.45, size * 0.38);
    lat.addColorStop(0, 'rgba(255, 250, 230, 0.22)');
    lat.addColorStop(0.6, 'rgba(255, 240, 200, 0.06)');
    lat.addColorStop(1, 'rgba(255, 240, 200, 0)');
    ctx.fillStyle = lat;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  }

  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  return tex;
}

/**
 * Bake an exact shoreline distance field over [-extent, extent]^2 so the ocean
 * shader can draw turquoise shallows and animated coastal foam along terrainOutline.
 */
export function createCoastDistanceTexture(outline: Point[], extent = 260, size = 256) {
  const data = new Uint8Array(size * size * 4);
  const maxRange = 42;
  for (let y = 0; y < size; y++) {
    const z = ((y + 0.5) / size * 2 - 1) * extent;
    for (let x = 0; x < size; x++) {
      const px = ((x + 0.5) / size * 2 - 1) * extent;
      const pt = {x: px, z};
      let minDist = Infinity;
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i];
        const b = outline[(i + 1) % outline.length];
        const d = distanceToSegment(pt, a, b);
        if (d < minDist) minDist = d;
      }
      const inside = pointInPolygon(pt, outline);
      const outsideDist = inside ? 0 : minDist;
      const norm = Math.max(0, Math.min(1, outsideDist / maxRange));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(norm * 255);
      data[idx + 1] = inside ? 255 : 0;
      data[idx + 2] = 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
