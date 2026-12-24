import * as THREE from "three";
import type { OutfitDef } from "../../../shared/catalog";
import { Rng } from "../../../shared/math";
import { canvasTexture } from "../textures";

export type Rect = [number, number, number, number];
/** Regiões do atlas de personagem (x, y, largura, altura) a partir do topo. */
export const AT = {
  torso: [0, 0, 0.5, 0.5] as Rect,
  sleeve: [0.5, 0, 0.5, 0.25] as Rect,
  leg: [0.5, 0.25, 0.5, 0.25] as Rect,
  hips: [0, 0.5, 0.5, 0.125] as Rect,
  skin: [0.5, 0.5, 0.25, 0.25] as Rect,
  hair: [0.75, 0.5, 0.25, 0.25] as Rect,
  boot: [0, 0.625, 0.25, 0.25] as Rect,
  gear: [0.25, 0.625, 0.25, 0.25] as Rect,
  eye: [0.5, 0.75, 0.125, 0.125] as Rect,
  eye2: [0.625, 0.75, 0.125, 0.125] as Rect,
  plain: [0.5, 0.875, 0.25, 0.125] as Rect,
  straw: [0.75, 0.75, 0.25, 0.25] as Rect,
  paper: [0, 0.875, 0.5, 0.125] as Rect,
};

