import { dist, fbm2, Rng } from "../math";
import { barrel, crate, TEMPLATES } from "./buildings";
import { Kit, type LootSpot, MAT, type Prim } from "./kit";
import { CELL, HALF, type Paving, POI, POIS, type Terrain } from "./terrain";

export interface Building {
  type: string;
  x: number;
  y: number;
  z: number;
  /** Meia largura e meia profundidade já no eixo do mundo. */
  hx: number;
  hz: number;
}

/** Espécies: 0 árvore, 1 ipê, 2 coqueiro, 3 mandacaru, 4 arbusto, 5 rocha */
export interface Plant {
  k: 0 | 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
  /** Variação de cor (0 a 1). */
  t: number;
}

export interface Turbine {
  x: number;
  y: number;
  z: number;
  h: number;
  yaw: number;
}

export class Layout {
  readonly prims: Prim[] = [];
  readonly spots: LootSpot[] = [];
  readonly buildings: Building[] = [];
  readonly plants: Plant[] = [];
  readonly paving: Paving[] = [];
  readonly turbines: Turbine[] = [];
  /** Sequências de postes (x, y do topo, z) para desenhar a fiação. */
  readonly wires: number[][] = [];
  lighthouse = { x: 0, y: 0, z: 0 };

  constructor(readonly t: Terrain, readonly rng: Rng) {
    this.vila();
    this.aurora();
    this.porto();
    this.usina();
    this.fazenda();
    this.farol();
    this.mata();
    this.salinas();
    this.antena();
    this.ventos();
    this.ipe();
    this.roadside();
    this.camps();
    this.posts();
    this.vegetation();
  }

  private free(x: number, z: number, hx: number, hz: number, m: number): boolean {
    for (const b of this.buildings) {
      if (Math.abs(b.x - x) < b.hx + hx + m && Math.abs(b.z - z) < b.hz + hz + m) return false;
    }
    return true;
  }

  /** Constrói um modelo se houver espaço. `rot` em quartos de volta (0 = frente para o sul). */
  put(type: string, x: number, z: number, rot = 0, margin = 1): boolean {
    const tpl = TEMPLATES[type];
    const [w, d] = this.rng.pick(tpl.size);
    const hx = (rot % 2 ? d : w) / 2;
    const hz = (rot % 2 ? w : d) / 2;
    if (!this.free(x, z, hx, hz, margin)) return false;
    if (this.t.at(x, z) < 0.8) return false;
    const small = type === "conteiner" || type === "carro";
    const y = small ? this.t.at(x, z) : this.t.flatten(x - hx, z - hz, x + hx, z + hz, 9);
    this.buildings.push({ type, x, y, z, hx, hz });
    tpl.build(new Kit(this.prims, this.spots, x, y, z, rot, this.buildings.length - 1), w, d, this.rng);
    return true;
  }

