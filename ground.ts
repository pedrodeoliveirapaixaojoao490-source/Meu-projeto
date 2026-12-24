import * as THREE from "three";
import { clamp, lerp, noise2, smoothstep } from "../../shared/math";
import { CELL, CELLS, HALF, VERTS } from "../../shared/world/terrain";
import type { World } from "../../shared/world/world";
import type { Quality } from "./quality";
import { BUMP_GLSL } from "./structures";

const SPAN = 30;
const NC = CELLS / SPAN;
const SIZE = HALF * 2;

export interface GroundMaps {
  /** Pesos: terra, areia, pedra, concreto. */
  splat: THREE.DataTexture;
  /** Tom regional (RGB, neutro 0,5) e oclusão (A). */
  macro: THREE.DataTexture;
  heights: THREE.DataTexture;
  /** Mapa ilustrado para HUD e tela de mapa. */
  chart: HTMLCanvasElement;
}

function canvas(s: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = s;
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}

/** Pinta os mapas do terreno a partir do relevo, estradas, pátios e plantas. */
export function paintGround(world: World, S: number): GroundMaps {
  const t = world.terrain;
  const px = S / SIZE;
  const X = (v: number) => (v + HALF) * px;
  const [wc, w] = canvas(S);
  const [ac, a] = canvas(S);
  const [mc, m] = canvas(S);

  // base em baixa resolução, ampliada com suavização
  const [lc, l] = canvas(VERTS);
  const [nc, n] = canvas(VERTS);
  const li = l.createImageData(VERTS, VERTS);
  const ni = n.createImageData(VERTS, VERTS);
  for (let j = 0; j < VERTS; j++) {
    for (let i = 0; i < VERTS; i++) {
      const x = i * CELL - HALF;
      const z = j * CELL - HALF;
      const h = t.h[j * VERTS + i];
      const o = (j * VERTS + i) * 4;
      const dry = t.dry(x, z);
      const forest = t.forest(x, z);
      const patch = noise2(x / 34, z / 34, t.seed + 51);
      const sand = 1 - smoothstep(2.2, 4.4, h + patch * 0.9);
      const dirt = clamp(dry * 0.52 + smoothstep(0.15, 0.7, patch) * 0.42 - forest * 0.35, 0, 1) * (1 - sand);
      li.data[o] = dirt * 255;
      li.data[o + 1] = sand * 255;
      li.data[o + 2] = 0;
      li.data[o + 3] = 255;
      const v = 0.5 + noise2(x / 95, z / 95, t.seed + 61) * 0.09 + noise2(x / 21, z / 21, t.seed + 62) * 0.045;
      let r = v * lerp(1.24, 1.4, dry) * lerp(1, 0.7, forest);
      let g = v * lerp(1.0, 1.03, dry) * lerp(1, 0.88, forest);
      let b = v * lerp(1.06, 0.84, dry) * lerp(1, 0.78, forest);
      if (h > 22) {
        const k = smoothstep(22, 42, h) * 0.12;
        r += k;
        g += k;
        b += k;
      }
      ni.data[o] = clamp(r * 255, 0, 255);
      ni.data[o + 1] = clamp(g * 255, 0, 255);
      ni.data[o + 2] = clamp(b * 255, 0, 255);
      ni.data[o + 3] = 255;
    }
  }
  l.putImageData(li, 0, 0);
  n.putImageData(ni, 0, 0);
  const off = (0.5 * CELL * px) / 1;
  w.drawImage(lc, -off, -off, S + off * 2, S + off * 2);
  m.drawImage(nc, -off, -off, S + off * 2, S + off * 2);
  a.fillStyle = "rgb(0,255,0)";
  a.fillRect(0, 0, S, S);

  // pátios: terra e lavoura vão sob as estradas; calçamento, por cima
  const yards = (late: boolean) => {
  for (const p of world.layout.paving) {
    if ((p.kind === 0 || p.kind === 4) !== late) continue;
    const x = X(p.x0);
    const z = X(p.z0);
    const ww = (p.x1 - p.x0) * px;
    const hh = (p.z1 - p.z0) * px;
    if (p.kind === 0) {
      w.fillStyle = "rgb(0,0,255)";
      w.fillRect(x, z, ww, hh);
      m.fillStyle = "rgba(140,132,120,0.75)";
      m.fillRect(x, z, ww, hh);
    } else if (p.kind === 1) {
      w.fillStyle = "rgba(255,0,0,0.85)";
      w.fillRect(x, z, ww, hh);
    } else if (p.kind === 2) {
      w.fillStyle = "rgb(0,255,0)";
      w.fillRect(x, z, ww, hh);
      m.fillStyle = "rgb(176,184,205)";
      m.fillRect(x, z, ww, hh);
      m.strokeStyle = "rgb(150,130,110)";
      m.lineWidth = 1.6 * px;
      m.strokeRect(x, z, ww, hh);
    } else if (p.kind === 3) {
      w.fillStyle = "rgba(255,0,0,0.35)";
      w.fillRect(x, z, ww, hh);
      for (let q = 0; q < p.z1 - p.z0; q += 2.4) {
        w.fillStyle = "rgb(255,0,0)";
        w.fillRect(x, z + q * px, ww, 1.1 * px);
        m.fillStyle = "rgba(150,170,70,0.8)";
        m.fillRect(x, z + (q + 1.1) * px, ww, 1.3 * px);
      }
    } else {
      a.fillStyle = "rgb(255,255,0)";
      a.fillRect(x, z, ww, hh);
      m.fillStyle = "rgba(128,124,118,0.85)";
      m.fillRect(x, z, ww, hh);
    }
  }
  };
  yards(false);
  // estradas com borda gasta
  for (const pass of [0, 1]) {
    for (const r of t.roads) {
      w.lineJoin = w.lineCap = "round";
      w.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) w.lineTo(X(r.pts[i]), X(r.pts[i + 1]));
      if (r.paved) {
        w.strokeStyle = pass ? "rgb(0,0,255)" : "rgba(190,0,60,0.6)";
        w.lineWidth = (r.width + (pass ? 0 : 3)) * px;
      } else {
        w.strokeStyle = pass ? "rgb(255,0,0)" : "rgba(220,0,0,0.45)";
        w.lineWidth = (r.width - (pass ? 1.6 : -2)) * px;
      }
      w.stroke();
      if (pass) {
        m.lineJoin = m.lineCap = "round";
        m.beginPath();
        for (let i = 0; i < r.pts.length; i += 2) m.lineTo(X(r.pts[i]), X(r.pts[i + 1]));
        m.strokeStyle = r.paved ? "rgba(140,132,120,0.7)" : "rgba(146,134,118,0.7)";
        m.lineWidth = r.width * px;
        m.stroke();
      }
    }
  }
  yards(true);
  // oclusão: manchas suaves sob copas e junto às paredes
  const blob = (inner: number) => {
    const [c, g] = canvas(64);
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, `rgb(255,${inner},255)`);
    gr.addColorStop(0.55, `rgb(255,${(inner + 255) >> 1},255)`);
    gr.addColorStop(1, "rgb(255,255,255)");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  };
  const tree = blob(120);
  a.globalCompositeOperation = "multiply";
  for (const p of world.layout.plants) {
    if (p.k === 3 || p.k === 5) continue;
    const r = (p.k === 4 ? 1.5 : p.k === 2 ? 1.8 : 3.4) * p.s;
    a.drawImage(tree, X(p.x - r), X(p.z - r), r * 2 * px, r * 2 * px);
  }
  a.globalCompositeOperation = "source-over";
  for (const b of world.layout.buildings) {
    if (b.type === "area" || b.type === "sal" || b.type === "acampamento") continue;
    for (const [e, al] of [[2.4, 0.16], [1.6, 0.22], [0.9, 0.3]]) {
      a.fillStyle = `rgba(0,60,0,${al})`;
      a.fillRect(X(b.x - b.hx - e), X(b.z - b.hz - e), (b.hx + e) * 2 * px, (b.hz + e) * 2 * px);
    }
    if (b.type === "carro" || b.type === "conteiner") continue;
    a.fillStyle = "rgb(255,130,0)";
    a.fillRect(X(b.x - b.hx), X(b.z - b.hz), b.hx * 2 * px, b.hz * 2 * px);
  }

  const wd = w.getImageData(0, 0, S, S).data;
  const ad = a.getImageData(0, 0, S, S).data;
  const md = m.getImageData(0, 0, S, S).data;
  const splat = new Uint8Array(S * S * 4);
  const macro = new Uint8Array(S * S * 4);
  for (let i = 0; i < splat.length; i += 4) {
    splat[i] = wd[i];
    splat[i + 1] = wd[i + 1];
    splat[i + 2] = wd[i + 2];
    splat[i + 3] = ad[i];
    macro[i] = md[i];
    macro[i + 1] = md[i + 1];
    macro[i + 2] = md[i + 2];
    macro[i + 3] = ad[i + 1];
  }
  const half = new Uint16Array(VERTS * VERTS);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(t.h[i]);
  const heights = new THREE.DataTexture(half, VERTS, VERTS, THREE.RedFormat, THREE.HalfFloatType);
  heights.minFilter = heights.magFilter = THREE.LinearFilter;
  heights.needsUpdate = true;
  return { splat: dataTex(splat, S), macro: dataTex(macro, S), heights, chart: drawChart(world, splat, md, S) };
}

