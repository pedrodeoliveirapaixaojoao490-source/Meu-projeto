import * as THREE from "three";
import type { Look, OutfitDef, StyleItem } from "../../../shared/catalog";
import { clamp, lerp, noise2, Rng, smoothstep } from "../../../shared/math";
import { AT, type Rect } from "./paint";

/** Esqueleto: 17 ossos; nos membros, o eixo -Y local corre ao longo do osso. */
export const BONES = [
  "hips", "spine", "chest", "neck", "head",
  "armL", "foreL", "handL", "armR", "foreR", "handR",
  "thighL", "shinL", "footL", "thighR", "shinR", "footR",
] as const;
export type BoneName = (typeof BONES)[number];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<BoneName, number>;
export const LEN = { upper: 0.285, fore: 0.255, thigh: 0.43, shin: 0.41, ankle: 0.08, hipY: 0.95 };
const BIND_ARM = 0.44;

export interface Build {
  sex: "f" | "m";
  shoulder: number;
  bulk: number;
}
export function buildOf(look: Look): Build {
  return { sex: look.sex, bulk: look.bulk, shoulder: (look.sex === "f" ? 0.156 : 0.178) * (0.55 + look.bulk * 0.45) };
}

export function createSkeleton(b: Build): { bones: Record<BoneName, THREE.Bone>; skeleton: THREE.Skeleton } {
  const bones = Object.fromEntries(BONES.map((n) => {
    const o = new THREE.Bone();
    o.name = n;
    return [n, o];
  })) as Record<BoneName, THREE.Bone>;
  const link = (p: BoneName, c: BoneName, x: number, y: number, z: number) => {
    bones[p].add(bones[c]);
    bones[c].position.set(x, y, z);
  };
  bones.hips.position.set(0, LEN.hipY, 0);
  link("hips", "spine", 0, 0.13, 0);
  link("spine", "chest", 0, 0.18, 0);
  link("chest", "neck", 0, 0.235, -0.015);
  link("neck", "head", 0, 0.09, 0.005);
  for (const [s, k] of [["L", 1], ["R", -1]] as const) {
    link("chest", `arm${s}`, k * b.shoulder, 0.137, -0.01);
    link(`arm${s}`, `fore${s}`, 0, -LEN.upper, 0);
    link(`fore${s}`, `hand${s}`, 0, -LEN.fore, 0);
    link("hips", `thigh${s}`, k * 0.092, -0.03, 0);
    link(`thigh${s}`, `shin${s}`, 0, -LEN.thigh, 0);
    link(`shin${s}`, `foot${s}`, 0, -LEN.shin, 0);
    bones[`arm${s}`].rotation.z = k * BIND_ARM;
  }
  bones.hips.updateMatrixWorld(true);
  return { bones, skeleton: new THREE.Skeleton(BONES.map((n) => bones[n])) };
}

type W = [BoneName, number][];
interface Ring {
  c: [number, number, number];
  /** Eixo lateral e frontal do anel. */
  x: [number, number, number];
  f: [number, number, number];
  rx: number;
  rf: number;
  rb: number;
  w: W;
  v: number;
  k?: number;
}
type RGB = [number, number, number];
const rgb = (c: number): RGB => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};
const WHITE: RGB = [1, 1, 1];
const X: Ring["x"] = [1, 0, 0];
const Z: Ring["f"] = [0, 0, 1];

class Sculpt {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[] = [];

  vert(x: number, y: number, z: number, rc: Rect, u: number, v: number, c: RGB, k: number, w: W): number {
    this.pos.push(x, y, z);
    this.nrm.push(0, 0, 0);
    const e = 0.003;
    this.uv.push(rc[0] + e + (rc[2] - 2 * e) * u, 1 - (rc[1] + e + (rc[3] - 2 * e) * (1 - v)));
    this.col.push(c[0] * k, c[1] * k, c[2] * k);
    for (let i = 0; i < 4; i++) {
      this.si.push(w[i] ? BI[w[i][0]] : 0);
      this.sw.push(w[i] ? w[i][1] : 0);
    }
    return this.pos.length / 3 - 1;
  }

  /** Acumula normais por face a partir de um índice inicial e funde colunas de emenda. */
  smooth(from: number, seams: [number, number][] = []) {
    const { pos: p, nrm: n, idx } = this;
    for (let i = from; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) {
        n[q] += nx;
        n[q + 1] += ny;
        n[q + 2] += nz;
      }
    }
    for (const [a, b] of seams) {
      for (let k = 0; k < 3; k++) {
        const s = n[a * 3 + k] + n[b * 3 + k];
        n[a * 3 + k] = n[b * 3 + k] = s;
      }
    }
  }

  /**
   * Casca por anéis. O ângulo parte das costas (-pi), passa pela frente (0) e
   * volta às costas. `bump` desloca o raio; `flip` inverte a orientação.
   */
  loft(rings: Ring[], seg: number, rc: Rect, col: RGB, o: { bump?: (a: number, v: number, i: number) => number; capA?: boolean; capB?: boolean; flip?: boolean; e?: number; ur?: number } = {}) {
    const from = this.idx.length;
    const rows: number[][] = [];
    const ex = o.e ?? 1;
    rings.forEach((r, i) => {
      const row: number[] = [];
      for (let k = 0; k <= seg; k++) {
        const a = -Math.PI + (k / seg) * Math.PI * 2;
        const s = Math.sin(a);
        const c = Math.cos(a);
        const m = 1 + (o.bump ? o.bump(a, r.v, i) : 0);
        const px = Math.sign(s) * Math.pow(Math.abs(s), ex) * r.rx * m;
        const pf = Math.sign(c) * Math.pow(Math.abs(c), ex) * (c > 0 ? r.rf : r.rb) * m;
        row.push(this.vert(
          r.c[0] + r.x[0] * px + r.f[0] * pf, r.c[1] + r.x[1] * px + r.f[1] * pf, r.c[2] + r.x[2] * px + r.f[2] * pf,
          rc, (k / seg) * (o.ur ?? 1), r.v, col, r.k ?? 1, r.w,
        ));
      }
      rows.push(row);
    });
    const q = (a: number, b: number, c: number, d: number) => (o.flip ? this.idx.push(a, c, b, a, d, c) : this.idx.push(a, b, c, a, c, d));
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) q(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
    for (const [on, i, dir] of [[o.capA, 0, false], [o.capB, rings.length - 1, true]] as const) {
      if (!on) continue;
      const r = rings[i];
      const c = this.vert(r.c[0], r.c[1], r.c[2], rc, 0.5, r.v, col, r.k ?? 1, r.w);
      for (let k = 0; k < seg; k++) {
        const [a, b] = [rows[i][k], rows[i][k + 1]];
        if (dir !== !!o.flip) this.idx.push(c, a, b);
        else this.idx.push(c, b, a);
      }
    }
    this.smooth(from, rows.map((r) => [r[0], r[seg]]));
  }

  ball(c: [number, number, number], r: [number, number, number], seg: number, rc: Rect, col: RGB, w: W, k = 1) {
    const rows = Math.max(3, Math.round(seg * 0.6));
    const rings: Ring[] = [];
    for (let i = 0; i <= rows; i++) {
      const t = -Math.PI / 2 + (i / rows) * Math.PI;
      const cc = Math.max(0.001, Math.cos(t));
      rings.push({ c: [c[0], c[1] + Math.sin(t) * r[1], c[2]], x: X, f: Z, rx: r[0] * cc, rf: r[2] * cc, rb: r[2] * cc, w, v: i / rows, k: k * (0.86 + 0.14 * (i / rows)) });
    }
    this.loft(rings, seg, rc, col);
  }

  /** Placa fina com duas faces, dada por contorno em coordenadas do modelo. */
  plate(pts: [number, number, number][], rc: Rect, col: RGB, w: W) {
    for (const back of [false, true]) {
      const from = this.idx.length;
      const ids = pts.map((p, i) => this.vert(p[0], p[1], p[2], rc, i % 2, i / pts.length, col, 1, w));
      for (let i = 1; i + 1 < ids.length; i++) {
        if (back) this.idx.push(ids[0], ids[i + 1], ids[i]);
        else this.idx.push(ids[0], ids[i], ids[i + 1]);
      }
      this.smooth(from);
    }
  }

  box(c: [number, number, number], h: [number, number, number], rc: Rect, col: RGB, w: W, soft = 0.012, rx = 0) {
    const cs = Math.cos(rx);
    const sn = Math.sin(rx);
    const at = (x: number, y: number, z: number): [number, number, number] => [c[0] + x, c[1] + y * cs - z * sn, c[2] + y * sn + z * cs];
    const f: [number, number, number] = [0, -sn, cs];
    const mk = (y: number, k: number, v: number): Ring => ({ c: at(0, y, 0), x: X, f, rx: h[0] * k, rf: h[2] * k, rb: h[2] * k, w, v });
    const e = soft / Math.max(h[0], 0.01);
    this.loft([mk(-h[1], 1 - e * 1.6, 0), mk(-h[1] + soft * 0.4, 1 - e * 0.5, 0.03), mk(-h[1] + soft, 1, 0.08), mk(h[1] - soft, 1, 0.92), mk(h[1] - soft * 0.4, 1 - e * 0.5, 0.97), mk(h[1], 1 - e * 1.6, 1)], 12, rc, col, { capA: true, capB: true, e: 0.32 });
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.nrm;
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1;
      n[i] /= l;
      n[i + 1] /= l;
      n[i + 2] /= l;
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(this.si, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}

// ------------------------------------------------------------- proporções

/** y, meia largura, frente, costas, centro z */
const TORSO_M = [
  [0.9, 0.156, 0.1, 0.112, -0.008], [0.95, 0.158, 0.1, 0.114, -0.008], [1.0, 0.152, 0.098, 0.106, -0.006],
  [1.06, 0.144, 0.094, 0.096, -0.002], [1.13, 0.148, 0.098, 0.096, 0.002], [1.2, 0.161, 0.108, 0.1, 0.004],
  [1.27, 0.176, 0.119, 0.106, 0.005], [1.33, 0.185, 0.123, 0.11, 0.003], [1.385, 0.184, 0.113, 0.108, -0.002],
  [1.425, 0.176, 0.094, 0.1, -0.01], [1.452, 0.143, 0.076, 0.086, -0.016], [1.495, 0.075, 0.059, 0.066, -0.019], [1.52, 0.064, 0.057, 0.06, -0.014],
];
const TORSO_F = [
  [0.9, 0.166, 0.099, 0.124, -0.01], [0.95, 0.165, 0.097, 0.125, -0.01], [1.0, 0.152, 0.092, 0.11, -0.006],
  [1.06, 0.131, 0.084, 0.088, -0.002], [1.13, 0.13, 0.087, 0.086, 0.002], [1.2, 0.142, 0.103, 0.092, 0.004],
  [1.26, 0.153, 0.126, 0.097, 0.005], [1.315, 0.159, 0.129, 0.1, 0.004], [1.375, 0.159, 0.104, 0.1, -0.002],
  [1.418, 0.153, 0.085, 0.092, -0.01], [1.448, 0.123, 0.068, 0.078, -0.016], [1.495, 0.066, 0.052, 0.058, -0.018], [1.52, 0.056, 0.05, 0.053, -0.013],
];
const ARM = [[-0.045, 0.022], [-0.032, 0.041], [-0.01, 0.053], [0.03, 0.058], [0.08, 0.057], [0.14, 0.052], [0.2, 0.048], [0.25, 0.0435], [0.285, 0.042], [0.32, 0.044], [0.37, 0.043], [0.42, 0.038], [0.47, 0.032], [0.52, 0.028]];
/** t, lateral, frente, costas */
const LEG = [
  [-0.03, 0.086, 0.086, 0.102], [0.05, 0.088, 0.086, 0.096], [0.15, 0.081, 0.081, 0.085], [0.26, 0.071, 0.072, 0.071], [0.36, 0.06, 0.062, 0.058],
  [0.43, 0.055, 0.061, 0.052], [0.49, 0.051, 0.052, 0.057], [0.57, 0.052, 0.047, 0.065], [0.66, 0.045, 0.042, 0.053], [0.75, 0.036, 0.036, 0.039], [0.82, 0.033, 0.036, 0.036],
];

function sample(table: number[][], t: number): number[] {
  if (t <= table[0][0]) return table[0];
  for (let i = 1; i < table.length; i++) {
    if (t <= table[i][0]) {
      const a = table[i - 1];
      const b = table[i];
      const k = (t - a[0]) / (b[0] - a[0]);
      return a.map((v, q) => lerp(v, b[q], k));
    }
  }
  return table[table.length - 1];
}
const blend = (a: BoneName, b: BoneName, t: number): W => (t <= 0.01 ? [[a, 1]] : t >= 0.99 ? [[b, 1]] : [[a, 1 - t], [b, t]]);
function torsoW(y: number): W {
  if (y < 1.09) return blend("hips", "spine", smoothstep(0.95, 1.12, y));
  if (y < 1.3) return blend("spine", "chest", smoothstep(1.09, 1.27, y));
  return blend("chest", "neck", smoothstep(1.46, 1.55, y) * 0.7);
}

// ------------------------------------------------------------------ rosto

const HY = 1.665;
/** y relativo ao centro da cabeça, meia largura, frente, nuca */
const SKULL = [
  [-0.121, 0.012, 0.062, 0.0], [-0.115, 0.034, 0.075, 0.012], [-0.104, 0.047, 0.082, 0.026], [-0.088, 0.0565, 0.0845, 0.044], [-0.066, 0.0625, 0.0845, 0.06],
  [-0.04, 0.0675, 0.0855, 0.076], [-0.01, 0.072, 0.0875, 0.088], [0.018, 0.0742, 0.0875, 0.0945], [0.045, 0.0757, 0.0918, 0.0975], [0.07, 0.0745, 0.0905, 0.0965],
  [0.092, 0.068, 0.081, 0.0885], [0.108, 0.0555, 0.0655, 0.073], [0.119, 0.037, 0.043, 0.049], [0.1255, 0.014, 0.017, 0.02],
];
const bell = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (sx * sx) - (y * y) / (sy * sy));

