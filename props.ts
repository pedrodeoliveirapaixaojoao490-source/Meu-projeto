import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CHUTES, styleOf } from "../../shared/catalog";
import { ITEM_INDEX, ITEMS } from "../../shared/items";
import type { LootNet } from "../../shared/protocol";
import { WEAPON_INDEX } from "../../shared/weapons";
import { weaponMaterial, weaponModel } from "./arsenal";
import { hex, inkBird, inkSun } from "./character/paint";
import { canvasTexture } from "./textures";

export const TIER_COLOR = [0xffffff, 0xe9dfc8, 0x5fa8d8, 0xd45f9a, 0xf4b62a];

function tint(g: THREE.BufferGeometry, col: number): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(col);
  const n = f.getAttribute("position").count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  f.setAttribute("color", new THREE.BufferAttribute(a, 3));
  if (!f.getAttribute("uv")) f.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return f;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: number) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, col: number, seg = 14) => tint(new THREE.CylinderGeometry(r1, r0, h, seg).translate(x, y, z), col);
const ball = (r: number, x: number, y: number, z: number, col: number, sy = 1) => tint(new THREE.SphereGeometry(r, 14, 9).scale(1, sy, 1).translate(x, y, z), col);

// --------------------------------------------------------------- paraquedas

const canopies = new Map<string, THREE.Material>();
let canopyGeo: THREE.BufferGeometry | null = null;
let linesGeo: THREE.BufferGeometry | null = null;

function canopyMaterial(id: string): THREE.Material {
  const hit = canopies.get(id);
  if (hit) return hit;
  const s = styleOf(CHUTES, id);
  const W = 512;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const col = s.colors.map(hex);
  g.fillStyle = col[0];
  g.fillRect(0, 0, W, H);
  const n = 9;
  if (s.style === "gomos") for (let i = 1; i < n; i += 2) {
    g.fillStyle = col[1];
    g.fillRect((i * W) / n, 0, W / n, H);
  }
  if (s.style === "fitas") for (let i = 0; i < n; i++) {
    g.fillStyle = col[i % col.length];
    g.fillRect((i * W) / n, 0, W / n, H);
  }
  if (s.style === "liso") {
    g.fillStyle = col[1];
    g.fillRect(0, H * 0.78, W, H * 0.12);
    inkSun(g, W / 2, H * 0.4, 34, col[1], col[0]);
  }
  if (s.style === "xilo") {
    g.fillStyle = col[1];
    for (let i = 0; i < 190; i++) g.fillRect(Math.random() * W, Math.random() * H, 10 + Math.random() * 26, 1.6);
    g.save();
    g.translate(W / 2, H * 0.46);
    g.scale(0.72, 1);
    inkBird(g, 0, 0, 205, col[1], col[0], col[2]);
    g.restore();
    g.fillRect(0, 0, W, 9);
    g.fillRect(0, H - 9, W, 9);
  }
  g.fillStyle = "rgba(0,0,0,0.2)";
  for (let i = 1; i < n; i++) g.fillRect((i * W) / n - 1, 0, 2.5, H);
  const m = new THREE.MeshLambertMaterial({ map: canvasTexture(c), side: THREE.DoubleSide, emissive: 0x3a3226, emissiveIntensity: 0.6 });
  canopies.set(id, m);
  return m;
}

