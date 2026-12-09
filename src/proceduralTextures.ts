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

/** Architectural glass curtain-wall color + roughness contrast maps (512x512). */
export function createFacadeTextures(anisotropy = 4) {
  const size = 512;
  const {canvas: colCanvas, ctx: col} = makeCanvas(size);
  const {canvas: roughCanvas, ctx: rough} = makeCanvas(size);

  col.fillStyle = '#c8dce4';
  col.fillRect(0, 0, size, size);
  rough.fillStyle = '#242424';
  rough.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    // Structural floor spandrel band on bottom 24% of each floor
    const spandrelH = Math.round(ch * 0.22);
    for (let c = 0; c < cols; c++) {
      const hash = Math.sin(r * 19.3 + c * 37.7) * 0.5 + 0.5;
      const shade = Math.round(175 + hash * 44);
      const x0 = c * cw + 3;
      const y0 = r * ch + 3;
      const gw = cw - 6;
      const gh = ch - spandrelH - 4;

      // Sky-tinted glass pane gradient
      const grad = col.createLinearGradient(0, y0, 0, y0 + gh);
      grad.addColorStop(0, `rgb(${shade - 26}, ${shade}, ${Math.min(255, shade + 18)})`);
      grad.addColorStop(0.55, `rgb(${shade - 38}, ${shade - 12}, ${Math.min(255, shade + 8)})`);
      grad.addColorStop(1, `rgb(${Math.max(40, shade - 62)}, ${Math.max(55, shade - 35)}, ${Math.max(70, shade - 18)})`);
      col.fillStyle = grad;
      col.fillRect(x0, y0, gw, gh);

      // Subtle interior curtain/blind variation for architectural depth
      if (hash > 0.62) {
        col.fillStyle = 'rgba(244, 232, 206, 0.24)';
        col.fillRect(x0, y0, gw, gh * (0.28 + (hash - 0.62) * 0.9));
      }

      const rv = Math.round(28 + hash * 18);
      rough.fillStyle = `rgb(${rv},${rv},${rv})`;
      rough.fillRect(x0, y0, gw, gh);
    }

    // Dark opaque structural slab spandrel per floor
    col.fillStyle = '#485d68';
    col.fillRect(0, (r + 1) * ch - spandrelH, size, spandrelH);
    rough.fillStyle = '#b0b0b0';
    rough.fillRect(0, (r + 1) * ch - spandrelH, size, spandrelH);
  }

  // Crisp metallic vertical mullions
  col.fillStyle = 'rgba(205, 220, 226, 0.72)';
  rough.fillStyle = '#8e8e8e';
  for (let c = 0; c <= cols; c++) {
    col.fillRect(c * cw - 2, 0, 4, size);
    rough.fillRect(c * cw - 2, 0, 4, size);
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

/** Architectural travertine/precast panel cladding with floor reveals (512x512). */
export function createStoneTexture(anisotropy = 4) {
  const size = 512;
  const {canvas, ctx} = makeCanvas(size);
  ctx.fillStyle = '#e7e2d5';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    const grain = ((n - Math.floor(n)) - 0.5) * 9;
    const seamH = y % 64 < 3 ? -14 : 0;
    const seamV = x % 64 < 2 ? -9 : 0;
    const bandTone = ((Math.floor(x / 64) + Math.floor(y / 64)) % 2 === 0 ? 3 : -3);
    const delta = grain + seamH + seamV + bandTone;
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

/** Naturalistic mottled botanical lawn grain for parks and greenbelts (high-key neutral for vertex tinting). */
export function createGrassTexture(anisotropy = 4) {
  const size = 256;
  const {canvas, ctx} = makeCanvas(size);
  ctx.fillStyle = '#edf1ea';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const patchA = Math.sin((x / size) * Math.PI * 4) * Math.cos((y / size) * Math.PI * 4);
    const patchB = Math.sin(((x + y) / size) * Math.PI * 6) * 0.5;
    const n = Math.sin(x * 31.7 + y * 67.3) * 28411.9;
    const blade = (n - Math.floor(n) - 0.5) * 14;
    const delta = (patchA + patchB) * 9 + blade;
    d[i * 4] = Math.max(0, Math.min(255, d[i * 4] + delta * 0.85));
    d[i * 4 + 1] = Math.max(0, Math.min(255, d[i * 4 + 1] + delta));
    d[i * 4 + 2] = Math.max(0, Math.min(255, d[i * 4 + 2] + delta * 0.72));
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

/** Subtle architectural plaza stone tile paver map for parks and block sidewalks. */
export function createPaverTexture(anisotropy = 4) {
  const size = 256;
  const {canvas, ctx} = makeCanvas(size);
  ctx.fillStyle = '#efefef';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const n = Math.sin(x * 19.3 + y * 53.1) * 31741.7;
    const grain = (n - Math.floor(n) - 0.5) * 8;
    const gx = x % 32 < 2 ? -10 : 0;
    const gy = y % 32 < 2 ? -10 : 0;
    const tileVar = ((Math.floor(x / 32) + Math.floor(y / 32)) % 2 === 0 ? 3 : -3);
    const delta = grain + Math.min(gx, gy) + tileVar;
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