function facePoint(a: number, y: number, look: Look, smoothOnly = false): [number, number, number] {
  const [, w0, f, b] = sample(SKULL, y);
  const fem = look.sex === "f";
  const jaw = y < -0.03 ? smoothstep(-0.03, -0.1, y) : 0;
  const w = w0 * (1 - jaw * (fem ? 0.075 : -0.045)) * (fem ? 0.975 : 1);
  const s = Math.sin(a);
  const c = Math.cos(a);
  const ex = 0.9;
  const x = Math.sign(s) * Math.pow(Math.abs(s), ex) * w;
  let z = Math.sign(c) * Math.pow(Math.abs(c), ex) * (c > 0 ? f : b);
  if (c > 0 && !smoothOnly) {
    const ax = Math.abs(x);
    z -= 0.0085 * bell(ax - 0.031, y - 0.0205, 0.0165, 0.0115);
    z += (fem ? 0.002 : 0.0052) * bell(ax - 0.028, y - 0.043, 0.022, 0.008);
    // dorso, ponta e asas do nariz
    const down = clamp((0.034 - y) / 0.066, 0, 1);
    const ridge = y < 0.04 && y > -0.045 ? lerp(0.004, fem ? 0.0215 : 0.0245, Math.pow(down, 1.15)) : 0;
    z += ridge * Math.exp(-(x * x) / Math.pow(lerp(0.0075, 0.0115, down), 2)) * smoothstep(-0.044, -0.034, y);
    z += 0.0085 * bell(ax - 0.0125, y + 0.031, 0.0065, 0.0075);
    // boca e queixo
    z += (fem ? 0.0072 : 0.0052) * bell(x, y + 0.0575, 0.021, 0.0055);
    z += (fem ? 0.0082 : 0.0062) * bell(x, y + 0.0705, 0.018, 0.0062);
    z -= 0.0052 * bell(x, y + 0.0638, 0.025, 0.0024);
    z += (fem ? 0.004 : 0.0068) * bell(x, y + 0.1, 0.018, 0.013);
    z += 0.0035 * bell(ax - 0.043, y + 0.012, 0.018, 0.016);
  }
  return [x, HY + y, z + 0.004];
}
/** Ponto do rosto a partir da coordenada lateral. */
function onFace(x: number, y: number, look: Look, lift = 0, flat = false): [number, number, number] {
  const w = sample(SKULL, y)[1] * (look.sex === "f" ? 0.975 : 1);
  const a = Math.asin(clamp(Math.pow(Math.min(1, Math.abs(x) / w), 1 / 0.9), 0, 1)) * Math.sign(x);
  const p = facePoint(a, y, look, flat);
  return [x, p[1], p[2] + lift];
}

/** Linha do cabelo: altura mínima por ângulo. */
function hairline(a: number): number {
  const t = Math.abs(a);
  const T = [[0, 0.079], [0.5, 0.076], [0.85, 0.067], [1.06, 0.042], [1.25, 0.008], [1.4, -0.014], [1.56, 0.014], [1.86, -0.008], [2.1, -0.05], [2.6, -0.078], [3.2, -0.083]];
  return sample(T, t)[1];
}

const HEAD: W = [["head", 1]];
const CHEST: W = [["chest", 1]];