  private kit(x: number, z: number, rot = 0): Kit {
    return new Kit(this.prims, this.spots, x, this.t.at(x, z), z, rot, -1);
  }
  private pave(kind: Paving["kind"], cx: number, cz: number, x0: number, z0: number, x1: number, z1: number) {
    this.paving.push({ kind, x0: cx + x0, z0: cz + z0, x1: cx + x1, z1: cz + z1 });
  }
  private reserve(x: number, z: number, hx: number, hz: number, type = "area") {
    this.buildings.push({ type, x, y: this.t.at(x, z), z, hx, hz });
  }
  private wallLine(x0: number, z0: number, x1: number, z1: number, h = 1.3, col = 0xe6d9c2, mat: number = MAT.plaster) {
    const n = Math.max(1, Math.round(dist(x0, z0, x1, z1) / 5));
    for (let i = 0; i < n; i++) {
      const ax = x0 + ((x1 - x0) * i) / n;
      const az = z0 + ((z1 - z0) * i) / n;
      const bx = x0 + ((x1 - x0) * (i + 1)) / n;
      const bz = z0 + ((z1 - z0) * (i + 1)) / n;
      const k = this.kit((ax + bx) / 2, (az + bz) / 2);
      const hx = Math.abs(bx - ax) / 2 + 0.12;
      const hz = Math.abs(bz - az) / 2 + 0.12;
      k.box(-hx, -1.5, -hz, hx, h, hz, mat, col);
      k.deco(-hx - 0.04, h, -hz - 0.04, hx + 0.04, h + 0.09, hz + 0.04, mat, 0xb9aa90);
    }
  }
  private fence(x0: number, z0: number, x1: number, z1: number) {
    const n = Math.max(1, Math.round(dist(x0, z0, x1, z1) / 2.6));
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i < n; i++) {
      const ax = x0 + ((x1 - x0) * (i + 0.5)) / n;
      const az = z0 + ((z1 - z0) * (i + 0.5)) / n;
      const k = this.kit(ax, az);
      const l = dist(x0, z0, x1, z1) / n / 2;
      k.box(-0.08, -0.8, -0.08, 0.08, 1.25, 0.08, MAT.wood, 0x7a5a38);
      for (const y of [0.45, 0.95]) {
        if (alongX) k.box(-l, y, -0.04, l, y + 0.12, 0.04, MAT.wood, 0x94703f);
        else k.box(-0.04, y, -l, 0.04, y + 0.12, l, MAT.wood, 0x94703f);
      }
    }
  }

  private vila() {
    const { x, z } = POI.vila;
    const r = this.rng;
    this.put("igreja", x, z - 40, 0);
    this.pave(0, x, z, -30, -30, 30, 30);
    this.pave(0, x, z, -82, -31, 82, -23);
    this.pave(0, x, z, -82, 22, 82, 29);
    this.pave(0, x, z, -64, -68, -56, 66);
    this.pave(0, x, z, 56, -68, 64, 66);
    this.pave(0, x, z, -66, 50, 66, 57);
    this.pave(0, x, z, -66, -68, 66, -60);
    this.pave(0, x, z, -4, 22, 4, 96);
    const home = () => {
      const q = r.next();
      return q < 0.56 ? "casa" : q < 0.86 ? "sobrado" : "mercado";
    };
    const row = (xs: number[], rz: number, rot: number) => xs.forEach((q) => r.chance(0.93) && this.put(home(), x + q, z + rz + r.range(-0.5, 0.5), rot));
    const col = (rx: number, zs: number[], rot: number) => zs.forEach((q) => r.chance(0.95) && this.put(home(), x + rx, z + q, rot));
    row([-48, -34, -20, 20, 34, 48], -37, 0);
    row([-48, -35, -22, 22, 35, 48], 35, 2);
    col(-36, [-13, 1, 15], 1);
    col(36, [-13, 1, 15], 3);
    col(-71, [-50, -34, -10, 6, 40], 1);
    col(71, [-50, -34, -10, 6, 40], 3);
    row([-48, -34, -20, -6, 20, 34, 48], -74, 0);
    row([-48, -34, -20, 20, 34, 48], 64, 2);
    // coreto e chafariz da praça
    const c = this.kit(x - 11, z);
    c.cyl(0, 0, 3.3, -0.6, 0.5, MAT.cobble, 0xe2d6c0);
    for (let i = 0; i < 6; i++) {
      const [px, pz] = [[2.7, 0], [1.35, 2.34], [-1.35, 2.34], [-2.7, 0], [-1.35, -2.34], [1.35, -2.34]][i];
      c.cyl(px, pz, 0.09, 0.5, 3.4, MAT.plain, 0xf3ead9);
    }
    c.cyl(0, 0, 3.6, 3.4, 5.1, MAT.tile, 0xb85a3e, { top: 0.06, solid: false });
    c.spot(0, 0.5, 0, 0, true);
    const f = this.kit(x + 11, z);
    f.cyl(0, 0, 2.5, -0.5, 0.55, MAT.cobble, 0xd9cdb8);
    f.cyl(0, 0, 2.15, 0.55, 0.57, MAT.plain, 0x4fa3bf, { solid: false });
    f.cyl(0, 0, 0.35, 0.5, 2.1, MAT.cobble, 0xe2d6c0);
    f.cyl(0, 0, 1, 1.7, 1.95, MAT.cobble, 0xe2d6c0, { top: 1.1 });
    this.reserve(x - 11, z, 3.6, 3.6);
    this.reserve(x + 11, z, 2.6, 2.6);
    for (const [bx, bz] of [[-18, 14], [-6, 15], [8, 15], [18, 13], [-18, -14], [18, -14]]) {
      const b = this.kit(x + bx, z + bz);
      b.box(-0.9, -0.2, -0.22, 0.9, 0.45, 0.22, MAT.concrete, 0xd8cbb2);
    }
    this.put("carro", x - 22, z - 26, 1, 0);
    this.put("carro", x + 44, z + 25, 1, 0);
    this.put("carro", x + 60, z - 20, 0, 0);
    this.put("carro", x - 60, z + 24, 0, 0);
    this.spots.push({ x: x + 2, y: this.t.at(x + 2, z + 10), z: z + 10, floor: 0, rich: false });
  }

  private aurora() {
    const { x, z } = POI.aurora;
    this.pave(4, x, z, -58, -54, 58, 54);
    this.pave(0, x, z, -13, -14, 13, 14);
    for (const [ix, iz] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
      this.put(ix === 0 ? "bloco" : "predio", x + ix * 38, z + iz * 34, ix < 0 ? 0 : ix > 0 ? 2 : iz < 0 ? 0 : 2);
    }
    this.put("mercado", x - 66, z + 8, 1);
    this.put("mercado", x + 68, z - 6, 3);
    this.wallLine(x - 13, z - 14, x - 5, z - 14, 1);
    this.wallLine(x + 5, z - 14, x + 13, z - 14, 1);
    this.wallLine(x - 13, z + 14, x - 5, z + 14, 1);
    this.wallLine(x + 5, z + 14, x + 13, z + 14, 1);
    for (const [cx, cz, rot] of [[-19, -20, 0], [-19, -8, 0], [19, 6, 0], [19, 20, 0], [-6, 17, 1], [21, -34, 0], [-20, 34, 0]]) this.put("carro", x + cx, z + cz, rot, 0);
    const k = this.kit(x, z);
    crate(k, -4, 3, 0);
    crate(k, 5, -2, 0, 1.3);
    crate(k, 6.4, -2.2, 0, 0.9);
    k.spot(0, 0, 0, 0, true);
  }

  private porto() {
    const { x, z } = POI.porto;
    const r = this.rng;
    this.pave(4, x, z, -66, -66, 60, 62);
    this.put("galpao", x - 46, z - 46, 1);
    this.put("galpao", x - 46, z - 20, 1);
    this.put("galpao", x - 46, z + 16, 1);
    this.put("mercado", x - 48, z + 42, 1);
    for (let iz = 0; iz < 9; iz++) {
      for (let ix = 0; ix < 5; ix++) {
        if (iz === 4 || r.chance(0.24)) continue;
        this.put("conteiner", x - 16 + ix * 12 + r.range(-0.6, 0.6), z - 56 + iz * 13 + r.range(-0.5, 0.5), r.chance(0.7) ? 1 : 0, 0.8);
      }
    }
    // pórtico de carga: marco visual do porto
    const c = this.kit(x + 56, z - 26);
    const Y = 17;
    for (const px of [-5, 5]) for (const pz of [-9, 9]) c.box(px - 0.45, -2, pz - 0.45, px + 0.45, Y, pz + 0.45, MAT.metal, 0xe0b23a);
    for (const px of [-5, 5]) c.box(px - 0.4, Y - 1, -9, px + 0.4, Y, 9, MAT.metal, 0xe0b23a);
    c.box(-18, Y, -1.1, 34, Y + 1.5, 1.1, MAT.metal, 0xd9572b);
    c.box(6, Y - 2.4, -1.5, 9, Y, 1.5, MAT.metal, 0xf3ead9);
    c.deco(18, Y - 6, -0.05, 18.1, Y, 0.05, MAT.plain, 0x2b2622);
    // píer
    const y = this.t.at(x + 58, z + 6);
    const p = new Kit(this.prims, this.spots, x + 58, y, z + 6, 0, -1);
    for (let i = 0; i < 9; i++) {
      p.box(i * 9, -0.28, -3.5, i * 9 + 9, 0.02, 3.5, MAT.wood, 0xa8895f);
      for (const pz of [-3.1, 3.1]) p.cyl(i * 9 + 4.5, pz, 0.24, -9, 0.9, MAT.wood, 0x6b4c2e);
    }
    p.spot(76, 0.02, 0, 0, true);
    crate(p, 70, -2, 0.02);
    crate(p, 52, 2, 0.02, 1.2);
    barrel(p, 40, -2.4, 0.02, 0x2f6f8f);
    this.reserve(x + 95, z + 6, 42, 4);
  }

  private usina() {
    const { x, z } = POI.usina;
    this.pave(1, x, z, -50, -44, 50, 44);
    this.put("galpao", x - 26, z - 16, 0);
    this.put("galpao", x + 22, z - 18, 0);
    const k = this.kit(x - 2, z - 34);
    k.box(-2.8, -1, -2.8, 2.8, 3, 2.8, MAT.brick, 0xc27a5a);
    k.cyl(0, 0, 2.1, 3, 29, MAT.brick, 0xc27a5a, { top: 0.6 });
    k.cyl(0, 0, 1.5, 29, 30, MAT.brick, 0x8f4a36, { solid: false });
    this.reserve(x - 2, z - 34, 3, 3);
    for (let i = 0; i < 4; i++) {
      const s = this.kit(x - 22 + i * 9, z + 26);
      s.cyl(0, 0, 3.4, -1, 10.5, MAT.metal, 0xcfd2cc);
      s.cyl(0, 0, 3.6, 10.5, 12.6, MAT.metal, 0xb3b7b2, { top: 0.12 });
      this.reserve(x - 22 + i * 9, z + 26, 3.5, 3.5);
    }
    const t = this.kit(x + 24, z + 24);
    t.cyl(0, 0, 4, -1, 4.2, MAT.metal, 0xb8623f);
    t.cyl(0, 0, 4.15, 4.2, 4.5, MAT.metal, 0x8f4a30);
    this.reserve(x + 24, z + 24, 4, 4);
    this.put("casa", x + 52, z + 4, 3);
    this.put("casa", x + 54, z + 22, 3);
    this.put("sobrado", x - 56, z + 12, 1);
    this.put("casa", x - 58, z - 12, 1);
    this.put("carro", x + 2, z + 8, 1, 0);
    this.put("conteiner", x + 4, z - 4, 1, 0.5);
    this.put("conteiner", x + 38, z + 34, 0, 0.5);
  }

  private fazenda() {
    const { x, z } = POI.fazenda;
    this.pave(1, x, z, -30, -22, 34, 24);
    this.put("sobrado", x, z - 30, 0);
    this.put("galpao", x + 42, z + 2, 0);
    this.put("casa", x - 34, z - 16, 1);
    this.put("casa", x - 34, z + 4, 1);
    this.put("cabana", x + 24, z - 34, 0);
    this.pave(3, x, z, -26, 32, 30, 70);
    this.pave(3, x, z, -78, -52, -46, -14);
    this.fence(x - 14, z + 8, x + 14, z + 8);
    this.fence(x - 14, z + 27, x + 14, z + 27);
    this.fence(x - 14, z + 8, x - 14, z + 27);
    this.fence(x + 14, z + 8, x + 14, z + 20);
    const k = this.kit(x, z + 16);
    for (const [bx, bz] of [[-8, -4], [-6.4, -4.2], [6, 4], [2, -5]]) k.box(bx - 0.75, -0.2, bz - 0.55, bx + 0.75, 0.95, bz + 0.55, MAT.dirt, 0xf2d27a);
    k.spot(4, 0, -1);
    k.spot(-7, 0, 5);
    const w = this.kit(x - 14, z - 12);
    for (const px of [-1.3, 1.3]) for (const pz of [-1.3, 1.3]) w.box(px - 0.13, -1, pz - 0.13, px + 0.13, 6, pz + 0.13, MAT.wood, 0x7a5a38);
    w.cyl(0, 0, 2.1, 6, 8.6, MAT.wood, 0xa67c4e);
    w.cyl(0, 0, 2.3, 8.6, 9.8, MAT.metal, 0x8a5a44, { top: 0.1 });
    this.reserve(x - 14, z - 12, 1.6, 1.6);
    this.put("carro", x + 14, z - 12, 0, 0);
  }

  private farol() {
    const { x, z } = POI.farol;
    const k = this.kit(x + 10, z - 12);
    k.cyl(0, 0, 4.6, -2, 0.9, MAT.cobble, 0xd9cdb8);
    for (let i = 0; i < 5; i++) {
      const a = 3.5 - i * 0.26;
      k.cyl(0, 0, a, 0.9 + i * 4.2, 0.9 + (i + 1) * 4.2, MAT.plaster, i % 2 ? 0xc7362b : 0xf3ead9, { top: (a - 0.26) / a });
    }
    k.cyl(0, 0, 3.2, 21.9, 22.3, MAT.metal, 0x3b3f42);
    k.cyl(0, 0, 1.5, 22.3, 24.6, MAT.plain, 0xfff2c4);
    k.cyl(0, 0, 1.95, 24.6, 26.3, MAT.metal, 0xc7362b, { top: 0.05 });
    this.lighthouse = { x: x + 10, y: this.t.at(x + 10, z - 12) + 23.4, z: z - 12 };
    this.reserve(x + 10, z - 12, 4.7, 4.7);
    this.put("casa", x - 14, z + 4, 1);
    this.put("sobrado", x + 12, z + 18, 2);
    this.wallLine(x - 28, z - 22, x - 6, z - 30, 1.1);
    this.wallLine(x + 24, z - 6, x + 26, z + 14, 1.1);
    this.spots.push({ x: x + 10, y: this.t.at(x + 10, z - 6.5) + 0.05, z: z - 6.3, floor: 0, rich: true });
  }

  private mata() {
    const { x, z } = POI.mata;
    const r = this.rng;
    let n = 0;
    for (let i = 0; i < 60 && n < 9; i++) {
      const px = x + r.range(-95, 95);
      const pz = z + r.range(-85, 85);
      if (dist(px, pz, x, z) > 98 || this.t.roadAt(px, pz) < 9) continue;
      if (this.put("cabana", px, pz, r.int(0, 3), 16)) n++;
    }
    this.put("torre", x + 14, z + 10, 0, 3);
  }

  private salinas() {
    const { x, z } = POI.salinas;
    const r = this.rng;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if (!(i === 1 && j === 1)) this.pave(2, x, z, -76 + i * 38, -52 + j * 36, -42 + i * 38, -20 + j * 36);
    this.put("galpao", x - 22, z + 2, 1, 2);
    this.put("cabana", x + 34, z - 58, 2);
    this.put("cabana", x - 60, z - 60, 2);
    this.put("casa", x + 60, z - 44, 3);
    this.put("conteiner", x + 4, z + 26, 1);
    this.put("carro", x - 4, z - 14, 1, 0);
    for (let i = 0; i < 13; i++) {
      const px = x + r.range(-74, 74);
      const pz = z + r.range(-50, 54);
      const s = r.range(2.2, 4);
      if (!this.free(px, pz, s, s, 1.5)) continue;
      const k = this.kit(px, pz);
      k.cyl(0, 0, s, -0.5, s * 0.72, MAT.sand, 0xffffff, { top: 0.1 });
      this.reserve(px, pz, s, s, "sal");
      if (r.chance(0.4)) k.spot(s + 0.8, 0, 0);
    }
  }

  private antena() {
    const { x, z } = POI.antena;
    this.pave(4, x, z, -32, -28, 32, 30);
    const k = this.kit(x, z - 12);
    for (let i = 0; i < 8; i++) {
      const a = 2.6 - i * 0.28;
      const b = 2.6 - (i + 1) * 0.28;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(Math.min(sx * a, sx * b) - 0.12, i * 4.4 - (i ? 0 : 1.5), Math.min(sz * a, sz * b) - 0.12, Math.max(sx * a, sx * b) + 0.12, (i + 1) * 4.4, Math.max(sz * a, sz * b) + 0.12, MAT.metal, i % 2 ? 0xf3ead9 : 0xc7362b, { solid: i < 2 });
      const y = (i + 1) * 4.4;
      for (const s of [-1, 1]) {
        k.deco(-b, y - 0.1, s * b - 0.07, b, y + 0.1, s * b + 0.07, MAT.metal, 0x9aa0a5);
        k.deco(s * b - 0.07, y - 0.1, -b, s * b + 0.07, y + 0.1, b, MAT.metal, 0x9aa0a5);
      }
    }
    k.cyl(0, 0, 0.12, 35, 41, MAT.metal, 0xc7362b, { solid: false });
    this.reserve(x, z - 12, 2.8, 2.8);
    this.put("bloco", x - 22, z + 8, 0);
    this.put("mercado", x + 21, z + 12, 2);
    this.put("conteiner", x + 22, z - 14, 0);
    this.put("conteiner", x - 16, z - 20, 1);
    this.wallLine(x - 34, z - 30, x + 34, z - 30, 2.2, 0xc9c2b3, MAT.concrete);
    this.wallLine(x - 34, z - 30, x - 34, z + 30, 2.2, 0xc9c2b3, MAT.concrete);
    this.wallLine(x + 34, z - 30, x + 34, z - 4, 2.2, 0xc9c2b3, MAT.concrete);
    this.wallLine(x + 34, z + 6, x + 34, z + 30, 2.2, 0xc9c2b3, MAT.concrete);
    this.wallLine(x - 34, z + 30, x - 6, z + 30, 2.2, 0xc9c2b3, MAT.concrete);
    this.wallLine(x + 6, z + 30, x + 34, z + 30, 2.2, 0xc9c2b3, MAT.concrete);
    const c = this.kit(x + 6, z + 2);
    crate(c, 0, 0, 0, 1.3);
    crate(c, 1.6, 0.2, 0, 1);
    c.spot(-2, 0, 0, 0, true);
  }

  private ventos() {
    const { x, z } = POI.ventos;
    this.pave(1, x, z, -40, -5, 40, 5);
    for (const q of [-34, -20, -6, 8, 22, 36]) {
      this.put(q === 8 ? "mercado" : "casa", x + q, z - 12, 0);
      if (q !== -6) this.put(q === 22 ? "sobrado" : "casa", x + q, z + 13, 2);
    }
    for (const [tx, tz] of [[x + 60, z - 46], [x + 8, z - 58], [x + 74, z + 40], [x + 96, z - 6], [x + 118, z - 60]]) {
      const y = this.t.at(tx, tz);
      if (y < 1 || !this.free(tx, tz, 2, 2, 3)) continue;
      const k = this.kit(tx, tz);
      k.cyl(0, 0, 1.25, -2, 32, MAT.plain, 0xf2f0ea, { top: 0.55 });
      this.turbines.push({ x: tx, y: y + 32, z: tz, h: 32, yaw: 2.6 });
      this.reserve(tx, tz, 1.5, 1.5);
    }
  }

  private ipe() {
    const { x, z } = POI.ipe;
    this.put("mercado", x - 4, z - 17, 0);
    this.put("casa", x + 14, z - 16, 0);
    this.put("casa", x - 22, z - 18, 0);
    this.put("sobrado", x - 16, z + 17, 2);
    this.put("casa", x + 2, z + 18, 2);
    this.put("casa", x + 22, z + 20, 2);
    this.wallLine(x + 30, z - 24, x + 30, z - 10, 1.2);
    this.put("carro", x + 6, z + 2, 1, 0);
  }

  /** Sítios isolados ao longo das estradas. */
  private roadside() {
    const r = this.rng;
    for (const road of this.t.roads) {
      const n = road.pts.length / 2;
      for (let i = 14; i < n - 14; i += r.int(24, 34)) {
        const px = road.pts[i * 2];
        const pz = road.pts[i * 2 + 1];
        if (POIS.some((p) => dist(px, pz, p.x, p.z) < p.r + 24)) continue;
        const dx = road.pts[i * 2 + 2] - px;
        const dz = road.pts[i * 2 + 3] - pz;
        const l = Math.sqrt(dx * dx + dz * dz) || 1;
        const side = r.chance(0.5) ? 1 : -1;
        const nx = (-dz / l) * side;
        const nz = (dx / l) * side;
        const bx = px + nx * 15;
        const bz = pz + nz * 15;
        // a frente aponta para a estrada
        const rot = Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 3 : 1) : nz > 0 ? 2 : 0;
        const kind = r.next();
        if (this.put(kind < 0.55 ? "casa" : kind < 0.8 ? "cabana" : "sobrado", bx, bz, rot, 6) && r.chance(0.5)) {
          this.put("carro", px + nx * 7 + dx * 3, pz + nz * 7 + dz * 3, Math.abs(nx) > Math.abs(nz) ? 0 : 1, 1);
        }
      }
    }
  }

  /** Pontos de cobertura em campo aberto. */
  private camps() {
    const r = this.rng;
    let n = 0;
    for (let i = 0; i < 400 && n < 30; i++) {
      const x = r.range(-470, 470);
      const z = r.range(-470, 470);
      if (this.t.at(x, z) < 2.4 || this.t.roadAt(x, z) < 10) continue;
      if (POIS.some((p) => dist(x, z, p.x, p.z) < p.r + 8)) continue;
      if (!this.free(x, z, 5, 5, 20)) continue;
      if (n < 4) {
        if (this.put("torre", x, z, r.int(0, 3), 10)) n++;
        continue;
      }
      n++;
      const k = this.kit(x, z);
      k.box(-2.6, -0.8, -1.4, -0.4, 1, -0.7, MAT.dirt, 0xe6d3a8);
      k.box(-2.7, -0.8, -1.2, -2, 1, 1.4, MAT.dirt, 0xe6d3a8);
      crate(k, 1.6, 0.8, -0.05, 1.25);
      if (r.chance(0.5)) crate(k, 1.7, 0.7, 1.2, 0.9);
      crate(k, 0.4, 1.4, -0.05, 0.9, 0x9d7a4c);
      if (r.chance(0.5)) barrel(k, 2.6, -0.9, -0.05, 0xb8432e);
      k.spot(-0.6, 0, 0.3, 0, r.chance(0.35));
      this.reserve(x, z, 3, 2.4, "acampamento");
    }
  }

  private posts() {
    for (const road of this.t.roads) {
      if (road.width < 6) continue;
      const line: number[] = [];
      const n = road.pts.length / 2;
      for (let i = 6; i < n - 6; i += 12) {
        const px = road.pts[i * 2];
        const pz = road.pts[i * 2 + 1];
        const dx = road.pts[i * 2 + 2] - px;
        const dz = road.pts[i * 2 + 3] - pz;
        const l = Math.sqrt(dx * dx + dz * dz) || 1;
        const x = px - (dz / l) * (road.width / 2 + 2.4);
        const z = pz + (dx / l) * (road.width / 2 + 2.4);
        if (!this.free(x, z, 0.3, 0.3, 0.8) || dist(x, z, POI.vila.x, POI.vila.z) < 34) continue;
        const k = this.kit(x, z);
        k.cyl(0, 0, 0.15, -1, 7.6, MAT.wood, 0x7d6a55, { top: 0.7 });
        if (Math.abs(dx) > Math.abs(dz)) k.deco(-0.05, 7, -0.9, 0.05, 7.14, 0.9, MAT.wood, 0x6b5a48);
        else k.deco(-0.9, 7, -0.05, 0.9, 7.14, 0.05, MAT.wood, 0x6b5a48);
        line.push(x, this.t.at(x, z) + 7.15, z);
      }
      if (line.length > 3) this.wires.push(line);
    }
  }

  private vegetation() {
    const t = this.t;
    const r = this.rng;
    // ocupação por célula do terreno, para não plantar em piso construído
    const n = (HALF * 2) / CELL;
    const busy = new Uint8Array(n * n);
    const mark = (x0: number, z0: number, x1: number, z1: number, v: number) => {
      const a = Math.max(0, Math.floor((x0 + HALF) / CELL));
      const b = Math.min(n - 1, Math.floor((x1 + HALF) / CELL));
      const c = Math.max(0, Math.floor((z0 + HALF) / CELL));
      const d = Math.min(n - 1, Math.floor((z1 + HALF) / CELL));
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) busy[j * n + i] = Math.max(busy[j * n + i], v);
    };
    for (const p of this.paving) mark(p.x0, p.z0, p.x1, p.z1, 2);
    for (const b of this.buildings) mark(b.x - b.hx - 1.6, b.z - b.hz - 1.6, b.x + b.hx + 1.6, b.z + b.hz + 1.6, 2);

    const step = 6.4;
    for (let gz = -560; gz < 560; gz += step) {
      for (let gx = -560; gx < 560; gx += step) {
        const x = gx + r.next() * step;
        const z = gz + r.next() * step;
        const roll = r.next();
        const kind = r.next();
        const size = r.next();
        const spin = r.next();
        const tint = r.next();
        const y = t.at(x, z);
        if (y < 0.7) continue;
        const road = t.roadAt(x, z);
        if (road < 6.5) continue;
        if (busy[Math.floor((z + HALF) / CELL) * n + Math.floor((x + HALF) / CELL)]) continue;
        const forest = t.forest(x, z);
        const dry = t.dry(x, z);
        const town = POIS.some((p) => p.y !== null && dist(x, z, p.x, p.z) < p.r * 0.92) ? 0.35 : 1;
        const beach = y < 3.4;
        const add = (k: Plant["k"], s: number) => this.plants.push({ k, x, y, z, s, r: spin * 6.28318, t: tint });
        if (beach) {
          if (roll < 0.075) add(2, 0.85 + size * 0.45);
          else if (roll < 0.1) add(5, 0.5 + size * 0.9);
          continue;
        }
        const clump = fbm2(x / 38, z / 38, 2, t.seed + 41);
        if (roll < (forest * 0.62 + (clump > 0.25 ? 0.07 : 0.022) * (1 - dry * 0.6)) * town) {
          if (kind < 0.09 && forest < 0.7) add(1, 0.85 + size * 0.4);
          else if (kind < 0.12) add(2, 0.9 + size * 0.4);
          else add(0, 0.78 + size * 0.62);
        } else if (roll < 0.66 + dry * 0.035 * town && roll > 0.66) {
          add(3, 0.75 + size * 0.7);
        } else if (roll > 0.72 && roll < 0.72 + (0.045 + forest * 0.12) * town) {
          add(4, 0.7 + size * 0.8);
        } else if (roll > 0.9 && roll < 0.915 + (y > 22 ? 0.03 : 0)) {
          add(5, 0.6 + size * size * 2.3);
        }
      }
    }
    // ipês que marcam o vale e a praça
    const v = POI.ipe;
    for (let i = 0; i < 46; i++) {
      const x = v.x + r.range(-95, 95);
      const z = v.z + r.range(-85, 85);
      const s = r.range(0.95, 1.35);
      const q = r.next();
      if (t.roadAt(x, z) < 7 || !this.free(x, z, 2, 2, 1.5)) continue;
      this.plants.push({ k: 1, x, y: t.at(x, z), z, s, r: q * 6.28318, t: q });
    }
    const p = POI.vila;
    for (const [dx, dz] of [[-20, 9], [21, 8], [-21, -9], [20, -9], [13, 19], [-13, -20]]) {
      this.plants.push({ k: 1, x: p.x + dx, y: t.at(p.x + dx, p.z + dz), z: p.z + dz, s: 0.95, r: dx, t: 0.2 });
    }
  }
}
