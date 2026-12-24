import { clamp, dist, Rng } from "../math";
import { WORLD_SEED } from "../rules";
import { MAT, type Prim } from "./kit";
import { Layout } from "./layout";
import { CELL, CELLS, HALF, type Poi, POIS, Terrain, VERTS } from "./terrain";

const CS = 8;
const G = (HALF * 2) / CS;
const NAV = HALF * 2;
const WIN = 168;

export interface Hit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  mat: number;
}

/**
 * Mundo estático: relevo, construções e vegetação, com consultas de colisão,
 * raycast e navegação. É imutável depois de criado e serve a várias partidas.
 */
export class World {
  readonly terrain: Terrain;
  readonly layout: Layout;
  readonly prims: Prim[];
  readonly hit: Hit = { t: 0, nx: 0, ny: 1, nz: 0, mat: 0 };

  private readonly n: number;
  private readonly kind: Uint8Array;
  private readonly dir: Uint8Array;
  private readonly mat: Uint8Array;
  /** x0 y0 z0 x1 y1 z1 por colisor. */
  private readonly c: Float32Array;
  private readonly start: Uint32Array;
  private readonly items: Uint32Array;
  private readonly stamp: Uint32Array;
  private mark = 0;

  /** 0 livre, 1 bloqueado; célula de 1 m. */
  readonly nav = new Uint8Array(NAV * NAV);
  private readonly gScore = new Float32Array(WIN * WIN);
  private readonly from = new Int32Array(WIN * WIN);
  private readonly seen = new Uint32Array(WIN * WIN);
  private readonly heap = new Int32Array(WIN * WIN * 2);
  private readonly fScore = new Float32Array(WIN * WIN);
  private seenMark = 0;

