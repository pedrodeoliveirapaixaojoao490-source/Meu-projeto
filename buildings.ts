import type { Rng } from "../math";
import { type Gap, Kit, LOOKS, MAT } from "./kit";

/** Casario colorido, barracões, prédios e peças de rua da ilha. */
const PAINT = [0x3b7fc4, 0xe8b13f, 0xe0928c, 0x86bfa2, 0xf3ead9, 0xcf6f48, 0xa990c6, 0x5fa9b8];
const SHUTTER = [0x2c5a4a, 0x274a78, 0x7a3b26, 0x3f6b3a, 0x8a5a2f];
const ROOF = [0xc9684a, 0xb85a3e, 0xd07a55];
const CAL = 0xf3ead9;
const WOOD = 0x9a7650;
const F = 0.22;

export type BuildFn = (k: Kit, w: number, d: number, r: Rng) => void;
export interface Template {
  /** Largura e profundidade possíveis. */
  size: [number, number][];
  build: BuildFn;
}

const door = (c: number, w = 1.8, t = 2.4): Gap => ({ a: c - w / 2, b: c + w / 2, s: 0, t });
const win = (c: number, w = 1.3, s = 0.95, t = 2.15): Gap => ({ a: c - w / 2, b: c + w / 2, s, t });

function base(k: Kit, w: number, d: number, tile = 0xe9dcc6) {
  k.box(-w / 2 - 0.1, -3, -d / 2 - 0.1, w / 2 + 0.1, F, d / 2 + 0.1, MAT.concrete, 0xb5a992, { mt: MAT.floor, ct: tile });
}
function ceiling(k: Kit, w: number, d: number, y: number) {
  k.deco(-w / 2 + 0.12, y - 0.07, -d / 2 + 0.12, w / 2 - 0.12, y - 0.01, d / 2 - 0.12, MAT.wood, 0xb8986e);
}
/** Barrado de cor no pé da fachada, interrompido pelas portas. */
function plinth(k: Kit, w: number, d: number, col: number, front: Gap[], back: Gap[]) {
  const run = (z0: number, z1: number, gaps: Gap[]) => {
    let c = -w / 2 - 0.16;
    for (const g of gaps.filter((q) => q.s === 0).sort((p, q) => p.a - q.a)) {
      k.deco(c, F, z0, g.a - 0.13, F + 0.6, z1, MAT.plaster, col);
      c = g.b + 0.13;
    }
    k.deco(c, F, z0, w / 2 + 0.16, F + 0.6, z1, MAT.plaster, col);
  };
  run(d / 2 + 0.12, d / 2 + 0.16, front);
  run(-d / 2 - 0.16, -d / 2 - 0.12, back);
  k.deco(-w / 2 - 0.16, F, -d / 2 - 0.12, -w / 2 - 0.12, F + 0.6, d / 2 + 0.12, MAT.plaster, col);
  k.deco(w / 2 + 0.12, F, -d / 2 - 0.12, w / 2 + 0.16, F + 0.6, d / 2 + 0.12, MAT.plaster, col);
}
function table(k: Kit, x: number, z: number, y: number) {
  k.box(x - 0.7, y + 0.68, z - 0.45, x + 0.7, y + 0.76, z + 0.45, MAT.wood, 0x8a6238);
  k.box(x - 0.58, y, z - 0.34, x - 0.48, y + 0.68, z + 0.34, MAT.wood, 0x6e4c2a);
  k.box(x + 0.48, y, z - 0.34, x + 0.58, y + 0.68, z + 0.34, MAT.wood, 0x6e4c2a);
}
function bed(k: Kit, x: number, z: number, y: number, col: number) {
  k.box(x - 0.55, y, z - 1, x + 0.55, y + 0.34, z + 1, MAT.wood, 0x7a5530);
  k.box(x - 0.52, y + 0.34, z - 0.96, x + 0.52, y + 0.54, z + 0.96, MAT.plain, col);
  k.deco(x - 0.4, y + 0.54, z - 0.9, x + 0.4, y + 0.64, z - 0.5, MAT.plain, 0xf4efe4);
  k.box(x - 0.58, y, z - 1.06, x + 0.58, y + 0.95, z - 1, MAT.wood, 0x6b4726);
}
/** Estante baixa encostada em parede ao longo de Z. */
function shelf(k: Kit, x: number, z: number, y: number, len: number) {
  k.box(x - 0.2, y, z - len / 2, x + 0.2, y + 1.5, z + len / 2, MAT.wood, 0x86613a);
  for (let i = 0; i < 3; i++) {
    k.deco(x - 0.23, y + 0.25 + i * 0.42, z - len / 2 + 0.1, x + 0.23, y + 0.5 + i * 0.42, z + len / 2 - 0.1, MAT.plain, [0xb0483a, 0xd9b15a, 0x4f7a86][i]);
  }
}
export function crate(k: Kit, x: number, z: number, y: number, s = 1.1, col = 0xb58a55) {
  const h = s / 2;
  k.box(x - h, y, z - h, x + h, y + s, z + h, MAT.wood, col);
  const e = 0.03;
  for (const u of [-1, 1]) {
    k.deco(x - h - e, y + (u > 0 ? s - 0.13 : 0), z - h - e, x + h + e, y + (u > 0 ? s : 0.13), z + h + e, MAT.wood, 0x8d673b);
  }
}
export function barrel(k: Kit, x: number, z: number, y: number, col: number) {
  k.cyl(x, z, 0.32, y, y + 0.95, MAT.metal, col);
  k.cyl(x, z, 0.345, y + 0.28, y + 0.33, MAT.metal, col, { solid: false });
  k.cyl(x, z, 0.345, y + 0.62, y + 0.67, MAT.metal, col, { solid: false });
}