function dataTex(d: Uint8Array, s: number): THREE.DataTexture {
  const t = new THREE.DataTexture(d, s, s);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
}

/** Carta da ilha em tons de folheto impresso, com sombreamento de relevo. */
function drawChart(world: World, splat: Uint8Array, macro: Uint8ClampedArray, S: number): HTMLCanvasElement {
  const M = 768;
  const [c, g] = canvas(M);
  const img = g.createImageData(M, M);
  const t = world.terrain;
  const mix = (p: number[], q: number[], k: number) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const x = (i / M) * SIZE - HALF;
      const z = (j / M) * SIZE - HALF;
      const h = t.at(x, z);
      const o = (j * M + i) * 4;
      let col: number[];
      if (h < 0) col = mix([78, 160, 170], [32, 84, 116], clamp(-h / 8, 0, 1));
      else {
        const s = (Math.min(S - 1, ((j / M) * S) | 0) * S + Math.min(S - 1, ((i / M) * S) | 0)) * 4;
        const green = clamp((macro[s + 1] - macro[s]) / 24 + 0.35, 0, 1);
        col = mix([176, 170, 92], [104, 134, 70], green);
        col = mix(col, [208, 156, 96], (splat[s] / 255) * 0.75);
        col = mix(col, [240, 220, 170], splat[s + 1] / 255);
        col = mix(col, [226, 214, 190], Math.max(splat[s + 2], splat[s + 3]) / 255);
        const shade = (t.at(x - 3, z - 3) - t.at(x + 3, z + 3)) * 0.06;
        const k = clamp(1 + shade, 0.62, 1.3);
        col = [col[0] * k, col[1] * k, col[2] * k];
      }
      img.data[o] = col[0];
      img.data[o + 1] = col[1];
      img.data[o + 2] = col[2];
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const k = M / SIZE;
  g.fillStyle = "#2a1f18";
  for (const b of world.layout.buildings) {
    if (b.type === "area" || b.type === "sal" || b.type === "acampamento" || b.type === "carro") continue;
    g.fillRect((b.x - b.hx + HALF) * k, (b.z - b.hz + HALF) * k, b.hx * 2 * k, b.hz * 2 * k);
  }
  return c;
}