/** Velame em arco com gomos e linhas até o tirante. */
export function createParachute(id: string, shadows: boolean): THREE.Group {
  if (!canopyGeo || !linesGeo) {
    const nx = 36;
    const nz = 7;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const at = (u: number, v: number): [number, number, number] => {
      const a = (u - 0.5) * 1.75;
      const puff = Math.abs(Math.sin(u * Math.PI * 9)) * 0.1 * Math.sin(Math.PI * Math.min(1, v * 1.15 + 0.1));
      const foil = Math.sin(Math.PI * Math.pow(v, 0.62)) * 0.34;
      const R = 3.5 + foil + puff;
      return [Math.sin(a) * R, Math.cos(a) * R + 0.9, 1.05 - v * 2.2];
    };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      pos.push(...at(i / nx, j / nz));
      uv.push(i / nx, 1 - j / nz);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1);
    }
    canopyGeo = new THREE.BufferGeometry();
    canopyGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    canopyGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    canopyGeo.setIndex(idx);
    canopyGeo.computeVertexNormals();
    const l: number[] = [];
    for (let i = 0; i <= 9; i++) for (const v of [0.06, 0.7]) {
      const u = i / 9;
      l.push(...at(u, v), u < 0.5 ? -0.24 : 0.24, 1.55, 0.02);
    }
    linesGeo = new THREE.BufferGeometry();
    linesGeo.setAttribute("position", new THREE.Float32BufferAttribute(l, 3));
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(canopyGeo, canopyMaterial(id));
  m.castShadow = shadows;
  g.add(m, new THREE.LineSegments(linesGeo, new THREE.LineBasicMaterial({ color: 0xe9dfc8, transparent: true, opacity: 0.75 })));
  return g;
}

// -------------------------------------------------------------------- avião

/** Cargueiro bimotor da ilha; as hélices ficam em `userData.props`. */
export function createPlane(): THREE.Group {
  const g = new THREE.Group();
  const paper = 0xefe3c6;
  const red = 0xd8452a;
  const ink = 0x2a2320;
  const prof = [[0, -10.4], [0.5, -10.1], [0.95, -8.6], [1.5, -5.2], [1.85, -1.5], [1.9, 3], [1.82, 6], [1.45, 8], [0.85, 9.2], [0.3, 9.75], [0, 9.8]];
  const hull = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 22).rotateX(Math.PI / 2);
  hull.scale(1, 1.08, 1);
  const parts: THREE.BufferGeometry[] = [tint(hull, paper)];
  const wing = (span: number, c0: number, c1: number, th: number, x: number, y: number, z: number, sweep: number, col: number) => {
    const s = new THREE.Shape([new THREE.Vector2(0, c0 / 2), new THREE.Vector2(span, c1 / 2 - sweep), new THREE.Vector2(span, -c1 / 2 - sweep), new THREE.Vector2(0, -c0 / 2)]);
    const e = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 1 }).rotateX(Math.PI / 2).translate(x, y + th / 2, z);
    return tint(e, col);
  };
  const mirror = (q: THREE.BufferGeometry) => {
    const c = q.clone().scale(-1, 1, 1);
    const p = c.getAttribute("position");
    const nn = c.getAttribute("normal");
    // inverte a ordem dos triângulos espelhados
    for (const a of [p, nn, c.getAttribute("color"), c.getAttribute("uv")] as THREE.BufferAttribute[]) {
      const s = a.itemSize;
      const arr = a.array as Float32Array;
      for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) {
        const t = arr[(i + 1) * s + k];
        arr[(i + 1) * s + k] = arr[(i + 2) * s + k];
        arr[(i + 2) * s + k] = t;
      }
    }
    return c;
  };
  for (const w of [wing(12.4, 3.5, 1.9, 0.3, 0.8, 1.75, 1.2, 0.9, paper), wing(2.6, 1.9, 1.9, 0.33, 10.7, 1.75, -0.1, 0.4, red), wing(4.6, 1.9, 1.1, 0.18, 0.3, 1, -8.9, 0.8, red)]) parts.push(w, mirror(w));
  const fin = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-9.9, 0.6), new THREE.Vector2(-6.8, 0.9), new THREE.Vector2(-8.6, 4.3), new THREE.Vector2(-10.1, 4.3)]), { depth: 0.2, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.05, bevelSegments: 1 });
  fin.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, 0.1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  parts.push(tint(fin, red));
  const props: THREE.Object3D[] = [];
  const blades = mergeGeometries([0, 1, 2].map((i) => tint(new THREE.BoxGeometry(0.2, 3.5, 0.07).translate(0, 0.02, 0).rotateZ((i * Math.PI) / 3), ink)))!;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const k of [-1, 1]) {
    parts.push(tint(new THREE.CapsuleGeometry(0.66, 2.7, 5, 14).rotateX(Math.PI / 2).translate(k * 4.4, 1.5, 2.6), paper), tint(new THREE.CylinderGeometry(0.69, 0.69, 0.4, 14).rotateX(Math.PI / 2).translate(k * 4.4, 1.5, 3.7), red));
    const p = new THREE.Group();
    p.add(new THREE.Mesh(blades, mat), new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), new THREE.MeshBasicMaterial({ color: 0x2a2320, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })));
    p.position.set(k * 4.4, 1.5, 4.75);
    g.add(p);
    props.push(p);
  }
  for (let i = 0; i < 6; i++) for (const k of [-1, 1]) parts.push(tint(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 12).rotateZ(Math.PI / 2).translate(k * 1.83, 0.55, 4.6 - i * 1.75), ink));
  parts.push(box(2.2, 0.66, 0.9, 0, 0.98, 8.05, ink), box(0.14, 3.94, 1, 0, 0, -0.6, red));
  const hullMesh = new THREE.Mesh(mergeGeometries(parts)!, mat);
  hullMesh.castShadow = true;
  g.add(hullMesh);
  // faixa com a ave da companhia
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const x = c.getContext("2d")!;
  inkBird(x, 128, 66, 78, "#2a2320", "#efe3c6", "#d8452a");
  const decal = new THREE.MeshLambertMaterial({ map: canvasTexture(c), transparent: true, side: THREE.DoubleSide });
  for (const k of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), decal);
    d.position.set(k * 1.93, -0.15, 1.6);
    d.rotation.y = (k * Math.PI) / 2;
    g.add(d);
  }
  g.userData.props = props;
  return g;
}