const casa: BuildFn = (k, w, d, r) => {
  const H = 3.05;
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick(PAINT);
  const trim = col === CAL ? 0x3b7fc4 : CAL;
  const sh = r.pick(SHUTTER);
  base(k, w, d, r.pick([0xe9dcc6, 0xd9c4a0, 0xc9b9a6]));
  const dx = r.range(-0.35, 0.35);
  const front = [door(dx), win(-hw + 1.55), win(hw - 1.55)];
  const px = dx >= 0 ? dx - 1.35 : dx + 1.35;
  const big = px < 0 ? (px + hw) / 2 : (px - hw) / 2;
  const small = px < 0 ? (px - hw) / 2 : (px + hw) / 2;
  const back = [door(big), win(small, 1.1)];
  k.wall(0, hd, -hw, hw, F, H, MAT.plaster, col, CAL, front);
  k.wall(0, -hd, -hw, hw, F, H, MAT.plaster, col, CAL, back);
  const side = win(r.range(-0.8, 0.8));
  k.wall(1, -hw, -hd, hd, F, H, MAT.plaster, col, CAL, [side]);
  k.wall(1, hw, -hd, hd, F, H, MAT.plaster, col, CAL, [side]);
  front.forEach((g, i) => k.frame(0, hd, 1, F, g, trim, i ? sh : undefined));
  back.forEach((g, i) => k.frame(0, -hd, -1, F, g, trim, i ? sh : undefined));
  k.frame(1, -hw, -1, F, side, trim, sh);
  k.frame(1, hw, 1, F, side, trim, sh);
  // folha da porta aberta para dentro
  k.deco(dx - 0.95, F, hd - 1.0, dx - 0.88, F + 2.32, hd - 0.12, MAT.wood, sh);
  plinth(k, w, d, r.pick([0x9c4a32, 0x355f7a, 0x6b5a48]), front, back);
  k.deco(-hw - 0.2, F + H - 0.16, hd + 0.12, hw + 0.2, F + H, hd + 0.24, MAT.plaster, trim);
  // divisória
  const gz = r.chance(0.5) ? hd - 1.9 : -hd + 1.9;
  k.wall(1, px, -hd + 0.12, hd - 0.12, F, H, MAT.plaster, CAL, CAL, [door(gz, 1.8, 2.3)], 0.16);
  ceiling(k, w, d, F + H);
  k.gable(0, hw, hd, F + H, (hd + 0.45) * 0.52, MAT.tile, r.pick(ROOF), col);
  const sx = Math.sign(small);
  bed(k, small + sx * Math.max(0, Math.abs(small - sx * hw) - 0.75), gz > 0 ? -hd + 1.3 : hd - 1.3, F, r.pick([0xc65a4a, 0x4f7a9c, 0xd9a441]));
  table(k, big, 0.4, F);
  shelf(k, Math.sign(big) * (hw - 0.36), -hd + 1.6, F, 1.6);
  if (r.chance(0.45)) {
    // poço de caixa-d'água no quintal
    k.cyl(hw - 0.9, -hd - 1.5, 0.75, -0.4, 1.3, MAT.plain, 0x2f74b8);
    k.cyl(hw - 0.9, -hd - 1.5, 0.8, 1.3, 1.42, MAT.plain, 0x25609c, { solid: false });
  }
  k.spot(small, F, gz * 0.35);
  k.spot(big - 0.4, F, hd - 1.4);
  k.spot(big + 0.5, F, -hd + 1.7);
  if (r.chance(0.5)) k.spot(dx, F, 0.2);
};