function addHead(s: Sculpt, look: Look, lv: number, hat: string) {
  const skin = rgb(look.skin);
  const cols = lv === 0 ? 44 : lv === 1 ? 20 : 12;
  const ys: number[] = [];
  if (lv === 0) {
    for (let y = -0.121; y < -0.114; y += 0.0035) ys.push(y);
    for (let y = -0.112; y < 0.054; y += 0.0052) ys.push(y);
    for (const y of [0.06, 0.07, 0.08, 0.09, 0.099, 0.107, 0.114, 0.12, 0.1255]) ys.push(y);
  } else if (lv === 1) ys.push(-0.121, -0.108, -0.09, -0.072, -0.063, -0.054, -0.036, -0.018, 0.004, 0.021, 0.042, 0.065, 0.088, 0.108, 0.1255);
  else ys.push(-0.121, -0.095, -0.055, -0.03, 0.015, 0.06, 0.1, 0.1255);
  const from = s.idx.length;
  const rows: number[][] = [];
  const fem = look.sex === "f";
  const lip: RGB = [skin[0] * 0.8 + 0.055, skin[1] * 0.46 + 0.01, skin[2] * 0.5 + 0.015];
  for (const y of ys) {
    const row: number[] = [];
    for (let k = 0; k <= cols; k++) {
      const q = -Math.PI + (k / cols) * Math.PI * 2;
      // mais colunas na frente, onde estão os traços
      const a = q - 0.5 * Math.sin(q);
      const p = facePoint(a, y, look);
      const front = Math.cos(a) > 0 ? 1 : 0;
      const ax = Math.abs(p[0]);
      let c: RGB = [...skin];
      const mix = (t: RGB, m: number) => (c = [lerp(c[0], t[0], m), lerp(c[1], t[1], m), lerp(c[2], t[2], m)]);
      if (front) {
        mix(lip, clamp(1.25 * Math.max(bell(p[0], y + 0.0575, 0.0215, 0.0056), bell(p[0], y + 0.0705, 0.0185, 0.0063)), 0, 1) * (fem ? 0.92 : 0.6));
        mix([lip[0] * 0.35, lip[1] * 0.3, lip[2] * 0.3], bell(p[0], y + 0.0638, 0.022, 0.0019) * 0.85);
        mix([skin[0] * 0.95 + 0.04, skin[1] * 0.68, skin[2] * 0.66], 0.36 * bell(ax - 0.044, y + 0.018, 0.02, 0.016) + 0.24 * bell(p[0], y + 0.03, 0.012, 0.01));
        mix([skin[0] * 0.52, skin[1] * 0.42, skin[2] * 0.4], 0.62 * bell(ax - 0.031, y - 0.0225, 0.0185, 0.0125));
        if (!fem) mix([skin[0] * 0.66, skin[1] * 0.64, skin[2] * 0.66], 0.3 * smoothstep(-0.03, -0.07, y) * (1 - bell(p[0], y + 0.064, 0.024, 0.014)));
        if (look.age > 45) mix([skin[0] * 0.62, skin[1] * 0.54, skin[2] * 0.52], 0.3 * bell(ax - 0.034 + (y + 0.045) * 0.3, y + 0.045, 0.0035, 0.018) + 0.24 * bell(ax - 0.031, y - 0.004, 0.015, 0.003));
      }
      const under = y < -0.095 ? lerp(0.6, 1, smoothstep(-0.121, -0.095, y)) : 1;
      row.push(s.vert(p[0], p[1], p[2], AT.skin, k / cols, (y + 0.121) / 0.247, c, under, HEAD));
    }
    rows.push(row);
  }
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < cols; k++) s.idx.push(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i][k], rows[i + 1][k + 1], rows[i + 1][k]);
  const crown = s.vert(0, HY + 0.127, 0, AT.skin, 0.5, 1, skin, 1, HEAD);
  const top = rows[rows.length - 1];
  for (let k = 0; k < cols; k++) s.idx.push(top[k], top[k + 1], crown);
  s.smooth(from, rows.map((r) => [r[0], r[cols]]));

  // orelhas
  if (lv < 2) {
    for (const k of [-1, 1]) {
      s.ball([k * 0.0755, HY + 0.002, -0.006], [0.0085, 0.031, 0.018], lv ? 6 : 10, AT.skin, skin, HEAD, 0.93);
      if (!lv) s.ball([k * 0.0815, HY + 0.004, -0.003], [0.004, 0.018, 0.009], 7, AT.skin, [skin[0] * 0.6, skin[1] * 0.5, skin[2] * 0.48], HEAD);
    }
  }

  // olhos e pálpebras
  if (lv < 2) {
    const R = 0.0127;
    for (const k of [-1, 1]) {
      const p = onFace(k * 0.031, 0.0205, look, 0, true);
      const c: [number, number, number] = [p[0], p[1], p[2] - 0.0142];
      const eye = look.eyes === 0x5d6b3a ? AT.eye2 : AT.eye;
      const f0 = s.idx.length;
      const n = lv ? 6 : 12;
      const rr: number[][] = [];
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * 1.5;
        const row: number[] = [];
        for (let j = 0; j <= n * 1.5; j++) {
          const b = (j / (n * 1.5)) * Math.PI * 2;
          const x = Math.sin(t) * Math.cos(b);
          const y = Math.sin(t) * Math.sin(b);
          row.push(s.vert(c[0] + x * R, c[1] + y * R, c[2] + Math.cos(t) * R, eye, 0.5 + x * 0.48, 0.5 + y * 0.48, WHITE, 1 - Math.max(0, y) * 0.35, HEAD));
        }
        rr.push(row);
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < n * 1.5; j++) s.idx.push(rr[i][j], rr[i + 1][j], rr[i + 1][j + 1], rr[i][j], rr[i + 1][j + 1], rr[i][j + 1]);
      s.smooth(f0);
      if (lv) continue;
      const lid = (e0: number, e1: number, dark: number) => {
        const L = R * 1.1;
        const g0 = s.idx.length;
        const grid: number[][] = [];
        for (let i = 0; i <= 4; i++) {
          const el = lerp(e0, e1, i / 4);
          const row: number[] = [];
          for (let j = 0; j <= 10; j++) {
            const az = -1.35 + (j / 10) * 2.7;
            // canto externo levemente caído
            const e = el * (1 - 0.42 * Math.pow(Math.abs(az) / 1.35, 2)) - (az * k > 0 ? 0.05 : 0) * Math.abs(az);
            const lash = i === 0 ? dark : 1;
            row.push(s.vert(c[0] + Math.sin(az) * Math.cos(e) * L, c[1] + Math.sin(e) * L, c[2] + Math.cos(az) * Math.cos(e) * L, AT.skin, j / 10, i / 4, [skin[0] * 0.8 * lash, skin[1] * 0.72 * lash, skin[2] * 0.7 * lash], 1, HEAD));
          }
          grid.push(row);
        }
        for (let i = 0; i < 4; i++) for (let j = 0; j < 10; j++) {
          const [a, b, d, e] = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]];
          if (e1 > e0) s.idx.push(a, b, d, a, d, e);
          else s.idx.push(a, d, b, a, e, d);
        }
        s.smooth(g0);
      };
      lid(0.42, 1.5, 0.12);
      lid(-0.5, -1.5, fem ? 0.45 : 0.75);
    }
  }
  // sobrancelhas
  const brow = rgb(look.hairColor === 0x8d8a88 ? 0x6d6a68 : look.hair === "undercut" ? 0x2a1d14 : look.hairColor);
  for (const k of [-1, 1]) {
    if (lv === 2) break;
    const f0 = s.idx.length;
    const n = lv ? 3 : 8;
    const pts: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = k * lerp(0.0125, 0.0525, t);
      const y = 0.0415 + Math.sin(t * 2.5) * 0.0062 - t * 0.0025;
      const th = (fem ? 0.0027 : 0.004) * (1 - t * 0.62) * (0.55 + Math.min(1, t * 5) * 0.45);
      const a = onFace(x, y - th, look, 0.0012);
      const b = onFace(x, y + th, look, 0.0022);
      pts.push([s.vert(...a, AT.hair, t, 0, brow, 0.75, HEAD), s.vert(...b, AT.hair, t, 1, brow, 0.95, HEAD)]);
    }
    for (let i = 0; i < n; i++) {
      if (k > 0) s.idx.push(pts[i][0], pts[i + 1][0], pts[i + 1][1], pts[i][0], pts[i + 1][1], pts[i][1]);
      else s.idx.push(pts[i][0], pts[i + 1][1], pts[i + 1][0], pts[i][0], pts[i][1], pts[i + 1][1]);
    }
    s.smooth(f0);
  }
  addHair(s, look, lv, hat);
}

function shell(s: Sculpt, look: Look, lv: number, col: RGB, rc: Rect, y0: number, thick: (a: number, y: number) => number, streak = 0.3, dim = 1) {
  const cols = lv === 0 ? 48 : lv === 1 ? 20 : 12;
  const n = lv === 0 ? 24 : lv === 1 ? 11 : 6;
  const from = s.idx.length;
  const rows: number[][] = [];
  const on: boolean[][] = [];
  for (let i = 0; i <= n; i++) {
    const y = lerp(y0, 0.1255, Math.pow(i / n, 0.85));
    const row: number[] = [];
    const vis: boolean[] = [];
    for (let k = 0; k <= cols; k++) {
      const a = -Math.PI + (k / cols) * Math.PI * 2;
      const t = thick(a, y);
      const p = facePoint(a, y, look, true);
      const d = t > 0 ? t : -0.006;
      const l = Math.sqrt(p[0] * p[0] + p[2] * p[2] + 0.002) || 1;
      const up = smoothstep(0.05, 0.125, y);
      const m = 1 - streak / 2 + streak * (0.5 + 0.5 * noise2(a * 9, y * 14, 5));
      row.push(s.vert(p[0] + (p[0] / l) * d * (1 - up * 0.7), p[1] + d * up, p[2] + (p[2] / l) * d * (1 - up * 0.7), rc, k / cols, i / n, col, m * dim * (0.72 + 0.28 * smoothstep(-0.05, 0.08, y)), HEAD));
      vis.push(t > 0);
    }
    rows.push(row);
    on.push(vis);
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < cols; k++) {
    if (!(on[i][k] || on[i][k + 1] || on[i + 1][k] || on[i + 1][k + 1])) continue;
    s.idx.push(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i][k], rows[i + 1][k + 1], rows[i + 1][k]);
  }
  const last = rows[n];
  const t = Math.max(0, thick(0, 0.1255));
  if (thick(0, 0.1255) > 0) {
    const c = s.vert(0, HY + 0.1275 + t, 0.002, rc, 0.5, 1, col, dim, HEAD);
    for (let k = 0; k < cols; k++) s.idx.push(last[k], last[k + 1], c);
  }
  s.smooth(from, rows.map((r) => [r[0], r[cols]]));
}

