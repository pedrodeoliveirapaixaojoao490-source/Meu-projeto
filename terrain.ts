import { clamp, dist, fbm2, lerp, noise2, smoothstep } from "../math";

export const HALF = 600;
export const CELL = 4;
export const CELLS = 300;
export const VERTS = CELLS + 1;

export interface Poi {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  /** Cota do platô; null mantém o relevo natural. */
  y: number | null;
}

export const POIS: Poi[] = [
  { id: "vila", name: "Vila Anil", x: -20, z: 30, r: 104, y: 9 },
  { id: "aurora", name: "Conjunto Aurora", x: 250, z: -170, r: 88, y: 11 },
  { id: "porto", name: "Porto Velame", x: 392, z: 186, r: 80, y: 2.6 },
  { id: "usina", name: "Usina Caldeira", x: -270, z: 225, r: 76, y: 7 },
  { id: "fazenda", name: "Fazenda Mandacaru", x: -335, z: -5, r: 72, y: 9 },
  { id: "farol", name: "Morro do Farol", x: 60, z: -425, r: 38, y: 25 },
  { id: "mata", name: "Mata Funda", x: -205, z: -300, r: 95, y: null },
  { id: "salinas", name: "Salinas", x: 130, z: 352, r: 92, y: 1.9 },
  { id: "antena", name: "Estação Antena", x: -55, z: -180, r: 46, y: 34 },
  { id: "ventos", name: "Vila dos Ventos", x: -440, z: 118, r: 48, y: 5 },
  { id: "ipe", name: "Vale do Ipê", x: 178, z: 78, r: 52, y: 8 },
];
export const POI: Record<string, Poi> = Object.fromEntries(POIS.map((p) => [p.id, p]));

export interface Road {
  /** Pontos x,z intercalados. */
  pts: number[];
  width: number;
  paved: boolean;
}

/** [poi A, poi B, largura, calçada?, ...pontos intermediários] */
const LINKS: [string, string, number, boolean, ...number[]][] = [
  ["vila", "ipe", 7, true, 90, 62],
  ["ipe", "porto", 7, true, 285, 128],
  ["ipe", "aurora", 7, true, 232, -40],
  ["vila", "aurora", 6, false, 70, -48, 165, -112],
  ["vila", "usina", 6, false, -110, 96, -190, 170],
  ["usina", "ventos", 5, false, -368, 205],
  ["ventos", "fazenda", 5, false, -412, 55],
  ["vila", "fazenda", 7, false, -130, 6, -230, 22],
  ["vila", "antena", 5, false, -48, -70],
  ["antena", "farol", 5, false, -10, -300],
  ["aurora", "farol", 5, false, 205, -310, 130, -385],
  ["vila", "salinas", 6, false, 22, 150, 78, 250],
  ["salinas", "porto", 5, false, 240, 318, 330, 268],
  ["antena", "mata", 4, false, -120, -235],
  ["mata", "fazenda", 4, false, -285, -205, -345, -110],
];

/** x, z, raio, altura */
const HILLS: [number, number, number, number][] = [
  [-60, -178, 170, 24],
  [-292, -182, 150, 38],
  [60, -425, 120, 11],
  [335, -36, 120, 17],
  [-95, 262, 130, 14],
  [252, 292, 95, 9],
  [120, -292, 120, 15],
  [-150, 115, 100, 8],
  [20, -90, 90, 6],
];

export interface Paving {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** 0 pedra, 1 terra batida, 2 sal, 3 lavoura, 4 concreto */
  kind: 0 | 1 | 2 | 3 | 4;
}

export class Terrain {
  readonly h = new Float32Array(VERTS * VERTS);
  /** Distância de cada vértice ao eixo de estrada mais próximo (teto 60 m). */
  readonly roadDist = new Float32Array(VERTS * VERTS).fill(60);
  readonly roads: Road[] = [];

  constructor(readonly seed: number) {
    this.sculpt();
    this.carveRoads();
  }

  private sculpt() {
    const s = this.seed;
    for (let j = 0; j < VERTS; j++) {
      for (let i = 0; i < VERTS; i++) {
        const x = i * CELL - HALF;
        const z = j * CELL - HALF;
        const d = Math.sqrt(x * x + z * z) || 1e-6;
        const cx = x / d;
        const cz = z / d;
        const coast =
          508 + 46 * noise2(cx * 1.9 + 7.3, cz * 1.9 - 2.1, s + 1) + 20 * noise2(cx * 5.1, cz * 5.1, s + 2);
        const inland = 1 - smoothstep(coast - 150, coast + 6, d);
        let h = 8 + fbm2(x / 230, z / 230, 4, s + 3) * 11 + fbm2(x / 62, z / 62, 3, s + 4) * 2.4;
        for (const [hx, hz, hr, ha] of HILLS) {
          const q = 1 - ((x - hx) * (x - hx) + (z - hz) * (z - hz)) / (hr * hr);
          if (q > 0) h += ha * q * q * (1 + 0.22 * noise2(x / 34, z / 34, s + 5));
        }
        h = lerp(-11, Math.max(h, 3), inland);
        for (const p of POIS) {
          if (p.y === null) continue;
          const pd = dist(x, z, p.x, p.z);
          const w = 1 - smoothstep(p.r, p.r + Math.max(46, p.r * 0.55), pd);
          if (w > 0) h = lerp(h, p.y, w);
        }
        this.h[j * VERTS + i] = h;
      }
    }
  }