const sobrado: BuildFn = (k, w, d, r) => {
  const H1 = 3.1;
  const S = 0.2;
  const F2 = F + H1 + S;
  const H2 = 2.9;
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick(PAINT);
  const col2 = r.chance(0.5) ? col : CAL;
  const trim = col === CAL ? 0xcf6f48 : CAL;
  const sh = r.pick(SHUTTER);
  base(k, w, d);
  const f1 = [door(-0.2, 2), win(-hw + 1.6), win(hw - 1.6)];
  const b1 = [door(hw - 2)];
  k.wall(0, hd, -hw, hw, F, H1, MAT.plaster, col, CAL, f1);
  k.wall(0, -hd, -hw, hw, F, H1, MAT.plaster, col, CAL, b1);
  const s1 = win(1.2);
  k.wall(1, -hw, -hd, hd, F, H1, MAT.plaster, col, CAL, [s1]);
  k.wall(1, hw, -hd, hd, F, H1, MAT.plaster, col, CAL, [s1]);
  f1.forEach((g, i) => k.frame(0, hd, 1, F, g, trim, i ? sh : undefined));
  k.frame(0, -hd, -1, F, b1[0], trim);
  k.frame(1, -hw, -1, F, s1, trim, sh);
  k.frame(1, hw, 1, F, s1, trim, sh);
  plinth(k, w, d, r.pick([0x9c4a32, 0x355f7a, 0x6b5a48]), f1, b1);
  // laje com vão da escada junto à parede dos fundos
  const x0 = -hw + 0.12;
  const x1 = -hw + 6;
  const z1 = -hd + 1.6;
  k.stairs(x0 + 1.1, F, -hd + 0.12, x1, F2, z1, 0, MAT.wood, 0xa67c4e);
  const slab = { mt: MAT.wood, ct: 0xb48a5c };
  k.box(x1, F2 - S, -hd + 0.12, hw - 0.12, F2, hd - 0.12, MAT.plaster, CAL, slab);
  k.box(x0, F2 - S, z1, x1, F2, hd - 0.12, MAT.plaster, CAL, slab);
  k.box(x0, F2, z1, x1 - 1.4, F2 + 0.9, z1 + 0.1, MAT.wood, 0x7a5530);
  // andar de cima
  const f2 = [door(0, 1.8), win(-hw + 1.6), win(hw - 1.6)];
  const b2 = [win(hw - 2), win(-1)];
  k.wall(0, hd, -hw, hw, F2, H2, MAT.plaster, col2, CAL, f2);
  k.wall(0, -hd, -hw, hw, F2, H2, MAT.plaster, col2, CAL, b2);
  k.wall(1, -hw, -hd, hd, F2, H2, MAT.plaster, col2, CAL, [s1]);
  k.wall(1, hw, -hd, hd, F2, H2, MAT.plaster, col2, CAL, [s1]);
  f2.forEach((g, i) => k.frame(0, hd, 1, F2, g, trim, i ? sh : undefined));
  b2.forEach((g) => k.frame(0, -hd, -1, F2, g, trim));
  k.frame(1, -hw, -1, F2, s1, trim, sh);
  k.frame(1, hw, 1, F2, s1, trim, sh);
  k.deco(-hw - 0.18, F2 - 0.24, hd + 0.12, hw + 0.18, F2 - 0.04, hd + 0.22, MAT.plaster, trim);
  // sacada
  k.box(-2.3, F2 - S, hd + 0.12, 2.3, F2, hd + 1.35, MAT.wood, 0x8a6238);
  for (let i = 0; i <= 10; i++) k.deco(-2.28 + i * 0.45, F2, hd + 1.28, -2.24 + i * 0.45, F2 + 0.92, hd + 1.32, MAT.plain, 0x2b2622);
  k.box(-2.3, F2 + 0.9, hd + 1.26, 2.3, F2 + 0.98, hd + 1.35, MAT.wood, 0x5a3f26);
  k.box(-2.3, F2, hd + 0.12, -2.24, F2 + 0.95, hd + 1.35, MAT.plain, 0x2b2622);
  k.box(2.24, F2, hd + 0.12, 2.3, F2 + 0.95, hd + 1.35, MAT.plain, 0x2b2622);
  k.wall(1, 1.6, -hd + 1.7, hd - 0.12, F2, H2, MAT.plaster, CAL, CAL, [door(-hd + 3, 1.8, 2.3)], 0.16);
  ceiling(k, w, d, F2 + H2);
  k.gable(0, hw, hd, F2 + H2, (hd + 0.45) * 0.5, MAT.tile, r.pick(ROOF), col2);
  table(k, 1.6, 1.4, F);
  shelf(k, hw - 0.36, -1.2, F, 1.8);
  bed(k, hw - 0.9, hd - 1.5, F2, 0x4f7a9c);
  shelf(k, -hw + 0.36, 1.8, F2, 1.6);
  k.spot(-1.8, F, 1);
  k.spot(2.6, F, -0.8);
  k.spot(0.4, F, hd - 1.2);
  k.spot(-2.2, F2, 1.2, 1);
  k.spot(3.2, F2, -1.4, 1, true);
  k.spot(0, F2, hd + 0.7, 1);
};