function addHair(s: Sculpt, look: Look, lv: number, hat: string) {
  const col = rgb(look.hairColor);
  const covered = hat !== "nada" && hat !== "oculos" && hat !== "lenco";
  const cap = (y: number, t: number) => (covered && y > 0.05 ? Math.min(t, 0.006) : t);
  const edge = (a: number, y: number) => smoothstep(hairline(a), hairline(a) + 0.016, y);
  const st = look.hair;
  if (st === "careca") {
    shell(s, look, lv, [col[0] * 1.6 + 0.02, col[1] * 1.6 + 0.015, col[2] * 1.6 + 0.012], AT.hair, -0.09, (a, y) => (y > hairline(a) ? 0.0012 : 0), 0.1);
  } else if (st === "curto") {
    shell(s, look, lv, col, AT.hair, -0.09, (a, y) => {
      const e = edge(a, y);
      return e <= 0 ? 0 : cap(y, 0.0035 + e * (0.0075 + 0.012 * smoothstep(0.05, 0.11, y) + 0.004 * noise2(a * 6, y * 60, 3)));
    });
  } else if (st === "undercut") {
    shell(s, look, lv, [0.035, 0.026, 0.02], AT.hair, -0.09, (a, y) => (y > hairline(a) ? 0.0032 : 0), 0.25);
    if (!covered) {
      // mechas penteadas para trás, uma a uma
      const r = new Rng(41);
      const m = lv === 0 ? 34 : lv === 1 ? 14 : 5;
      for (let i = 0; i < m; i++) {
        const u = ((i + 0.5) / m) * 2 - 1;
        const x0 = u * 0.056;
        const h = 0.03 - u * u * 0.012 + r.range(-0.004, 0.006);
        const y0 = 0.082 - u * u * 0.012;
        const z0 = 0.083 - Math.abs(u) * 0.022;
        const w = (lv === 0 ? 0.0062 : lv === 1 ? 0.012 : 0.026) * r.range(0.85, 1.25);
        const pts = [[x0, y0 - 0.008, z0], [x0 * 1.02, y0 + h * 0.75, z0 + 0.012], [x0 * 0.98 + 0.004, 0.125 + h * 0.85, z0 - 0.04], [x0 * 0.94 + 0.006, 0.128 + h * 0.5, z0 - 0.09], [x0 * 0.86 + 0.004, 0.1, z0 - 0.15]];
        s.loft(pts.map(([x, y, z], q): Ring => ({ c: [x, HY + y, z], x: X, f: [0, 1, 0], rx: w * [1.1, 1.3, 1.25, 1, 0.5][q], rf: 0.0075, rb: 0.012, w: HEAD, v: q / 4, k: r.range(0.75, 1.2) })), lv ? 5 : 7, AT.hair, col, {});
      }
    }
  } else if (st === "chanel") {
    shell(s, look, lv, col, AT.hair, -0.112, (a, y) => {
      const t = Math.abs(a);
      const line = t < 0.75 ? 0.05 + t * 0.012 : lerp(0.05, -0.108, smoothstep(0.75, 1.02, t));
      if (y < line) return 0;
      const e = smoothstep(line, line + 0.012, y);
      return cap(y, 0.004 + e * (0.013 + 0.017 * smoothstep(0.02, -0.09, y) * smoothstep(0.9, 1.4, t) + 0.006 * smoothstep(0.03, 0.1, y) + 0.003 * noise2(a * 9, y * 9, 4)));
    }, 0.42);
  } else if (st === "tranca") {
    shell(s, look, lv, col, AT.hair, -0.09, (a, y) => {
      const e = edge(a, y);
      const part = Math.exp(-Math.pow((Math.abs(a) < 1.6 ? Math.sin(a) : 1) * 9, 2)) * smoothstep(0.06, 0.1, y);
      return e <= 0 ? 0 : cap(y, 0.004 + e * (0.011 + 0.006 * smoothstep(0.05, 0.12, y)) * (1 - part * 0.6));
    }, 0.45);
    // trança caída sobre o ombro esquerdo
    const n = lv ? 6 : 11;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = lerp(0.028, 0.098, smoothstep(0, 0.5, t));
      const z = lerp(-0.1, 0.075, smoothstep(0.12, 0.62, t)) + smoothstep(0.6, 1, t) * 0.045;
      const y = lerp(HY - 0.045, HY - 0.4, t);
      const r = lerp(0.027, 0.013, t);
      for (const k of lv ? [0] : [-1, 1]) s.ball([x + k * r * 0.42, y - (k > 0 ? 0.014 : 0), z], [r, r * 1.25, r], lv ? 6 : 8, AT.hair, col, t < 0.25 ? HEAD : blend("head", "chest", smoothstep(0.2, 0.55, t)), 0.8 + 0.3 * ((i + (k > 0 ? 1 : 0)) % 2));
    }
    s.ball([0.098, HY - 0.41, 0.12], [0.014, 0.012, 0.014], 7, AT.plain, rgb(0xd9572b), CHEST);
  } else if (st === "cachos") {
    shell(s, look, lv, col, AT.hair, -0.09, (a, y) => {
      const e = edge(a, y);
      return e <= 0 ? 0 : cap(y, 0.006 + e * 0.02);
    });
    const r = new Rng(17);
    const n = lv === 0 ? 150 : lv === 1 ? 46 : 14;
    for (let i = 0; i < n; i++) {
      const y = 1 - ((i + 0.5) / n) * 1.55;
      const a = i * 2.39996;
      const k = Math.sqrt(Math.max(0, 1 - y * y));
      const ang = Math.atan2(Math.sin(a) * k, Math.cos(a) * k);
      const yy = y * 0.115;
      if (yy < hairline(ang) + 0.012 || (covered && yy > 0.03)) continue;
      const puff = 0.024 + 0.02 * smoothstep(-0.08, 0.06, yy) + r.range(-0.006, 0.008);
      const p = facePoint(ang, clamp(yy, -0.08, 0.12), look, true);
      const d = [Math.sin(ang) * k, y, Math.cos(ang) * k];
      const rad = (lv === 0 ? 0.0225 : lv === 1 ? 0.036 : 0.05) * r.range(0.82, 1.2);
      s.ball([p[0] + d[0] * puff, p[1] + d[1] * puff, p[2] + d[2] * puff], [rad, rad, rad], lv === 0 ? 7 : 5, AT.hair, col, HEAD, r.range(0.72, 1.3));
    }
  }
  if (look.beard) {
    const big = look.beard === 2;
    shell(s, look, lv, col, AT.hair, -0.121, (a, y) => {
      const t = Math.abs(a);
      if (t > 1.5 || y > 0.0) return 0;
      const x = Math.abs(facePoint(a, y, look, true)[0]);
      const mouth = (x / 0.0275) ** 2 + ((y + 0.0645) / 0.0125) ** 2 < 1;
      const cheek = lerp(-0.052, 0.0, smoothstep(0.62, 1.3, t));
      const mustache = y > -0.0545 && y < -0.0405 && x < 0.03;
      if (mouth || (y > cheek && !mustache)) return 0;
      return (big ? 0.012 : 0.0062) * (mustache ? 0.8 : 1) + (big ? 0.012 : 0.004) * smoothstep(-0.07, -0.115, y);
    }, 0.4);
  }
}

// --------------------------------------------------------- roupa e corpo