  constructor(readonly seed: number = WORLD_SEED) {
    this.terrain = new Terrain(seed);
    this.layout = new Layout(this.terrain, new Rng(seed * 31 + 7));
    this.prims = this.layout.prims;
    for (const p of this.layout.plants) {
      if (p.k === 4) continue;
      const r = p.k === 5 ? 0.92 * p.s : p.k === 3 ? 0.34 * p.s : 0.3 * p.s;
      const h = p.k === 5 ? 0.98 * p.s : p.k === 3 ? 3.2 * p.s : 5 * p.s;
      this.prims.push({
        k: 2, x0: p.x - r, y0: p.y - 1, z0: p.z - r, x1: p.x + r, y1: p.y + h, z1: p.z + r,
        dir: 0, mat: p.k === 5 ? MAT.rock : MAT.bark, col: 0, ic: 0, mt: 0, ct: 0, look: 0, solid: true, p: 1, b: -1,
      });
    }
    const solid = this.prims.filter((p) => p.solid);
    this.n = solid.length;
    this.kind = new Uint8Array(this.n);
    this.dir = new Uint8Array(this.n);
    this.mat = new Uint8Array(this.n);
    this.c = new Float32Array(this.n * 6);
    this.stamp = new Uint32Array(this.n);
    const count = new Uint32Array(G * G + 1);
    const cells = (p: Prim, fn: (i: number) => void) => {
      const a = clamp(Math.floor((p.x0 + HALF) / CS), 0, G - 1);
      const b = clamp(Math.floor((p.x1 + HALF) / CS), 0, G - 1);
      const c = clamp(Math.floor((p.z0 + HALF) / CS), 0, G - 1);
      const d = clamp(Math.floor((p.z1 + HALF) / CS), 0, G - 1);
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) fn(j * G + i);
    };
    solid.forEach((p, i) => {
      this.kind[i] = p.k;
      this.dir[i] = p.dir;
      this.mat[i] = p.mat;
      this.c.set([p.x0, p.y0, p.z0, p.x1, p.y1, p.z1], i * 6);
      cells(p, (q) => count[q + 1]++);
    });
    for (let i = 0; i < G * G; i++) count[i + 1] += count[i];
    this.start = count;
    this.items = new Uint32Array(count[G * G]);
    const cur = count.slice();
    solid.forEach((p, i) => cells(p, (q) => (this.items[cur[q]++] = i)));
    this.buildNav();
  }

  get pois(): Poi[] {
    return POIS;
  }

  /** Nome do lugar mais próximo, ou null em campo aberto. */
  placeAt(x: number, z: number): string | null {
    for (const p of POIS) if (dist(x, z, p.x, p.z) < p.r * 1.12) return p.name;
    return null;
  }

  heightAt(x: number, z: number): number {
    return this.terrain.at(x, z);
  }

  normalAt(x: number, z: number): [number, number, number] {
    const e = 1.2;
    const dx = this.terrain.at(x - e, z) - this.terrain.at(x + e, z);
    const dz = this.terrain.at(x, z - e) - this.terrain.at(x, z + e);
    const l = Math.sqrt(dx * dx + dz * dz + 4 * e * e);
    return [dx / l, (2 * e) / l, dz / l];
  }

  private rampY(i: number, x: number, z: number): number {
    const c = this.c;
    const o = i * 6;
    let t: number;
    switch (this.dir[i]) {
      case 0:
        t = (x - c[o]) / (c[o + 3] - c[o]);
        break;
      case 1:
        t = (c[o + 3] - x) / (c[o + 3] - c[o]);
        break;
      case 2:
        t = (z - c[o + 2]) / (c[o + 5] - c[o + 2]);
        break;
      default:
        t = (c[o + 5] - z) / (c[o + 5] - c[o + 2]);
    }
    return c[o + 1] + clamp(t, 0, 1) * (c[o + 4] - c[o + 1]);
  }

  /** Piso mais alto sob o corpo que ainda seja alcançável com um passo. */
  supportAt(x: number, z: number, feet: number, r: number, step: number): number {
    let best = this.terrain.at(x, z);
    const c = this.c;
    const lim = feet + step + 0.02;
    const a = clamp(Math.floor((x - r + HALF) / CS), 0, G - 1);
    const b = clamp(Math.floor((x + r + HALF) / CS), 0, G - 1);
    const d = clamp(Math.floor((z - r + HALF) / CS), 0, G - 1);
    const e = clamp(Math.floor((z + r + HALF) / CS), 0, G - 1);
    for (let j = d; j <= e; j++) {
      for (let i = a; i <= b; i++) {
        const q = j * G + i;
        for (let s = this.start[q]; s < this.start[q + 1]; s++) {
          const id = this.items[s];
          const o = id * 6;
          if (c[o + 1] > lim || c[o + 4] <= best) continue;
          const nx = clamp(x, c[o], c[o + 3]);
          const nz = clamp(z, c[o + 2], c[o + 5]);
          const dx = x - nx;
          const dz = z - nz;
          if (dx * dx + dz * dz > r * r) continue;
          let top = c[o + 4];
          if (this.kind[id] === 1) top = this.rampY(id, nx, nz);
          else if (this.kind[id] === 2) {
            const cx = (c[o] + c[o + 3]) / 2;
            const cz = (c[o + 2] + c[o + 5]) / 2;
            const rr = (c[o + 3] - c[o]) / 2 + r;
            if ((x - cx) * (x - cx) + (z - cz) * (z - cz) > rr * rr) continue;
          }
          if (top <= lim && top > best) best = top;
        }
      }
    }
    return best;
  }

  /** Teto mais baixo acima da cabeça (Infinity se livre). */
  ceilingAt(x: number, z: number, y: number, r: number): number {
    let best = Infinity;
    const c = this.c;
    const q = clamp(Math.floor((z + HALF) / CS), 0, G - 1) * G + clamp(Math.floor((x + HALF) / CS), 0, G - 1);
    for (let s = this.start[q]; s < this.start[q + 1]; s++) {
      const o = this.items[s] * 6;
      if (c[o + 1] < y || c[o + 1] >= best) continue;
      if (x + r < c[o] || x - r > c[o + 3] || z + r < c[o + 2] || z - r > c[o + 5]) continue;
      best = c[o + 1];
    }
    return best;
  }

  /** Empurra um cilindro (raio r, altura h) para fora dos sólidos. Muta `b`. */
  resolve(b: { x: number; y: number; z: number; vx: number; vz: number }, r: number, h: number, step: number) {
    const c = this.c;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      this.mark++;
      const i0 = clamp(Math.floor((b.x - r + HALF) / CS), 0, G - 1);
      const i1 = clamp(Math.floor((b.x + r + HALF) / CS), 0, G - 1);
      const j0 = clamp(Math.floor((b.z - r + HALF) / CS), 0, G - 1);
      const j1 = clamp(Math.floor((b.z + r + HALF) / CS), 0, G - 1);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const q = j * G + i;
          for (let s = this.start[q]; s < this.start[q + 1]; s++) {
            const id = this.items[s];
            if (this.stamp[id] === this.mark) continue;
            this.stamp[id] = this.mark;
            const o = id * 6;
            if (b.y + h <= c[o + 1] + 0.02 || b.y >= c[o + 4] - 0.02) continue;
            let dx: number;
            let dz: number;
            let rr = r;
            if (this.kind[id] === 2) {
              if (c[o + 4] - b.y <= step) continue;
              dx = b.x - (c[o] + c[o + 3]) / 2;
              dz = b.z - (c[o + 2] + c[o + 5]) / 2;
              rr = r + (c[o + 3] - c[o]) / 2;
            } else {
              const nx = clamp(b.x, c[o], c[o + 3]);
              const nz = clamp(b.z, c[o + 2], c[o + 5]);
              const top = this.kind[id] === 1 ? this.rampY(id, nx, nz) : c[o + 4];
              if (top - b.y <= step) continue;
              dx = b.x - nx;
              dz = b.z - nz;
            }
            const d2 = dx * dx + dz * dz;
            if (d2 >= rr * rr) continue;
            let ux: number;
            let uz: number;
            let push: number;
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              ux = dx / d;
              uz = dz / d;
              push = rr - d;
            } else {
              // centro dentro da caixa: sai pela face mais próxima
              const l = b.x - c[o];
              const rgt = c[o + 3] - b.x;
              const n = b.z - c[o + 2];
              const f = c[o + 5] - b.z;
              const m = Math.min(l, rgt, n, f);
              ux = m === l ? -1 : m === rgt ? 1 : 0;
              uz = ux ? 0 : m === n ? -1 : 1;
              push = m + r;
            }
            b.x += ux * push;
            b.z += uz * push;
            const vn = b.vx * ux + b.vz * uz;
            if (vn < 0) {
              b.vx -= ux * vn;
              b.vz -= uz * vn;
            }
            moved = true;
          }
        }
      }
      if (!moved) return;
    }
  }

  private rayTerrain(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
    let gap = oy - this.terrain.at(ox, oz);
    if (gap < 0) return max;
    let prev = 0;
    let t = 0;
    const inv = 1 / (Math.abs(dy) + 0.9);
    while (t < max) {
      t += clamp(gap * inv, 0.6, 9);
      const y = oy + dy * t;
      if (dy > 0 && y > 75) return max;
      gap = y - this.terrain.at(ox + dx * t, oz + dz * t);
      if (gap < 0) {
        let a = prev;
        let b = t;
        for (let i = 0; i < 7; i++) {
          const m = (a + b) / 2;
          if (oy + dy * m < this.terrain.at(ox + dx * m, oz + dz * m)) b = m;
          else a = m;
        }
        return Math.min(max, b);
      }
      prev = t;
    }
    return max;
  }

  /**
   * Primeiro obstáculo na direção (dx,dy,dz) unitária. Devolve a distância ou
   * `max`. Com `detail`, preenche `this.hit` com normal e material.
   */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, detail = false): number {
    let best = this.rayTerrain(ox, oy, oz, dx, dy, dz, max);
    const h = this.hit;
    if (detail) {
      h.nx = 0;
      h.ny = 1;
      h.nz = 0;
      h.mat = -1;
      if (best < max) {
        const nrm = this.normalAt(ox + dx * best, oz + dz * best);
        h.nx = nrm[0];
        h.ny = nrm[1];
        h.nz = nrm[2];
        h.mat = MAT.grass;
      }
    }
    const c = this.c;
    this.mark++;
    let gx = Math.floor((ox + HALF) / CS);
    let gz = Math.floor((oz + HALF) / CS);
    const sx = dx > 0 ? 1 : -1;
    const sz = dz > 0 ? 1 : -1;
    const ddx = dx !== 0 ? Math.abs(CS / dx) : Infinity;
    const ddz = dz !== 0 ? Math.abs(CS / dz) : Infinity;
    let tx = dx !== 0 ? ((gx + (dx > 0 ? 1 : 0)) * CS - HALF - ox) / dx : Infinity;
    let tz = dz !== 0 ? ((gz + (dz > 0 ? 1 : 0)) * CS - HALF - oz) / dz : Infinity;
    let t = 0;
    while (t <= best) {
      if (gx >= 0 && gz >= 0 && gx < G && gz < G) {
        const q = gz * G + gx;
        for (let s = this.start[q]; s < this.start[q + 1]; s++) {
          const id = this.items[s];
          if (this.stamp[id] === this.mark) continue;
          this.stamp[id] = this.mark;
          const o = id * 6;
          let lo = 0;
          let hi = best;
          let ax = -1;
          let bad = false;
          for (let k = 0; k < 3; k++) {
            const op = k === 0 ? ox : k === 1 ? oy : oz;
            const dp = k === 0 ? dx : k === 1 ? dy : dz;
            if (Math.abs(dp) < 1e-9) {
              if (op < c[o + k] || op > c[o + k + 3]) {
                bad = true;
                break;
              }
              continue;
            }
            const inv = 1 / dp;
            let a = (c[o + k] - op) * inv;
            let b = (c[o + k + 3] - op) * inv;
            if (a > b) {
              const w = a;
              a = b;
              b = w;
            }
            if (a > lo) {
              lo = a;
              ax = k;
            }
            if (b < hi) hi = b;
            if (lo > hi) {
              bad = true;
              break;
            }
          }
          if (bad) continue;
          const kind = this.kind[id];
          if (kind === 1) {
            const f0 = this.rampPlane(id, ox, oz) - oy;
            const f1 = this.rampPlane(id, ox + dx, oz + dz) - oy - dy - f0;
            if (Math.abs(f1) < 1e-9) {
              if (f0 < 0) continue;
            } else {
              const root = -f0 / f1;
              if (f1 > 0) {
                if (root > lo) {
                  lo = root;
                  ax = 3;
                }
              } else if (root < hi) hi = root;
              if (lo > hi) continue;
            }
          } else if (kind === 2) {
            const cx = (c[o] + c[o + 3]) / 2;
            const cz = (c[o + 2] + c[o + 5]) / 2;
            const r = (c[o + 3] - c[o]) / 2;
            const ex = ox - cx;
            const ez = oz - cz;
            const A = dx * dx + dz * dz;
            const C = ex * ex + ez * ez - r * r;
            if (A < 1e-9) {
              if (C > 0) continue;
            } else {
              const B = ex * dx + ez * dz;
              const D = B * B - A * C;
              if (D <= 0) continue;
              const sq = Math.sqrt(D);
              const a = (-B - sq) / A;
              const b = (-B + sq) / A;
              if (a > lo) {
                lo = a;
                ax = 4;
              }
              if (b < hi) hi = b;
              if (lo > hi) continue;
            }
          }
          // origem dentro do sólido não conta como obstáculo
          if (ax < 0 || lo >= best) continue;
          best = lo;
          if (detail) {
            h.mat = this.mat[id];
            h.nx = ax === 0 ? -Math.sign(dx) : 0;
            h.ny = ax === 1 ? -Math.sign(dy) : 0;
            h.nz = ax === 2 ? -Math.sign(dz) : 0;
            if (ax === 3) h.ny = 1;
            if (ax === 4) {
              const px = ox + dx * lo - (c[o] + c[o + 3]) / 2;
              const pz = oz + dz * lo - (c[o + 2] + c[o + 5]) / 2;
              const l = Math.sqrt(px * px + pz * pz) || 1;
              h.nx = px / l;
              h.nz = pz / l;
            }
          }
        }
      }
      if (tx < tz) {
        t = tx;
        tx += ddx;
        gx += sx;
        if ((sx > 0 && gx >= G) || (sx < 0 && gx < 0)) break;
      } else {
        t = tz;
        tz += ddz;
        gz += sz;
        if ((sz > 0 && gz >= G) || (sz < 0 && gz < 0)) break;
      }
    }
    h.t = best;
    return best;
  }

  /** Plano da rampa sem limitar às bordas (para o teste de semiespaço). */
  private rampPlane(i: number, x: number, z: number): number {
    const c = this.c;
    const o = i * 6;
    const rise = c[o + 4] - c[o + 1];
    switch (this.dir[i]) {
      case 0:
        return c[o + 1] + ((x - c[o]) / (c[o + 3] - c[o])) * rise;
      case 1:
        return c[o + 1] + ((c[o + 3] - x) / (c[o + 3] - c[o])) * rise;
      case 2:
        return c[o + 1] + ((z - c[o + 2]) / (c[o + 5] - c[o + 2])) * rise;
      default:
        return c[o + 1] + ((c[o + 5] - z) / (c[o + 5] - c[o + 2])) * rise;
    }
  }

  /** Há linha de visão livre entre dois pontos? */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 0.01) return true;
    return this.raycast(ax, ay, az, dx / l, dy / l, dz / l, l) >= l - 0.05;
  }

  // ---------------------------------------------------------------- navegação

  private buildNav() {
    const h = this.terrain.h;
    for (let j = 0; j < CELLS; j++) {
      for (let i = 0; i < CELLS; i++) {
        const v = j * VERTS + i;
        const lo = Math.min(h[v], h[v + 1], h[v + VERTS], h[v + VERTS + 1]);
        const hi = Math.max(h[v], h[v + 1], h[v + VERTS], h[v + VERTS + 1]);
        if (lo > -0.5 && hi - lo < 4.6) continue;
        for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) this.nav[(j * CELL + b) * NAV + i * CELL + a] = 1;
      }
    }
    const c = this.c;
    const r = 0.42;
    for (let id = 0; id < this.n; id++) {
      const o = id * 6;
      const gy = this.terrain.at((c[o] + c[o + 3]) / 2, (c[o + 2] + c[o + 5]) / 2);
      if (c[o + 1] > gy + 1.75 || c[o + 4] < gy + 0.62) continue;
      const a = Math.max(0, Math.ceil(c[o] - r + HALF - 0.5));
      const b = Math.min(NAV - 1, Math.floor(c[o + 3] + r + HALF - 0.5));
      const d = Math.max(0, Math.ceil(c[o + 2] - r + HALF - 0.5));
      const e = Math.min(NAV - 1, Math.floor(c[o + 5] + r + HALF - 0.5));
      for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) this.nav[j * NAV + i] = 1;
    }
  }

  walkable(x: number, z: number): boolean {
    const i = Math.floor(x + HALF);
    const j = Math.floor(z + HALF);
    return i >= 0 && j >= 0 && i < NAV && j < NAV && this.nav[j * NAV + i] === 0;
  }

  /** Célula livre mais próxima (centro), ou null. */
  nearestFree(x: number, z: number, max = 6): [number, number] | null {
    const ci = Math.floor(x + HALF);
    const cj = Math.floor(z + HALF);
    for (let r = 0; r <= max; r++) {
      let best: [number, number] | null = null;
      let bd = Infinity;
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const a = ci + i;
          const b = cj + j;
          if (a < 0 || b < 0 || a >= NAV || b >= NAV || this.nav[b * NAV + a]) continue;
          const px = a - HALF + 0.5;
          const pz = b - HALF + 0.5;
          const d = dist(px, pz, x, z);
          if (d < bd) {
            bd = d;
            best = [px, pz];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** O segmento reto entre dois pontos é caminhável? */
  straight(ax: number, az: number, bx: number, bz: number): boolean {
    const l = dist(ax, az, bx, bz);
    const n = Math.ceil(l / 0.45);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      if (!this.walkable(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  /**
   * A* em janela local. Devolve pontos x,z intercalados até o destino (ou até o
   * ponto mais próximo alcançado) ou null se não houver saída.
   */
  findPath(sx: number, sz: number, gx: number, gz: number, budget = 2600): number[] | null {
    const s = this.nearestFree(sx, sz, 3);
    if (!s) return null;
    const far = dist(sx, sz, gx, gz);
    let tx = gx;
    let tz = gz;
    if (far > 70) {
      tx = sx + ((gx - sx) / far) * 64;
      tz = sz + ((gz - sz) / far) * 64;
    }
    const g = this.nearestFree(tx, tz, far > 70 ? 14 : 5);
    if (!g) return null;
    if (this.straight(s[0], s[1], g[0], g[1])) return [g[0], g[1]];

    const i0 = Math.floor((s[0] + g[0]) / 2 + HALF) - WIN / 2;
    const j0 = Math.floor((s[1] + g[1]) / 2 + HALF) - WIN / 2;
    const cell = (x: number, z: number) => (Math.floor(z + HALF) - j0) * WIN + Math.floor(x + HALF) - i0;
    const start = cell(s[0], s[1]);
    const goal = cell(g[0], g[1]);
    const gi = goal % WIN;
    const gj = (goal / WIN) | 0;
    const mark = ++this.seenMark;
    const { gScore, fScore, from, seen, heap, nav } = this;
    const guess = (c: number) => {
      const a = Math.abs((c % WIN) - gi);
      const b = Math.abs(((c / WIN) | 0) - gj);
      return a > b ? a + b * 0.414 : b + a * 0.414;
    };
    let size = 0;
    const push = (c: number) => {
      let i = size++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heap[p]] <= fScore[c]) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = c;
    };
    const pop = () => {
      const top = heap[0];
      const last = heap[--size];
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= size) break;
        if (k + 1 < size && fScore[heap[k + 1]] < fScore[heap[k]]) k++;
        if (fScore[heap[k]] >= fScore[last]) break;
        heap[i] = heap[k];
        i = k;
      }
      heap[i] = last;
      return top;
    };
    gScore[start] = 0;
    fScore[start] = guess(start);
    from[start] = -1;
    seen[start] = mark;
    push(start);
    let best = start;
    let bestH = fScore[start];
    let done = false;
    while (size > 0 && budget-- > 0) {
      const cur = pop();
      if (cur === goal) {
        best = cur;
        done = true;
        break;
      }
      const ci = cur % WIN;
      const cj = (cur / WIN) | 0;
      for (let k = 0; k < 8; k++) {
        const di = k < 2 ? (k ? 1 : -1) : k < 4 ? 0 : k & 1 ? 1 : -1;
        const dj = k < 2 ? 0 : k < 4 ? (k & 1 ? 1 : -1) : k < 6 ? 1 : -1;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= WIN || nj >= WIN) continue;
        const wi = ni + i0;
        const wj = nj + j0;
        if (wi < 0 || wj < 0 || wi >= NAV || wj >= NAV || nav[wj * NAV + wi]) continue;
        // sem cortar quina
        if (di && dj && (nav[(cj + j0) * NAV + wi] || nav[wj * NAV + ci + i0])) continue;
        const nc = nj * WIN + ni;
        const ng = gScore[cur] + (di && dj ? 1.414 : 1);
        if (seen[nc] === mark && ng >= gScore[nc]) continue;
        seen[nc] = mark;
        gScore[nc] = ng;
        const hh = guess(nc);
        fScore[nc] = ng + hh;
        from[nc] = cur;
        if (size < heap.length - 1) push(nc);
        if (hh < bestH) {
          bestH = hh;
          best = nc;
        }
      }
    }
    if (best === start && !done) return null;
    const raw: number[] = [];
    for (let c = best; c !== -1; c = from[c]) raw.push((c % WIN) + i0 - HALF + 0.5, ((c / WIN) | 0) + j0 - HALF + 0.5);
    // reverte e simplifica pulando pontos com caminho reto livre
    const pts: number[] = [];
    let ax = s[0];
    let az = s[1];
    let i = raw.length - 2;
    while (i > 0) {
      let k = i - 2;
      while (k >= 0 && this.straight(ax, az, raw[k], raw[k + 1])) k -= 2;
      const pick = Math.max(0, k + 2);
      const next = pick >= i ? i - 2 : pick;
      ax = raw[next];
      az = raw[next + 1];
      pts.push(ax, az);
      i = next;
    }
    return pts.length ? pts : [g[0], g[1]];
  }
}
