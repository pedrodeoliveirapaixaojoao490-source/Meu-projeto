import * as THREE from "three";
import { LOOKS, MAT, type Prim } from "../../shared/world/kit";
import type { World } from "../../shared/world/world";
import type { Quality } from "./quality";
import { TILE } from "./textures";

type V3 = [number, number, number];
const CHUNK = 110;

/** Acumula faces de uma região em um único buffer. */
export class Soup {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  /** Quadrilátero; a ordem é corrigida para olhar na direção de `n`. */
  face(p: [V3, V3, V3, V3], n: V3, uv: [number, number][], col: number, layer: number, ao: number[]) {
    const [a, b, , d] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    const base = this.pos.length / 3;
    const k = 1 / TILE[layer];
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.nrm.push(n[0] * 127, n[1] * 127, n[2] * 127, 0);
      this.uv.push(uv[i][0] * k, uv[i][1] * k);
      this.shade(col, ao[i], layer);
    }
    if (flip) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  shade(col: number, ao: number, layer: number) {
    this.col.push(((col >> 16) & 255) * ao, ((col >> 8) & 255) * ao, (col & 255) * ao, layer);
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer: number, col: number, o: { bottom?: boolean; top?: [number, number]; ao?: number; inner?: { x: number; z: number; col: number } } = {}) {
    const lo = o.ao ?? 1;
    const inner = o.inner;
    const side = (n: V3, p: [V3, V3, V3, V3], u: number, w: number, cx: number, cz: number) => {
      const inside = !!inner && (inner.x - cx) * n[0] + (inner.z - cz) * n[2] > 0.2;
      const c = inside ? inner.col : col;
      const k = inside ? 0.95 : 1;
      this.face(p, n, [[u, y0], [w, y0], [w, y1], [u, y1]], c, layer, [lo * k, lo * k, k, k]);
    };
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    if (z1 - z0 > 0.001 && y1 - y0 > 0.001) {
      side([1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], z1, z0, x1, mz);
      side([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], z0, z1, x0, mz);
    }
    if (x1 - x0 > 0.001 && y1 - y0 > 0.001) {
      side([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], x0, x1, mx, z1);
      side([0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], x1, x0, mx, z0);
    }
    const [tl, tc] = o.top ?? [layer, col];
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], tc, tl, [1, 1, 1, 1]);
    if (o.bottom) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], col, layer, [0.95, 0.95, 0.95, 0.95]);
  }

  tube(cx: number, cz: number, r0: number, r1: number, y0: number, y1: number, seg: number, layer: number, col: number, ao = 0.8, cap?: [number, number]) {
    const base = this.pos.length / 3;
    const k = 1 / TILE[layer];
    const slope = (r0 - r1) / Math.max(0.01, y1 - y0);
    const nl = 1 / Math.sqrt(1 + slope * slope);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const s = Math.sin(a);
      const c = Math.cos(a);
      for (const [r, y, o] of [[r0, y0, ao], [r1, y1, 1]]) {
        this.pos.push(cx + s * r, y, cz + c * r);
        this.nrm.push(s * nl * 127, slope * nl * 127, c * nl * 127, 0);
        this.uv.push(a * Math.max(r0, r1) * k, y * k);
        this.shade(col, o, layer);
      }
    }
    for (let i = 0; i < seg; i++) {
      const q = base + i * 2;
      this.idx.push(q, q + 2, q + 3, q, q + 3, q + 1);
    }
    if (r1 < 0.12) return;
    const [cl, cc] = cap ?? [layer, col];
    const kc = 1 / TILE[cl];
    const c0 = this.pos.length / 3;
    this.pos.push(cx, y1, cz);
    this.nrm.push(0, 127, 0, 0);
    this.uv.push(cx * kc, cz * kc);
    this.shade(cc, 1, cl);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = cx + Math.sin(a) * r1;
      const z = cz + Math.cos(a) * r1;
      this.pos.push(x, y1, z);
      this.nrm.push(0, 127, 0, 0);
      this.uv.push(x * kc, z * kc);
      this.shade(cc, 1, cl);
      if (i) this.idx.push(c0, c0 + i, c0 + i + 1);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.nrm), 4, true));
    g.setAttribute("auv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("acol", new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Converte uma primitiva do mundo em faces. */
export function emit(s: Soup, p: Prim, ground: number, center: { x: number; z: number } | null) {
  if (p.look === LOOKS.none) return;
  if (p.k === 0) {
    const low = p.y0 - ground;
    s.box(p.x0, Math.max(p.y0, ground - 2.5), p.z0, p.x1, p.y1, p.z1, p.mat, p.col, {
      bottom: low > 0.35,
      top: [p.mt, p.ct],
      ao: low < 0.4 && p.y1 - p.y0 > 0.8 ? 0.7 : 1,
      inner: center && p.ic !== p.col ? { ...center, col: p.ic } : undefined,
    });
    return;
  }
  if (p.k === 2) {
    const r = (p.x1 - p.x0) / 2;
    s.tube((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, r, r * p.p, p.y0, p.y1, r > 1.4 ? 20 : r > 0.45 ? 12 : 7, p.mat, p.col, p.y0 - ground < 0.4 ? 0.72 : 1, [p.mt, p.ct]);
    return;
  }
  ramp(s, p);
}

function ramp(s: Soup, p: Prim) {
  const alongX = p.dir < 2;
  const up = p.dir === 0 || p.dir === 2;
  const lo = alongX ? (up ? p.x0 : p.x1) : up ? p.z0 : p.z1;
  const hi = alongX ? (up ? p.x1 : p.x0) : up ? p.z1 : p.z0;
  const c0 = alongX ? p.z0 : p.x0;
  const c1 = alongX ? p.z1 : p.x1;
  const run = Math.abs(hi - lo);
  const rise = p.y1 - p.y0;
  const sg = Math.sign(hi - lo);
  const at = (a: number, y: number, c: number): V3 => (alongX ? [a, y, c] : [c, y, a]);
  const dirv = (a: number, y: number, c: number): V3 => (alongX ? [a, y, c] : [c, y, a]);

  if (p.look === LOOKS.stairs) {
    const n = Math.max(2, Math.round(rise / 0.2));
    for (let i = 0; i < n; i++) {
      const a = lo + ((hi - lo) * i) / n;
      const b = lo + ((hi - lo) * (i + 1)) / n;
      const y = p.y0 + (rise * (i + 1)) / n;
      const yb = p.y0 + (rise * i) / n;
      s.face([at(a, yb, c0), at(a, yb, c1), at(a, y, c1), at(a, y, c0)], dirv(-sg, 0, 0), [[c0, yb], [c1, yb], [c1, y], [c0, y]], p.col, p.mat, [0.7, 0.7, 0.92, 0.92]);
      s.face([at(a, y, c0), at(b, y, c0), at(b, y, c1), at(a, y, c1)], [0, 1, 0], [[c0, a], [c0, b], [c1, b], [c1, a]], p.col, p.mat, [1, 0.86, 0.86, 1]);
      for (const [c, d] of [[c0, -1], [c1, 1]]) {
        s.face([at(a, p.y0, c), at(b, p.y0, c), at(b, y, c), at(a, y, c)], dirv(0, 0, d), [[a, p.y0], [b, p.y0], [b, y], [a, y]], p.col, p.mat, [0.72, 0.72, 0.9, 0.9]);
      }
    }
    // fundo da escada, visível por baixo e por trás
    s.face([at(hi, p.y0, c0), at(hi, p.y0, c1), at(hi, p.y1, c1), at(hi, p.y1, c0)], dirv(sg, 0, 0), [[c0, p.y0], [c1, p.y0], [c1, p.y1], [c0, p.y1]], p.col, p.mat, [0.7, 0.7, 0.8, 0.8]);
    return;
  }

  const l = Math.sqrt(run * run + rise * rise);
  const n = dirv((-rise / l) * sg, run / l, 0);
  const slope: [number, number][] = [[c0, 0], [c0, l], [c1, l], [c1, 0]];
  const roof = p.look === LOOKS.roof;
  const y0 = p.y0 + 0.02;
  const y1 = p.y1 + 0.02;
  s.face([at(lo, y0, c0), at(hi, y1, c0), at(hi, y1, c1), at(lo, y0, c1)], n, slope, p.col, p.mat, [1, 1, 1, 1]);
  const t = roof ? 0.14 : 0.03;
  const under = roof ? 0x9a7a56 : p.col;
  s.face([at(lo, y0 - t, c0), at(hi, y1 - t, c0), at(hi, y1 - t, c1), at(lo, y0 - t, c1)], [-n[0], -n[1], -n[2]], slope, under, roof ? MAT.wood : p.mat, [0.68, 0.68, 0.68, 0.68]);
  if (!roof) return;
  s.face([at(lo, y0 - t, c0), at(lo, y0 - t, c1), at(lo, y0, c1), at(lo, y0, c0)], dirv(-sg, 0, 0), [[c0, 0], [c1, 0], [c1, t], [c0, t]], p.col, MAT.plain, [0.7, 0.7, 0.8, 0.8]);
  const e = p.p;
  const wallLo = lo + sg * e;
  const yw = p.y0 + (rise * e) / run;
  for (const [c, inset, d] of [[c0, e, -1], [c1, -e, 1]]) {
    s.face([at(lo, y0 - t, c), at(hi, y1 - t, c), at(hi, y1, c), at(lo, y0, c)], dirv(0, 0, d), [[0, 0], [l, 0], [l, t], [0, t]], p.col, MAT.plain, [0.72, 0.72, 0.85, 0.85]);
    const w = c + inset;
    s.face([at(wallLo, p.y0, w), at(hi, p.y0, w), at(hi, p.y1 - 0.02, w), at(wallLo, yw - 0.02, w)], dirv(0, 0, d), [[wallLo, p.y0], [hi, p.y0], [hi, p.y1], [wallLo, yw]], p.ic, MAT.plaster, [0.95, 0.95, 0.82, 0.82]);
  }
}

const BUMP_GLSL = /* glsl */ `
vec3 bumpN(vec3 p, vec3 n, vec2 dh, float fd) {
  vec3 sx = dFdx(p), sy = dFdy(p);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - g);
}`;

/** Material único das construções e rochas, com camada escolhida por vértice. */
export function structureMaterial(layers: THREE.DataArrayTexture, q: Quality): THREE.Material {
  const m = q.pbr
    ? new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.55 })
    : new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (s) => {
    s.uniforms.uLayers = { value: layers };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 auv;\nattribute vec4 acol;\nvarying vec2 vTuv;\nvarying vec3 vTcol;\nflat varying float vLay;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTuv = auv;\nvTcol = pow(acol.rgb, vec3(2.2));\nvLay = floor(acol.a * 255.0 + 0.5);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2DArray uLayers;\nvarying vec2 vTuv;\nvarying vec3 vTcol;\nflat varying float vLay;\n${q.bump ? BUMP_GLSL : ""}`)
      .replace("#include <map_fragment>", "vec4 tx = texture(uLayers, vec3(vTuv, vLay));\ndiffuseColor.rgb *= tx.rgb * vTcol;");
    if (q.bump) {
      s.fragmentShader = s.fragmentShader
        .replace("#include <normal_fragment_maps>", "float lum = dot(tx.rgb, vec3(0.333));\nnormal = bumpN(-vViewPosition, normal, vec2(dFdx(lum), dFdy(lum)) * 0.035, faceDirection);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nif (vLay == 4.0) { roughnessFactor = 0.5; metalnessFactor = 0.35; }");
    }
  };
  return m;
}

/** Monta as malhas das construções por região, com descarte por visão. */
export function buildStructures(world: World, material: THREE.Material, shadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const chunks = new Map<string, Soup>();
  const centers = world.layout.buildings;
  for (const p of world.prims) {
    if (p.look === LOOKS.none) continue;
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.z0 + p.z1) / 2;
    const key = `${Math.floor(cx / CHUNK)},${Math.floor(cz / CHUNK)}`;
    let s = chunks.get(key);
    if (!s) chunks.set(key, (s = new Soup()));
    const b = p.b >= 0 ? centers[p.b] : null;
    emit(s, p, b ? b.y : world.heightAt(cx, cz), b);
  }
  for (const s of chunks.values()) {
    const m = new THREE.Mesh(s.geometry(), material);
    m.castShadow = m.receiveShadow = shadows;
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  // fiação entre postes
  const pts: number[] = [];
  for (const w of world.layout.wires) {
    for (let i = 0; i + 5 < w.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = w.slice(i, i + 6);
      if ((ax - bx) ** 2 + (az - bz) ** 2 > 60 * 60) continue;
      for (const off of [-0.7, 0, 0.7]) {
        let px = ax, py = ay, pz = az + off;
        for (let k = 1; k <= 6; k++) {
          const t = k / 6;
          const nx = ax + (bx - ax) * t;
          const ny = ay + (by - ay) * t - Math.sin(Math.PI * t) * 0.7;
          const nz = az + (bz - az) * t + off;
          pts.push(px, py, pz, nx, ny, nz);
          px = nx;
          py = ny;
          pz = nz;
        }
      }
    }
  }
  if (pts.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2b2622, transparent: true, opacity: 0.7 }));
    l.matrixAutoUpdate = false;
    l.name = "fios";
    group.add(l);
  }
  return group;
}

export { BUMP_GLSL };