const predio: BuildFn = (k, w, d, r) => {
  const floors = d > 11 ? 3 : 2;
  const H = 2.95;
  const S = 0.2;
  const hw = w / 2;
  const hd = d / 2;
  const panel = r.pick([0xd9775a, 0x5f9aa8, 0xe3b75c, 0x8fae7c, 0xb7a6c9]);
  const wall = 0xe4ddd0;
  base(k, w, d, 0xc7c2b6);
  const L = 2.6;
  const xa = -hw + 0.12;
  const xm = xa + 1.45;
  const xs = xa + 2.95;
  const lvl = (i: number) => F + i * (H + S);
  for (let i = 0; i < floors; i++) {
    const y = lvl(i);
    const even = i % 2 === 0;
    k.stairs(even ? xa : xm, y, -L, even ? xm : xs, lvl(i + 1), L, even ? 2 : 3, MAT.concrete, 0xb9b2a4);
    const bw = win(0, 2, 0.9, 2.2);
    const at = (c: number): Gap => ({ ...bw, a: c - 1, b: c + 1 });
    const rx = [xs + 1.9, xs + 5, xs + 8.1].filter((c) => c + 1.1 < hw);
    const front = [...rx.map(at)];
    const back = [...rx.map(at)];
    if (i === 0) {
      front[0] = door(xs + 2.2, 2);
      front.push(door(xa + 1.5, 2));
      back.push(door(xa + 1.5, 1.8));
    } else {
      front.push(at(xa + 1.5));
    }
    const c = i % 2 ? panel : wall;
    k.wall(0, hd, -hw, hw, y, H, MAT.plaster, c, 0xe9e4d8, front);
    k.wall(0, -hd, -hw, hw, y, H, MAT.plaster, c, 0xe9e4d8, back);
    k.wall(1, -hw, -hd, hd, y, H, MAT.plaster, wall, 0xe9e4d8, [at(0)]);
    k.wall(1, hw, -hd, hd, y, H, MAT.plaster, panel, 0xe9e4d8, [at(-hd / 2), at(hd / 2)]);
    front.forEach((g) => k.frame(0, hd, 1, y, g, 0x4b5257));
    back.forEach((g) => k.frame(0, -hd, -1, y, g, 0x4b5257));
    k.wall(1, xs + 0.08, -hd + 0.12, hd - 0.12, y, H, MAT.plaster, 0xe9e4d8, 0xe9e4d8, [door(L + 1.35, 1.8, 2.3), door(-L - 1.35, 1.8, 2.3)], 0.16);
    k.wall(0, 0, xs + 0.16, hw - 0.12, y, H, MAT.plaster, 0xe9e4d8, 0xe9e4d8, [door(hw - 2.2, 1.8, 2.3)], 0.16);
    table(k, xs + 3.4, 2.6, y);
    bed(k, hw - 0.95, -hd + 1.4, y, r.pick([0x4f7a9c, 0xc65a4a, 0x7d9b6a]));
    shelf(k, xs + 0.42, -hd / 2 + 0.7, y, 1.6);
    k.spot(xs + 2.2, y, hd - 1.7, i);
    k.spot(hw - 2.4, y, -2, i, i > 0);
    if (i > 0) k.spot(xs + 2, y, -hd + 1.5, i);
    // laje superior com vão alternado
    const y2 = lvl(i + 1);
    const top = i === floors - 1;
    const o = { mt: MAT.concrete, ct: top ? 0xaaa496 : 0xcdc6b7 };
    k.box(xs, y2 - S, -hd - 0.12, hw + 0.12, y2, hd + 0.12, MAT.concrete, 0xd8d1c3, o);
    k.box(-hw - 0.12, y2 - S, L, xs, y2, hd + 0.12, MAT.concrete, 0xd8d1c3, o);
    k.box(-hw - 0.12, y2 - S, -hd - 0.12, xs, y2, -L, MAT.concrete, 0xd8d1c3, o);
    if (even) k.box(xm, y2 - S, -L, xs, y2, L, MAT.concrete, 0xd8d1c3, o);
    else k.box(-hw - 0.12, y2 - S, -L, xm, y2, L, MAT.concrete, 0xd8d1c3, o);
  }
  const R = lvl(floors);
  k.wall(0, hd, -hw - 0.12, hw + 0.12, R, 1, MAT.plaster, wall, wall);
  k.wall(0, -hd, -hw - 0.12, hw + 0.12, R, 1, MAT.plaster, wall, wall);
  k.wall(1, -hw, -hd, hd, R, 1, MAT.plaster, wall, wall);
  k.wall(1, hw, -hd, hd, R, 1, MAT.plaster, wall, wall);
  k.cyl(hw - 2, -hd + 2, 1.05, R, R + 1.5, MAT.plain, 0x2f74b8);
  k.cyl(hw - 2, -hd + 2, 1.12, R + 1.5, R + 1.72, MAT.plain, 0x25609c, { top: 0.5 });
  k.box(xs + 1, R, 1.4, xs + 2.4, R + 1, 2.6, MAT.metal, 0xb9bdc0);
  k.spot(hw - 3.6, R, 2.4, floors, true);
};

const mercado: BuildFn = (k, w, d, r) => {
  const H = 3.7;
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick(PAINT);
  const sign = r.pick([0xc7362b, 0x2e5fa3, 0x2c6a4a]);
  base(k, w, d, 0xd8d2c4);
  const front = [door(-1.6, 4.6, 2.9), win(hw - 2.2, 2.6, 0.8, 2.6)];
  const back = [door(hw - 1.8)];
  k.wall(0, hd, -hw, hw, F, H, MAT.plaster, col, CAL, front);
  k.wall(0, -hd, -hw, hw, F, H, MAT.plaster, col, CAL, back);
  k.wall(1, -hw, -hd, hd, F, H, MAT.plaster, col, CAL, [win(0, 1.4, 1.5, 2.5)]);
  k.wall(1, hw, -hd, hd, F, H, MAT.plaster, col, CAL, [win(0, 1.4, 1.5, 2.5)]);
  front.forEach((g) => k.frame(0, hd, 1, F, g, CAL));
  back.forEach((g) => k.frame(0, -hd, -1, F, g, CAL));
  k.box(-hw - 0.12, F + H, -hd - 0.12, hw + 0.12, F + H + 0.2, hd + 0.12, MAT.concrete, 0xc9c2b3);
  const P = F + H + 0.2;
  k.wall(0, hd, -hw - 0.12, hw + 0.12, P, 1.1, MAT.plaster, col, col);
  k.wall(0, -hd, -hw - 0.12, hw + 0.12, P, 0.7, MAT.plaster, col, col);
  k.wall(1, -hw, -hd, hd, P, 0.7, MAT.plaster, col, col);
  k.wall(1, hw, -hd, hd, P, 0.7, MAT.plaster, col, col);
  // toldo listrado e letreiro
  for (let i = 0; i < 9; i++) {
    const a = -hw + 0.2 + i * ((w - 0.4) / 9);
    k.ramp(a, F + 2.75, hd + 0.12, a + (w - 0.4) / 9, F + 3.25, hd + 1.7, 3, MAT.plain, i % 2 ? CAL : sign, { look: LOOKS.slab, solid: false });
  }
  k.deco(-hw + 1, F + H + 0.05, hd + 0.13, hw - 1, F + H + 1, hd + 0.24, MAT.wood, sign);
  k.deco(-hw + 1.2, F + H + 0.4, hd + 0.24, hw - 1.2, F + H + 0.65, hd + 0.27, MAT.plain, CAL);
  for (const x of [-3.2, 0.2]) {
    k.box(x - 0.35, F, -hd + 1.8, x + 0.35, F + 1.35, 1.2, MAT.wood, 0x8f6c44);
    for (let i = 0; i < 3; i++) k.deco(x - 0.38, F + 0.2 + i * 0.4, -hd + 1.9, x + 0.38, F + 0.42 + i * 0.4, 1.1, MAT.plain, [0xc65a4a, 0xe3b75c, 0x5f9a6a][(i + (x > 0 ? 1 : 0)) % 3]);
  }
  k.box(hw - 3.4, F, 1, hw - 0.6, F + 1, 1.7, MAT.wood, 0x7a5530);
  k.spot(-1.5, F, 0.4);
  k.spot(-hw + 1.3, F, -hd + 1.4);
  k.spot(hw - 1.6, F, -0.6, 0, true);
  k.spot(1.8, F, -hd + 1.6);
  k.spot(hw - 2, F, hd - 1.2);
};

