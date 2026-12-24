import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CAMOS, styleOf } from "../../shared/catalog";
import { WEAPONS } from "../../shared/weapons";
import { canvasTexture } from "./textures";

/** Peças: 0 corpo, 1 empunhadura/coronha, 2 metal claro, 3 aço escuro, 4 destaque */
type Slot = 0 | 1 | 2 | 3 | 4;
type P2 = [number, number];

export interface WeaponModel {
  geometry: THREE.BufferGeometry;
  /** Carregador separado, animado na recarga. */
  mag: THREE.BufferGeometry | null;
  muzzle: THREE.Vector3;
  /** Apoio da mão esquerda e se é empunhadura vertical. */
  fore: THREE.Vector3;
  vertical: boolean;
  magAt: THREE.Vector3;
  hold: "longa" | "curta" | "branca";
}

/** Oficina: monta armas originais a partir de perfis extrudados e cilindros. */
class Smith {
  readonly parts: THREE.BufferGeometry[] = [];
  readonly mags: THREE.BufferGeometry[] = [];
  private inMag = false;

  constructor(private readonly pal: THREE.Color[]) {}

  private add(g: THREE.BufferGeometry, slot: Slot) {
    const f = g.index ? g.toNonIndexed() : g;
    const n = f.getAttribute("position").count;
    const p = f.getAttribute("position");
    const c = this.pal[slot];
    const col = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3);
      uv.set([p.getZ(i) * 3.2 + p.getX(i) * 2, p.getY(i) * 3.2], i * 2);
    }
    f.setAttribute("color", new THREE.BufferAttribute(col, 3));
    f.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    (this.inMag ? this.mags : this.parts).push(f);
  }
  mag(fn: () => void) {
    this.inMag = true;
    fn();
    this.inMag = false;
  }
  /** Perfil lateral (z, y) com espessura `w` em X. */
  prof(pts: P2[], w: number, slot: Slot, x = 0, bevel = 0.004) {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const d = Math.max(0.001, w - bevel * 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 1, steps: 1 });
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, x + d / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
    this.add(g, slot);
  }
  box(z0: number, y0: number, z1: number, y1: number, w: number, slot: Slot, x = 0, bevel = 0.004) {
    this.prof([[z0, y0], [z1, y0], [z1, y1], [z0, y1]], w, slot, x, Math.min(bevel, (y1 - y0) / 3, (z1 - z0) / 3, w / 3));
  }
  tube(z0: number, z1: number, y: number, r: number, slot: Slot, o: { x?: number; r1?: number; seg?: number } = {}) {
    const g = new THREE.CylinderGeometry(o.r1 ?? r, r, z1 - z0, o.seg ?? 14);
    g.rotateX(Math.PI / 2);
    g.translate(o.x ?? 0, y, (z0 + z1) / 2);
    this.add(g, slot);
  }
  rod(a: [number, number, number], b: [number, number, number], r: number, slot: Slot) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const g = new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
    g.translate(...va.add(vb).multiplyScalar(0.5).toArray());
    this.add(g, slot);
  }
  ball(x: number, y: number, z: number, r: number, slot: Slot) {
    this.add(new THREE.SphereGeometry(r, 10, 7).translate(x, y, z), slot);
  }
  grip(slot: Slot = 1, z = 0) {
    this.prof([[z - 0.012, 0.012], [z + 0.032, 0.012], [z + 0.008, -0.1], [z - 0.042, -0.094]], 0.033, slot, 0, 0.007);
    this.prof([[z + 0.03, 0.008], [z + 0.088, 0.008], [z + 0.08, -0.03], [z + 0.04, -0.032], [z + 0.04, -0.025], [z + 0.074, -0.023], [z + 0.08, 0.001], [z + 0.03, 0.001]], 0.012, 3, 0, 0.002);
    this.prof([[z + 0.05, 0.004], [z + 0.056, 0.004], [z + 0.05, -0.02], [z + 0.045, -0.018]], 0.007, 2, 0, 0.001);
  }
  scope(z0: number, z1: number, y: number, r: number, bell: number) {
    this.tube(z0, z1, y, r, 3, { seg: 18 });
    this.tube(z1, z1 + 0.045, y, r * 1.05, 3, { r1: bell, seg: 18 });
    this.tube(z1 + 0.045, z1 + 0.085, y, bell, 3, { seg: 18 });
    this.tube(z1 + 0.0855, z1 + 0.0865, y, bell * 0.86, 4, { seg: 18 });
    this.tube(z0 - 0.05, z0, y, bell * 0.86, 3, { r1: r, seg: 18 });
    this.tube(z0 - 0.0515, z0 - 0.05, y, bell * 0.7, 2, { seg: 18 });
    this.tube((z0 + z1) / 2 - 0.014, (z0 + z1) / 2 + 0.014, y + r * 0.9, r * 0.55, 3, { seg: 10 });
    for (const z of [z0 + 0.03, z1 - 0.03]) this.box(z - 0.011, y - r - 0.024, z + 0.011, y - r * 0.4, 0.026, 3, 0, 0.002);
  }
  iron(zr: number, zf: number, y: number, h: number) {
    this.prof([[zf - 0.012, y], [zf + 0.012, y], [zf + 0.004, y + h], [zf - 0.004, y + h]], 0.008, 3, 0, 0.001);
    for (const x of [-0.009, 0.009]) this.box(zr - 0.008, y, zr + 0.008, y + h * 0.9, 0.006, 3, x, 0.001);
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Recipe = (s: Smith) => Omit<WeaponModel, "geometry" | "mag">;

const RECIPES: Record<string, Recipe> = {
  facao(s) {
    s.prof([[0.045, 0.017], [0.3, 0.032], [0.43, 0.036], [0.485, 0.012], [0.46, -0.024], [0.3, -0.022], [0.05, -0.014]], 0.005, 2, 0, 0.0018);
    s.prof([[0.09, 0.014], [0.32, 0.024], [0.32, 0.019], [0.09, 0.009]], 0.0065, 3, 0, 0.001);
    s.prof([[-0.115, -0.022], [-0.095, 0.016], [0.045, 0.018], [0.045, -0.016], [-0.08, -0.014]], 0.026, 1, 0, 0.007);
    for (const z of [-0.07, -0.02, 0.022]) s.rod([-0.0145, 0.001, z], [0.0145, 0.001, z], 0.004, 4);
    s.box(0.043, -0.026, 0.053, 0.028, 0.03, 3, 0, 0.002);
    return { muzzle: V(0, 0, 0.45), fore: V(0, 0, 0), vertical: false, magAt: V(0, 0, 0), hold: "branca" };
  },
  tico(s) {
    s.box(-0.062, 0.03, 0.128, 0.068, 0.03, 0, 0, 0.005);
    s.box(-0.052, 0.01, 0.115, 0.031, 0.027, 3, 0, 0.003);
    for (let i = 0; i < 5; i++) s.box(-0.054 + i * 0.008, 0.035, -0.05 + i * 0.008, 0.064, 0.032, 3, 0, 0.001);
    s.prof([[-0.04, 0.02], [0.012, 0.02], [-0.008, -0.092], [-0.06, -0.086]], 0.031, 1, 0, 0.007);
    s.prof([[0.012, 0.012], [0.068, 0.012], [0.062, -0.022], [0.02, -0.024], [0.02, -0.017], [0.056, -0.015], [0.06, 0.005], [0.012, 0.005]], 0.012, 3, 0, 0.002);
    s.tube(0.126, 0.136, 0.05, 0.008, 3);
    s.iron(-0.052, 0.115, 0.067, 0.009);
    s.box(0.03, 0.014, 0.09, 0.026, 0.029, 4, 0, 0.002);
    s.mag(() => s.prof([[-0.052, -0.08], [-0.012, -0.085], [-0.014, -0.1], [-0.058, -0.095]], 0.029, 3, 0, 0.003));
    return { muzzle: V(0, 0.05, 0.14), fore: V(0, -0.02, 0.02), vertical: false, magAt: V(0, -0.09, -0.03), hold: "curta" };
  },
  juriti(s) {
    s.prof([[-0.055, 0.03], [-0.035, 0.075], [0.075, 0.075], [0.075, 0.005], [-0.02, 0.0]], 0.026, 0, 0, 0.004);
    s.tube(-0.002, 0.055, 0.04, 0.0265, 2, { seg: 12 });
    for (let i = 0; i < 6; i++) s.tube(0.0, 0.056, 0.04 + Math.sin(i * 1.047) * 0.0175, 0.0062, 3, { x: Math.cos(i * 1.047) * 0.0175, seg: 8 });
    s.tube(0.07, 0.215, 0.052, 0.0125, 0, { seg: 14 });
    s.box(0.07, 0.062, 0.21, 0.074, 0.01, 0, 0, 0.002);
    s.box(0.07, 0.026, 0.18, 0.042, 0.014, 0, 0, 0.003);
    s.tube(0.2145, 0.2165, 0.052, 0.0075, 3);
    s.prof([[0.195, 0.072], [0.21, 0.072], [0.205, 0.088], [0.198, 0.088]], 0.005, 4, 0, 0.001);
    s.prof([[-0.05, 0.05], [-0.038, 0.072], [-0.055, 0.092], [-0.068, 0.082]], 0.009, 3, 0, 0.002);
    s.prof([[-0.05, 0.034], [-0.004, 0.012], [-0.012, -0.045], [-0.03, -0.096], [-0.076, -0.09], [-0.062, -0.03]], 0.031, 1, 0, 0.009);
    s.prof([[0.0, 0.008], [0.055, 0.008], [0.048, -0.024], [0.008, -0.026], [0.008, -0.02], [0.043, -0.018], [0.047, 0.002], [0.0, 0.002]], 0.01, 3, 0, 0.002);
    return { muzzle: V(0, 0.052, 0.22), fore: V(0, -0.02, 0.01), vertical: false, magAt: V(0, 0.04, 0.03), hold: "curta" };
  },
  marimbondo(s) {
    s.box(-0.085, 0.002, 0.2, 0.074, 0.046, 0, 0, 0.007);
    for (const z of [0.035, 0.075, 0.115]) s.box(z, 0.0, z + 0.018, 0.077, 0.049, 4, 0, 0.003);
    s.rod([-0.014, 0.058, -0.29], [-0.014, 0.058, -0.08], 0.006, 3);
    s.rod([0.014, 0.058, -0.29], [0.014, 0.058, -0.08], 0.006, 3);
    s.prof([[-0.305, 0.075], [-0.285, 0.075], [-0.285, -0.05], [-0.31, -0.055]], 0.034, 3, 0, 0.005);
    s.grip(1);
    s.tube(0.2, 0.305, 0.04, 0.0205, 3, { seg: 12 });
    for (const z of [0.225, 0.25, 0.275]) s.tube(z, z + 0.008, 0.04, 0.0225, 2, { seg: 12 });
    s.tube(0.305, 0.345, 0.04, 0.0095, 3);
    s.prof([[0.13, 0.006], [0.175, 0.006], [0.166, -0.085], [0.136, -0.085]], 0.03, 1, 0, 0.007);
    s.iron(-0.05, 0.18, 0.073, 0.02);
    s.mag(() => s.box(-0.027, -0.215, 0.01, -0.09, 0.024, 3, 0, 0.004));
    return { muzzle: V(0, 0.04, 0.35), fore: V(0, -0.035, 0.152), vertical: true, magAt: V(0, -0.16, -0.01), hold: "longa" };
  },
  sagui(s) {
    s.prof([[-0.105, 0.075], [0.2, 0.078], [0.235, 0.055], [0.235, 0.015], [0.1, 0.0], [-0.105, 0.002]], 0.043, 0, 0, 0.007);
    s.box(0.12, -0.003, 0.25, 0.045, 0.051, 1, 0, 0.008);
    for (const z of [0.14, 0.17, 0.2]) s.box(z, 0.004, z + 0.012, 0.038, 0.053, 3, 0, 0.001);
    s.prof([[-0.1, 0.07], [-0.3, 0.06], [-0.3, 0.042], [-0.1, 0.05]], 0.022, 1, 0, 0.004);
    s.prof([[-0.11, 0.02], [-0.29, -0.045], [-0.285, -0.06], [-0.1, 0.002]], 0.018, 1, 0, 0.004);
    s.prof([[-0.29, 0.068], [-0.318, 0.066], [-0.325, -0.07], [-0.295, -0.07]], 0.036, 3, 0, 0.006);
    s.grip(1);
    s.tube(0.235, 0.335, 0.042, 0.0115, 3);
    s.tube(0.32, 0.35, 0.042, 0.016, 3, { seg: 10 });
    s.box(-0.02, 0.078, 0.075, 0.088, 0.024, 3, 0, 0.002);
    s.prof([[0.0, 0.088], [0.05, 0.088], [0.05, 0.128], [0.036, 0.133], [0.0, 0.1]], 0.036, 3, 0, 0.004);
    s.box(0.0505, 0.096, 0.052, 0.124, 0.024, 4, 0, 0);
    s.mag(() => s.prof([[0.062, 0.0], [0.106, 0.0], [0.122, -0.085], [0.118, -0.17], [0.077, -0.172], [0.08, -0.088]], 0.025, 2, 0, 0.004));
    return { muzzle: V(0, 0.042, 0.355), fore: V(0, -0.002, 0.185), vertical: false, magAt: V(0, -0.09, 0.09), hold: "longa" };
  },
  jararaca(s) {
    s.box(-0.125, 0.004, 0.175, 0.075, 0.042, 0, 0, 0.006);
    s.prof([[-0.12, 0.074], [0.09, 0.074], [0.08, 0.094], [-0.1, 0.092]], 0.034, 0, 0, 0.006);
    s.prof([[-0.12, 0.072], [-0.2, 0.056], [-0.375, 0.05], [-0.395, -0.062], [-0.36, -0.066], [-0.21, -0.014], [-0.12, 0.004]], 0.037, 1, 0, 0.009);
    s.box(-0.4, -0.066, -0.388, 0.052, 0.036, 3, 0, 0.003);
    s.grip(1);
    s.prof([[0.172, 0.004], [0.372, 0.012], [0.372, 0.064], [0.172, 0.07]], 0.049, 1, 0, 0.01);
    for (const z of [0.21, 0.25, 0.29, 0.33]) s.box(z, 0.03, z + 0.022, 0.044, 0.052, 3, 0, 0.001);
    s.tube(0.16, 0.42, 0.085, 0.0115, 3);
    s.tube(0.37, 0.56, 0.046, 0.0092, 3);
    s.box(0.405, 0.04, 0.43, 0.095, 0.018, 3, 0, 0.003);
    s.tube(0.545, 0.6, 0.046, 0.0142, 3, { r1: 0.012, seg: 10 });
    s.iron(0.1, 0.5, 0.052, 0.062);
    s.box(0.03, 0.05, 0.06, 0.061, 0.018, 2, 0.026, 0.002);
    s.mag(() => s.prof([[0.056, 0.008], [0.118, 0.008], [0.142, -0.08], [0.176, -0.17], [0.124, -0.192], [0.09, -0.1]], 0.027, 2, 0, 0.005));
    return { muzzle: V(0, 0.046, 0.605), fore: V(0, 0.002, 0.275), vertical: false, magAt: V(0, -0.09, 0.12), hold: "longa" };
  },
  gaviao(s) {
    s.prof([[-0.3, 0.062], [-0.24, 0.086], [0.15, 0.092], [0.31, 0.07], [0.325, 0.02], [0.17, -0.004], [0.03, 0.004], [-0.075, -0.012], [-0.18, -0.052], [-0.3, -0.072]], 0.05, 0, 0, 0.012);
    s.prof([[-0.312, 0.06], [-0.296, 0.062], [-0.296, -0.07], [-0.312, -0.072]], 0.046, 3, 0, 0.004);
    s.prof([[-0.25, 0.04], [0.26, 0.05], [0.26, 0.038], [-0.25, 0.024]], 0.053, 4, 0, 0.002);
    s.box(-0.06, 0.09, 0.22, 0.102, 0.024, 3, 0, 0.002);
    s.tube(0.0, 0.12, 0.13, 0.0205, 3, { seg: 16 });
    s.tube(0.119, 0.1215, 0.13, 0.0165, 4, { seg: 16 });
    s.box(0.03, 0.1, 0.09, 0.118, 0.018, 3, 0, 0.002);
    s.grip(1);
    s.prof([[0.186, 0.002], [0.24, 0.006], [0.226, -0.084], [0.192, -0.084]], 0.03, 1, 0, 0.007);
    s.tube(0.32, 0.45, 0.046, 0.0098, 3);
    s.tube(0.425, 0.5, 0.046, 0.0165, 3, { seg: 12 });
    s.tube(0.455, 0.463, 0.046, 0.0178, 4, { seg: 12 });
    s.mag(() => s.prof([[-0.168, -0.03], [-0.106, -0.012], [-0.112, -0.168], [-0.17, -0.172]], 0.027, 3, 0, 0.005));
    return { muzzle: V(0, 0.046, 0.505), fore: V(0, -0.04, 0.212), vertical: true, magAt: V(0, -0.1, -0.14), hold: "longa" };
  },
  queixada(s) {
    s.prof([[-0.1, 0.004], [0.13, 0.004], [0.13, 0.066], [0.0, 0.08], [-0.09, 0.066]], 0.04, 2, 0, 0.006);
    s.prof([[-0.095, 0.064], [-0.17, 0.034], [-0.39, 0.036], [-0.405, -0.09], [-0.365, -0.092], [-0.2, -0.045], [-0.12, -0.052], [-0.06, 0.002]], 0.039, 1, 0, 0.011);
    s.box(-0.412, -0.092, -0.4, 0.038, 0.038, 4, 0, 0.004);
    s.prof([[-0.01, 0.008], [0.06, 0.008], [0.05, -0.03], [0.005, -0.032], [0.005, -0.025], [0.045, -0.023], [0.05, 0.001], [-0.01, 0.001]], 0.011, 3, 0, 0.002);
    s.tube(0.12, 0.64, 0.056, 0.0132, 3, { seg: 16 });
    s.tube(0.12, 0.53, 0.024, 0.0125, 3);
    s.box(0.515, 0.012, 0.535, 0.07, 0.022, 3, 0, 0.003);
    s.tube(0.25, 0.43, 0.024, 0.0265, 1, { seg: 12 });
    for (let i = 0; i < 6; i++) s.tube(0.268 + i * 0.026, 0.276 + i * 0.026, 0.024, 0.0278, 3, { seg: 12 });
    s.ball(0, 0.073, 0.62, 0.005, 4);
    s.prof([[0.0, 0.078], [0.085, 0.07], [0.085, 0.074], [0.0, 0.084]], 0.02, 3, 0, 0.001);
    return { muzzle: V(0, 0.056, 0.645), fore: V(0, 0.0, 0.34), vertical: false, magAt: V(0, 0.0, 0.08), hold: "longa" };
  },
  trovoada(s) {
    s.prof([[-0.13, 0.0], [0.19, 0.0], [0.23, 0.03], [0.23, 0.082], [-0.09, 0.088], [-0.13, 0.07]], 0.052, 0, 0, 0.008);
    s.prof([[-0.125, 0.07], [-0.33, 0.058], [-0.345, -0.062], [-0.3, -0.064], [-0.26, 0.0], [-0.125, 0.012]], 0.036, 1, 0, 0.008);
    s.grip(1);
    s.tube(0.23, 0.46, 0.05, 0.0175, 3, { seg: 14 });
    s.tube(0.225, 0.42, 0.05, 0.0265, 3, { seg: 8 });
    for (let i = 0; i < 4; i++) s.tube(0.245 + i * 0.045, 0.262 + i * 0.045, 0.05, 0.0285, 4, { seg: 8 });
    s.tube(0.44, 0.48, 0.05, 0.023, 3, { seg: 8 });
    s.box(0.2, -0.008, 0.33, 0.026, 0.042, 1, 0, 0.007);
    s.prof([[-0.05, 0.086], [0.12, 0.086], [0.12, 0.12], [0.1, 0.128], [-0.03, 0.128], [-0.05, 0.12], [-0.05, 0.112], [0.1, 0.112], [0.1, 0.096], [-0.05, 0.096]], 0.016, 3, 0, 0.003);
    s.mag(() => {
      s.tube(0.055, 0.125, -0.058, 0.068, 3, { seg: 18 });
      s.tube(0.124, 0.13, -0.058, 0.05, 2, { seg: 18 });
      s.tube(0.129, 0.133, -0.058, 0.016, 4, { seg: 10 });
    });
    return { muzzle: V(0, 0.05, 0.485), fore: V(0, -0.008, 0.265), vertical: false, magAt: V(0, -0.06, 0.09), hold: "longa" };
  },
  seriema(s) {
    s.box(-0.11, 0.004, 0.23, 0.072, 0.04, 0, 0, 0.006);
    s.prof([[-0.105, 0.07], [-0.36, 0.062], [-0.36, 0.04], [-0.11, 0.046]], 0.03, 1, 0, 0.007);
    s.prof([[-0.11, 0.024], [-0.35, -0.058], [-0.345, -0.08], [-0.1, 0.002]], 0.026, 1, 0, 0.006);
    s.prof([[-0.35, 0.068], [-0.385, 0.066], [-0.395, -0.084], [-0.352, -0.082]], 0.038, 1, 0, 0.007);
    s.box(-0.3, 0.06, -0.17, 0.084, 0.03, 1, 0, 0.008);
    s.grip(1);
    s.prof([[0.23, 0.006], [0.5, 0.018], [0.5, 0.058], [0.23, 0.07]], 0.044, 1, 0, 0.009);
    for (let i = 0; i < 5; i++) s.box(0.26 + i * 0.045, 0.032, 0.284 + i * 0.045, 0.045, 0.047, 3, 0, 0.001);
    s.tube(0.5, 0.75, 0.044, 0.0092, 3);
    s.tube(0.74, 0.8, 0.044, 0.0145, 3, { seg: 8 });
    s.box(-0.06, 0.072, 0.2, 0.081, 0.022, 3, 0, 0.002);
    s.scope(-0.01, 0.13, 0.122, 0.0175, 0.0265);
    s.mag(() => s.prof([[0.062, 0.006], [0.128, 0.006], [0.134, -0.095], [0.072, -0.1]], 0.026, 3, 0, 0.004));
    return { muzzle: V(0, 0.044, 0.805), fore: V(0, 0.0, 0.33), vertical: false, magAt: V(0, -0.05, 0.1), hold: "longa" };
  },
  harpia(s) {
    s.prof([[-0.13, 0.008], [0.25, 0.002], [0.29, 0.02], [0.29, 0.07], [0.05, 0.08], [-0.13, 0.076]], 0.046, 0, 0, 0.007);
    s.prof([[-0.125, 0.074], [-0.17, 0.056], [-0.39, 0.066], [-0.42, 0.06], [-0.425, -0.08], [-0.38, -0.086], [-0.24, -0.02], [-0.125, 0.006]], 0.042, 1, 0, 0.011);
    s.box(-0.345, 0.062, -0.2, 0.088, 0.034, 1, 0, 0.01);
    s.box(-0.436, -0.084, -0.42, 0.06, 0.04, 3, 0, 0.004);
    s.grip(1);
    s.prof([[0.28, 0.004], [0.52, 0.02], [0.52, 0.056], [0.28, 0.068]], 0.046, 1, 0, 0.01);
    s.tube(0.5, 0.86, 0.05, 0.0125, 3, { r1: 0.0105, seg: 14 });
    s.box(0.85, 0.032, 0.93, 0.068, 0.034, 3, 0, 0.006);
    for (const z of [0.865, 0.89, 0.912]) s.box(z, 0.038, z + 0.01, 0.062, 0.037, 2, 0, 0.001);
    s.rod([-0.02, 0.05, -0.02], [-0.062, 0.03, -0.035], 0.0055, 2);
    s.ball(-0.066, 0.027, -0.036, 0.0115, 2);
    for (const k of [-1, 1]) s.rod([k * 0.012, 0.012, 0.5], [k * 0.05, 0.0, 0.26], 0.006, 3);
    s.scope(-0.03, 0.15, 0.135, 0.02, 0.0335);
    // sulcos em forma de pena
    for (let i = 0; i < 4; i++) s.prof([[-0.36 + i * 0.04, -0.03 + i * 0.01], [-0.33 + i * 0.04, 0.03], [-0.322 + i * 0.04, 0.03], [-0.35 + i * 0.04, -0.03 + i * 0.01]], 0.0445, 4, 0, 0.001);
    s.mag(() => s.prof([[0.07, 0.004], [0.145, 0.004], [0.14, -0.07], [0.078, -0.074]], 0.03, 3, 0, 0.004));
    return { muzzle: V(0, 0.05, 0.935), fore: V(0, 0.0, 0.36), vertical: false, magAt: V(0, -0.03, 0.1), hold: "longa" };
  },
  tatu(s) {
    s.prof([[-0.14, 0.0], [0.2, 0.0], [0.2, 0.085], [0.1, 0.1], [-0.1, 0.096], [-0.14, 0.076]], 0.058, 0, 0, 0.008);
    s.prof([[-0.135, 0.074], [-0.35, 0.056], [-0.37, -0.075], [-0.32, -0.078], [-0.24, -0.01], [-0.135, 0.008]], 0.042, 1, 0, 0.01);
    s.grip(1);
    // couraça em placas, como o casco do tatu
    for (let i = 0; i < 6; i++) s.tube(0.19 + i * 0.044, 0.238 + i * 0.044, 0.048, 0.043 - i * 0.0028, i % 2 ? 4 : 0, { r1: 0.036 - i * 0.0028, seg: 12 });
    s.tube(0.44, 0.62, 0.048, 0.0115, 3);
    s.tube(0.6, 0.66, 0.048, 0.02, 3, { r1: 0.024, seg: 10 });
    s.rod([0, 0.1, 0.02], [0, 0.145, 0.05], 0.006, 3);
    s.rod([0, 0.145, 0.05], [0, 0.145, 0.16], 0.009, 1);
    s.rod([0, 0.145, 0.16], [0, 0.092, 0.18], 0.006, 3);
    for (const k of [-1, 1]) s.rod([k * 0.018, 0.018, 0.46], [k * 0.04, -0.012, 0.24], 0.0062, 3);
    s.iron(-0.08, 0.56, 0.055, 0.055);
    s.mag(() => {
      s.box(0.02, -0.165, 0.15, 0.0, 0.095, 3, -0.012, 0.01);
      s.box(0.035, -0.13, 0.135, -0.03, 0.098, 2, -0.012, 0.002);
    });
    return { muzzle: V(0, 0.048, 0.665), fore: V(0, 0.0, 0.3), vertical: false, magAt: V(0, -0.08, 0.085), hold: "longa" };
  },
};

const models = new Map<string, WeaponModel>();
const materials = new Map<string, THREE.Material>();

export function weaponModel(index: number, camoId: string): WeaponModel {
  const id = WEAPONS[index].id;
  const key = `${id}:${camoId}`;
  const hit = models.get(key);
  if (hit) return hit;
  const c = styleOf(CAMOS, camoId).colors;
  const pal = [c[0], c[1], c[2], 0x24262a, camoId === "arm_padrao" ? 0xd9a43a : c[2]].map((h) => new THREE.Color(h));
  const s = new Smith(pal);
  const info = RECIPES[id](s);
  const m: WeaponModel = { ...info, geometry: mergeGeometries(s.parts)!, mag: s.mags.length ? mergeGeometries(s.mags)! : null };
  models.set(key, m);
  return m;
}

/** Material de arma: aço com riscos discretos, ou entalhe de xilogravura. */
export function weaponMaterial(camoId: string, pbr: boolean): THREE.Material {
  const style = styleOf(CAMOS, camoId);
  const key = `${style.style}:${pbr}`;
  const hit = materials.get(key);
  if (hit) return hit;
  const n = 256;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2f2f2";
  g.fillRect(0, 0, n, n);
  if (style.style === "xilo") {
    g.fillStyle = "#17120e";
    for (let y = 0; y < n; y += 16) {
      for (let x = -8; x < n; x += 32) {
        g.beginPath();
        g.moveTo(x + ((y / 16) % 2) * 16, y + 4);
        g.quadraticCurveTo(x + 14 + ((y / 16) % 2) * 16, y - 3, x + 27 + ((y / 16) % 2) * 16, y + 5);
        g.quadraticCurveTo(x + 14 + ((y / 16) % 2) * 16, y + 3, x + ((y / 16) % 2) * 16, y + 4);
        g.fill();
      }
    }
  } else {
    for (let i = 0; i < 260; i++) {
      const v = Math.random();
      g.strokeStyle = v > 0.5 ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.12)";
      g.lineWidth = 0.7;
      const x = Math.random() * n;
      const y = Math.random() * n;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (Math.random() - 0.3) * 26, y + (Math.random() - 0.5) * 5);
      g.stroke();
    }
  }
  const map = canvasTexture(c, 2);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const m = pbr
    ? new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.46, metalness: style.style === "xilo" ? 0.05 : 0.42, envMapIntensity: 1.1 })
    : new THREE.MeshLambertMaterial({ map, vertexColors: true });
  materials.set(key, m);
  return m;
}
