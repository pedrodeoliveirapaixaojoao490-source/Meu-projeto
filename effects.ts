import * as THREE from "three";
import { MAT } from "../../shared/world/kit";

const enum0 = { soft: 0, paper: 1, smoke: 2, flash: 3 } as const;
type Kind = keyof typeof enum0;

interface Bit {
  on: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  size: number; grow: number;
  rot: number; spin: number;
  grav: number; drag: number;
  kind: number;
  r: number; g: number; b: number;
  a: number;
  /** 0 mistura normal, 1 aditivo. */
  add: number;
}
interface Trace {
  t: number;
  len: number;
  a: THREE.Vector3;
  d: THREE.Vector3;
  q: THREE.Quaternion;
}

const DUST: Record<number, number> = {
  [MAT.plaster]: 0xe9e0cf, [MAT.brick]: 0xb8684a, [MAT.tile]: 0xb8684a, [MAT.wood]: 0xb08a5c, [MAT.metal]: 0xffd48a, [MAT.concrete]: 0xc9c2b3,
  [MAT.cobble]: 0xb8ab96, [MAT.floor]: 0xd8ccb6, [MAT.rock]: 0xa79a86, [MAT.bark]: 0x8a6a48, [MAT.plain]: 0xe4dccb, [MAT.grass]: 0xa9835a, [MAT.dirt]: 0xc08058, [MAT.sand]: 0xeadbb2,
};
const SCRAPS = [0xf0dfb8, 0xe0431f, 0xf4c542, 0x17120e, 0x2e5fa3, 0xf0dfb8];