// -------------------------------------------------------- caixa de suprimentos

export function createCrate(): THREE.Group {
  const g = new THREE.Group();
  const parts = [box(1.7, 1.2, 1.2, 0, 0.62, 0, 0xc9512e), box(1.78, 0.14, 1.28, 0, 0.12, 0, 0x6b4226), box(1.78, 0.14, 1.28, 0, 1.14, 0, 0x6b4226), box(0.16, 1.24, 1.3, -0.55, 0.62, 0, 0xf0dfb8), box(0.16, 1.24, 1.3, 0.55, 0.62, 0, 0xf0dfb8), box(0.5, 0.32, 0.06, 0, 0.7, 0.62, 0xf4c542)];
  const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = true;
  g.add(m);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, 70, 12, 1, true).translate(0, 35, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: "varying float h; void main(){ h = position.y / 70.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying float h; void main(){ gl_FragColor = vec4(1.0, 0.42, 0.16, 0.34 * pow(1.0 - h, 1.6)); }",
  }));
  g.add(beam);
  g.userData.beam = beam;
  return g;
}

// --------------------------------------------------------------------- Seca

/** Muralha de poeira que delimita o Oásis. */
export function createZoneWall(noise: THREE.Texture): THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uNoise: { value: noise }, uTime: { value: 0 }, uR: { value: 100 } },
    vertexShader: /* glsl */ `
varying vec3 vP; varying vec3 vW;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
varying vec3 vP; varying vec3 vW;
uniform sampler2D uNoise; uniform float uTime, uR;
void main() {
  float a = atan(vP.x, vP.z) * uR;
  float y = vW.y;
  float n = texture2D(uNoise, vec2(a * 0.0046 + uTime * 0.012, y * 0.009 - uTime * 0.02)).r;
  float m = texture2D(uNoise, vec2(a * 0.021 - uTime * 0.03, y * 0.03 - uTime * 0.05)).g;
  float d = n * 0.72 + m * 0.4;
  float top = 1.0 - smoothstep(18.0, 120.0, y + (d - 0.5) * 60.0);
  float dist = length(cameraPosition - vW);
  float al = (0.24 + smoothstep(0.36, 0.74, d) * 0.72) * top;
  al += exp(-abs(y - texture2D(uNoise, vec2(a * 0.01, 0.0)).r * 3.0) * 0.3) * 0.22;
  al *= smoothstep(0.5, 9.0, dist) * 0.92;
  vec3 c = mix(vec3(0.72, 0.31, 0.1), vec3(0.98, 0.72, 0.36), d);
  gl_FragColor = vec4(c, clamp(al, 0.0, 0.9));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 170, 96, 1, true).translate(0, 60, 0), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

// ------------------------------------------------------------------ itens

function itemGeometry(id: string): { g: THREE.BufferGeometry; gun: boolean } {
  if (id in WEAPON_INDEX) {
    const m = weaponModel(WEAPON_INDEX[id], "arm_padrao");
    const g = (m.mag ? mergeGeometries([m.geometry, m.mag])! : m.geometry.clone()).rotateZ(Math.PI / 2 - 0.12).scale(1.2, 1.2, 1.2).translate(0, 0.09, -0.12);
    return { g, gun: true };
  }
  const ammo = (body: number, tip: number, n: number, len: number) => {
    const p = [box(0.3, 0.16, 0.2, 0, 0.08, 0, body), box(0.31, 0.04, 0.21, 0, 0.15, 0, 0x2a2320)];
    for (let i = 0; i < n; i++) p.push(cyl(0.018, 0.018, len, -0.11 + i * (0.22 / (n - 1)), 0.17 + len / 2, 0.02, 0xd9a43a, 7), cyl(0.018, 0.004, len * 0.5, -0.11 + i * (0.22 / (n - 1)), 0.17 + len * 1.25, 0.02, tip, 7));
    return mergeGeometries(p)!;
  };
  let g: THREE.BufferGeometry;
  switch (id) {
    case "mun_leve":
      g = ammo(0x4f7a9c, 0xb8683a, 6, 0.05);
      break;
    case "mun_media":
      g = ammo(0x5f7a3f, 0xb8683a, 5, 0.09);
      break;
    case "mun_pesada":
      g = ammo(0x8a3b2a, 0x2a2320, 4, 0.14);
      break;
    case "mun_cartucho":
      g = mergeGeometries([box(0.28, 0.14, 0.2, 0, 0.07, 0, 0xc7362b), ...[-0.08, 0, 0.08].flatMap((x) => [cyl(0.028, 0.028, 0.03, x, 0.155, 0, 0xd9a43a, 9), cyl(0.026, 0.026, 0.1, x, 0.215, 0, 0xc7362b, 9)])])!;
      break;
    case "rapadura":
      g = mergeGeometries([box(0.26, 0.1, 0.17, 0, 0.05, 0, 0xa8652c), box(0.2, 0.07, 0.13, 0.03, 0.135, 0.01, 0xb87434), box(0.27, 0.03, 0.05, 0, 0.09, 0, 0xf0dfb8)])!;
      break;
    case "coco":
      g = mergeGeometries([ball(0.15, 0, 0.14, 0, 0x5f9a3a, 1.05), cyl(0.09, 0.085, 0.02, 0, 0.285, 0, 0xf6f0dc), cyl(0.012, 0.012, 0.2, 0.03, 0.36, 0, 0xe0431f, 6)])!;
      break;
    case "kit":
      g = mergeGeometries([box(0.4, 0.24, 0.26, 0, 0.13, 0, 0xf3ead6), box(0.41, 0.03, 0.27, 0, 0.17, 0, 0x2f8a5a), box(0.05, 0.13, 0.275, 0, 0.1, 0, 0x2f8a5a), box(0.13, 0.05, 0.275, 0, 0.1, 0, 0x2f8a5a), box(0.16, 0.03, 0.03, 0, 0.29, 0, 0x2a2320)])!;
      break;
    case "granada":
      g = mergeGeometries([ball(0.095, 0, 0.1, 0, 0x4f6b3a, 1.15), cyl(0.032, 0.032, 0.06, 0, 0.225, 0, 0x8a8f91), box(0.03, 0.12, 0.02, 0.045, 0.19, 0, 0xb9bdc0), ball(0.024, -0.04, 0.24, 0, 0xe0431f)])!;
      break;
    case "poeira":
      g = mergeGeometries([cyl(0.068, 0.068, 0.2, 0, 0.1, 0, 0xc9a272), cyl(0.071, 0.071, 0.035, 0, 0.1, 0, 0xe0431f), cyl(0.03, 0.03, 0.05, 0, 0.225, 0, 0x8a8f91)])!;
      break;
    default: {
      const lv = Number(id.slice(-1));
      if (id.startsWith("colete")) {
        const c = [0xbfae86, 0x8a5a30, 0x3b4038][lv - 1];
        g = mergeGeometries([box(0.42, 0.4, 0.13, 0, 0.24, 0, c), box(0.46, 0.05, 0.15, 0, 0.13, 0, 0x2a2320), box(0.1, 0.12, 0.11, -0.13, 0.46, 0, c), box(0.1, 0.12, 0.11, 0.13, 0.46, 0, c), box(0.26, 0.2, 0.17, 0, 0.29, 0, lv === 3 ? 0x1f2320 : c)])!;
      } else {
        const c = [0xf0b52a, 0x5d6b52, 0x33382f][lv - 1];
        g = mergeGeometries([tint(new THREE.SphereGeometry(0.17, 18, 9, 0, 7, 0, 1.62).translate(0, 0.06, 0), c), cyl(0.185, 0.178, 0.03, 0, 0.055, 0.012, lv === 1 ? c : 0x1f1d1b, 18)])!;
      }
    }
  }
  return { g, gun: false };
}

/** Itens no chão, instanciados por tipo, com anel colorido pela raridade. */
export class LootView {
  readonly group = new THREE.Group();
  private readonly meshes: (THREE.InstancedMesh | null)[] = ITEMS.map(() => null);
  private readonly rings: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  private readonly plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  private static readonly CAP = 26;

  constructor(private readonly pbr: boolean) {
    const g = new THREE.RingGeometry(0.3, 0.44, 26).rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }), 140);
    this.rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(140 * 3), 3);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    this.group.add(this.rings);
  }

  update(loot: Map<number, LootNet>, x: number, z: number, range: number) {
    const counts = new Array<number>(ITEMS.length).fill(0);
    let r = 0;
    const r2 = range * range;
    for (const l of loot.values()) {
      const dx = l.x - x;
      const dz = l.z - z;
      if (dx * dx + dz * dz > r2) continue;
      let mesh = this.meshes[l.i];
      if (!mesh) {
        const { g, gun } = itemGeometry(ITEMS[l.i].id);
        mesh = new THREE.InstancedMesh(g, gun ? weaponMaterial("arm_padrao", this.pbr) : this.plain, LootView.CAP);
        mesh.frustumCulled = false;
        this.meshes[l.i] = mesh;
        this.group.add(mesh);
      }
      const k = counts[l.i];
      if (k >= LootView.CAP) continue;
      this.m.makeRotationY((l.id * 1.7) % 6.283).setPosition(l.x, l.y + 0.02, l.z);
      mesh.setMatrixAt(k, this.m);
      counts[l.i]++;
      if (r < 140 && ITEMS[l.i].kind !== "municao") {
        this.m.makeTranslation(l.x, l.y + 0.035, l.z);
        this.rings.setMatrixAt(r, this.m);
        this.rings.setColorAt(r, this.c.setHex(TIER_COLOR[ITEMS[l.i].tier]).multiplyScalar(0.7));
        r++;
      }
    }
    this.meshes.forEach((q, i) => {
      if (!q) return;
      q.count = counts[i];
      q.visible = counts[i] > 0;
      q.instanceMatrix.needsUpdate = true;
    });
    this.rings.count = r;
    this.rings.instanceMatrix.needsUpdate = true;
    this.rings.instanceColor!.needsUpdate = true;
  }
}

export function nadeMesh(item: string): THREE.Mesh {
  return new THREE.Mesh(itemGeometry(item).g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}
export const lootIndex = (id: string) => ITEM_INDEX[id];
