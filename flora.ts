import * as THREE from "three";
import { hash2, Rng } from "../../shared/math";
import { MAT } from "../../shared/world/kit";
import type { Plant } from "../../shared/world/layout";
import { HALF } from "../../shared/world/terrain";
import type { World } from "../../shared/world/world";
import type { GroundMaps } from "./ground";
import type { Quality } from "./quality";
import { cutoutTexture, TILE } from "./textures";

type Rect = [number, number, number, number];
/** Regiões do atlas (u, v, largura, altura) com origem no canto superior. */
const R = {
  leaf: [0, 0, 0.5, 0.5] as Rect,
  bloom: [0.5, 0, 0.5, 0.5] as Rect,
  frond: [0, 0.5, 0.5, 0.25] as Rect,
  farTree: [0.5, 0.5, 0.25, 0.25] as Rect,
  farPalm: [0.75, 0.5, 0.25, 0.25] as Rect,
  tuft: [0, 0.75, 0.25, 0.25] as Rect,
  farBloom: [0.25, 0.75, 0.25, 0.25] as Rect,
  bark: [0.5, 0.75, 0.12, 0.25] as Rect,
  cactus: [0.63, 0.75, 0.12, 0.25] as Rect,
  farCactus: [0.75, 0.75, 0.25, 0.25] as Rect,
};

// ----------------------------------------------------------------- atlas