/** Partículas, traçantes, marcas de bala e explosões em três chamadas de desenho. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly bits: Bit[] = [];
  private cursor = 0;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aDat: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly traces: Trace[] = [];
  private readonly lines: THREE.InstancedMesh;
  private readonly holes: THREE.InstancedMesh;
  private hole = 0;
  private readonly m = new THREE.Matrix4();
  private readonly s = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  constructor(noise: THREE.Texture, capacity: number) {
    for (let i = 0; i < capacity; i++) this.bits.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, grow: 0, rot: 0, spin: 0, grav: 0, drag: 0, kind: 0, r: 1, g: 1, b: 1, a: 1, add: 0 });
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.aDat = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute("ip", this.aPos);
    g.setAttribute("id", this.aDat);
    g.setAttribute("ic", this.aCol);
    g.instanceCount = 0;
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uNoise: { value: noise } },
      vertexShader: /* glsl */ `
attribute vec4 ip, id, ic;
varying vec2 vU; varying vec4 vC; varying vec2 vK; varying float vR;
void main() {
  vU = position.xy; vC = ic; vK = vec2(id.y, id.z); vR = ip.w;
  float c = cos(id.x), s = sin(id.x);
  vec4 mv = viewMatrix * vec4(ip.xyz, 1.0);
  vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  if (id.y > 0.5 && id.y < 1.5) p.x *= abs(cos(id.x * 2.7)) * 0.8 + 0.2;
  mv.xy += p * ip.w;
  mv.z += ip.w * 0.35;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vU; varying vec4 vC; varying vec2 vK; varying float vR;
uniform sampler2D uNoise;
void main() {
  float d = length(vU);
  float a;
  if (vK.x < 0.5) a = smoothstep(1.0, 0.15, d);
  else if (vK.x < 1.5) a = 1.0;
  else if (vK.x < 2.5) {
    float n = texture2D(uNoise, vU * 0.32 + vR * 0.21).r;
    a = smoothstep(1.0, 0.2, d + (n - 0.5) * 0.85) * (0.55 + n * 0.5);
  } else {
    float an = atan(vU.y, vU.x);
    a = smoothstep(1.0, 0.0, d * (1.55 - 0.75 * abs(cos(an * 2.5))));
    a = a * a + smoothstep(0.42, 0.0, d);
  }
  a *= vC.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vC.rgb * a, a * (1.0 - vK.y));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const pts = new THREE.Mesh(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 9;

    const lg = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    this.lines = new THREE.InstancedMesh(lg, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 48);
    this.lines.frustumCulled = false;
    this.lines.count = 0;
    this.lines.renderOrder = 8;

    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(16, 16, 1, 16, 16, 15);
    gr.addColorStop(0, "rgba(12,9,7,0.95)");
    gr.addColorStop(0.32, "rgba(20,15,12,0.85)");
    gr.addColorStop(0.5, "rgba(120,105,90,0.4)");
    gr.addColorStop(1, "rgba(120,105,90,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 32, 32);
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.13), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 56);
    this.holes.frustumCulled = false;
    this.holes.count = 0;
    this.group.add(pts, this.lines, this.holes);
  }

  private emit(kind: Kind, p: { x: number; y: number; z: number }, col: number, o: Partial<Bit>) {
    const n = this.bits.length;
    for (let i = 0; i < 24; i++) {
      this.cursor = (this.cursor + 1) % n;
      if (!this.bits[this.cursor].on) break;
    }
    const b = this.bits[this.cursor];
    const k = 1 / 255;
    b.on = true;
    b.x = p.x;
    b.y = p.y;
    b.z = p.z;
    b.vx = b.vy = b.vz = 0;
    b.life = 0;
    b.max = 0.5;
    b.size = 0.1;
    b.grow = 0;
    b.rot = Math.random() * 6.283;
    b.spin = 0;
    b.grav = 0;
    b.drag = 1;
    b.a = 1;
    b.add = 0;
    b.kind = enum0[kind];
    b.r = Math.pow(((col >> 16) & 255) * k, 2.2);
    b.g = Math.pow(((col >> 8) & 255) * k, 2.2);
    b.b = Math.pow((col & 255) * k, 2.2);
    Object.assign(b, o);
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3) {
    const d = this.v.subVectors(b, a);
    const len = d.length();
    if (len < 3 || this.traces.length >= 48) return;
    d.divideScalar(len);
    this.traces.push({ t: 0, len, a: a.clone(), d: d.clone(), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d) });
  }
  flash(p: THREE.Vector3, size: number) {
    this.emit("flash", p, 0xffe2a0, { max: 0.055, size: size * (0.85 + Math.random() * 0.4), add: 1, a: 1.6 });
    this.emit("soft", p, 0xff9a3c, { max: 0.07, size: size * 1.7, add: 1, a: 0.5 });
    this.emit("smoke", p, 0xcfc6b8, { max: 0.5, size: size * 0.4, grow: 1.1, a: 0.2, vy: 0.5 });
  }
  impact(p: THREE.Vector3, n: THREE.Vector3, mat: number) {
    const col = DUST[mat] ?? 0xcbbfa8;
    const metal = mat === MAT.metal;
    for (let i = 0; i < 6; i++) {
      this.emit("soft", p, col, {
        vx: n.x * 2.6 + (Math.random() - 0.5) * 3, vy: n.y * 2.6 + Math.random() * 2.4, vz: n.z * 2.6 + (Math.random() - 0.5) * 3,
        max: 0.22 + Math.random() * 0.3, size: metal ? 0.02 : 0.035, grav: 9, add: metal ? 1 : 0, a: metal ? 2 : 0.95,
      });
    }
    this.emit("smoke", p, col, { max: 0.6, size: 0.1, grow: 0.7, a: 0.45, vx: n.x * 0.9, vy: n.y * 0.9 + 0.2, vz: n.z * 0.9 });
    if (mat === MAT.grass || mat === MAT.sand) return;
    this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.m.compose(this.v.copy(p).addScaledVector(n, 0.012), this.q, this.s.setScalar(0.8 + Math.random() * 0.5));
    this.holes.setMatrixAt(this.hole, this.m);
    this.hole = (this.hole + 1) % 56;
    this.holes.count = Math.max(this.holes.count, this.hole || 56);
    this.holes.instanceMatrix.needsUpdate = true;
  }
  /** Acerto em jogador: respingo de tinta, sem sangue. */
  ink(p: { x: number; y: number; z: number }, head: boolean) {
    for (let i = 0; i < (head ? 11 : 7); i++) {
      this.emit("soft", p, i % 3 ? 0xc9341c : 0x2a1410, { vx: (Math.random() - 0.5) * 3.4, vy: Math.random() * 2.6, vz: (Math.random() - 0.5) * 3.4, max: 0.35 + Math.random() * 0.25, size: 0.03 + Math.random() * 0.03, grav: 10, a: 0.95 });
    }
  }
  /** Eliminação: o corpo solta uma rajada de papel picado. */
  scraps(p: { x: number; y: number; z: number }) {
    for (let i = 0; i < 34; i++) {
      this.emit("paper", { x: p.x + (Math.random() - 0.5) * 0.5, y: p.y + 0.5 + Math.random(), z: p.z + (Math.random() - 0.5) * 0.5 }, SCRAPS[i % SCRAPS.length], {
        vx: (Math.random() - 0.5) * 5, vy: 1.5 + Math.random() * 4.5, vz: (Math.random() - 0.5) * 5,
        max: 1.4 + Math.random() * 1.2, size: 0.03 + Math.random() * 0.04, grav: 4.6, drag: 1.7, spin: (Math.random() - 0.5) * 13,
      });
    }
  }
  dust(p: { x: number; y: number; z: number }, size: number, n = 1, col = 0xcaa67a) {
    for (let i = 0; i < n; i++) this.emit("smoke", { x: p.x + (Math.random() - 0.5) * size, y: p.y + 0.06, z: p.z + (Math.random() - 0.5) * size }, col, { max: 0.6 + Math.random() * 0.4, size: size * 0.4, grow: size * 0.9, a: 0.32, vy: 0.45, vx: (Math.random() - 0.5) * size * 2, vz: (Math.random() - 0.5) * size * 2, drag: 2 });
  }
  boom(p: { x: number; y: number; z: number }) {
    const c = { x: p.x, y: p.y + 0.5, z: p.z };
    this.emit("flash", c, 0xfff0c8, { max: 0.13, size: 5.2, add: 1, a: 2.2 });
    this.emit("soft", c, 0xff7a26, { max: 0.3, size: 3.2, grow: 9, add: 1, a: 1.3 });
    for (let i = 0; i < 12; i++) this.emit("smoke", c, i % 3 ? 0x4a3d33 : 0xff8a3a, { vx: (Math.random() - 0.5) * 9, vy: 1.5 + Math.random() * 5, vz: (Math.random() - 0.5) * 9, max: 1 + Math.random() * 0.9, size: 0.8 + Math.random() * 0.6, grow: 1.9, a: 0.75, drag: 2.6, spin: (Math.random() - 0.5) * 1.5 });
    for (let i = 0; i < 22; i++) this.emit("soft", c, i % 2 ? 0xffb45a : 0x6a4a30, { vx: (Math.random() - 0.5) * 17, vy: 3 + Math.random() * 9, vz: (Math.random() - 0.5) * 17, max: 0.6 + Math.random() * 0.6, size: 0.06, grav: 16, add: i % 2, a: 1.4 });
  }
  /** Cortina da bomba de poeira. */
  smoke(p: { x: number; y: number; z: number }) {
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * 6.283;
      const r = 0.6 + (i % 3) * 1.05;
      this.emit("smoke", { x: p.x + Math.cos(a) * 0.4, y: p.y + 0.5, z: p.z + Math.sin(a) * 0.4 }, i % 2 ? 0xd9b98c : 0xc9a272, { vx: Math.cos(a) * r * 2.2, vy: 0.55 + (i % 4) * 0.42, vz: Math.sin(a) * r * 2.2, max: 12 + Math.random() * 1.6, size: 0.7, grow: 0.95, a: 0.96, drag: 1.5, spin: (Math.random() - 0.5) * 0.3 });
    }
  }
  ember(p: { x: number; y: number; z: number }) {
    this.emit("soft", p, 0xffa34a, { max: 1.6 + Math.random(), size: 0.018 + Math.random() * 0.02, add: 1, a: 1.2, vx: 1.5 + Math.random() * 1.6, vy: (Math.random() - 0.3) * 0.8, vz: (Math.random() - 0.5) * 1.5, drag: 0.1 });
  }

  update(dt: number) {
    const P = this.aPos.array as Float32Array;
    const D = this.aDat.array as Float32Array;
    const C = this.aCol.array as Float32Array;
    let n = 0;
    for (const b of this.bits) {
      if (!b.on) continue;
      b.life += dt;
      if (b.life >= b.max) {
        b.on = false;
        continue;
      }
      const f = Math.exp(-b.drag * dt);
      b.vx *= f;
      b.vz *= f;
      b.vy = b.vy * f - b.grav * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rot += b.spin * dt;
      const t = b.life / b.max;
      const long = b.max > 6;
      const size = long ? b.size + b.grow * 2.6 * (1 - Math.exp(-b.life * 1.4)) : b.size + b.grow * b.life;
      const fade = long ? Math.min(1, b.life * 3) * Math.min(1, (b.max - b.life) / 2.5) : b.kind === 1 ? Math.min(1, (1 - t) * 4) : 1 - t * t;
      const o = n * 4;
      P[o] = b.x;
      P[o + 1] = b.y;
      P[o + 2] = b.z;
      P[o + 3] = size;
      D[o] = b.rot;
      D[o + 1] = b.kind;
      D[o + 2] = b.add;
      C[o] = b.r;
      C[o + 1] = b.g;
      C[o + 2] = b.b;
      C[o + 3] = b.a * fade;
      n++;
    }
    this.geo.instanceCount = n;
    for (const a of [this.aPos, this.aDat, this.aCol]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = n > 0;
    }

    let k = 0;
    for (let i = this.traces.length - 1; i >= 0; i--) {
      const t = this.traces[i];
      t.t += dt;
      const head = t.t * 420;
      const tail = Math.max(0, head - 13);
      if (tail >= t.len) {
        this.traces.splice(i, 1);
        continue;
      }
      const l = Math.min(head, t.len) - tail;
      this.m.compose(this.v.copy(t.a).addScaledVector(t.d, tail), t.q, this.s.set(0.015, 0.015, Math.max(0.1, l)));
      this.lines.setMatrixAt(k++, this.m);
    }
    this.lines.count = k;
    this.lines.instanceMatrix.needsUpdate = k > 0;
  }
}