export const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
export function shade(c: number, k: number): string {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f((c >> 16) & 255)},${f((c >> 8) & 255)},${f(c & 255)})`;
}

type G = CanvasRenderingContext2D;
/** Compensa a proporção do tronco no atlas para os emblemas não achatarem. */
function upright(g: G, x: number, y: number, fn: () => void) {
  g.save();
  g.translate(x, y);
  g.scale(0.6, 1);
  fn();
  g.restore();
}

// ------------------------------------------------ gravuras (também na lona do paraquedas)

export function inkSun(g: G, x: number, y: number, r: number, ink: string, core?: string) {
  g.save();
  g.translate(x, y);
  g.fillStyle = ink;
  for (let i = 0; i < 16; i++) {
    g.rotate(Math.PI / 8);
    const l = i % 2 ? r * 1.55 : r * 1.95;
    g.beginPath();
    g.moveTo(-r * 0.15, -r * 1.12);
    g.quadraticCurveTo(r * 0.12, -r * 1.4, 0, -l);
    g.quadraticCurveTo(r * 0.02, -r * 1.35, r * 0.17, -r * 1.12);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  if (core) {
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, r * 0.8, 0, 7);
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = r * 0.07;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(-r * 0.5, i * r * 0.22);
      g.quadraticCurveTo(0, i * r * 0.22 + r * 0.1, r * 0.5, i * r * 0.22);
      g.stroke();
    }
  }
  g.restore();
}

/** Carcará em voo, de asas abertas. */
export function inkBird(g: G, x: number, y: number, s: number, ink: string, cut: string, beak: string) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = ink;
  for (const m of [1, -1]) {
    g.save();
    g.scale(m, 1);
    g.beginPath();
    g.moveTo(0.06, -0.08);
    g.quadraticCurveTo(0.4, -0.42, 0.78, -0.4);
    g.lineTo(1.02, -0.52);
    g.lineTo(0.96, -0.36);
    g.lineTo(1.08, -0.3);
    g.lineTo(0.94, -0.2);
    g.lineTo(1.0, -0.08);
    g.lineTo(0.82, -0.08);
    g.lineTo(0.8, 0.06);
    g.quadraticCurveTo(0.42, 0.0, 0.1, 0.24);
    g.fill();
    g.strokeStyle = cut;
    g.lineWidth = 0.028;
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      g.beginPath();
      g.moveTo(0.22 + t * 0.58, -0.2 - t * 0.12);
      g.lineTo(0.26 + t * 0.6, 0.02 - t * 0.06);
      g.stroke();
    }
    g.restore();
  }
  g.beginPath();
  g.ellipse(0, 0.1, 0.13, 0.34, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(-0.08, 0.36);
  g.lineTo(-0.2, 0.72);
  g.lineTo(0, 0.64);
  g.lineTo(0.2, 0.72);
  g.lineTo(0.08, 0.36);
  g.fill();
  g.beginPath();
  g.arc(0, -0.28, 0.13, 0, 7);
  g.fill();
  g.fillStyle = beak;
  g.beginPath();
  g.moveTo(-0.07, -0.33);
  g.quadraticCurveTo(0, -0.56, 0.07, -0.33);
  g.lineTo(0, -0.24);
  g.fill();
  g.strokeStyle = cut;
  g.lineWidth = 0.022;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(-0.08, i * 0.09);
    g.quadraticCurveTo(0, i * 0.09 + 0.05, 0.08, i * 0.09);
    g.stroke();
  }
  g.restore();
}

export function inkCactus(g: G, x: number, y: number, s: number, ink: string, cut: string) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineCap = "round";
  const path = () => {
    g.beginPath();
    g.moveTo(0, 0.5);
    g.lineTo(0, -0.5);
    g.moveTo(0, 0.12);
    g.quadraticCurveTo(0.3, 0.14, 0.3, -0.24);
    g.moveTo(0, 0.24);
    g.quadraticCurveTo(-0.28, 0.26, -0.28, -0.08);
  };
  g.strokeStyle = ink;
  g.lineWidth = 0.2;
  path();
  g.stroke();
  g.strokeStyle = cut;
  g.lineWidth = 0.025;
  path();
  g.stroke();
  g.restore();
}

// ----------------------------------------------------------------- atlas

const cache = new Map<string, THREE.Texture>();

/** Atlas de roupa: tecido, estampas, costuras, bolsos e texturas de pele e cabelo. */
export function outfitTexture(o: OutfitDef, size: number): THREE.Texture {
  const key = `${o.id}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = new Rng(o.id.length * 977 + o.id.charCodeAt(1) * 31);
  const px = (rc: Rect) => rc.map((v) => v * size) as Rect;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, size, size);

  const clip = (rc: Rect, fn: (x: number, y: number, w: number, h: number) => void) => {
    const [x, y, w, h] = px(rc);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    fn(x, y, w, h);
    g.restore();
  };
  const weave = (x: number, y: number, w: number, h: number, a: number) => {
    g.lineWidth = Math.max(0.5, size / 1024);
    const n = (w * h) / 60;
    for (let i = 0; i < n; i++) {
      g.strokeStyle = r.chance(0.5) ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
      const qx = x + r.next() * w;
      const qy = y + r.next() * h;
      const l = 2 + r.next() * 5;
      g.beginPath();
      g.moveTo(qx, qy);
      if (r.chance(0.5)) g.lineTo(qx + l, qy);
      else g.lineTo(qx, qy + l);
      g.stroke();
    }
  };
  const folds = (x: number, y: number, w: number, h: number, n: number, a: number) => {
    g.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const qx = x + r.next() * w;
      const qy = y + r.next() * h;
      const l = w * r.range(0.06, 0.17);
      const d = r.range(-0.6, 0.6);
      for (const [off, col] of [[0, `rgba(0,0,0,${a})`], [size / 220, `rgba(255,255,255,${a * 0.7})`]] as const) {
        g.strokeStyle = col;
        g.lineWidth = size * r.range(0.003, 0.009);
        g.beginPath();
        g.moveTo(qx, qy + off);
        g.quadraticCurveTo(qx + l * 0.5, qy + l * d + off, qx + l, qy + l * d * 1.6 + off);
        g.stroke();
      }
    }
  };
  const seam = (x0: number, y0: number, x1: number, y1: number, col = "rgba(0,0,0,0.32)") => {
    g.strokeStyle = col;
    g.lineWidth = size / 420;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.22)";
    g.lineWidth = size / 900;
    g.setLineDash([size / 170, size / 260]);
    const n = size / 260;
    g.beginPath();
    g.moveTo(x0 + (y0 === y1 ? 0 : n), y0 + (y0 === y1 ? n : 0));
    g.lineTo(x1 + (y0 === y1 ? 0 : n), y1 + (y0 === y1 ? n : 0));
    g.stroke();
    g.setLineDash([]);
  };
  const pocket = (x: number, y: number, w: number, h: number, base: number, flap: boolean) => {
    g.fillStyle = shade(base, 0.92);
    g.fillRect(x, y, w, h);
    g.strokeStyle = "rgba(0,0,0,0.38)";
    g.lineWidth = size / 420;
    g.strokeRect(x, y, w, h);
    if (flap) {
      g.fillStyle = shade(base, 1.07);
      g.beginPath();
      g.moveTo(x - w * 0.04, y - h * 0.08);
      g.lineTo(x + w * 1.04, y - h * 0.08);
      g.lineTo(x + w * 1.04, y + h * 0.18);
      g.lineTo(x + w / 2, y + h * 0.36);
      g.lineTo(x - w * 0.04, y + h * 0.18);
      g.fill();
      g.stroke();
      g.fillStyle = hex(o.colors.accent);
      g.beginPath();
      g.arc(x + w / 2, y + h * 0.18, size / 190, 0, 7);
      g.fill();
    }
  };

  /** Estampa aplicada sobre camisa e mangas. */
  const print = (x: number, y: number, w: number, h: number, k: number) => {
    const { top, top2, accent } = o.colors;
    g.fillStyle = hex(top);
    g.fillRect(x, y, w, h);
    if (o.print === "listras") {
      g.fillStyle = hex(top2);
      const n = Math.round(11 * k);
      for (let i = 0; i < n; i++) g.fillRect(x, y + (i / n) * h, w, (h / n) * 0.42);
    } else if (o.print === "xadrez") {
      const s = h / (9 * k);
      for (let i = 0; i * s < w; i++) {
        g.fillStyle = i % 3 === 0 ? "rgba(20,14,12,0.5)" : i % 3 === 1 ? "rgba(255,225,150,0.2)" : "rgba(0,0,0,0.12)";
        g.fillRect(x + i * s, y, s * (i % 3 === 1 ? 0.22 : 0.55), h);
      }
      for (let i = 0; i * s < h; i++) {
        g.fillStyle = i % 3 === 0 ? "rgba(20,14,12,0.42)" : i % 3 === 1 ? "rgba(255,225,150,0.2)" : "rgba(0,0,0,0.12)";
        g.fillRect(x, y + i * s, w, s * (i % 3 === 1 ? 0.22 : 0.55));
      }
    } else if (o.print === "camuflado") {
      for (const [col, n] of [[top2, 34], [accent, 20], [0x1f2618, 13]] as const) {
        g.fillStyle = hex(col);
        for (let i = 0; i < n; i++) {
          const cx = x + r.next() * w;
          const cy = y + r.next() * h;
          const s = size * r.range(0.018, 0.045);
          g.beginPath();
          for (let q = 0; q < 9; q++) {
            const a = (q / 9) * 6.283;
            const d = s * r.range(0.55, 1.25);
            g.lineTo(cx + Math.cos(a) * d * 1.5, cy + Math.sin(a) * d * 0.8);
          }
          g.fill();
        }
      }
    } else if (o.print === "fitas") {
      const cols = [top2, 0xd43d5b, 0x35b7a6, 0xef7f2d, 0xf0e4c8];
      for (let i = 0; i < 22 * k; i++) {
        const qx = x + ((i + 0.3) / (22 * k)) * w;
        g.strokeStyle = hex(cols[i % cols.length]);
        g.lineWidth = w * 0.019;
        g.beginPath();
        g.moveTo(qx, y);
        for (let q = 1; q <= 8; q++) g.lineTo(qx + Math.sin(q * 1.4 + i) * w * 0.009, y + (h * q) / 8);
        g.stroke();
      }
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(x, y + h * 0.42, w, h * 0.03);
    } else if (o.print === "xilo") {
      const ink = hex(top2);
      g.fillStyle = ink;
      for (let i = 0; i < 70 * k; i++) {
        const qx = x + r.next() * w;
        const qy = y + r.next() * h;
        g.fillRect(qx, qy, w * r.range(0.015, 0.05), size / 480);
      }
    } else if (o.print === "couro") {
      for (let i = 0; i < 130 * k; i++) {
        const rad = size * r.range(0.006, 0.028);
        const cx = x + r.next() * w;
        const cy = y + r.next() * h;
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
        gr.addColorStop(0, r.chance(0.5) ? "rgba(50,20,5,0.2)" : "rgba(255,200,140,0.14)");
        gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr;
        g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
  };

  // --- tronco: u 0 costas, 0,5 frente
  clip(AT.torso, (x, y, w, h) => {
    const { top, top2, accent } = o.colors;
    print(x, y, w, h, 1);
    const cx = x + w / 2;
    if (o.print === "xilo") {
      const ink = hex(top2);
      const paper = hex(top);
      upright(g, cx + w * 0.11, y + h * 0.27, () => inkSun(g, 0, 0, w * 0.055, ink, hex(accent)));
      upright(g, cx - w * 0.11, y + h * 0.34, () => inkCactus(g, 0, 0, w * 0.24, ink, paper));
      for (let i = 0; i < 5; i++) {
        g.strokeStyle = i === 2 ? hex(accent) : ink;
        g.lineWidth = h * 0.012;
        g.beginPath();
        for (let q = 0; q <= 40; q++) g.lineTo(x + (q / 40) * w, y + h * (0.66 + i * 0.045) + Math.sin(q * 1.1 + i) * h * 0.012);
        g.stroke();
      }
      for (const ox of [0, w]) upright(g, x + ox, y + h * 0.33, () => inkBird(g, 0, 0, w * 0.24, ink, paper, hex(accent)));
    }
    weave(x, y, w, h, o.print === "couro" || o.top === "neoprene" ? 0.03 : 0.07);
    folds(x, y + h * 0.45, w, h * 0.5, o.top === "neoprene" ? 5 : 26, 0.12);
    // sombra sob os braços e na cintura
    for (const u of [0.25, 0.75]) {
      const gr = g.createRadialGradient(x + w * u, y + h * 0.25, 0, x + w * u, y + h * 0.25, w * 0.16);
      gr.addColorStop(0, "rgba(0,0,0,0.34)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(x, y, w, h);
    }
    seam(x + w * 0.25, y, x + w * 0.25, y + h);
    seam(x + w * 0.75, y, x + w * 0.75, y + h);
    const v = (t: number) => y + h * (1 - t);
    if (o.top === "camisa") {
      g.fillStyle = shade(top, 1.1);
      g.globalAlpha = 0.6;
      g.fillRect(cx - w * 0.018, y, w * 0.036, h);
      g.globalAlpha = 1;
      seam(cx - w * 0.018, y, cx - w * 0.018, y + h);
      seam(cx + w * 0.018, y, cx + w * 0.018, y + h);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = "rgba(0,0,0,0.35)";
        g.beginPath();
        g.arc(cx + 1, v(0.1 + i * 0.135) + 1.5, size / 150, 0, 7);
        g.fill();
        g.fillStyle = hex(top2);
        g.beginPath();
        g.arc(cx, v(0.1 + i * 0.135), size / 165, 0, 7);
        g.fill();
      }
      pocket(cx - w * 0.145, v(0.74), w * 0.09, h * 0.14, top, true);
      pocket(cx + w * 0.055, v(0.74), w * 0.09, h * 0.14, top, true);
    } else if (o.top === "jaqueta") {
      g.fillStyle = "#1d1b1a";
      g.fillRect(cx - w * 0.006, y, w * 0.012, h);
      g.fillStyle = "#b9bdc0";
      for (let i = 0; i < 60; i++) g.fillRect(cx - w * 0.005, y + (i / 60) * h, w * 0.01, h / 150);
      if (o.print !== "xilo" && o.print !== "fitas") {
        pocket(cx - w * 0.16, v(0.72), w * 0.105, h * 0.13, top, true);
        pocket(cx + w * 0.055, v(0.72), w * 0.105, h * 0.13, top, true);
        pocket(cx - w * 0.17, v(0.36), w * 0.115, h * 0.17, top, false);
        pocket(cx + w * 0.055, v(0.36), w * 0.115, h * 0.17, top, false);
      }
    } else if (o.top === "moletom") {
      g.strokeStyle = "rgba(0,0,0,0.35)";
      g.lineWidth = size / 330;
      g.fillStyle = shade(top, 0.9);
      g.beginPath();
      g.moveTo(cx - w * 0.13, v(0.08));
      g.lineTo(cx - w * 0.13, v(0.22));
      g.lineTo(cx - w * 0.075, v(0.38));
      g.lineTo(cx + w * 0.075, v(0.38));
      g.lineTo(cx + w * 0.13, v(0.22));
      g.lineTo(cx + w * 0.13, v(0.08));
      g.closePath();
      g.fill();
      g.stroke();
      for (const s of [-1, 1]) {
        g.strokeStyle = hex(top2);
        g.lineWidth = size / 260;
        g.beginPath();
        g.moveTo(cx + s * w * 0.022, v(0.97));
        g.lineTo(cx + s * w * 0.028, v(0.74));
        g.stroke();
      }
    } else if (o.top === "gibao") {
      // pesponto claro em arabescos, típico do trabalho em couro
      g.strokeStyle = hex(top2);
      g.lineWidth = size / 330;
      g.setLineDash([size / 130, size / 200]);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.moveTo(cx + s * w * (0.02 + i * 0.012), v(0.95 - i * 0.05));
          g.bezierCurveTo(cx + s * w * 0.21, v(0.86 - i * 0.04), cx + s * w * 0.17, v(0.5), cx + s * w * (0.05 + i * 0.015), v(0.06));
          g.stroke();
        }
        g.beginPath();
        g.arc(cx + s * w * 0.105, v(0.62), w * 0.03, 0, 7);
        g.stroke();
        g.beginPath();
        g.arc(cx + s * w * 0.105, v(0.62), w * 0.014, 0, 7);
        g.stroke();
      }
      g.setLineDash([]);
      seam(cx, y, cx, y + h, "rgba(30,10,0,0.8)");
      g.fillStyle = "#d8b35a";
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.arc(cx + w * 0.016, v(0.14 + i * 0.16), size / 140, 0, 7);
        g.fill();
      }
    } else if (o.top === "neoprene") {
      g.fillStyle = hex(top2);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(cx + s * w * 0.09, y);
        g.quadraticCurveTo(cx + s * w * 0.2, y + h * 0.45, cx + s * w * 0.15, y + h);
        g.lineTo(cx + s * w * 0.18, y + h);
        g.quadraticCurveTo(cx + s * w * 0.235, y + h * 0.45, cx + s * w * 0.125, y);
        g.fill();
      }
    } else if (o.top === "camiseta") {
      upright(g, cx, v(0.64), () => inkSun(g, 0, 0, w * 0.045, hex(accent), "#efe6d2"));
      g.fillStyle = shade(top2, 0.9);
      g.fillRect(x, y, w, h * 0.035);
    }
    if (o.print === "refletivo") {
      for (const t of [0.5, 0.24]) {
        g.fillStyle = hex(accent);
        g.fillRect(x, v(t + 0.055), w, h * 0.075);
        g.fillStyle = "#eef2f3";
        g.fillRect(x, v(t + 0.036), w, h * 0.036);
      }
      for (const s of [-1, 1]) {
        g.fillStyle = "#eef2f3";
        g.fillRect(cx + s * w * 0.13 - w * 0.012, v(1), w * 0.024, h * 0.5);
      }
    }
    if (o.print !== "xilo" && (o.top === "jaqueta" || o.top === "moletom")) {
      for (const ox of [0, w]) upright(g, x + ox, y + h * 0.3, () => inkBird(g, 0, 0, w * 0.17, o.print === "camuflado" ? "#1b2014" : hex(top2), hex(top), hex(accent)));
    }
    if (o.top === "jaqueta" || o.top === "moletom") {
      g.fillStyle = shade(top, 0.72);
      g.fillRect(x, y + h * 0.94, w, h * 0.06);
      g.strokeStyle = "rgba(0,0,0,0.25)";
      g.lineWidth = size / 700;
      for (let i = 0; i < 90; i++) {
        g.beginPath();
        g.moveTo(x + (i / 90) * w, y + h * 0.94);
        g.lineTo(x + (i / 90) * w, y + h);
        g.stroke();
      }
    } else seam(x, y + h * 0.965, x + w, y + h * 0.965);
  });

  clip(AT.sleeve, (x, y, w, h) => {
    print(x, y, w, h, 0.5);
    if (o.print === "xilo") {
      for (let i = 0; i < 9; i++) inkSun(g, x + w * (0.06 + i * 0.11), y + h * (0.25 + (i % 2) * 0.4), w * 0.018, hex(o.colors.top2));
      g.fillStyle = hex(o.colors.accent);
      g.fillRect(x, y + h * 0.86, w, h * 0.05);
    }
    weave(x, y, w, h, 0.06);
    folds(x, y, w, h, o.top === "neoprene" ? 4 : 30, 0.13);
    if (o.print === "refletivo") {
      g.fillStyle = hex(o.colors.accent);
      g.fillRect(x, y + h * 0.5, w, h * 0.13);
      g.fillStyle = "#eef2f3";
      g.fillRect(x, y + h * 0.535, w, h * 0.06);
    }
    if (o.top === "neoprene") {
      g.fillStyle = hex(o.colors.top2);
      g.fillRect(x + w * 0.7, y, w * 0.07, h);
    }
    if (o.top === "gibao") {
      g.strokeStyle = hex(o.colors.top2);
      g.lineWidth = size / 330;
      g.setLineDash([size / 130, size / 200]);
      for (const u of [0.3, 0.7]) {
        g.beginPath();
        g.moveTo(x + w * u, y);
        g.lineTo(x + w * u, y + h);
        g.stroke();
      }
      g.setLineDash([]);
    }
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(x, y + h * 0.95, w, h * 0.05);
  });

  const pants = (rc: Rect, isLeg: boolean) => clip(rc, (x, y, w, h) => {
    const base = o.colors.legs;
    g.fillStyle = hex(base);
    g.fillRect(x, y, w, h);
    if (o.print === "camuflado") {
      for (const col of [0x3a3b24, 0x757250]) {
        g.fillStyle = hex(col);
        for (let i = 0; i < 26; i++) {
          g.beginPath();
          g.ellipse(x + r.next() * w, y + r.next() * h, size * r.range(0.02, 0.05), size * r.range(0.008, 0.02), r.range(-0.4, 0.4), 0, 7);
          g.fill();
        }
      }
    }
    weave(x, y, w, h, o.legs === "jeans" ? 0.11 : 0.06);
    if (isLeg) {
      if (o.legs === "jeans") {
        for (const [u, v0] of [[0.5, 0.25], [0.5, 0.52]]) {
          const gr = g.createRadialGradient(x + w * u, y + h * v0, 0, x + w * u, y + h * v0, w * 0.16);
          gr.addColorStop(0, "rgba(255,255,255,0.22)");
          gr.addColorStop(1, "rgba(255,255,255,0)");
          g.fillStyle = gr;
          g.fillRect(x, y, w, h);
        }
      }
      folds(x, y + h * 0.4, w, h * 0.6, o.legs === "neoprene" ? 4 : 26, 0.14);
      folds(x, y, w, h * 0.15, 8, 0.12);
      if (o.legs === "cargo") {
        pocket(x + w * 0.66, y + h * 0.3, w * 0.15, h * 0.2, base, true);
        g.fillStyle = shade(base, 0.8);
        g.beginPath();
        g.roundRect(x + w * 0.38, y + h * 0.45, w * 0.24, h * 0.16, size / 90);
        g.fill();
        seam(x + w * 0.38, y + h * 0.53, x + w * 0.62, y + h * 0.53);
      }
      if (o.legs === "neoprene") {
        g.fillStyle = hex(o.colors.top2);
        g.fillRect(x + w * 0.72, y, w * 0.055, h);
      }
      if (o.print === "xilo") {
        for (let i = 0; i < 7; i++) {
          g.strokeStyle = hex(o.colors.top);
          g.lineWidth = size / 330;
          g.beginPath();
          for (let q = 0; q <= 26; q++) g.lineTo(x + (q / 26) * w, y + h * (0.62 + i * 0.05) + Math.sin(q * 1.2 + i) * h * 0.012);
          g.stroke();
        }
      }
      seam(x + w * 0.25, y, x + w * 0.25, y + h);
      seam(x + w * 0.75, y, x + w * 0.75, y + h);
    } else {
      // cós, passantes, bolsos e braguilha
      g.fillStyle = shade(base, 0.86);
      g.fillRect(x, y, w, h * 0.3);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = shade(base, 1.12);
        g.fillRect(x + w * (0.04 + i * 0.125), y, w * 0.014, h * 0.32);
      }
      seam(x + w * 0.5, y + h * 0.3, x + w * 0.5, y + h);
      for (const s of [-1, 1]) seam(x + w * (0.5 + s * 0.08), y + h * 0.32, x + w * (0.5 + s * 0.2), y + h * 0.75);
      for (const u of [0.07, 0.81]) {
        g.strokeStyle = "rgba(0,0,0,0.3)";
        g.lineWidth = size / 420;
        g.strokeRect(x + w * u, y + h * 0.45, w * 0.12, h * 0.5);
      }
    }
  });
  pants(AT.leg, true);
  pants(AT.hips, false);

  // --- pele: poros discretos sobre branco, tingidos por vértice
  clip(AT.skin, (x, y, w, h) => {
    g.fillStyle = "#fbfbfb";
    g.fillRect(x, y, w, h);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = r.chance(0.5) ? "rgba(120,60,40,0.05)" : "rgba(255,255,255,0.12)";
      g.beginPath();
      g.arc(x + r.next() * w, y + r.next() * h, size * r.range(0.0008, 0.0035), 0, 7);
      g.fill();
    }
  });
  clip(AT.hair, (x, y, w, h) => {
    g.fillStyle = "#d8d8d8";
    g.fillRect(x, y, w, h);
    for (let i = 0; i < 420; i++) {
      const v = r.int(110, 255);
      g.strokeStyle = `rgba(${v},${v},${v},0.5)`;
      g.lineWidth = size * r.range(0.0008, 0.003);
      const qx = x + r.next() * w;
      g.beginPath();
      g.moveTo(qx, y);
      g.quadraticCurveTo(qx + w * r.range(-0.03, 0.03), y + h / 2, qx + w * r.range(-0.03, 0.03), y + h);
      g.stroke();
    }
  });
  clip(AT.boot, (x, y, w, h) => {
    g.fillStyle = "#f2f2f2";
    g.fillRect(x, y, w, h);
    weave(x, y, w, h, 0.09);
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = size / 300;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(x + w * 0.4, y + h * (0.12 + i * 0.12));
      g.lineTo(x + w * 0.6, y + h * (0.18 + i * 0.12));
      g.moveTo(x + w * 0.6, y + h * (0.12 + i * 0.12));
      g.lineTo(x + w * 0.4, y + h * (0.18 + i * 0.12));
      g.stroke();
    }
    seam(x, y + h * 0.88, x + w, y + h * 0.88);
  });
  clip(AT.gear, (x, y, w, h) => {
    g.fillStyle = "#f4f4f4";
    g.fillRect(x, y, w, h);
    weave(x, y, w, h, 0.12);
    for (let i = 1; i < 6; i++) seam(x, y + (h * i) / 6, x + w, y + (h * i) / 6, "rgba(0,0,0,0.18)");
  });
  // --- olhos
  for (const [rc, iris, dark] of [[AT.eye, "#5d3a1e", "#2c190b"], [AT.eye2, "#7c8a45", "#36401b"]] as const) {
    clip(rc, (x, y, w, h) => {
      const cx = x + w / 2;
      const cy = y + h / 2;
      g.fillStyle = "#f3ece6";
      g.fillRect(x, y, w, h);
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.245);
      gr.addColorStop(0, iris);
      gr.addColorStop(0.72, iris);
      gr.addColorStop(1, dark);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(cx, cy, w * 0.245, 0, 7);
      g.fill();
      g.fillStyle = "#0b0706";
      g.beginPath();
      g.arc(cx, cy, w * 0.11, 0, 7);
      g.fill();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(cx - w * 0.07, cy - h * 0.085, w * 0.05, 0, 7);
      g.fill();
    });
  }
  clip(AT.plain, (x, y, w, h) => {
    g.fillStyle = "#fff";
    g.fillRect(x, y, w, h);
  });
  // palha e cipó trançados
  clip(AT.straw, (x, y, w, h) => {
    g.fillStyle = "#e8e8e8";
    g.fillRect(x, y, w, h);
    const n = 22;
    const s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = (i + j) % 2;
      const v = 150 + r.int(0, 60) + a * 40;
      g.fillStyle = `rgb(${v},${v},${v})`;
      if (a) g.fillRect(x + i * s, y + j * s + s * 0.12, s * 1.05, s * 0.76);
      else g.fillRect(x + i * s + s * 0.12, y + j * s, s * 0.76, s * 1.05);
    }
  });
  clip(AT.paper, (x, y, w, h) => {
    g.fillStyle = "#fff";
    g.fillRect(x, y, w, h);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = "#17120e";
      g.fillRect(x + (i / 9) * w, y, w * 0.012, h);
    }
  });
  const t = canvasTexture(c, 4);
  cache.set(key, t);
  return t;
}