function paintAtlas(S: number): THREE.DataTexture {
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const r = new Rng(77);
  const leaf = (x: number, y: number, len: number, wid: number, ang: number, fill: string, rib: string) => {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.45, -wid, len, 0);
    g.quadraticCurveTo(len * 0.45, wid, 0, 0);
    g.fill();
    g.strokeStyle = rib;
    g.lineWidth = Math.max(0.6, S / 1400);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.9, 0);
    g.stroke();
    g.restore();
  };
  const cluster = (rc: Rect, bloom: boolean) => {
    const s = rc[2] * S;
    const ox = rc[0] * S + s / 2;
    const oy = rc[1] * S + s / 2;
    const n = bloom ? 330 : 270;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      const a = r.next() * 6.283;
      const d = Math.sqrt(r.next()) * s * 0.41 * (0.72 + 0.28 * Math.sin(a * 5 + 1));
      const x = ox + Math.cos(a) * d;
      const y = oy + Math.sin(a) * d;
      const out = a + r.range(-0.9, 0.9);
      const top = 1 - (y - (oy - s / 2)) / s;
      if (bloom) {
        const l = 60 + k * 26 + top * 12;
        leaf(x, y, s * r.range(0.04, 0.075), s * 0.022, out, `hsl(48,14%,${l}%)`, "rgba(120,110,80,0.25)");
      } else {
        const l = 13 + k * 17 + top * 10 + r.range(-3, 4);
        leaf(x, y, s * r.range(0.07, 0.13), s * r.range(0.018, 0.03), out, `hsl(${r.range(82, 112)},${r.range(38, 56)}%,${l}%)`, `hsla(80,50%,${l + 14}%,0.5)`);
      }
    }
  };
  cluster(R.leaf, false);
  cluster(R.bloom, true);

  // folha de coqueiro
  {
    const [x0, y0, w, h] = R.frond.map((v) => v * S);
    const my = y0 + h / 2;
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const x = x0 + w * (0.03 + t * 0.93);
      const len = h * 0.47 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) + h * 0.05;
      for (const s of [-1, 1]) {
        const l = 20 + r.range(-4, 8) + t * 8;
        leaf(x, my, len, h * 0.032, s * r.range(0.72, 0.95), `hsl(${r.range(78, 100)},48%,${l}%)`, "rgba(210,220,120,0.25)");
      }
    }
    g.strokeStyle = "#8a8a48";
    g.lineWidth = h * 0.028;
    g.beginPath();
    g.moveTo(x0 + 2, my);
    g.lineTo(x0 + w * 0.97, my);
    g.stroke();
  }
  // cascas opacas
  const skin = (rc: Rect, fn: (u: number, v: number) => string) => {
    const [x0, y0, w, h] = rc.map((v) => v * S);
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      g.fillStyle = fn(x / w, y / h);
      g.fillRect(x0 + x, y0 + y, 2.5, 2.5);
    }
  };
  skin(R.bark, (u, v) => {
    const k = hash2(Math.floor(u * 17), Math.floor(v * 7 + hash2(Math.floor(u * 17), 0, 1) * 5), 3);
    const l = 24 + k * 16 + hash2((u * 90) | 0, (v * 90) | 0, 5) * 7;
    return `hsl(28,24%,${l}%)`;
  });
  skin(R.cactus, (u, v) => {
    const rib = Math.abs(((u * 8) % 1) - 0.5) * 2;
    const spine = rib < 0.18 && hash2((v * 40) | 0, (u * 8) | 0, 9) > 0.45;
    return spine ? "#d9d2a4" : `hsl(${104 + rib * 14},32%,${21 + rib * 15 + v * 4}%)`;
  });
  // tufo de capim
  {
    const [x0, y0, w, h] = R.tuft.map((v) => v * S);
    for (let i = 0; i < 26; i++) {
      const bx = x0 + w * r.range(0.24, 0.76);
      const tx = bx + w * r.range(-0.26, 0.26);
      const ty = y0 + h * r.range(0.05, 0.55);
      const gr = g.createLinearGradient(0, y0 + h, 0, ty);
      const l = r.range(24, 38);
      gr.addColorStop(0, `hsl(84,40%,${l * 0.62}%)`);
      gr.addColorStop(1, `hsl(${r.range(66, 92)},46%,${l + 8}%)`);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(bx - w * 0.018, y0 + h);
      g.quadraticCurveTo(bx, y0 + h * 0.5, tx, ty);
      g.quadraticCurveTo(bx + w * 0.03, y0 + h * 0.55, bx + w * 0.022, y0 + h);
      g.fill();
    }
  }
  // silhuetas distantes montadas com os próprios recortes
  const far = (rc: Rect, src: Rect) => {
    const [x0, y0, w, h] = rc.map((v) => v * S);
    g.fillStyle = "#4a3a2a";
    g.beginPath();
    g.moveTo(x0 + w * 0.46, y0 + h);
    g.lineTo(x0 + w * 0.48, y0 + h * 0.4);
    g.lineTo(x0 + w * 0.53, y0 + h * 0.4);
    g.lineTo(x0 + w * 0.55, y0 + h);
    g.fill();
    for (let i = 0; i < 26; i++) {
      const a = r.next() * 6.283;
      const d = Math.sqrt(r.next());
      const s = w * r.range(0.3, 0.42);
      const x = x0 + w / 2 + Math.cos(a) * d * w * 0.3;
      const y = y0 + h * 0.36 + Math.sin(a) * d * h * 0.22;
      g.drawImage(c, src[0] * S, src[1] * S, src[2] * S, src[3] * S, x - s / 2, y - s / 2, s, s);
    }
    g.globalCompositeOperation = "source-atop";
    const gr = g.createLinearGradient(0, y0, 0, y0 + h * 0.75);
    gr.addColorStop(0, "rgba(255,255,220,0.12)");
    gr.addColorStop(0.5, "rgba(0,0,0,0)");
    gr.addColorStop(1, "rgba(10,20,10,0.5)");
    g.fillStyle = gr;
    g.fillRect(x0, y0, w, h);
    g.globalCompositeOperation = "source-over";
  };
  far(R.farTree, R.leaf);
  far(R.farBloom, R.bloom);
  {
    const [x0, y0, w, h] = R.farPalm.map((v) => v * S);
    g.strokeStyle = "#6b5a44";
    g.lineWidth = w * 0.035;
    g.beginPath();
    g.moveTo(x0 + w * 0.46, y0 + h);
    g.quadraticCurveTo(x0 + w * 0.47, y0 + h * 0.6, x0 + w * 0.52, y0 + h * 0.3);
    g.stroke();
    const [fx, fy, fw, fh] = R.frond.map((v) => v * S);
    for (let i = 0; i < 11; i++) {
      g.save();
      g.translate(x0 + w * 0.52, y0 + h * 0.29);
      const a = -Math.PI * 1.08 + (i / 10) * Math.PI * 1.16;
      g.rotate(a + (Math.cos(a) > 0 ? 0.25 : -0.25));
      g.drawImage(c, fx, fy, fw, fh, 0, -h * 0.07, w * 0.44, h * 0.14);
      g.restore();
    }
  }
  {
    const [x0, y0, w, h] = R.farCactus.map((v) => v * S);
    g.strokeStyle = "#4f6b3c";
    g.lineCap = "round";
    g.lineWidth = w * 0.13;
    g.beginPath();
    g.moveTo(x0 + w * 0.5, y0 + h);
    g.lineTo(x0 + w * 0.5, y0 + h * 0.12);
    g.moveTo(x0 + w * 0.5, y0 + h * 0.62);
    g.quadraticCurveTo(x0 + w * 0.78, y0 + h * 0.66, x0 + w * 0.77, y0 + h * 0.3);
    g.moveTo(x0 + w * 0.5, y0 + h * 0.72);
    g.quadraticCurveTo(x0 + w * 0.24, y0 + h * 0.74, x0 + w * 0.25, y0 + h * 0.42);
    g.stroke();
    g.strokeStyle = "rgba(20,35,16,0.35)";
    g.lineWidth = w * 0.03;
    g.stroke();
  }
  return cutoutTexture(c, (u, v) => (u > 0.5 && v < 0.5 ? [226, 218, 190] : u > 0.25 && u < 0.5 && v > 0.75 ? [210, 202, 176] : [62, 86, 34]), 2);
}