function groundMaterial(maps: GroundMaps, layers: THREE.DataArrayTexture, q: Quality): THREE.Material {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (s) => {
    s.uniforms.uLayers = { value: layers };
    s.uniforms.uSplat = { value: maps.splat };
    s.uniforms.uMacro = { value: maps.macro };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vW;\nvarying vec3 vNw;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position;\nvNw = normal;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform sampler2DArray uLayers;
uniform sampler2D uSplat;
uniform sampler2D uMacro;
varying vec3 vW;
varying vec3 vNw;
${BUMP_GLSL}
vec3 lay(float l, vec2 p, vec2 dx, vec2 dy, float k) { return textureGrad(uLayers, vec3(p * k, l), dx * k, dy * k).rgb; }`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
vec2 gp = vW.xz;
vec2 gx = dFdx(gp), gy = dFdy(gp);
vec4 sp = texture2D(uSplat, gp / ${SIZE.toFixed(1)} + 0.5);
vec4 mc = texture2D(uMacro, gp / ${SIZE.toFixed(1)} + 0.5);
float br = textureGrad(uLayers, vec3(gp * 0.041, 10.0), gx * 0.041, gy * 0.041).a - 0.5;
float wD = smoothstep(0.3, 0.7, sp.r + br * 0.7);
float wS = smoothstep(0.35, 0.65, sp.g + br * 0.5);
float wP = smoothstep(0.3, 0.7, sp.b + br * 0.35);
float wC = smoothstep(0.35, 0.65, sp.a);
float wR = smoothstep(0.17, 0.29, 1.0 - vNw.y + br * 0.12) * (1.0 - wC);
vec3 gc = mix(lay(11.0, gp, gx, gy, 0.31), lay(11.0, gp, gx, gy, 0.067), 0.42);
if (wD > 0.01) gc = mix(gc, mix(lay(12.0, gp, gx, gy, 0.22), lay(12.0, gp, gx, gy, 0.049), 0.35), wD);
if (wS > 0.01) gc = mix(gc, lay(13.0, gp, gx, gy, 0.24), wS);
if (wR > 0.01) gc = mix(gc, lay(8.0, vec2(gp.x + gp.y, vW.y * 1.4 + gp.y * 0.4), gx, gy, 0.2) * vec3(0.46, 0.39, 0.32), wR);
if (wP > 0.01) gc = mix(gc, lay(6.0, gp, gx, gy, 0.38) * vec3(0.43, 0.365, 0.29), wP);
if (wC > 0.01) gc = mix(gc, lay(5.0, gp, gx, gy, 0.3) * vec3(0.4, 0.375, 0.33), wC);
diffuseColor.rgb *= gc * mc.rgb * 2.0 * mix(0.45, 1.0, mc.a);
`,
      );
    if (q.bump) {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <normal_fragment_maps>",
        "float lum = dot(gc, vec3(0.333));\nnormal = bumpN(-vViewPosition, normal, vec2(dFdx(lum), dFdy(lum)) * 0.09, faceDirection);",
      );
    }
  };
  return m;
}

