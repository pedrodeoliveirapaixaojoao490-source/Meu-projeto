/**
 * Peças de construção. A mesma lista de primitivas alimenta a colisão (cliente e
 * servidor) e a malha renderizada, então o que se vê é o que se toca.
 */
export const MAT = {
  plaster: 0,
  brick: 1,
  tile: 2,
  wood: 3,
  metal: 4,
  concrete: 5,
  cobble: 6,
  floor: 7,
  rock: 8,
  bark: 9,
  plain: 10,
  grass: 11,
  dirt: 12,
  sand: 13,
} as const;

/** Forma visual da primitiva. */
export const LOOKS = { none: 0, solid: 1, stairs: 2, roof: 3, slab: 4 } as const;

export interface Prim {
  /** 0 caixa, 1 rampa, 2 cilindro */
  k: 0 | 1 | 2;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  /** Direção em que a rampa sobe: 0 +x, 1 -x, 2 +z, 3 -z */
  dir: 0 | 1 | 2 | 3;
  mat: number;
  col: number;
  /** Cor da face interna, material/cor do topo. */
  ic: number;
  mt: number;
  ct: number;
  look: number;
  solid: boolean;
  /** Raio superior relativo (cilindros cônicos) ou beiral (telhados). */
  p: number;
  b: number;
}

export interface LootSpot {
  x: number;
  y: number;
  z: number;
  /** Andar: bots só buscam itens do térreo. */
  floor: number;
  rich: boolean;
}

export interface Gap {
  a: number;
  b: number;
  /** Peitoril e topo, relativos ao piso. */
  s: number;
  t: number;
}

export interface BoxOpts {
  ic?: number;
  mt?: number;
  ct?: number;
  solid?: boolean;
  look?: number;
  p?: number;
}

const DIRS: (0 | 1 | 2 | 3)[][] = [
  [0, 1, 2, 3],
  [3, 2, 0, 1],
  [1, 0, 3, 2],
  [2, 3, 1, 0],
];

/** Emissor de primitivas em coordenadas locais; a frente do prédio é +Z. */
export class Kit {
  constructor(
    private readonly out: Prim[],
    private readonly spots: LootSpot[],
    readonly ox: number,
    readonly oy: number,
    readonly oz: number,
    readonly rot: number,
    readonly b: number,
  ) {}

  private map(x: number, z: number): [number, number] {
    switch (this.rot) {
      case 0:
        return [x + this.ox, z + this.oz];
      case 1:
        return [z + this.ox, -x + this.oz];
      case 2:
        return [-x + this.ox, -z + this.oz];
      default:
        return [-z + this.ox, x + this.oz];
    }
  }

  private push(
    k: 0 | 1 | 2,
    x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
    dir: 0 | 1 | 2 | 3, mat: number, col: number, o: BoxOpts,
  ) {
    const [ax, az] = this.map(x0, z0);
    const [bx, bz] = this.map(x1, z1);
    this.out.push({
      k,
      x0: Math.min(ax, bx), y0: y0 + this.oy, z0: Math.min(az, bz),
      x1: Math.max(ax, bx), y1: y1 + this.oy, z1: Math.max(az, bz),
      dir: DIRS[this.rot][dir],
      mat, col,
      ic: o.ic ?? col,
      mt: o.mt ?? mat,
      ct: o.ct ?? col,
      look: o.look ?? LOOKS.solid,
      solid: o.solid ?? true,
      p: o.p ?? 0,
      b: this.b,
    });
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: number, col: number, o: BoxOpts = {}) {
    this.push(0, x0, y0, z0, x1, y1, z1, 0, mat, col, o);
  }

  /** Enfeite: aparece, mas não colide. */
  deco(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: number, col: number) {
    this.push(0, x0, y0, z0, x1, y1, z1, 0, mat, col, { solid: false });
  }

  ramp(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dir: 0 | 1 | 2 | 3, mat: number, col: number, o: BoxOpts = {}) {
    this.push(1, x0, y0, z0, x1, y1, z1, dir, mat, col, o);
  }