// ------------------------------------------------------------- geometrias

class Shape {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  vert(p: THREE.Vector3, n: THREE.Vector3, rc: Rect, u: number, v: number, l: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    // meio texel de folga para não vazar da região
    const e = 0.004;
    this.uv.push(rc[0] + e + (rc[2] - e * 2) * u, 1 - (rc[1] + e + (rc[3] - e * 2) * (1 - v)));
    this.col.push(l, l, l);
    return this.pos.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }
  /** Cartão de folhas com normal própria e normais de sombreamento esféricas. */
  card(c: THREE.Vector3, dir: THREE.Vector3, roll: number, w: number, h: number, rc: Rect, center: THREE.Vector3, light: (y: THREE.Vector3) => number) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
    const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
      const p = new THREE.Vector3((x * w) / 2, (y * h) / 2, 0).applyQuaternion(q).add(c);
      const n = p.clone().sub(center).normalize().add(new THREE.Vector3(0, 0.45, 0)).normalize();
      return this.vert(p, n, rc, (x + 1) / 2, (y + 1) / 2, light(p));
    });
    this.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  /** Tubo por pontos [x, y, z, raio]. */
  tube(pts: number[][], seg: number, rc: Rect, vRep: number, light = 1, star = 0) {
    const rows: number[][] = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), t);
      const row: number[] = [];
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2;
        const rr = p[3] * (star && k % 2 ? 1 - star : 1);
        const n = new THREE.Vector3(Math.sin(an), 0, Math.cos(an)).applyQuaternion(q);
        const v = ((i / (pts.length - 1)) * vRep) % 1.0001;
        row.push(this.vert(new THREE.Vector3(p[0], p[1], p[2]).addScaledVector(n, rr), n, rc, k / seg, v, light * (0.72 + 0.28 * Math.min(1, i / 2))));
      }
      rows.push(row);
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) this.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function broadleaf(seed: number, rc: Rect, tall: number, rich: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const s = new Shape();
  const top = 3 * tall;
  s.tube([[0, -0.4, 0, 0.36], [0.04, 0.5, 0.02, 0.25], [0.14, 1.8 * tall, -0.05, 0.2], [0.1, top, 0.04, 0.15], [0.05, top + 1.2, 0, 0.07]], 7, R.bark, 2);
  for (const [x, y, z] of [[1.3, 1.5, 0.5], [-1.25, 1.35, -0.4], [0.2, 1.6, -1.2]]) {
    s.tube([[0.12, top - 0.7, 0, 0.13], [x * 0.55, top + y * 0.4, z * 0.55, 0.09], [x, top + y, z, 0.04]], 5, R.bark, 1);
  }
  const mid = v3(0, top + 1.1, 0);
  const light = (p: THREE.Vector3) => 0.52 + 0.5 * THREE.MathUtils.clamp((p.y - top + 0.2) / 3.2, 0, 1) + r.range(-0.05, 0.05);
  const blobs: [THREE.Vector3, number, number, number][] = [
    [v3(0, top + 1.75, 0), 1.75, 1.25, 11],
    [v3(1.45, top + 1.15, 0.6), 1.3, 0.9, 7],
    [v3(-1.4, top + 1.05, -0.45), 1.35, 0.95, 7],
    [v3(0.15, top + 1.1, -1.5), 1.25, 0.9, 6],
    [v3(-0.2, top + 1.25, 1.45), 1.2, 0.85, 5],
  ];
  for (const [c, rh, rv, n] of blobs) {
    for (let i = 0; i < Math.round(n * rich); i++) {
      const a = r.next() * 6.283;
      const y = r.range(-0.75, 1);
      const k = Math.sqrt(1 - Math.min(1, y * y) * 0.9);
      const u = v3(Math.cos(a) * k, y, Math.sin(a) * k);
      const p = c.clone().add(v3(u.x * rh * 0.7, u.y * rv * 0.72, u.z * rh * 0.7));
      const dir = u.add(v3(r.range(-0.8, 0.8), r.range(-0.5, 0.8), r.range(-0.8, 0.8)));
      const w = r.range(1.75, 2.5);
      s.card(p, dir, r.next() * 6.283, w, w, rc, mid, light);
    }
  }
  return s.geometry();
}