function addBody(s: Sculpt, look: Look, o: OutfitDef, b: Build, lv: number) {
  const T = b.sex === "f" ? TORSO_F : TORSO_M;
  const K = b.bulk;
  const skin = rgb(look.skin);
  const segT = lv === 0 ? 26 : lv === 1 ? 14 : 8;
  const segL = lv === 0 ? 16 : lv === 1 ? 9 : 6;
  const fit = { camisa: 0.013, camiseta: 0.01, jaqueta: 0.021, moletom: 0.026, gibao: 0.021, neoprene: 0.004 }[o.top];
  const hem = { camisa: 0.978, camiseta: 0.915, jaqueta: 0.925, moletom: 0.915, gibao: 0.885, neoprene: 0.97 }[o.top];
  const loose = o.top === "neoprene" ? 0 : 1;

  // pescoço
  const nr = (b.sex === "f" ? 0.043 : 0.053) * (0.6 + K * 0.4);
  s.loft([1.455, 1.49, 1.53, 1.565, 1.6].map((y, i): Ring => ({ c: [0, y, -0.018 + i * 0.0035], x: X, f: Z, rx: nr * (i === 0 ? 1.45 : 1), rf: nr * (i === 0 ? 1.2 : 0.96), rb: nr * 1.02, w: y < 1.5 ? CHEST : blend("neck", "head", smoothstep(1.53, 1.61, y)), v: i / 4, k: [0.8, 0.9, 0.86, 0.7, 0.55][i] })), segL, AT.skin, skin);

  // camisa
  const ys = lv === 0 ? 22 : lv === 1 ? 11 : 6;
  const topY = o.top === "neoprene" ? 1.545 : o.top === "camiseta" ? 1.488 : 1.502;
  const rings: Ring[] = [];
  for (let i = 0; i <= ys; i++) {
    const v = i / ys;
    const y = lerp(hem, topY, v);
    const [, rx, rf, rb, cz] = sample(T, y);
    const flare = loose * smoothstep(0.16, 0, v) * (o.top === "jaqueta" || o.top === "moletom" ? -0.004 : 0.008);
    const f = fit * (y > 1.44 ? 0.55 : 1) + flare;
    rings.push({ c: [0, y, cz], x: X, f: Z, rx: rx * K + f, rf: rf * (0.45 + K * 0.55) + f, rb: rb * (0.45 + K * 0.55) + f, w: torsoW(y), v, k: v > 0.97 ? 0.86 : 1 });
  }
  const bust = b.sex === "f" ? (a: number, y: number) => 0.075 * bell(Math.abs(a) - 0.5, y - 1.285, 0.36, 0.05) - 0.05 * bell(a, y - 1.29, 0.2, 0.05) : (a: number, y: number) => 0.035 * bell(Math.abs(a) - 0.5, y - 1.335, 0.42, 0.045) - 0.03 * bell(a, y - 1.33, 0.12, 0.08);
  s.loft(rings, segT, AT.torso, WHITE, {
    bump: (a, v) => {
      const y = lerp(hem, topY, v);
      return bust(a, y) * (loose ? 0.8 : 1) + (lv < 2 ? loose * 0.012 * noise2(a * 2.2 + 3, y * 17, 9) * (1 - smoothstep(0.7, 0.9, v)) : 0);
    },
  });
  // barra dobrada por dentro
  const r0 = rings[0];
  s.loft([{ ...r0, c: [r0.c[0], r0.c[1] + 0.03, r0.c[2]], rx: r0.rx - 0.02, rf: r0.rf - 0.02, rb: r0.rb - 0.02, k: 0.35 }, { ...r0, k: 0.6 }], segT, AT.torso, WHITE);

  // gola
  const collar = { camisa: 0.034, camiseta: 0.01, jaqueta: 0.045, moletom: 0.03, gibao: 0.026, neoprene: 0 }[o.top];
  if (collar) {
    const [, rx, rf, rb, cz] = sample(T, 1.49);
    const open = o.top === "camisa" ? 0.012 : 0.004;
    s.loft([0, 0.5, 1, 1].map((t, i): Ring => ({ c: [0, 1.478 + t * collar, cz + 0.002], x: X, f: Z, rx: rx * 0.98 + fit * 0.7 + t * open - (i === 3 ? 0.009 : 0), rf: rf + fit * 0.7 + t * open * 1.5 - (i === 3 ? 0.009 : 0), rb: rb + fit * 0.7 + t * open * 0.4 - (i === 3 ? 0.009 : 0), w: CHEST, v: 0.94 + t * 0.06, k: i === 3 ? 0.55 : 1.04 })), segT, AT.torso, WHITE, { bump: (a) => (o.top === "camisa" ? 0.1 * bell(Math.abs(a) - 0.42, 0, 0.2, 1) : 0) });
  }
  if (o.top === "moletom") s.ball([0, 1.462, -0.105], [0.098, 0.058, 0.05], lv ? 8 : 14, AT.plain, rgb(o.colors.top), CHEST, 0.92);
  if (o.top === "gibao" && lv < 2) for (const k of [-1, 1]) s.ball([k * (b.shoulder + 0.01), 1.43, -0.008], [0.07, 0.03, 0.074], lv ? 7 : 12, AT.gear, rgb(o.colors.top), [["chest", 0.55], [k > 0 ? "armL" : "armR", 0.45]], 0.92);

  // calça: quadril
  const pf = { jeans: 0.009, cargo: 0.017, bermuda: 0.017, neoprene: 0.003 }[o.legs];
  const hipR = [0.835, 0.86, 0.89, 0.93, 0.965, 1.0, 1.03].map((y, i): Ring => {
    const [, rx, rf, rb, cz] = sample(T, Math.max(0.9, y));
    const c = [0.42, 0.78, 0.97, 1, 1, 1, 1][i];
    return { c: [0, y, cz], x: X, f: Z, rx: (rx * K + pf) * c, rf: (rf * (0.45 + K * 0.55) + pf) * c, rb: (rb * (0.45 + K * 0.55) + pf) * c, w: torsoW(y), v: clamp((y - 0.835) / 0.195, 0, 1), k: i < 2 ? 0.7 : 1 };
  });
  s.loft(hipR, segT, AT.hips, WHITE, { capA: true });
  // cinto e fivela
  if (o.top === "camisa" && lv < 2) {
    const [, rx, rf, rb, cz] = sample(T, 0.985);
    const belt = (y: number, d: number, v: number): Ring => ({ c: [0, y, cz], x: X, f: Z, rx: rx * K + pf + d, rf: rf * (0.45 + K * 0.55) + pf + d, rb: rb * (0.45 + K * 0.55) + pf + d, w: torsoW(y), v });
    s.loft([belt(0.968, 0.001, 0), belt(0.971, 0.007, 0.2), belt(1.004, 0.007, 0.8), belt(1.007, 0.001, 1)], segT, AT.gear, rgb(0x4a2f1c));
    s.box([0, 0.988, rf * (0.45 + K * 0.55) + pf + cz + 0.009], [0.021, 0.016, 0.004], AT.plain, rgb(0xd2a94e), torsoW(0.985), 0.003);
  }

  const legEnd = { jeans: 0.79, cargo: 0.71, bermuda: 0.41, neoprene: 0.8 }[o.legs];
  const shoe = rgb(o.colors.shoes);
  const low = o.legs === "bermuda";
  const lk = b.sex === "f" ? 0.95 : 1;
  for (const [sd, k] of [["L", 1], ["R", -1]] as const) {
    const th = `thigh${sd}` as const;
    const sh = `shin${sd}` as const;
    const ft = `foot${sd}` as const;
    const legW = (t: number): W => (t < 0.09 ? blend("hips", th, smoothstep(-0.05, 0.08, t)) : t < 0.7 ? blend(th, sh, smoothstep(0.365, 0.495, t)) : blend(sh, ft, smoothstep(0.79, 0.85, t) * 0.6));
    const ring = (t: number, add: number, v: number, kk = 1): Ring => {
      const [, rx, rf, rb] = sample(LEG, t);
      const g = lk * (0.5 + K * 0.5);
      return { c: [k * (0.092 - t * 0.006), LEN.hipY - 0.03 - t, 0], x: X, f: Z, rx: rx * g + add, rf: rf * g + add, rb: rb * g + add, w: legW(t), v, k: kk };
    };
    const n = lv === 0 ? 18 : lv === 1 ? 9 : 5;
    const leg: Ring[] = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(-0.03, legEnd, i / n);
      const cuff = o.legs === "bermuda" ? 0.012 * smoothstep(0.2, legEnd, t) : o.legs === "cargo" ? 0.012 * bell(t - 0.65, 0, 0.05, 1) : 0;
      const pinch = o.legs === "cargo" && i === n ? -0.012 : 0;
      leg.push(ring(t, pf + cuff + pinch, 1 - (t + 0.03) / 0.85, t < 0.04 ? 0.82 : 1));
    }
    s.loft(leg, segL, AT.leg, WHITE, { flip: true, bump: (a, v) => (o.legs === "neoprene" || lv === 2 ? 0 : 0.035 * noise2(a * 1.6 + k * 5, v * 26, 21) * (0.35 + smoothstep(0.62, 0.35, v))) });
    if (o.legs === "cargo" && lv < 2) s.box([k * (0.092 + 0.083 * lk * (0.5 + K * 0.5) + 0.012), 0.71, 0], [0.016, 0.075, 0.062], AT.gear, rgb(o.colors.legs), [[th, 1]], 0.012);
    if (low) {
      s.loft([ring(legEnd - 0.02, 0.0, 1, 0.45), ring(legEnd + 0.002, pf + 0.012, 0.6, 0.6)], segL, AT.leg, WHITE, {});
      const sk: Ring[] = [];
      for (let i = 0; i <= (lv ? 6 : 12); i++) {
        const t = lerp(0.36, 0.74, i / (lv ? 6 : 12));
        sk.push(ring(t, 0, i / 12, 0.96));
      }
      s.loft(sk, segL, AT.skin, skin, { flip: true });
      s.loft([ring(0.69, 0.004, 0), ring(0.7, 0.007, 0.1), ring(0.78, 0.005, 0.6), ring(0.84, 0.006, 1)], segL, AT.gear, rgb(0xf3ede0), { flip: true });
    } else {
      // cano da bota
      const t0 = o.legs === "jeans" ? 0.77 : 0.61;
      s.loft([ring(t0, 0.002, 1, 0.6), ring(t0, 0.013, 0.98), ring(t0 + 0.02, 0.014, 0.9), ring(lerp(t0, 0.82, 0.6), 0.012, 0.5), ring(0.83, 0.015, 0.1)], segL, AT.boot, shoe, { flip: true });
    }
    // pé e solado
    const FT = [[-0.078, 0.02, 0.066], [-0.068, 0.031, 0.088], [-0.035, 0.037, 0.108], [0.01, 0.038, 0.108], [0.05, 0.041, 0.086], [0.09, 0.0465, 0.067], [0.13, 0.0465, 0.056], [0.16, 0.038, 0.047], [0.178, 0.02, 0.036]];
    const fx = k * 0.087;
    const up: Ring["f"] = [0, 1, 0];
    const foot = FT.map(([z, w, h], i): Ring => ({ c: [fx + k * 0.004 * smoothstep(0, 0.15, z), h / 2 + 0.008, z], x: X, f: up, rx: w * (low ? 1.04 : 1.1) * lk, rf: h / 2 + 0.002, rb: h / 2 - 0.002, w: [[ft, 1]], v: 1 - i / 8 }));
    s.loft(foot, lv === 0 ? 16 : lv === 1 ? 10 : 6, AT.boot, shoe, { flip: true, capA: true, capB: true, e: 0.78 });
    if (lv < 2) {
      const sole = FT.map(([z, w], i): Ring => ({ c: [fx + k * 0.004 * smoothstep(0, 0.15, z), 0.011, z * 1.03], x: X, f: up, rx: (w * 1.14 + 0.003) * lk, rf: 0.013, rb: 0.012, w: [[ft, 1]], v: i / 8 }));
      s.loft(sole, 10, AT.plain, rgb(low ? 0xf5efe2 : 0x1d1a18), { flip: true, capA: true, capB: true, e: 0.5 });
    }
  }

  // braços
  const sleeve = { camisa: 0.3, camiseta: 0.17, jaqueta: 0.52, moletom: 0.52, gibao: 0.515, neoprene: 0.53 }[o.top];
  const ak = (b.sex === "f" ? 0.86 : 1) * (0.35 + K * 0.65);
  for (const [sd, k] of [["L", 1], ["R", -1]] as const) {
    const ar = `arm${sd}` as const;
    const fo = `fore${sd}` as const;
    const ha = `hand${sd}` as const;
    const sn = Math.sin(BIND_ARM) * k;
    const cs = Math.cos(BIND_ARM);
    const S = [k * b.shoulder, 1.397, -0.01];
    const at = (t: number, dx = 0, dz = 0): [number, number, number] => [S[0] + sn * t + cs * dx, S[1] - cs * t + sn * dx, S[2] + dz];
    const ax: Ring["x"] = [cs, sn, 0];
    const armW = (t: number): W => (t < 0.05 ? [["chest", 0.55 * (1 - smoothstep(-0.04, 0.05, t))], [ar, 1 - 0.55 * (1 - smoothstep(-0.04, 0.05, t))]] : t < 0.42 ? blend(ar, fo, smoothstep(0.228, 0.342, t)) : blend(fo, ha, smoothstep(0.49, 0.555, t)));
    const ring = (t: number, add: number, v: number, kk = 1): Ring => {
      const r = sample(ARM, t)[1] * ak + add;
      return { c: at(t), x: ax, f: Z, rx: r * (t < 0.06 ? 0.94 : 1), rf: r, rb: r, w: armW(t), v, k: kk };
    };
    const n = lv === 0 ? 18 : lv === 1 ? 9 : 5;
    const arm: Ring[] = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(-0.045, sleeve, i / n);
      const cuff = i === n ? (o.top === "jaqueta" || o.top === "moletom" ? -0.004 : 0.002) : 0;
      arm.push(ring(t, fit * (o.top === "camiseta" ? 0.8 + t * 3 : lerp(0.5, 0.85, smoothstep(-0.03, 0.1, t))) + cuff, 1 - (t + 0.04) / (sleeve + 0.04), 1));
    }
    s.loft(arm, segL, AT.sleeve, WHITE, { flip: true, capA: true, bump: (a, v) => (loose && lv < 2 ? 0.055 * noise2(a * 1.4 + k * 3, v * 15, 33) * smoothstep(1, 0.75, v) : 0) });
    s.loft([ring(sleeve - 0.018, -0.002, 0, 0.35), ring(sleeve, fit * 0.85 + 0.001, 0, 0.55)], segL, AT.sleeve, WHITE);
    if (o.top === "camisa") s.loft([ring(sleeve - 0.035, fit + 0.002, 0.3), ring(sleeve - 0.03, fit + 0.008, 0.25), ring(sleeve + 0.012, fit + 0.007, 0.1), ring(sleeve + 0.014, fit - 0.004, 0.05, 0.6)], segL, AT.sleeve, WHITE, { flip: true });
    if (sleeve < 0.45) {
      const sk: Ring[] = [];
      const m = lv ? 6 : 12;
      for (let i = 0; i <= m; i++) sk.push(ring(lerp(sleeve - 0.03, 0.54, i / m), 0, i / m));
      s.loft(sk, segL, AT.skin, skin, { flip: true });
    }
    addHand(s, k, at, ax, lv, o.gloves ? rgb(0x2b2622) : skin, o.gloves, ha, fo, 0.92 + 0.08 * ak, ring);
    if (lv === 0 && k > 0) {
      // relógio no pulso esquerdo
      s.loft([ring(0.495, 0.001, 0), ring(0.497, 0.005, 0.2), ring(0.514, 0.005, 0.8), ring(0.516, 0.001, 1)], segL, AT.gear, rgb(0x231d19), { flip: true });
    }
  }
}