  private carveRoads() {
    const target = new Float32Array(this.h.length);
    for (const [a, b, width, paved, ...mid] of LINKS) {
      const ctrl: number[] = [POI[a].x, POI[a].z, ...mid, POI[b].x, POI[b].z];
      const pts = sampleSpline(ctrl, 3);
      this.roads.push({ pts, width, paved });
      const n = pts.length / 2;
      let prof = new Float32Array(n);
      for (let i = 0; i < n; i++) prof[i] = this.at(pts[i * 2], pts[i * 2 + 1]);
      for (let pass = 0; pass < 3; pass++) {
        const next = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          let sum = 0;
          let c = 0;
          for (let k = -6; k <= 6; k++) {
            const q = i + k;
            if (q < 0 || q >= n) continue;
            sum += prof[q];
            c++;
          }
          next[i] = sum / c;
        }
        prof = next;
      }
      for (let i = 0; i < n; i++) {
        const px = pts[i * 2];
        const pz = pts[i * 2 + 1];
        const i0 = Math.max(0, Math.floor((px - 18 + HALF) / CELL));
        const i1 = Math.min(CELLS, Math.ceil((px + 18 + HALF) / CELL));
        const j0 = Math.max(0, Math.floor((pz - 18 + HALF) / CELL));
        const j1 = Math.min(CELLS, Math.ceil((pz + 18 + HALF) / CELL));
        for (let j = j0; j <= j1; j++) {
          for (let k = i0; k <= i1; k++) {
            const v = j * VERTS + k;
            const d = dist(k * CELL - HALF, j * CELL - HALF, px, pz);
            if (d < this.roadDist[v]) {
              this.roadDist[v] = d;
              target[v] = prof[i];
            }
          }
        }
      }
    }
    for (let v = 0; v < this.h.length; v++) {
      const d = this.roadDist[v];
      if (d >= 18) continue;
      this.h[v] = lerp(this.h[v], target[v], 1 - smoothstep(5.5, 17, d));
    }
  }

  /** Nivela um retângulo e devolve a cota resultante. */
  flatten(x0: number, z0: number, x1: number, z1: number, blend: number): number {
    const y = this.at((x0 + x1) / 2, (z0 + z1) / 2);
    const i0 = Math.max(0, Math.floor((x0 - blend + HALF) / CELL));
    const i1 = Math.min(CELLS, Math.ceil((x1 + blend + HALF) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - blend + HALF) / CELL));
    const j1 = Math.min(CELLS, Math.ceil((z1 + blend + HALF) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = i * CELL - HALF;
        const z = j * CELL - HALF;
        const dx = Math.max(x0 - CELL - x, 0, x - x1 - CELL);
        const dz = Math.max(z0 - CELL - z, 0, z - z1 - CELL);
        const w = 1 - smoothstep(0, blend, Math.sqrt(dx * dx + dz * dz));
        const v = j * VERTS + i;
        this.h[v] = lerp(this.h[v], y, w);
      }
    }
    return y;
  }

  /** Altura exata da malha (mesma triangulação usada na renderização). */
  at(x: number, z: number): number {
    const gx = clamp((x + HALF) / CELL, 0, CELLS - 0.0001);
    const gz = clamp((z + HALF) / CELL, 0, CELLS - 0.0001);
    const ix = gx | 0;
    const iz = gz | 0;
    const fx = gx - ix;
    const fz = gz - iz;
    const i = iz * VERTS + ix;
    const h = this.h;
    const b = h[i + 1];
    const c = h[i + VERTS];
    if (fx + fz < 1) {
      const a = h[i];
      return a + (b - a) * fx + (c - a) * fz;
    }
    const d = h[i + VERTS + 1];
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  roadAt(x: number, z: number): number {
    const i = clamp(Math.round((x + HALF) / CELL), 0, CELLS);
    const j = clamp(Math.round((z + HALF) / CELL), 0, CELLS);
    return this.roadDist[j * VERTS + i];
  }

  /** Quanto de mata fechada existe no ponto (0 a 1). */
  forest(x: number, z: number): number {
    const m = POI.mata;
    const core = 1 - smoothstep(80, 175, dist(x, z, m.x, m.z));
    const patch = smoothstep(0.16, 0.42, fbm2(x / 125, z / 125, 3, this.seed + 21)) * (1 - this.dry(x, z) * 0.8);
    return Math.max(core, patch * 0.85);
  }

  /** Quanto de caatinga existe no ponto (0 a 1). */
  dry(x: number, z: number): number {
    return smoothstep(80, 300, -x + z * 0.25 + 34 * noise2(x / 90, z / 90, this.seed + 31));
  }
}

/** Catmull-Rom amostrada a cada `step` metros. */
export function sampleSpline(ctrl: number[], step: number): number[] {
  const n = ctrl.length / 2;
  const out: number[] = [];
  const px = (i: number) => ctrl[clamp(i, 0, n - 1) * 2];
  const pz = (i: number) => ctrl[clamp(i, 0, n - 1) * 2 + 1];
  for (let i = 0; i < n - 1; i++) {
    const len = dist(px(i), pz(i), px(i + 1), pz(i + 1));
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      out.push(cr(px(i - 1), px(i), px(i + 1), px(i + 2), t), cr(pz(i - 1), pz(i), pz(i + 1), pz(i + 2), t));
    }
  }
  out.push(px(n - 1), pz(n - 1));
  return out;
}

function cr(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}
