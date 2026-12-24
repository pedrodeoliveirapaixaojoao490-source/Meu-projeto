import * as THREE from "three";
import { clamp, hash2, smoothstep } from "../../shared/math";
import { MAT } from "../../shared/world/kit";

const LAYERS = 14;
/** Metros cobertos por uma repetição de cada camada. */
export const TILE = [3, 1.7, 2.7, 2.1, 2.4, 3.4, 2.6, 2, 4, 1.2, 2, 3.2, 4.6, 4.2];

const PHOTO: [number, string, number][] = [
  // camada, arquivo, brilho-alvo (0 mantém a cor original)
  [MAT.plaster, "reboco", 0.92],
  [MAT.wood, "madeira", 0.84],
  [MAT.cobble, "pedra", 0.74],
  [MAT.rock, "rocha", 0.76],
  [MAT.grass, "grama", 0],
  [MAT.dirt, "terra", 0],
];

export interface TextureSet {
  /** Todas as superfícies do mundo em um único array: um material, um bind. */
  layers: THREE.DataArrayTexture;
  /** Ruído fbm em quatro escalas (nuvens, água, zona). */
  noise: THREE.DataTexture;
}

/** fbm que se repete sem emenda, em [0, 1]. */
export function tileFbm(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o;
    const grid = new Float32Array(c * c);
    for (let i = 0; i < grid.length; i++) grid[i] = hash2(i % c, (i / c) | 0, seed + o * 13);
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * c;
      const iy = gy | 0;
      const fy = gy - iy;
      const uy = fy * fy * (3 - 2 * fy);
      const r0 = (iy % c) * c;
      const r1 = ((iy + 1) % c) * c;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * c;
        const ix = gx | 0;
        const fx = gx - ix;
        const ux = fx * fx * (3 - 2 * fx);
        const x0 = ix % c;
        const x1 = (ix + 1) % c;
        const a = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * ux;
        const b = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * ux;
        out[y * size + x] += (a + (b - a) * uy) * amp;
      }
    }
    norm += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = clamp((out[i] / norm - 0.5) * 1.35 + 0.5, 0, 1);
  return out;
}

async function photo(name: string, size: number): Promise<Uint8ClampedArray | null> {
  try {
    const img = new Image();
    img.src = `/tex/${name}.jpg`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, size, size);
    return g.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }
}