function palm(): THREE.BufferGeometry {
  const r = new Rng(5);
  const s = new Shape();
  s.tube([[0, -0.3, 0, 0.24], [0.05, 0.4, 0, 0.17], [0.22, 2, 0, 0.145], [0.5, 3.7, 0.05, 0.13], [0.86, 5.3, 0.08, 0.12], [1.05, 6.1, 0.1, 0.13]], 7, R.bark, 4, 1.35);
  const o = v3(1.05, 6.05, 0.1);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * 6.283 + r.range(-0.15, 0.15);
    const len = r.range(2.5, 3.1);
    const lift = i % 2 ? 0.95 : 0.45;
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-dir.z, 0, dir.x);
    const rows: number[][] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const c = o.clone().addScaledVector(dir, len * t * (1 - t * 0.18)).add(v3(0, lift * t * 1.7 - 2.5 * t * t, 0));
      const w = 0.52;
      const n = v3(dir.x * 0.4 * t, 1, dir.z * 0.4 * t).normalize();
      rows.push([-1, 0, 1].map((q) => s.vert(c.clone().addScaledVector(side, q * w).add(v3(0, -Math.abs(q) * 0.2, 0)), n, R.frond, 0.02 + t * 0.96, (q + 1) / 2, 0.8 + 0.3 * t)));
    }
    for (let k = 0; k < 4; k++) for (let q = 0; q < 2; q++) s.quad(rows[k][q], rows[k][q + 1], rows[k + 1][q + 1], rows[k + 1][q]);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    const c = v3(1.05 + Math.cos(a) * 0.22, 5.85, 0.1 + Math.sin(a) * 0.22);
    s.tube([[c.x, c.y - 0.16, c.z, 0.03], [c.x, c.y - 0.08, c.z, 0.12], [c.x, c.y + 0.06, c.z, 0.12], [c.x, c.y + 0.14, c.z, 0.03]], 5, R.bark, 1, 0.9);
  }
  return s.geometry();
}

function cactus(): THREE.BufferGeometry {
  const s = new Shape();
  const col = (pts: number[][]) => s.tube(pts, 12, R.cactus, 1, 1.15, 0.2);
  col([[0, -0.3, 0, 0.24], [0, 1, 0, 0.27], [0, 2.4, 0, 0.25], [0, 3.3, 0, 0.2], [0, 3.5, 0, 0.02]]);
  col([[0.1, 1.15, 0, 0.13], [0.5, 1.2, 0.05, 0.17], [0.74, 1.6, 0.08, 0.18], [0.76, 2.6, 0.08, 0.16], [0.76, 2.78, 0.08, 0.02]]);
  col([[-0.1, 0.8, 0, 0.12], [-0.48, 0.86, -0.06, 0.16], [-0.68, 1.3, -0.08, 0.17], [-0.7, 2.1, -0.08, 0.15], [-0.7, 2.28, -0.08, 0.02]]);
  col([[0, 1.5, 0.1, 0.11], [0.03, 1.56, 0.45, 0.14], [0.05, 1.95, 0.6, 0.15], [0.05, 2.75, 0.6, 0.13], [0.05, 2.9, 0.6, 0.02]]);
  return s.geometry();
}