function addHand(
  s: Sculpt, k: 1 | -1, at: (t: number, dx?: number, dz?: number) => [number, number, number], ax: Ring["x"], lv: number,
  col: RGB, glove: boolean, ha: BoneName, fo: BoneName, m: number, wrist: (t: number, add: number, v: number) => Ring,
) {
  const w: W = [[ha, 1]];
  const rc = glove ? AT.gear : AT.skin;
  const med = -k;
  const T = 0.54;
  const palm = [[0, 0.022, 0.027, 0], [0.02, 0.019, 0.033, 0], [0.05, 0.0175, 0.0405, 0.002], [0.08, 0.0155, 0.0415, 0.003], [0.098, 0.011, 0.037, 0.004]];
  s.loft(palm.map(([d, rx, rz, off], i): Ring => ({ c: at(T + d * m, med * off, 0), x: ax, f: Z, rx: rx * m, rf: rz * m, rb: rz * m, w: i ? w : [[fo, 0.5], [ha, 0.5]], v: i / 4 })), lv ? 7 : 12, rc, col, { flip: true, capB: true, e: 0.85 });
  if (glove) s.loft([wrist(0.49, 0.002, 0), wrist(0.492, 0.009, 0.3), wrist(0.535, 0.008, 1)], lv ? 7 : 12, rc, col, { flip: true });
  // dedos semiflexionados: servem para o repouso e para segurar a arma
  const digit = (t0: number, z0: number, len: number, r: number, bends: number[], az: number, side: number) => {
    let t = t0;
    let x = side;
    let z = z0;
    let ang = 0;
    const pts: { t: number; x: number; z: number }[] = [{ t, x, z }];
    for (const b of bends) {
      ang += b;
      const l = len / bends.length;
      t += Math.cos(ang) * l * Math.cos(az);
      x += Math.sin(ang) * l;
      z += Math.cos(ang) * l * Math.sin(az);
      pts.push({ t, x, z });
    }
    const f = lv ? 4 : 7;
    s.loft(pts.map((p, i): Ring => ({ c: at(p.t, med * p.x, p.z), x: ax, f: Z, rx: r * (1 - i * 0.09), rf: r * (1 - i * 0.09), rb: r * (1 - i * 0.09), w, v: i / bends.length, k: 1 - i * 0.02 })), f, rc, col, { flip: true, capB: true });
  };
  if (lv === 2) {
    s.box(at(T + 0.13, med * 0.022, 0), [0.014, 0.035, 0.034], rc, col, w, 0.008);
    return;
  }
  const L = [[0.0305, 0.074], [0.0105, 0.082], [-0.0095, 0.077], [-0.0285, 0.061]];
  for (const [z, len] of L) digit(T + 0.09 * m, z * m, len * m, 0.0092 * m, [0.35, 0.75, 0.7], 0, 0.003);
  digit(T + 0.03 * m, 0.032 * m, 0.068 * m, 0.0108 * m, [0.3, 0.35], 0.75, 0.006);
}

// ------------------------------------------------------------ acessórios