  stairs(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dir: 0 | 1 | 2 | 3, mat: number, col: number) {
    this.push(1, x0, y0, z0, x1, y1, z1, dir, mat, col, { look: LOOKS.stairs });
  }

  cyl(x: number, z: number, r: number, y0: number, y1: number, mat: number, col: number, o: BoxOpts & { top?: number } = {}) {
    this.push(2, x - r, y0, z - r, x + r, y1, z + r, 0, mat, col, { ...o, p: o.top ?? 1 });
  }

  /** Telhado de duas águas. `axis` 0: cumeeira ao longo de X. */
  gable(axis: 0 | 1, hx: number, hz: number, y: number, rise: number, mat: number, col: number, wall: number, eave = 0.45) {
    const o: BoxOpts = { look: LOOKS.roof, ic: wall, p: eave };
    if (axis === 0) {
      this.ramp(-hx - eave, y, 0, hx + eave, y + rise, hz + eave, 3, mat, col, o);
      this.ramp(-hx - eave, y, -hz - eave, hx + eave, y + rise, 0, 2, mat, col, o);
    } else {
      this.ramp(0, y, -hz - eave, hx + eave, y + rise, hz + eave, 1, mat, col, o);
      this.ramp(-hx - eave, y, -hz - eave, 0, y + rise, hz + eave, 0, mat, col, o);
    }
  }

  /** Parede ao longo de X (axis 0) ou Z (axis 1), recortada por vãos. */
  wall(axis: 0 | 1, at: number, a: number, b: number, y: number, h: number, mat: number, col: number, ic: number, gaps: Gap[] = [], t = 0.24) {
    const put = (u0: number, u1: number, v0: number, v1: number) => {
      if (u1 - u0 < 0.03 || v1 - v0 < 0.03) return;
      if (axis === 0) this.box(u0, y + v0, at - t / 2, u1, y + v1, at + t / 2, mat, col, { ic });
      else this.box(at - t / 2, y + v0, u0, at + t / 2, y + v1, u1, mat, col, { ic });
    };
    let c = a;
    for (const g of [...gaps].sort((p, q) => p.a - q.a)) {
      put(c, g.a, 0, h);
      put(g.a, g.b, g.t, h);
      put(g.a, g.b, 0, g.s);
      c = g.b;
    }
    put(c, b, 0, h);
  }

  /** Moldura de vão; janelas ganham folhas de madeira abertas. */
  frame(axis: 0 | 1, at: number, out: 1 | -1, y: number, g: Gap, trim: number, shutter?: number, t = 0.24) {
    const n0 = at + out * (t / 2);
    const n1 = n0 + out * 0.06;
    const d = (u0: number, u1: number, v0: number, v1: number, col: number, mat: number, thick = n1) => {
      if (axis === 0) this.deco(u0, y + v0, Math.min(n0, thick), u1, y + v1, Math.max(n0, thick), mat, col);
      else this.deco(Math.min(n0, thick), y + v0, u0, Math.max(n0, thick), y + v1, u1, mat, col);
    };
    const e = 0.13;
    d(g.a - e, g.a, g.s, g.t, trim, MAT.plain);
    d(g.b, g.b + e, g.s, g.t, trim, MAT.plain);
    d(g.a - e, g.b + e, g.t, g.t + e, trim, MAT.plain);
    if (g.s > 0) d(g.a - e, g.b + e, g.s - 0.1, g.s, trim, MAT.plain, n0 + out * 0.14);
    if (shutter !== undefined) {
      const w = (g.b - g.a) / 2;
      d(g.a - e - w, g.a - e - 0.02, g.s, g.t, shutter, MAT.wood);
      d(g.b + e + 0.02, g.b + e + w, g.s, g.t, shutter, MAT.wood);
    }
  }

  spot(x: number, y: number, z: number, floor = 0, rich = false) {
    const [wx, wz] = this.map(x, z);
    this.spots.push({ x: wx, y: y + this.oy, z: wz, floor, rich });
  }
}