function bush(): THREE.BufferGeometry {
  const r = new Rng(91);
  const s = new Shape();
  const mid = v3(0, 0.1, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    const d = v3(Math.cos(a), r.range(0.1, 0.9), Math.sin(a));
    s.card(v3(Math.cos(a) * 0.34, 0.4 + r.range(0, 0.35), Math.sin(a) * 0.34), d, r.next() * 6.283, 1.25, 1.1, R.leaf, mid, (p) => 0.55 + Math.min(0.5, p.y * 0.5));
  }
  return s.geometry();
}

/** Silhueta distante: dois planos cruzados e uma copa horizontal para a vista aérea. */
function billboard(rc: Rect, w: number, h: number, topRc: Rect | null, topY: number, cx = 0): THREE.BufferGeometry {
  const s = new Shape();
  for (const a of [0.4, 0.4 + Math.PI / 2]) {
    const d = v3(Math.cos(a), 0, Math.sin(a));
    const ids = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, y]) => s.vert(v3(cx + (d.x * x * w) / 2, y * h - 0.15, (d.z * x * w) / 2), v3(d.x * x * 0.5, 0.75, d.z * x * 0.5).normalize(), rc, (x + 1) / 2, y, 0.72 + 0.28 * y));
    s.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  if (topRc) {
    const k = w * 0.46;
    const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => s.vert(v3(cx + x * k, topY, z * k), v3(0, 1, 0), topRc, (x + 1) / 2, (z + 1) / 2, 0.95));
    s.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  return s.geometry();
}

function rock(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute("position");
  const uv: number[] = [];
  const col: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const f = Math.sin(v.x * 3.1 + 1.2) * Math.cos(v.z * 2.7) * 0.16 + Math.sin(v.y * 4.3 + v.x * 2) * 0.09 + Math.sin(v.z * 7.1 + v.y * 5) * 0.035;
    v.multiplyScalar(1 + f);
    v.y = Math.max(-0.35, v.y * 0.86);
    if (v.y > 0.5) v.y = 0.5 + (v.y - 0.5) * 0.55;
    p.setXYZ(i, v.x, v.y, v.z);
    uv.push((v.x + v.z * 0.6) / TILE[MAT.rock] * 1.6, (v.y + v.z * 0.4) / TILE[MAT.rock] * 1.6);
    const l = 0.62 + 0.38 * THREE.MathUtils.clamp(v.y + 0.35, 0, 1);
    col.push(176 * l, 160 * l, 140 * l, MAT.rock);
  }
  g.computeVertexNormals();
  g.setAttribute("auv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("acol", new THREE.BufferAttribute(new Uint8Array(col), 4, true));
  return g;
}

// ------------------------------------------------------------------ flora

interface Species {
  items: Plant[];
  mats: Float32Array;
  cols: Float32Array;
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh | null;
  nearD: number;
  farD: number;
}

const BLOOM = [[0.98, 0.7, 0.05], [0.98, 0.7, 0.05], [0.98, 0.74, 0.1], [0.86, 0.3, 0.5], [0.55, 0.28, 0.72]];