/** Terreno em 100 blocos com três níveis de detalhe e saia contra frestas. */
export class Ground {
  readonly group = new THREE.Group();
  readonly material: THREE.Material;
  private readonly chunks: { x: number; z: number; lods: THREE.Mesh[] }[] = [];

  constructor(world: World, readonly maps: GroundMaps, layers: THREE.DataArrayTexture, private readonly q: Quality) {
    this.material = groundMaterial(maps, layers, q);
    const h = world.terrain.h;
    const idx = [1, 2, 5].map(gridIndex);
    const W = SPAN + 1;
    for (let cj = 0; cj < NC; cj++) {
      for (let ci = 0; ci < NC; ci++) {
        const pos = new Float32Array((W * W + W * 4) * 3);
        const nrm = new Int8Array((W * W + W * 4) * 4);
        let top = -99;
        const put = (o: number, i: number, j: number, drop: number) => {
          const gi = ci * SPAN + i;
          const gj = cj * SPAN + j;
          const y = h[gj * VERTS + gi];
          top = Math.max(top, y);
          pos[o * 3] = gi * CELL - HALF;
          pos[o * 3 + 1] = y - drop;
          pos[o * 3 + 2] = gj * CELL - HALF;
          const l = h[gj * VERTS + Math.max(0, gi - 1)];
          const r = h[gj * VERTS + Math.min(CELLS, gi + 1)];
          const u = h[Math.max(0, gj - 1) * VERTS + gi];
          const d = h[Math.min(CELLS, gj + 1) * VERTS + gi];
          const nx = l - r;
          const nz = u - d;
          const k = 127 / Math.sqrt(nx * nx + nz * nz + 4 * CELL * CELL);
          nrm[o * 4] = nx * k;
          nrm[o * 4 + 1] = 2 * CELL * k;
          nrm[o * 4 + 2] = nz * k;
        };
        for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) put(j * W + i, i, j, 0);
        for (let k = 0; k < W; k++) {
          put(W * W + k, k, 0, 5);
          put(W * W + W + k, k, SPAN, 5);
          put(W * W + W * 2 + k, 0, k, 5);
          put(W * W + W * 3 + k, SPAN, k, 5);
        }
        // fundo do mar profundo nunca aparece sob a água
        if (top < -5) continue;
        const pa = new THREE.BufferAttribute(pos, 3);
        const na = new THREE.BufferAttribute(nrm, 4, true);
        const lods = idx.map((ix) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", pa);
          g.setAttribute("normal", na);
          g.setIndex(ix);
          g.computeBoundingSphere();
          const m = new THREE.Mesh(g, this.material);
          m.receiveShadow = q.shadow > 0;
          m.matrixAutoUpdate = false;
          m.visible = false;
          this.group.add(m);
          return m;
        });
        this.chunks.push({ x: (ci + 0.5) * SPAN * CELL - HALF, z: (cj + 0.5) * SPAN * CELL - HALF, lods });
      }
    }
  }

  update(eye: THREE.Vector3) {
    const [near, mid] = this.q.lod;
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(c.x - eye.x), Math.abs(c.z - eye.z)) - 60 + Math.max(0, eye.y - 40) * 0.7;
      const k = d < near ? 0 : d < mid ? 1 : 2;
      for (let i = 0; i < 3; i++) c.lods[i].visible = i === k;
    }
  }
}

function gridIndex(step: number): THREE.BufferAttribute {
  const W = SPAN + 1;
  const out: number[] = [];
  for (let j = 0; j < SPAN; j += step) {
    for (let i = 0; i < SPAN; i += step) {
      const a = j * W + i;
      const b = a + step;
      const c = a + step * W;
      const d = c + step;
      out.push(a, c, b, b, c, d);
    }
  }
  const main = [(k: number) => k, (k: number) => SPAN * W + k, (k: number) => k * W, (k: number) => k * W + SPAN];
  for (let s = 0; s < 4; s++) {
    for (let k = 0; k < SPAN; k += step) {
      const a = main[s](k);
      const b = main[s](k + step);
      const c = W * W + s * W + k;
      const d = c + step;
      out.push(a, b, c, b, d, c, a, c, b, b, c, d);
    }
  }
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}