const galpao: BuildFn = (k, w, d, r) => {
  const H = 6.2;
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick([0x5f8fa3, 0xb8623f, 0x7f9a74, 0xc9c1ae, 0xd0a04a]);
  base(k, w, d, 0xbdb6a6);
  const g = door(0, 5.4, 4.7);
  const s = [door(-hd + 6), door(hd - 6)];
  const low = 1.15;
  for (const z of [hd, -hd]) {
    k.wall(0, z, -hw, hw, F, low, MAT.concrete, 0xc2baa8, 0xc2baa8, [{ ...g, t: low }]);
    k.wall(0, z, -hw, hw, F + low, H - low, MAT.metal, col, 0xb9bcb8, [{ a: g.a, b: g.b, s: 0, t: g.t - low }], 0.16);
    k.frame(0, z, z > 0 ? 1 : -1, F, g, 0xe0b23a);
  }
  for (const x of [hw, -hw]) {
    k.wall(1, x, -hd, hd, F, low, MAT.concrete, 0xc2baa8, 0xc2baa8, s.map((q) => ({ ...q, t: low })));
    k.wall(1, x, -hd, hd, F + low, H - low, MAT.metal, col, 0xb9bcb8, s.map((q) => ({ ...q, s: 0, t: q.t - low })), 0.16);
  }
  for (let i = 0; i <= 4; i++) {
    const z = -hd + 0.5 + (i * (d - 1)) / 4;
    for (const x of [-hw + 0.26, hw - 0.26]) k.deco(x - 0.14, F, z - 0.14, x + 0.14, F + H, z + 0.14, MAT.plain, 0x565b5e);
    k.deco(-hw + 0.2, F + H - 0.3, z - 0.1, hw - 0.2, F + H - 0.04, z + 0.1, MAT.plain, 0x565b5e);
  }
  k.gable(1, hw, hd, F + H, 2.1, MAT.metal, 0xb6b9b4, col, 0.4);
  // mezanino
  const M = F + 3.1;
  const mz = -hd + 9;
  k.box(-hw + 0.12, M - 0.2, -hd + 0.12, -hw + 5.4, M, mz, MAT.metal, 0x7d8488, { mt: MAT.wood, ct: 0xa9875c });
  k.stairs(-hw + 0.2, F, mz, -hw + 1.7, M, mz + 4.9, 3, MAT.metal, 0x7d8488);
  k.box(-hw + 1.8, M, mz - 0.1, -hw + 5.4, M + 0.95, mz, MAT.metal, 0xe0b23a);
  k.box(-hw + 5.3, M, -hd + 0.12, -hw + 5.4, M + 0.95, mz, MAT.metal, 0xe0b23a);
  for (const z of [-hd + 3, mz - 0.4]) k.box(-hw + 5, F, z - 0.12, -hw + 5.24, M - 0.2, z + 0.12, MAT.plain, 0x565b5e);
  const piles: [number, number, number][] = [[hw - 2.2, -hd + 3, 2], [hw - 2.4, 2.4, 1], [hw - 3.6, 1.1, 1], [-hw + 2.6, hd - 4, 2], [2, -3, 1]];
  for (const [x, z, n] of piles) {
    for (let i = 0; i < n; i++) crate(k, x + i * 0.12, z, F + i * 1.25, 1.25);
    if (r.chance(0.6)) crate(k, x - 1.35, z + 0.15, F, 0.95, 0x9d7a4c);
  }
  for (let i = 0; i < 3; i++) barrel(k, hw - 1 - i * 0.75, hd - 1.2, F, [0xb8432e, 0x2f6f8f, 0xd9a441][i]);
  k.spot(0, F, 0);
  k.spot(hw - 1.6, F, 5.4);
  k.spot(-hw + 2, F, hd - 6.6);
  k.spot(3, F, -hd + 5);
  k.spot(-hw + 2.4, F, -hd + 3.6);
  k.spot(-hw + 2.8, M, -hd + 3, 1, true);
  k.spot(-hw + 3.6, M, mz - 1.8, 1, true);
};