export async function loadTextures(size: number, aniso: number): Promise<TextureSet> {
  const n = size * size;
  const data = new Uint8Array(n * 4 * LAYERS);
  const broad = tileFbm(size, 4, 4, 5);
  const fine = tileFbm(size, 24, 3, 9);
  const tall = tileFbm(size, 9, 4, 21);

  const paint = (layer: number, fn: (u: number, v: number, i: number) => number | [number, number, number], alpha?: Float32Array) => {
    let o = layer * n * 4;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++, o += 4) {
        const i = y * size + x;
        const c = fn(x / size, y / size, i);
        if (typeof c === "number") data[o] = data[o + 1] = data[o + 2] = clamp(c * 255, 0, 255);
        else {
          data[o] = clamp(c[0], 0, 255);
          data[o + 1] = clamp(c[1], 0, 255);
          data[o + 2] = clamp(c[2], 0, 255);
        }
        data[o + 3] = alpha ? alpha[i] * 255 : 255;
      }
    }
  };

  // tijolo aparente
  paint(MAT.brick, (u, v, i) => {
    const r = Math.floor(v * 8);
    const uu = u * 4 + (r % 2) * 0.5;
    const b = Math.floor(uu);
    const fx = uu - b;
    const fy = v * 8 - r;
    if (fx < 0.05 || fy < 0.1) return 0.72 + fine[i] * 0.12;
    return 0.78 + (hash2(b % 4, r, 3) - 0.5) * 0.26 + (fine[i] - 0.5) * 0.22;
  });
  // telha colonial: fileiras de capa e canal
  paint(MAT.tile, (u, v, i) => {
    const c = Math.floor(u * 9);
    const t = u * 9 - c;
    const vv = v * 6 + (c % 2) * 0.5;
    const r = Math.floor(vv);
    const f = vv - r;
    const cap = Math.pow(Math.sin(Math.PI * t), 0.6);
    const lip = 0.62 + 0.38 * smoothstep(0, 0.16, f) - 0.1 * smoothstep(0.82, 1, f);
    return (0.42 + 0.55 * cap) * lip * (0.9 + (hash2(c, r % 6, 7) - 0.5) * 0.34) + (fine[i] - 0.5) * 0.14 - broad[i] * 0.06;
  });
  // chapa ondulada com escorridos
  paint(MAT.metal, (u, v, i) => {
    const w = 0.8 + 0.17 * Math.cos(u * Math.PI * 2 * 14);
    const seam = Math.abs((v * 2) % 1) < 0.012 ? 0.75 : 1;
    const stain = tall[((v * size * 0.18) | 0) * size + ((u * size) | 0)];
    return (w - smoothstep(0.52, 0.85, stain) * 0.24) * seam + (fine[i] - 0.5) * 0.06;
  });
  paint(MAT.concrete, (u, v, i) => {
    const edge = Math.min(u, v, 1 - u, 1 - v) < 0.006 ? 0.8 : 1;
    return (0.84 + (broad[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.14) * edge;
  });
  // ladrilho hidráulico
  paint(MAT.floor, (u, v, i) => {
    const tx = ((u * 4) % 1) * 2 - 1;
    const ty = ((v * 4) % 1) * 2 - 1;
    const ax = Math.abs(tx);
    const ay = Math.abs(ty);
    if (ax > 0.965 || ay > 0.965) return 0.6;
    const corner = (1 - ax) * (1 - ax) + (1 - ay) * (1 - ay);
    const motif = corner < 0.3 || Math.abs(ax + ay - 0.62) < 0.1 || ax + ay < 0.26;
    return (motif ? 0.68 : 0.93) + (fine[i] - 0.5) * 0.1 - broad[i] * 0.05;
  });
  paint(MAT.bark, (u, v, i) => {
    const s = tall[((v * size * 0.22) | 0) * size + ((u * size) | 0)];
    return 0.55 + s * 0.5 + (fine[i] - 0.5) * 0.24;
  });
  // liso: o alfa guarda ruído amplo para quebrar repetição do terreno
  paint(MAT.plain, (_u, _v, i) => 0.95 + (fine[i] - 0.5) * 0.07, broad);
  paint(MAT.sand, (u, v, i) => {
    const w = Math.sin((v * 9 + broad[i] * 1.6) * Math.PI * 2) * 0.03;
    const l = 0.95 + (fine[i] - 0.5) * 0.2 + w;
    return [231 * l, 207 * l, 163 * l];
  });
  const photos = await Promise.all(PHOTO.map(([, f]) => photo(f, size)));
  photos.forEach((px, k) => {
    const [layer, , target] = PHOTO[k];
    if (!px) {
      paint(layer, (_u, _v, i) => (layer === MAT.grass ? [92, 118, 48] : layer === MAT.dirt ? [178, 112, 78] : target + (fine[i] - 0.5) * 0.2));
      return;
    }
    let gain = [1.12, 1.12, 1.12];
    if (target > 0) {
      const avg = [0, 0, 0];
      for (let i = 0; i < px.length; i += 4) for (let q = 0; q < 3; q++) avg[q] += px[i + q];
      gain = avg.map((a) => (target * 255) / (a / n));
    } else if (layer === MAT.dirt) gain = [0.9, 0.97, 1.05];
    const o = layer * n * 4;
    for (let i = 0; i < px.length; i += 4) {
      for (let q = 0; q < 3; q++) data[o + i + q] = clamp(px[i + q] * gain[q], 0, 255);
      data[o + i + 3] = 255;
    }
  });

  const layers = new THREE.DataArrayTexture(data, size, size, LAYERS);
  layers.colorSpace = THREE.SRGBColorSpace;
  layers.wrapS = layers.wrapT = THREE.RepeatWrapping;
  layers.minFilter = THREE.LinearMipmapLinearFilter;
  layers.magFilter = THREE.LinearFilter;
  layers.generateMipmaps = true;
  layers.anisotropy = aniso;
  layers.needsUpdate = true;
  return { layers, noise: noiseTexture() };
}

function noiseTexture(): THREE.DataTexture {
  const s = 256;
  const f = [tileFbm(s, 4, 6, 31), tileFbm(s, 9, 5, 47), tileFbm(s, 5, 4, 77), tileFbm(s, 16, 3, 93)];
  const d = new Uint8Array(s * s * 4);
  for (let i = 0; i < s * s; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = f[c][i] * 255;
  const t = new THREE.DataTexture(d, s, s);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Textura a partir de canvas com alfa: preenche o RGB invisível para não sujar as bordas. */
export function cutoutTexture(c: HTMLCanvasElement, fill: (x: number, y: number) => [number, number, number], aniso = 2): THREE.DataTexture {
  const { width: w, height: h } = c;
  const src = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // DataTexture tem origem embaixo
      const o = ((h - 1 - y) * w + x) * 4;
      if (src[i + 3] < 12) {
        const f = fill(x / w, y / h);
        d[o] = f[0];
        d[o + 1] = f[1];
        d[o + 2] = f[2];
        d[o + 3] = 0;
      } else for (let k = 0; k < 4; k++) d[o + k] = src[i + k];
    }
  }
  const t = new THREE.DataTexture(d, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export function canvasTexture(c: HTMLCanvasElement, aniso = 4): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