function addHat(s: Sculpt, look: Look, h: StyleItem, lv: number) {
  const c = h.colors.map(rgb);
  const dome = (y0: number, y1: number, add: number, col: RGB, rc: Rect, flat: number) => {
    const n = lv ? 4 : 8;
    const rings: Ring[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [, rx, rf, rb] = sample(SKULL, Math.min(0.09, lerp(y0, 0.09, t)));
      const k = Math.sqrt(Math.max(0, 1 - Math.pow(t, flat)));
      rings.push({ c: [0, HY + lerp(y0, y1, t), 0.004], x: X, f: Z, rx: (rx + add) * Math.max(0.02, k), rf: (rf + add) * Math.max(0.02, k), rb: (rb + add) * Math.max(0.02, k), w: HEAD, v: t, k: 0.8 + 0.2 * t });
    }
    s.loft(rings, lv ? 12 : 24, rc, col);
  };
  /** Aba circular com perfil dado por ângulo. */
  const brim = (y: number, inner: number, outer: number, fold: (a: number) => [number, number], col: RGB, rc: Rect) => {
    const seg = lv ? 14 : 32;
    for (const under of [false, true]) {
      const from = s.idx.length;
      const rows: number[][] = [];
      for (let j = 0; j <= 3; j++) {
        const t = j / 3;
        const row: number[] = [];
        for (let i = 0; i <= seg; i++) {
          const a = -Math.PI + (i / seg) * Math.PI * 2;
          const [lift, pull] = fold(a);
          const r = lerp(inner, outer - pull, t);
          row.push(s.vert(Math.sin(a) * r * 0.88, HY + y + lift * t * t - (under ? 0.004 : 0), Math.cos(a) * r + 0.004, rc, i / seg, t, col, under ? 0.62 : 1, HEAD));
        }
        rows.push(row);
      }
      for (let j = 0; j < 3; j++) for (let i = 0; i < seg; i++) {
        const [p, q, u, v] = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]];
        if (under) s.idx.push(p, q, u, p, u, v);
        else s.idx.push(p, u, q, p, v, u);
      }
      s.smooth(from, rows.map((r) => [r[0], r[seg]]));
    }
  };
  const band = (y: number, add: number, half: number, col: RGB, rc: Rect = AT.gear) => {
    const [, rx, rf, rb] = sample(SKULL, y);
    s.loft([[-half, 0], [-half * 0.8, 0.003], [half * 0.8, 0.003], [half, 0]].map(([dy, e], i): Ring => ({ c: [0, HY + y + dy, 0.004], x: X, f: Z, rx: rx + add + e, rf: rf + add + e, rb: rb + add + e, w: HEAD, v: i / 3 })), lv ? 12 : 24, rc, col);
  };
  if (h.style === "bone") {
    dome(0.05, 0.146, 0.012, c[0], AT.gear, 2.6);
    s.ball([0, HY + 0.146, 0.004], [0.007, 0.005, 0.007], 6, AT.plain, c[1], HEAD);
    const seg = lv ? 6 : 14;
    for (const under of [false, true]) {
      const from = s.idx.length;
      const rows: number[][] = [];
      for (let j = 0; j <= 4; j++) {
        const t = j / 4;
        rows.push(Array.from({ length: seg + 1 }, (_, i) => {
          const a = -1.05 + (i / seg) * 2.1;
          const r = 0.098 + t * 0.078 * Math.pow(Math.max(0, Math.cos(a * 1.42)), 0.5);
          return s.vert(Math.sin(a) * r * 0.86, HY + 0.053 - t * 0.022 - Math.pow(a, 2) * 0.012 * t - (under ? 0.004 : 0), Math.cos(a) * r + 0.002, AT.gear, i / seg, t, c[1], under ? 0.5 : 1, HEAD);
        }));
      }
      for (let j = 0; j < 4; j++) for (let i = 0; i < seg; i++) {
        const [p, q, u, v] = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]];
        if (under) s.idx.push(p, q, u, p, u, v);
        else s.idx.push(p, u, q, p, v, u);
      }
      s.smooth(from);
    }
  } else if (h.style === "palha") {
    dome(0.05, 0.168, 0.011, c[0], AT.straw, 4.5);
    band(0.064, 0.012, 0.012, c[1]);
    brim(0.052, 0.086, 0.215, (a) => [-0.018 + Math.sin(a * 2 + 0.6) * 0.012, 0], c[0], AT.straw);
  } else if (h.style === "couro") {
    dome(0.048, 0.15, 0.011, c[0], AT.gear, 3);
    brim(0.052, 0.086, 0.176, (a) => {
      const f = smoothstep(1.35, 0.5, Math.abs(a));
      return [f * 0.088 - 0.006, f * 0.062];
    }, c[0], AT.gear);
    band(0.06, 0.0125, 0.007, [c[0][0] * 0.4, c[0][1] * 0.4, c[0][2] * 0.4]);
    if (lv < 2) for (let i = -2; i <= 2; i++) {
      const a = i * 0.24;
      s.ball([Math.sin(a) * 0.107, HY + 0.106 - Math.abs(i) * 0.007, Math.cos(a) * 0.116 + 0.006], [0.0075, 0.0075, 0.0035], 7, AT.plain, c[1], HEAD);
    }
  } else if (h.style === "oculos") {
    band(0.058, 0.0165, 0.0125, c[0]);
    for (const k of [-1, 1]) {
      const cz = 0.108;
      const cyl = (r: number, z0: number, z1: number, col: RGB, cap: boolean) => s.loft([z0, z1].map((z, i): Ring => ({ c: [k * 0.034, HY + 0.059, z], x: X, f: [0, 1, 0], rx: r, rf: r, rb: r, w: HEAD, v: i })), lv ? 9 : 18, AT.plain, col, { flip: true, capB: cap });
      cyl(0.0285, cz - 0.022, cz + 0.006, rgb(0x8a6a3a), true);
      cyl(0.0225, cz, cz + 0.0085, c[1], true);
    }
  } else if (h.style === "lenco") {
    shell(s, look, lv, c[0], AT.gear, -0.121, (a, y) => (y < -0.012 - 0.006 * Math.cos(a) ? (Math.cos(a) > 0 ? 0.0115 + 0.016 * bell(a, y + 0.035, 0.4, 0.03) : 0.008) : 0), 0.12);
    s.loft([[-0.1, 0.064, 0.09, 1], [-0.135, 0.075, 0.1, 0.95], [-0.175, 0.052, 0.112, 0.88], [-0.225, 0.006, 0.122, 0.8]].map(([y, rx, rf, k], i): Ring => ({ c: [0, HY + y, -0.004], x: X, f: Z, rx, rf, rb: 0.03, w: blend("head", "chest", i / 3), v: i / 3, k })), lv ? 10 : 18, AT.gear, c[0], { flip: true });
  } else if (h.style === "ave") {
    shell(s, look, lv, c[0], AT.paper, -0.045, (a, y) => {
      if (Math.cos(a) < 0.12 || y > 0.096) return 0;
      const x = Math.abs(facePoint(a, y, look, true)[0]);
      const hole = bell(x - 0.031, y - 0.0205, 0.0155, 0.0105) > 0.62;
      return hole || y < -0.03 - x * 0.2 ? 0 : 0.0135;
    }, 0.14);
    // bico curvo
    const beak = [[0.09, 0.012, 0.024, 0.026], [0.118, 0.008, 0.021, 0.025], [0.145, -0.003, 0.0155, 0.02], [0.166, -0.021, 0.009, 0.013], [0.174, -0.041, 0.002, 0.003]];
    s.loft(beak.map(([z, y, rx, ry], i): Ring => ({ c: [0, HY - 0.012 + y, z], x: X, f: [0, 1, 0], rx, rf: ry, rb: ry, w: HEAD, v: i / 4, k: i > 2 ? 0.45 : 1 })), lv ? 8 : 14, AT.plain, c[1], { flip: true, capA: true });
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.3;
      const bx = Math.sin(a) * 0.055;
      s.plate([[bx - 0.012, HY + 0.1, 0.05 - Math.abs(i) * 0.012], [bx + 0.012, HY + 0.1, 0.05 - Math.abs(i) * 0.012], [bx * 1.7 + 0.008, HY + 0.19 - Math.abs(i) * 0.012, -0.07], [bx * 1.75, HY + 0.212 - Math.abs(i) * 0.014, -0.115], [bx * 1.7 - 0.008, HY + 0.186 - Math.abs(i) * 0.012, -0.075]], AT.gear, c[2], HEAD);
    }
  }
}

function addBack(s: Sculpt, b: StyleItem, bd: Build, fit: number, lv: number) {
  const c = b.colors.map(rgb);
  const strap = (col: RGB) => {
    for (const k of [-1, 1]) {
      const T = bd.sex === "f" ? TORSO_F : TORSO_M;
      const pts = [[1.4, -1], [1.462, -0.4], [1.47, 0.1], [1.43, 0.7], [1.34, 1], [1.24, 1], [1.15, 0.75], [1.1, 0.1]];
      const rows = pts.map(([y, f], i) => {
        const [, rx, rf, rb, cz] = sample(T, y);
        const x = k * lerp(0.088, 0.115, i / 7) * (i > 5 ? 1.3 : 1);
        const n = Math.sqrt(Math.max(0, 1 - Math.pow(x / (rx * bd.bulk + fit), 2)));
        const z = cz + (f > 0 ? (rf * (0.45 + bd.bulk * 0.55) + fit) * n * Math.min(1, f + 0.25) : (rb + fit) * n * f) + (f >= 0 ? 0.011 : -0.011);
        return [x, y + (i === 1 || i === 2 ? 0.012 : 0), z] as [number, number, number];
      });
      for (let i = 0; i + 1 < rows.length; i++) {
        const [p, q] = [rows[i], rows[i + 1]];
        s.plate([[p[0] - 0.021, p[1], p[2]], [p[0] + 0.021, p[1], p[2]], [q[0] + 0.021, q[1], q[2]], [q[0] - 0.021, q[1], q[2]]], AT.gear, col, CHEST);
      }
    }
  };
  const zb = -0.11 - fit;
  if (b.style === "mochila") {
    strap(c[1]);
    s.box([0, 1.27, zb - 0.075], [0.142, 0.2, 0.082], AT.gear, c[0], CHEST, 0.035);
    s.box([0, 1.2, zb - 0.165], [0.1, 0.095, 0.032], AT.gear, [c[0][0] * 0.82, c[0][1] * 0.82, c[0][2] * 0.82], CHEST, 0.018);
    s.box([0, 1.455, zb - 0.075], [0.148, 0.032, 0.09], AT.gear, [c[0][0] * 0.88, c[0][1] * 0.88, c[0][2] * 0.88], CHEST, 0.02);
    if (lv < 2) {
      for (const k of [-1, 1]) s.box([k * 0.066, 1.36, zb - 0.16], [0.011, 0.075, 0.006], AT.gear, c[1], CHEST, 0.004);
      s.loft([-0.14, -0.13, 0.13, 0.14].map((x, i): Ring => ({ c: [x, 1.525, zb - 0.07], x: [0, 1, 0], f: Z, rx: i % 3 ? 0.044 : 0.035, rf: i % 3 ? 0.044 : 0.035, rb: i % 3 ? 0.044 : 0.035, w: CHEST, v: i / 3 })), 12, AT.gear, rgb(0xb06a3a), { flip: true, capA: true, capB: true });
    }
  } else if (b.style === "cesto") {
    strap(c[1]);
    s.loft([[1.07, 0.09, 0.8], [1.08, 0.105, 0.85], [1.25, 0.132, 1], [1.43, 0.156, 1.05], [1.45, 0.164, 1.1], [1.45, 0.146, 0.5], [1.32, 0.13, 0.3]].map(([y, r, k], i): Ring => ({ c: [0, y, zb - 0.1], x: X, f: Z, rx: r, rf: r * 0.78, rb: r * 0.78, w: CHEST, v: (i / 6), k })), lv ? 10 : 20, AT.straw, c[0], { capA: true, capB: true });
    if (lv < 2) for (const [x, y, z, r, col] of [[-0.05, 1.42, -0.05, 0.05, 0xd9572b], [0.05, 1.43, -0.02, 0.045, 0xf0b52a], [0.01, 1.42, 0.05, 0.05, 0x6f9a3a], [0.07, 1.41, 0.05, 0.036, 0xb8322a]] as const) s.ball([x, y, zb - 0.1 + z], [r, r, r], 9, AT.plain, rgb(col), CHEST);
  } else if (b.style === "viola") {
    strap(c[1]);
    const tilt = 0.32;
    const P = [[-0.36, 0.05], [-0.34, 0.1], [-0.27, 0.142], [-0.18, 0.13], [-0.1, 0.1], [-0.02, 0.108], [0.05, 0.1], [0.1, 0.05], [0.16, 0.042], [0.4, 0.042], [0.43, 0.062], [0.52, 0.058], [0.54, 0.03]];
    s.loft(P.map(([y, r], i): Ring => ({ c: [y * Math.sin(tilt), 1.3 + y * Math.cos(tilt), zb - 0.055], x: [Math.cos(tilt), -Math.sin(tilt), 0], f: Z, rx: r, rf: i > 6 ? 0.028 : 0.05, rb: i > 6 ? 0.028 : 0.05, w: CHEST, v: i / 12 })), lv ? 9 : 16, AT.gear, c[0], { capA: true, capB: true, e: 0.7 });
    s.ball([-0.05, 1.12, zb - 0.108], [0.036, 0.036, 0.004], 10, AT.plain, c[1], CHEST);
  } else if (b.style === "pipa") {
    s.box([0, 1.3, zb - 0.02], [0.05, 0.1, 0.02], AT.gear, rgb(0x5a3a22), CHEST, 0.01);
    for (const k of [-1, 1]) {
      const z = zb - 0.045;
      const q = (x: number, y: number, d = 0): [number, number, number] => [k * x, y, z - x * 0.32 - d];
      s.plate([q(0.03, 1.33), q(0.36, 1.74), q(0.72, 1.6), q(0.4, 1.38)], AT.plain, c[0], CHEST);
      s.plate([q(0.03, 1.31, 0.004), q(0.4, 1.38, 0.004), q(0.72, 1.6, 0.004), q(0.62, 1.22, 0.004)], AT.plain, c[1], CHEST);
      s.plate([q(0.03, 1.28, 0.008), q(0.42, 1.28, 0.008), q(0.6, 1.02, 0.008), q(0.3, 0.98, 0.008)], AT.plain, c[2], CHEST);
      for (const [x, y] of [[0.36, 1.74], [0.72, 1.6], [0.62, 1.22], [0.6, 1.02]]) {
        const e = q(x, y, 0.012);
        s.plate([[k * 0.03, 1.29, z - 0.02], [k * 0.03, 1.303, z - 0.02], [e[0], e[1] + 0.006, e[2]], [e[0], e[1] - 0.006, e[2]]], AT.plain, rgb(0xc9a25e), CHEST);
      }
      for (let i = 0; i < 3; i++) s.plate([q(0.45 + i * 0.05, 1.05 - i * 0.02, 0.01), q(0.47 + i * 0.05, 1.05 - i * 0.02, 0.01), q(0.5 + i * 0.06, 0.78 - i * 0.05, 0.02 + i * 0.03), q(0.47 + i * 0.06, 0.78 - i * 0.05, 0.02 + i * 0.03)], AT.plain, c[(i + 1) % 3], CHEST);
    }
  }
}