const igreja: BuildFn = (k, w, d) => {
  const H = 7.4;
  const hd = d / 2;
  const x0 = -w / 2;
  const x1 = w / 2 - 4;
  const cx = (x0 + x1) / 2;
  const hw = (x1 - x0) / 2;
  const blue = 0x2e5fa3;
  base(k, w, d, 0xd9c4a0);
  const g = door(cx, 2.6, 3.7);
  const up: Gap[] = [{ a: cx - 2.9, b: cx - 1.8, s: 4.5, t: 6.2 }, { a: cx + 1.8, b: cx + 2.9, s: 4.5, t: 6.2 }];
  k.wall(0, hd, x0, x1, F, H, MAT.plaster, CAL, CAL, [g, ...up.filter((u) => u.a > g.b || u.b < g.a)], 0.4);
  k.wall(0, -hd, x0, x1, F, H, MAT.plaster, CAL, CAL, [door(cx + 3)], 0.4);
  const sw = [-6, -1.5, 3, 7].map((c): Gap => ({ a: c - 0.6, b: c + 0.6, s: 3.2, t: 5.4 }));
  const sd = door(-hd + 3.2);
  k.wall(1, x0, -hd, hd, F, H, MAT.plaster, CAL, CAL, [...sw.filter((q) => q.a > sd.b + 0.2), sd], 0.4);
  k.wall(1, x1, -hd, hd, F, H, MAT.plaster, CAL, CAL, sw.filter((q) => q.b < hd - 4.4), 0.4);
  k.frame(0, hd, 1, F, g, blue, undefined, 0.4);
  up.forEach((u) => k.frame(0, hd, 1, F, u, blue, undefined, 0.4));
  sw.forEach((u) => k.frame(1, x0, -1, F, u, blue, undefined, 0.4));
  // cunhais azuis e frontão escalonado
  for (const x of [x0 - 0.05, x1 - 0.35]) k.deco(x, F, hd + 0.2, x + 0.4, F + H, hd + 0.3, MAT.plaster, blue);
  k.box(x0 - 0.2, F + H, hd - 0.3, x1 + 0.2, F + H + 0.5, hd + 0.35, MAT.plaster, blue);
  k.box(cx - 3.3, F + H + 0.5, hd - 0.2, cx + 3.3, F + H + 2, hd + 0.2, MAT.plaster, CAL);
  k.box(cx - 1.8, F + H + 2, hd - 0.2, cx + 1.8, F + H + 3.2, hd + 0.2, MAT.plaster, CAL);
  k.deco(cx - 3.4, F + H + 1.85, hd - 0.25, cx + 3.4, F + H + 2.05, hd + 0.28, MAT.plaster, blue);
  k.deco(cx - 1.9, F + H + 3.1, hd - 0.25, cx + 1.9, F + H + 3.3, hd + 0.28, MAT.plaster, blue);
  k.deco(cx - 0.09, F + H + 3.3, hd - 0.09, cx + 0.09, F + H + 4.7, hd + 0.09, MAT.plain, 0x3a342e);
  k.deco(cx - 0.45, F + H + 4.05, hd - 0.09, cx + 0.45, F + H + 4.22, hd + 0.09, MAT.plain, 0x3a342e);
  // nave
  const nave = new Shift(k, cx);
  nave.gable(hw, hd, F + H, 3.1);
  k.deco(x0 + 0.2, F + H - 0.1, -hd + 0.2, x1 - 0.2, F + H - 0.02, hd - 0.2, MAT.wood, 0xb8986e);
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) {
      const bx = cx + s * 2.6;
      const z = 6 - i * 2.4;
      k.box(bx - 1.3, F, z - 0.2, bx + 1.3, F + 0.46, z + 0.2, MAT.wood, 0x7a5530);
      k.box(bx - 1.3, F + 0.46, z + 0.14, bx + 1.3, F + 0.95, z + 0.2, MAT.wood, 0x7a5530);
    }
  }
  k.box(cx - 3.4, F, -hd + 0.4, cx + 2, F + 0.3, -hd + 3.6, MAT.concrete, 0xd8cbb2);
  k.box(cx - 1.2, F + 0.3, -hd + 1.4, cx + 0.8, F + 1.3, -hd + 2.1, MAT.plaster, CAL);
  // torre sineira
  const t0 = x1 + 0.1;
  const t1 = w / 2;
  const tz = hd - 3.9;
  const T = 13;
  const tg = door((t0 + t1) / 2, 1.8);
  k.wall(0, hd, t0, t1, F, T, MAT.plaster, CAL, CAL, [tg, { a: (t0 + t1) / 2 - 0.7, b: (t0 + t1) / 2 + 0.7, s: 9.6, t: 12 }], 0.36);
  k.wall(0, tz, t0, t1, F, T, MAT.plaster, CAL, CAL, [{ a: (t0 + t1) / 2 - 0.7, b: (t0 + t1) / 2 + 0.7, s: 9.6, t: 12 }], 0.36);
  k.wall(1, t1, tz, hd, F, T, MAT.plaster, CAL, CAL, [{ a: hd - 2.65, b: hd - 1.25, s: 9.6, t: 12 }], 0.36);
  k.wall(1, t0, tz, hd, F, T, MAT.plaster, CAL, CAL, [{ a: hd - 2.65, b: hd - 1.25, s: 9.6, t: 12 }], 0.36);
  k.frame(0, hd, 1, F, tg, blue, undefined, 0.36);
  k.box(t0 - 0.2, F + T, tz - 0.3, t1 + 0.35, F + T + 0.4, hd + 0.35, MAT.plaster, blue);
  k.cyl((t0 + t1) / 2, (tz + hd) / 2, 1.9, F + T + 0.4, F + T + 3.6, MAT.tile, 0xc9684a, { top: 0.05 });
  k.deco(t0 - 0.05, F + 8.6, hd + 0.18, t1 + 0.2, F + 8.9, hd + 0.3, MAT.plaster, blue);
  k.cyl((t0 + t1) / 2, (tz + hd) / 2, 0.5, F + 10.4, F + 11.3, MAT.metal, 0xb98a3a, { top: 0.55, solid: false });
  k.spot(cx, F + 0.3, -hd + 2.8, 0, true);
  k.spot(cx - 2.4, F, 7.6);
  k.spot(cx, F, 0);
  k.spot(cx + 3, F, -hd + 4.6);
  k.spot((t0 + t1) / 2, F, hd - 2, 0, true);
};