/** Vegetação instanciada: poucas chamadas de desenho para milhares de plantas. */
export class Flora {
  readonly group = new THREE.Group();
  readonly uTime = { value: 0 };
  readonly atlas: THREE.DataTexture;
  private readonly species: Species[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private grass: THREE.Mesh | null = null;
  private readonly uEye = { value: new THREE.Vector3() };

  constructor(world: World, maps: GroundMaps, rockMat: THREE.Material, q: Quality) {
    this.atlas = paintAtlas(q.level === "baixo" ? 512 : 1024);
    const mat = this.leafMaterial(q);
    const shadows = q.shadow > 0;
    const make = (kind: number, near: THREE.BufferGeometry, far: THREE.BufferGeometry | null, material: THREE.Material, nearD: number, farD: number) => {
      const items = world.layout.plants.filter((p) => p.k === kind);
      const n = items.length;
      if (!n) return;
      const mats = new Float32Array(n * 16);
      const cols = new Float32Array(n * 3);
      const m = new THREE.Matrix4();
      const e = new THREE.Euler();
      const quat = new THREE.Quaternion();
      items.forEach((p, i) => {
        const tilt = kind === 5 ? 0.35 : 0.05;
        quat.setFromEuler(e.set((p.t - 0.5) * tilt, p.r, (((p.t * 7.3) % 1) - 0.5) * tilt));
        const sy = kind === 5 ? p.s * (0.7 + p.t * 0.5) : p.s * (0.92 + p.t * 0.16);
        m.compose(v3(p.x, p.y - (kind === 5 ? 0.12 * p.s : 0.05), p.z), quat, v3(p.s, sy, p.s));
        m.toArray(mats, i * 16);
        if (kind === 1) cols.set(BLOOM[Math.floor(p.t * BLOOM.length) % BLOOM.length], i * 3);
        else if (kind === 0 || kind === 4) {
          const dry = world.terrain.dry(p.x, p.z);
          cols.set([0.82 + p.t * 0.32 + dry * 0.35, 0.92 + (((p.t * 5) % 1) - 0.5) * 0.2 + dry * 0.05, 0.75 + (((p.t * 9) % 1) - 0.5) * 0.3], i * 3);
        } else cols.set([1, 1, 1], i * 3);
      });
      const inst = (g: THREE.BufferGeometry, cast: boolean) => {
        const im = new THREE.InstancedMesh(g, material, n);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.castShadow = cast && shadows;
        im.receiveShadow = shadows && kind === 5;
        im.count = 0;
        this.group.add(im);
        return im;
      };
      this.species.push({ items, mats, cols, near: inst(near, true), far: far ? inst(far, false) : null, nearD, farD });
    };
    const rich = q.level === "baixo" ? 0.62 : q.level === "medio" ? 0.85 : 1.1;
    make(0, broadleaf(3, R.leaf, 1, rich), billboard(R.farTree, 5.6, 6.6, R.leaf, 5), mat, q.treeNear, q.treeFar);
    make(1, broadleaf(8, R.bloom, 1.05, rich), billboard(R.farBloom, 5.6, 6.7, R.bloom, 5.1), mat, q.treeNear, q.treeFar);
    make(2, palm(), billboard(R.farPalm, 6.4, 8, null, 0, 0.5), mat, q.treeNear, q.treeFar);
    make(3, cactus(), billboard(R.farCactus, 2.4, 3.6, null, 0), mat, q.treeNear * 0.8, q.treeFar * 0.5);
    make(4, bush(), billboard(R.leaf, 1.5, 1.2, null, 0), mat, q.treeNear * 0.6, Math.min(q.treeFar, q.treeNear * 2.2));
    make(5, rock(), null, rockMat, q.treeFar * 0.6, 0);
    if (q.grass > 0) this.buildGrass(maps, q);
  }

  private leafMaterial(q: Quality): THREE.Material {
    const m = new THREE.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.uTime;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
  float sw = max(transformed.y - 1.0, 0.0);
  vec2 ip = instanceMatrix[3].xz;
  transformed.x += sin(uTime * 1.3 + ip.x * 0.31 + transformed.y * 0.7) * sw * 0.014;
  transformed.z += cos(uTime * 1.1 + ip.y * 0.27 + transformed.x * 0.9) * sw * 0.014;
#endif`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <map_fragment>",
          /* glsl */ `#include <map_fragment>
  // conserva a cobertura das folhas nos mips distantes
  vec2 lodUv = fwidth(vMapUv) * ${this.atlas.image.width.toFixed(1)};
  diffuseColor.a *= 1.0 + max(0.0, log2(max(lodUv.x, lodUv.y))) * 0.28;`,
        )
        // folhas finas: a luz atravessa, então a face de trás usa a mesma normal
        .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
    };
    m.alphaToCoverage = q.level === "alto" || q.level === "ultra";
    return m;
  }

  /** Capim que acompanha a câmera, posicionado e recortado inteiramente na GPU. */
  private buildGrass(maps: GroundMaps, q: Quality) {
    const n = q.grass;
    const S = q.grassRange * 2;
    const r = new Rng(12);
    const g = new THREE.InstancedBufferGeometry();
    const s = new Shape();
    for (const a of [0.3, 1.87]) {
      const d = v3(Math.cos(a), 0, Math.sin(a));
      const ids = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, y]) => s.vert(v3(d.x * x * 0.3, y * 0.4, d.z * x * 0.3), v3(0, 1, 0), R.tuft, (x + 1) / 2, y, 0.62 + 0.45 * y));
      s.quad(ids[0], ids[1], ids[2], ids[3]);
    }
    const base = s.geometry();
    g.index = base.index;
    for (const k of ["position", "normal", "uv", "color"]) g.setAttribute(k, base.getAttribute(k));
    const off = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) off.set([r.next() * S, r.next() * S, r.next() * 6.283, 0.65 + r.next() * 0.75], i * 4);
    g.setAttribute("off", new THREE.InstancedBufferAttribute(off, 4));
    g.instanceCount = n;
    const m = new THREE.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: this.uTime, uEye: this.uEye, uHeights: { value: maps.heights }, uSplat: { value: maps.splat }, uMacro: { value: maps.macro } });
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec4 off;\nuniform float uTime;\nuniform vec3 uEye;\nuniform sampler2D uHeights, uSplat, uMacro;\nvarying vec3 vTint;",
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
  vec2 c = mod(off.xy - uEye.xz, ${S.toFixed(1)}) - ${(S / 2).toFixed(1)};
  vec2 wp = uEye.xz + c;
  vec2 guv = wp / ${(HALF * 2).toFixed(1)} + 0.5;
  float hh = texture2D(uHeights, (guv * 300.0 + 0.5) / 301.0).r;
  vec4 sp = texture2D(uSplat, guv);
  vec4 mc = texture2D(uMacro, guv);
  float cover = 1.0 - smoothstep(0.12, 0.5, max(max(sp.r * 0.9, sp.g), max(sp.b, sp.a)));
  float edge = 1.0 - smoothstep(${(S * 0.36).toFixed(1)}, ${(S * 0.49).toFixed(1)}, length(c));
  float k = off.w * cover * edge * step(0.0, hh - 1.5);
  float cs = cos(off.z), sn = sin(off.z);
  vec3 transformed = vec3(position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs) * vec3(min(1.0, k * 2.0), k, min(1.0, k * 2.0));
  float wind = sin(uTime * 1.7 + wp.x * 0.35 + wp.y * 0.21) * 0.09 + sin(uTime * 3.1 + wp.x) * 0.03;
  transformed.xz += wind * position.y;
  transformed += vec3(wp.x, hh - 0.03, wp.y);
  vTint = mc.rgb * 2.0 * mix(0.55, 1.0, mc.a);`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vTint;")
        .replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb *= vTint * vec3(1.18, 1.12, 0.9);")
        .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.receiveShadow = q.shadow > 0;
    this.grass = mesh;
    this.group.add(mesh);
  }

  update(time: number, eye: THREE.Vector3, focus: THREE.Vector3) {
    this.uTime.value = time;
    this.uEye.value.copy(focus);
    if (this.grass) this.grass.visible = eye.y - focus.y < 40;
    if (this.last.distanceToSquared(eye) < 9) return;
    this.last.copy(eye);
    for (const s of this.species) {
      let a = 0;
      let b = 0;
      const n2 = s.nearD * s.nearD;
      const f2 = s.farD * s.farD;
      const na = s.near.instanceMatrix.array as Float32Array;
      const nc = s.near.instanceColor!.array as Float32Array;
      const fa = s.far?.instanceMatrix.array as Float32Array | undefined;
      const fc = s.far?.instanceColor!.array as Float32Array | undefined;
      for (let i = 0; i < s.items.length; i++) {
        const p = s.items[i];
        const dx = p.x - eye.x;
        const dy = p.y - eye.y;
        const dz = p.z - eye.z;
        const d = dx * dx + dy * dy + dz * dz;
        const m = i * 16;
        const c = i * 3;
        if (d < n2) {
          na.set(s.mats.subarray(m, m + 16), a * 16);
          nc.set(s.cols.subarray(c, c + 3), a * 3);
          a++;
        } else if (fa && fc && d < f2) {
          fa.set(s.mats.subarray(m, m + 16), b * 16);
          fc.set(s.cols.subarray(c, c + 3), b * 3);
          b++;
        }
      }
      for (const [im, n] of [[s.near, a], [s.far, b]] as const) {
        if (!im) continue;
        im.count = n;
        im.visible = n > 0;
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, n * 16);
        im.instanceMatrix.needsUpdate = true;
        im.instanceColor!.clearUpdateRanges();
        im.instanceColor!.addUpdateRange(0, n * 3);
        im.instanceColor!.needsUpdate = true;
      }
    }
  }
}