/** Geometria completa de um personagem. `lv`: 0 lobby e jogador, 1 próximo, 2 distante. */
export function sculpt(look: Look, outfit: OutfitDef, head: StyleItem, back: StyleItem, lv: 0 | 1 | 2): THREE.BufferGeometry {
  const s = new Sculpt();
  const b = buildOf(look);
  addBody(s, look, outfit, b, lv);
  addHead(s, look, lv, head.style);
  if (head.style !== "nada") addHat(s, look, head, lv);
  if (back.style !== "nada") addBack(s, back, b, { camisa: 0.013, camiseta: 0.01, jaqueta: 0.021, moletom: 0.026, gibao: 0.021, neoprene: 0.004 }[outfit.top], lv);
  return s.geometry();
}

const gearCache = new Map<string, THREE.BufferGeometry>();

/** Coletes e capacetes vestidos durante a partida, em três níveis. */
export function gearGeometry(kind: "colete" | "capacete", level: number, look: Look): THREE.BufferGeometry {
  const key = `${kind}${level}:${look.sex}:${look.bulk}`;
  const hit = gearCache.get(key);
  if (hit) return hit;
  const s = new Sculpt();
  if (kind === "colete") {
    const T = look.sex === "f" ? TORSO_F : TORSO_M;
    const col = rgb([0xbfae86, 0x8a5a30, 0x3b4038][level - 1]);
    const trim = rgb([0x7a6a48, 0x4d2f18, 0x1f2320][level - 1]);
    const ring = (y: number, add: number, v: number, k = 1): Ring => {
      const [, rx, rf, rb, cz] = sample(T, y);
      return { c: [0, y, cz], x: X, f: Z, rx: rx * look.bulk + add, rf: rf * (0.45 + look.bulk * 0.55) + add, rb: rb * (0.45 + look.bulk * 0.55) + add, w: torsoW(y), v, k };
    };
    const A = 0.034;
    s.loft([ring(1.07, 0.02, 0, 0.6), ring(1.075, A, 0.04), ring(1.16, A + 0.002, 0.3), ring(1.25, A, 0.6), ring(1.33, A - 0.002, 0.85), ring(1.372, A - 0.006, 0.97), ring(1.376, 0.016, 1, 0.6)], 18, AT.gear, col);
    for (const k of [-1, 1]) for (const [z, f] of [[1, 1], [-1, 0]] as const) {
      const a = ring(1.35, A, 0);
      s.plate([[k * 0.062, 1.36, a.c[2] + (f ? a.rf : -a.rb) * 0.94], [k * 0.105, 1.36, a.c[2] + (f ? a.rf : -a.rb) * 0.88], [k * 0.1, 1.468, z * 0.01 - 0.012], [k * 0.058, 1.472, z * 0.01 - 0.012]], AT.gear, trim, CHEST);
    }
    const zf = ring(1.22, A, 0).c[2] + ring(1.22, A, 0).rf;
    const zb = ring(1.22, A, 0).c[2] - ring(1.22, A, 0).rb;
    if (level >= 2) {
      s.box([0, 1.25, zf + 0.004], [0.096, 0.088, 0.014], AT.gear, trim, CHEST, 0.012);
      s.box([0, 1.25, zb - 0.004], [0.11, 0.1, 0.016], AT.gear, trim, CHEST, 0.012);
    }
    for (let i = -1; i <= 1; i++) s.box([i * 0.066, 1.115, zf + 0.012], [0.028, 0.042, 0.019], AT.gear, level === 3 ? trim : col, torsoW(1.12), 0.008);
    if (level === 3) for (const k of [-1, 1]) s.ball([k * ((look.sex === "f" ? 0.156 : 0.178) + 0.018), 1.425, -0.01], [0.068, 0.04, 0.074], 10, AT.gear, col, [["chest", 0.5], [k > 0 ? "armL" : "armR", 0.5]]);
  } else {
    const col = rgb([0xf0b52a, 0x5d6b52, 0x33382f][level - 1]);
    const dark = rgb(0x1f1d1b);
    const n = 8;
    const rings: Ring[] = [];
    const y0 = level === 1 ? 0.05 : 0.018;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const y = lerp(y0, 0.158, t);
      const k = Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.7)));
      const [, rx, rf, rb] = sample(SKULL, Math.min(0.07, y));
      rings.push({ c: [0, HY + y, 0.002], x: X, f: Z, rx: (rx + 0.024) * Math.max(0.02, k), rf: (rf + 0.021) * Math.max(0.02, k), rb: (rb + 0.024) * Math.max(0.02, k), w: HEAD, v: t, k: 0.84 + 0.16 * t });
    }
    s.loft(rings, 20, AT.gear, col, { bump: (a) => (level === 1 ? 0.018 * bell(a, 0, 0.25, 1) : 0) });
    s.loft([[y0 + 0.004, 0.012], [y0 - 0.004, 0.026], [y0 + 0.008, 0.03]].map(([y, e], i): Ring => {
      const [, rx, rf, rb] = sample(SKULL, y0);
      return { c: [0, HY + y, 0.002], x: X, f: Z, rx: rx + e, rf: rf + e + (level === 1 ? 0.018 : 0), rb: rb + e, w: HEAD, v: i / 2, k: 0.8 };
    }), 20, AT.gear, level === 1 ? col : dark, {});
    if (level >= 2) {
      for (const k of [-1, 1]) s.plate([[k * 0.088, HY + 0.03, 0.035], [k * 0.092, HY + 0.03, 0.02], [k * 0.05, HY - 0.108, 0.06], [k * 0.044, HY - 0.106, 0.07]], AT.gear, dark, HEAD);
    }
    if (level === 3) {
      s.box([0, HY + 0.095, 0.112], [0.022, 0.018, 0.012], AT.gear, dark, HEAD, 0.004);
      for (const k of [-1, 1]) s.box([k * 0.104, HY + 0.035, 0.0], [0.013, 0.03, 0.034], AT.gear, dark, HEAD, 0.008);
      s.box([0, HY + 0.045, -0.118], [0.045, 0.024, 0.012], AT.gear, dark, HEAD, 0.006);
    }
  }
  const g = s.geometry();
  gearCache.set(key, g);
  return g;
}