/** Telhado deslocado em X, para prédios cujo corpo não é centrado. */
class Shift {
  constructor(private readonly k: Kit, private readonly cx: number) {}
  gable(hw: number, hd: number, y: number, rise: number) {
    const e = 0.4;
    const o = { look: LOOKS.roof, ic: CAL, p: e };
    this.k.ramp(this.cx, y, -hd - e, this.cx + hw + e, y + rise, hd - 0.2, 1, MAT.tile, 0xc9684a, o);
    this.k.ramp(this.cx - hw - e, y, -hd - e, this.cx, y + rise, hd - 0.2, 0, MAT.tile, 0xc9684a, o);
  }
}

const cabana: BuildFn = (k, w, d, r) => {
  const H = 2.6;
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick([0xa67c4e, 0x8c6a48, 0xb58f62]);
  base(k, w, d, 0xb08a5c);
  const front = [door(0.6), win(-hw + 1.4, 1.1)];
  const back = [door(-0.8)];
  k.wall(0, hd, -hw, hw, F, H, MAT.wood, col, col, front, 0.18);
  k.wall(0, -hd, -hw, hw, F, H, MAT.wood, col, col, back, 0.18);
  const s = win(0, 1.2);
  k.wall(1, -hw, -hd, hd, F, H, MAT.wood, col, col, [s], 0.18);
  k.wall(1, hw, -hd, hd, F, H, MAT.wood, col, col, [s], 0.18);
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) k.deco(x - 0.14, F - 0.3, z - 0.14, x + 0.14, F + H, z + 0.14, MAT.wood, 0x6b4c2e);
  front.forEach((g) => k.frame(0, hd, 1, F, g, 0x6b4c2e, undefined, 0.18));
  k.gable(0, hw, hd, F + H, (hd + 0.6) * 0.6, r.chance(0.5) ? MAT.metal : MAT.tile, r.pick([0x8f8a80, 0xa5563a]), col, 0.6);
  // varanda
  k.box(-hw, -1, hd + 0.1, hw, F - 0.02, hd + 1.7, MAT.wood, 0x9a7650);
  for (const x of [-hw + 0.1, hw - 0.1]) k.box(x - 0.08, F, hd + 1.5, x + 0.08, F + H - 0.35, hd + 1.66, MAT.wood, 0x6b4c2e);
  k.ramp(-hw - 0.2, F + H - 0.5, hd, hw + 0.2, F + H, hd + 1.9, 3, MAT.metal, 0x8f8a80, { look: LOOKS.slab, solid: false });
  bed(k, -hw + 0.85, -hd + 1.35, F, 0x7d9b6a);
  table(k, hw - 1.2, -0.4, F);
  k.spot(0.4, F, 0.6);
  k.spot(-hw + 1.6, F, hd - 0.9);
  if (r.chance(0.6)) k.spot(hw - 1, F, hd + 0.8);
};

const torre: BuildFn = (k, w, d) => {
  const Y = 6.4;
  const hw = w / 2;
  const hd = d / 2;
  const m = Y / 2;
  // dois lances de escada em volta de um poste central
  k.stairs(-hw, 0, -1.6, -hw + 1.3, m, 2.6, 3, MAT.wood, 0xa67c4e);
  k.box(-hw, m - 0.16, -hd, hw, m, -1.6, MAT.wood, WOOD);
  k.stairs(hw - 1.3, m, -1.6, hw, Y, 2.6, 2, MAT.wood, 0xa67c4e);
  for (const x of [-hw + 0.1, hw - 0.1]) for (const z of [-hd + 0.1, hd - 0.1]) k.box(x - 0.12, -1.5, z - 0.12, x + 0.12, Y + 2.7, z + 0.12, MAT.wood, 0x6b4c2e);
  k.box(-hw, Y - 0.2, 2.6, hw, Y, hd, MAT.wood, WOOD);
  k.box(-hw, Y - 0.2, -hd, hw - 1.35, Y, 2.6, MAT.wood, WOOD);
  const rail = (x0: number, z0: number, x1: number, z1: number) => k.box(x0, Y, z0, x1, Y + 0.95, z1, MAT.wood, 0x8a6238);
  rail(-hw, -hd, -hw + 0.1, hd);
  rail(-hw, -hd, hw - 1.4, -hd + 0.1);
  rail(-hw, hd - 0.1, hw, hd);
  rail(hw - 0.1, 2.6, hw, hd);
  k.gable(0, hw, hd, Y + 2.6, 1.2, MAT.metal, 0x8a5a44, WOOD, 0.3);
  crate(k, -hw + 0.9, -hd + 0.9, Y, 0.8);
  k.spot(-0.6, Y, 1, 2, true);
  k.spot(0, 0, hd + 1);
};

const conteiner: BuildFn = (k, w, d, r) => {
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick([0xb8432e, 0x2f6f8f, 0xd9a441, 0x4f7a4a, 0x8a8f91, 0xd07a3a]);
  if (r.chance(0.35)) {
    k.box(-hw, -0.5, -hd, hw, 0.14, hd, MAT.metal, col, { mt: MAT.wood, ct: 0x8f6c44 });
    k.box(-hw, 0.14, -hd, -hw + 0.1, 2.5, hd, MAT.metal, col);
    k.box(hw - 0.1, 0.14, -hd, hw, 2.5, hd, MAT.metal, col);
    k.box(-hw, 0.14, -hd, hw, 2.5, -hd + 0.1, MAT.metal, col);
    k.box(-hw, 2.5, -hd, hw, 2.62, hd, MAT.metal, col);
    k.deco(-hw - 0.05, 0.1, hd, -hw + 0.05, 2.5, hd + 1.1, MAT.metal, col);
    k.deco(hw - 0.05, 0.1, hd, hw + 0.05, 2.5, hd + 1.1, MAT.metal, col);
    k.spot(0, 0.14, -hd + 1.6, 0, true);
  } else {
    k.box(-hw, -0.5, -hd, hw, 2.62, hd, MAT.metal, col);
    if (r.chance(0.45)) k.box(-hw, 2.62, -hd, hw, 5.24, hd, MAT.metal, r.pick([0xb8432e, 0x2f6f8f, 0xd9a441, 0x8a8f91]));
  }
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) k.deco(x - 0.06, 0, z - 0.06, x + 0.06, 2.64, z + 0.06, MAT.plain, 0x3b3f42);
};

const carro: BuildFn = (k, w, d, r) => {
  const hw = w / 2;
  const hd = d / 2;
  const col = r.pick([0x7fb0b8, 0xd9a05a, 0xb84a38, 0xe8e0cc, 0x6f8a5a]);
  const van = r.chance(0.4);
  k.box(-hw, 0.32, -hd, hw, 0.92, hd, MAT.metal, col);
  if (van) {
    k.box(-hw + 0.04, 0.92, -hd + 0.05, hw - 0.04, 1.42, hd - 0.35, MAT.plain, 0x24303a);
    k.box(-hw + 0.02, 1.42, -hd + 0.02, hw - 0.02, 1.95, hd - 0.4, MAT.metal, 0xf0e8d6);
    for (const z of [-hd + 0.1, -0.4, 0.7, hd - 0.42]) k.deco(-hw, 0.92, z, hw, 1.44, z + 0.12, MAT.metal, 0xf0e8d6);
  } else {
    k.box(-hw + 0.1, 0.92, -hd + 0.6, hw - 0.1, 1.38, 0.75, MAT.plain, 0x24303a);
    k.box(-hw + 0.13, 1.38, -hd + 0.75, hw - 0.13, 1.46, 0.5, MAT.metal, col);
    for (const z of [-hd + 0.6, -0.6, 0.64]) k.deco(-hw + 0.08, 0.92, z, hw - 0.08, 1.4, z + 0.11, MAT.metal, col);
  }
  k.deco(-hw - 0.03, 0.36, hd - 0.02, hw + 0.03, 0.5, hd + 0.09, MAT.plain, 0xb9bdc0);
  k.deco(-hw - 0.03, 0.36, -hd - 0.09, hw + 0.03, 0.5, -hd + 0.02, MAT.plain, 0xb9bdc0);
  for (const x of [-hw + 0.28, hw - 0.28]) k.deco(x - 0.16, 0.6, hd, x + 0.16, 0.82, hd + 0.05, MAT.plain, 0xfff2c4);
  // rodas em disco achatado
  for (const z of [-hd + 0.75, hd - 0.75]) {
    for (const x of [-hw, hw]) {
      k.deco(x - 0.12, 0.08, z - 0.32, x + 0.12, 0.66, z + 0.32, MAT.plain, 0x1f1d1c);
      k.deco(x - 0.13, 0, z - 0.2, x + 0.13, 0.74, z + 0.2, MAT.plain, 0x1f1d1c);
      k.deco(x - 0.14, 0.24, z - 0.13, x + 0.14, 0.5, z + 0.13, MAT.plain, 0xb9bdc0);
    }
  }
};

export const TEMPLATES: Record<string, Template> = {
  casa: { size: [[10, 8], [9, 8.4], [9.6, 7.6]], build: casa },
  sobrado: { size: [[10.4, 9]], build: sobrado },
  predio: { size: [[15, 12.4]], build: predio },
  bloco: { size: [[12, 10.6]], build: predio },
  mercado: { size: [[12, 9]], build: mercado },
  galpao: { size: [[16, 26]], build: galpao },
  igreja: { size: [[14, 22]], build: igreja },
  cabana: { size: [[6.6, 5.8]], build: cabana },
  torre: { size: [[5, 6.4]], build: torre },
  conteiner: { size: [[2.5, 6.1]], build: conteiner },
  carro: { size: [[1.75, 4]], build: carro },
};
