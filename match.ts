import { BotBrain, BOT_NAMES } from "./bots";
import { BACKS, CAMOS, characterOf, CHARACTERS, CHUTES, DEFAULT_LOADOUT, HEADS, type Loadout, OUTFITS, type PerkId } from "./catalog";
import { ITEM, ITEM_INDEX } from "./items";
import { clamp, dist, lerp, Rng, round2, smoothstep } from "./math";
import { eyeHeight, moveAir, moveGround, type Mover, PART, PART_MUL, rayBody } from "./physics";
import type { ActorMeta, ClientMsg, GameEvent, LootNet, MeState, Phase, ServerMsg, Vec3, ZoneNet } from "./protocol";
import {
  AIR, BODY, type Difficulty, FLAG, MAX_PLAYERS, type MatchResult, MODE, rewardFor, SPEED, ZONE_PHASES, ZONE_START_RADIUS,
} from "./rules";
import { AMMO, AMMO_TYPES, damageAt, MELEE, WEAPON_INDEX, WEAPONS } from "./weapons";
import type { World } from "./world/world";

export interface Gun {
  w: number;
  mag: number;
}
export interface Loot {
  id: number;
  item: string;
  n: number;
  x: number;
  y: number;
  z: number;
  /** Durabilidade restante (proteções) ou carregador (armas). */
  q: number;
  floor: number;
}
interface Nade {
  item: string;
  by: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
}

/** Causas de eliminação que não são armas (índices negativos). */
export const CAUSE = { zone: -1, nade: -2, fall: -3, left: -4 } as const;
export const CAUSE_LABEL: Record<number, string> = { [-1]: "Seca", [-2]: "Granada", [-3]: "Queda", [-4]: "Desistiu" };

export class Actor implements Mover {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  mode: number = MODE.plane;
  grounded = false;
  crouch = false;
  aim = false;
  sprint = false;
  swim = false;

  alive = true;
  hp = 100;
  armor = 0;
  armorLv = 0;
  helm = 0;
  helmLv = 0;
  guns: (Gun | null)[] = [null, null, null, { w: MELEE, mag: 0 }];
  slot = 3;
  ammo: number[] = AMMO_TYPES.map(() => 0);
  items: Record<string, number> = { rapadura: 0, coco: 0, kit: 0, granada: 0, poeira: 0 };
  nextFire = 0;
  reloadEnd = 0;
  use: string | null = null;
  useEnd = 0;
  regen = 0;
  kills = 0;
  dealt = 0;
  place = 0;
  deadAt = 0;
  firedAt = -9;
  noiseAt = -9;
  noiseR = 0;
  hitBy = 0;
  hitAt = -9;
  lastState = 0;
  /** Créditos de deslocamento e de subida, contra passos impossíveis. */
  run = 60;
  climb = 8;
  /** Número da última correção de posição enviada ao dono. */
  fixN = 0;
  /** Sem conexão agora: o servidor conduz o corpo. */
  away = false;
  /** Posições recentes, para julgar cada tiro no instante em que foi dado. */
  readonly trail: { t: number; x: number; y: number; z: number; crouch: boolean }[] = [];
  viewId = 0;
  tickParity = 0;
  gone = false;
  settled = false;
  bot: BotBrain | null = null;
  readonly perk: PerkId;
  readonly perkValue: number;

  constructor(readonly meta: ActorMeta) {
    const c = characterOf(meta.lo.personagem);
    this.perk = c.perk.id;
    this.perkValue = c.perk.value;
    this.viewId = meta.id;
  }
  get id(): number {
    return this.meta.id;
  }
  perkFor(id: PerkId): number {
    return this.perk === id ? this.perkValue : 1;
  }
  get gun(): Gun {
    return this.guns[this.slot] ?? this.guns[3]!;
  }
  flags(now: number): number {
    return (
      (this.crouch ? FLAG.crouch : 0) |
      (this.aim ? FLAG.aim : 0) |
      (this.sprint ? FLAG.sprint : 0) |
      (this.grounded ? FLAG.grounded : 0) |
      (this.swim ? FLAG.swim : 0) |
      (this.reloadEnd > now ? FLAG.reload : 0) |
      (this.use ? FLAG.heal : 0) |
      (now - this.firedAt < 0.16 ? FLAG.fire : 0)
    );
  }
}

export interface MatchOptions {
  world: World;
  mode: "online" | "offline";
  seed: number;
  difficulty: Difficulty;
  total?: number;
  onResult?: (a: Actor, r: MatchResult) => void;
}

const COMMON: [string, number][] = [["tico", 14], ["juriti", 9], ["marimbondo", 13], ["sagui", 11], ["jararaca", 13], ["gaviao", 8], ["queixada", 10], ["trovoada", 5], ["seriema", 6], ["tatu", 2.5], ["harpia", 2]];
const RICH: [string, number][] = [["juriti", 4], ["marimbondo", 6], ["sagui", 10], ["jararaca", 14], ["gaviao", 16], ["queixada", 8], ["trovoada", 10], ["seriema", 12], ["tatu", 8], ["harpia", 7]];

/**
 * Partida autoritativa. Roda igual no servidor (online) e no navegador
 * (offline): recebe mensagens dos humanos, simula bots, zona, saque e dano.
 */
export class Match {
  readonly world: World;
  readonly rng: Rng;
  readonly actors: Actor[] = [];
  readonly byId = new Map<number, Actor>();
  readonly loot = new Map<number, Loot>();
  /** Quantos bots estão atrás de cada jogador. */
  readonly hunters = new Map<number, number>();
  readonly smokes: { x: number; y: number; z: number; until: number }[] = [];
  readonly plane = { x: 0, z: 0, dx: 1, dz: 0, t0: 0 };
  readonly zone: ZoneNet;
  time = 0;
  phase: Phase = "espera";
  alive = 0;

  private events: GameEvent[] = [];
  private nades: Nade[] = [];
  private crates: { x: number; y: number; z: number; at: number }[] = [];
  /** Todas as caixas lançadas, para quem retoma a partida. */
  private readonly drops: { x: number; y: number; z: number; at: number }[] = [];
  private nextId = 1;
  private nextLoot = 1;
  private zoneTick = 0;
  private ticks = 0;
  private zr0 = 0;
  private zx0 = 0;
  private zz0 = 0;

  constructor(readonly opt: MatchOptions) {
    this.world = opt.world;
    this.rng = new Rng(opt.seed);
    this.zone = { cx: 0, cz: 0, r: ZONE_START_RADIUS, nx: 0, nz: 0, nr: ZONE_PHASES[0].radius, i: 0, closing: false, end: ZONE_PHASES[0].wait };
  }

  // ------------------------------------------------------------------ elenco

  addHuman(name: string, level: number, lo: Loadout): Actor {
    return this.add({ id: this.nextId++, name, bot: false, level, lo });
  }
  private add(meta: ActorMeta): Actor {
    const a = new Actor(meta);
    this.actors.push(a);
    this.byId.set(a.id, a);
    this.alive++;
    return a;
  }
  private fillBots() {
    const names = [...BOT_NAMES];
    const total = this.opt.total ?? MAX_PLAYERS;
    while (this.actors.length < total) {
      const name = names.splice(this.rng.int(0, names.length - 1), 1)[0] ?? `Recruta ${this.actors.length}`;
      const r = this.rng;
      const lo: Loadout = {
        ...DEFAULT_LOADOUT,
        personagem: r.pick(CHARACTERS).id,
        roupa: r.pick(OUTFITS).id,
        cabeca: r.pick(HEADS).id,
        costas: r.pick(BACKS).id,
        paraquedas: r.pick(CHUTES).id,
        camuflagem: r.chance(0.4) ? r.pick(CAMOS).id : "arm_padrao",
      };
      const a = this.add({ id: this.nextId++, name, bot: true, level: r.int(1, 48), lo });
      a.bot = new BotBrain(this, a, this.opt.difficulty);
    }
  }

  start() {
    const r = this.rng;
    const ang = r.next() * Math.PI * 2;
    const off = r.range(-150, 150);
    this.plane.dx = Math.cos(ang);
    this.plane.dz = Math.sin(ang);
    this.plane.x = -this.plane.dx * AIR.planeReach - this.plane.dz * off;
    this.plane.z = -this.plane.dz * AIR.planeReach + this.plane.dx * off;
    this.plane.t0 = 0;
    this.pickNext(0);
    this.fillBots();
    this.spawnLoot();
    this.phase = "aviao";
    const pos = this.planePos();
    for (const a of this.actors) {
      a.x = pos[0];
      a.y = pos[1];
      a.z = pos[2];
      a.yaw = Math.atan2(this.plane.dx, this.plane.dz);
      a.bot?.planDrop();
    }
  }

  planePos(): Vec3 {
    const d = (this.time - this.plane.t0) * AIR.planeSpeed;
    return [this.plane.x + this.plane.dx * d, AIR.planeAlt, this.plane.z + this.plane.dz * d];
  }

  // ------------------------------------------------------------------- saque

  private weighted(list: [string, number][]): string {
    let sum = 0;
    for (const [, w] of list) sum += w;
    let k = this.rng.next() * sum;
    for (const [id, w] of list) if ((k -= w) <= 0) return id;
    return list[0][0];
  }

  private spawnLoot() {
    const r = this.rng;
    for (const s of this.world.layout.spots) {
      if (!s.rich && r.chance(0.08)) continue;
      const near = (): Vec3 => [s.x + r.range(-0.55, 0.55), s.y, s.z + r.range(-0.55, 0.55)];
      const k = r.next();
      if (k < (s.rich ? 0.64 : 0.44)) {
        const id = this.weighted(s.rich ? RICH : COMMON);
        this.put(id, 1, s.x, s.y, s.z, s.floor);
        const t = WEAPONS[WEAPON_INDEX[id]].ammo!;
        for (let i = 0; i < (s.rich ? 2 : 1); i++) this.put(`mun_${t}`, AMMO[t].pack, ...near(), s.floor);
      } else if (k < 0.62) this.put(`mun_${r.pick(AMMO_TYPES)}`, 0, s.x, s.y, s.z, s.floor);
      else if (k < 0.8) this.put(this.weighted([["rapadura", 5], ["coco", 3], ["kit", 2]]), 1, s.x, s.y, s.z, s.floor);
      else if (k < 0.94) {
        const lv = this.weighted(s.rich ? [["1", 2], ["2", 5], ["3", 3]] : [["1", 6], ["2", 3], ["3", 0.8]]);
        this.put(`${r.chance(0.5) ? "colete" : "capacete"}${lv}`, 1, s.x, s.y, s.z, s.floor);
      } else this.put(r.chance(0.6) ? "granada" : "poeira", 1, s.x, s.y, s.z, s.floor);
      if (r.chance(0.42)) this.put(this.weighted([["rapadura", 5], ["coco", 2.5], ["granada", 2], ["poeira", 1], ["mun_leve", 4], ["mun_media", 4], ["mun_cartucho", 2], ["mun_pesada", 2]]), 0, ...near(), s.floor);
    }
  }

  /** Cria um item no chão. `n` = 0 usa a quantidade padrão. */
  put(item: string, n: number, x: number, y: number, z: number, floor = 0, q = -1): Loot {
    const def = ITEM[item];
    if (n <= 0) n = def.kind === "municao" ? AMMO[item.slice(4) as keyof typeof AMMO].pack : 1;
    if (q < 0) q = def.kind === "arma" ? WEAPONS[WEAPON_INDEX[item]].mag : (def.durability ?? 0);
    const l: Loot = { id: this.nextLoot++, item, n, x, y: this.world.supportAt(x, z, y + 0.3, 0.05, 0.3), z, q, floor };
    this.loot.set(l.id, l);
    return l;
  }
  private drop(item: string, n: number, a: { x: number; y: number; z: number }, q = -1, spread = 0.9): LootNet {
    const ang = this.rng.next() * 6.283;
    const d = spread * (0.4 + this.rng.next() * 0.6);
    let x = a.x + Math.cos(ang) * d;
    let z = a.z + Math.sin(ang) * d;
    if (!this.world.clear(a.x, a.y + 0.7, a.z, x, a.y + 0.7, z)) {
      x = a.x;
      z = a.z;
    }
    const floor = a.y - this.world.heightAt(a.x, a.z) > 1.4 ? 1 : 0;
    return netLoot(this.put(item, n, x, a.y + 0.2, z, floor, q));
  }

  /** Pega um item: devolve true se algo mudou de mãos. */
  pick(a: Actor, id: number): boolean {
    const l = this.loot.get(id);
    if (!l || !a.alive || a.mode !== MODE.ground) return false;
    if (dist(a.x, a.z, l.x, l.z) > 3.2 || Math.abs(a.y - l.y) > 2.4) return false;
    const def = ITEM[l.item];
    const added: LootNet[] = [];
    let got = l.n;
    if (def.kind === "arma") {
      const wi = WEAPON_INDEX[l.item];
      const w = WEAPONS[wi];
      let s: number;
      if (w.slot === "secondary") s = 2;
      else if (!a.guns[0]) s = 0;
      else if (!a.guns[1]) s = 1;
      else s = a.slot === 1 ? 1 : 0;
      const old = a.guns[s];
      if (old) added.push(this.drop(WEAPONS[old.w].id, 1, a, old.mag, 0.5));
      a.guns[s] = { w: wi, mag: l.q };
      if (a.slot === 3 || a.slot === s || (a.slot === 2 && s < 2)) this.select(a, s, true);
    } else if (def.kind === "municao") {
      const t = AMMO_TYPES.indexOf(l.item.slice(4) as (typeof AMMO_TYPES)[number]);
      got = Math.min(l.n, AMMO[AMMO_TYPES[t]].max - a.ammo[t]);
      if (got <= 0) return false;
      a.ammo[t] += got;
    } else if (def.kind === "colete" || def.kind === "capacete") {
      const vest = def.kind === "colete";
      const lv = vest ? a.armorLv : a.helmLv;
      const q = vest ? a.armor : a.helm;
      if (def.tier < lv || (def.tier === lv && l.q <= q)) return false;
      if (lv > 0 && q > 4) added.push(this.drop(`${def.kind}${lv}`, 1, a, q, 0.5));
      if (vest) {
        a.armorLv = def.tier;
        a.armor = l.q;
      } else {
        a.helmLv = def.tier;
        a.helm = l.q;
      }
    } else {
      got = Math.min(l.n, (def.max ?? 1) - (a.items[l.item] ?? 0));
      if (got <= 0) return false;
      a.items[l.item] = (a.items[l.item] ?? 0) + got;
    }
    if (got >= l.n) {
      this.loot.delete(id);
      this.events.push({ e: "gone", ids: [id] });
    } else {
      l.n -= got;
      added.push(netLoot(l));
    }
    if (added.length) this.events.push({ e: "loot", add: added });
    if (!a.bot) this.events.push({ e: "got", i: ITEM_INDEX[l.item], n: got, to: [a.id] });
    return true;
  }

  // ------------------------------------------------------------------- ações

  leap(a: Actor) {
    if (a.mode !== MODE.plane || this.phase === "espera") return;
    const p = this.planePos();
    a.mode = MODE.fall;
    a.x = p[0];
    a.y = p[1] - 3;
    a.z = p[2];
    a.vx = this.plane.dx * 24;
    a.vz = this.plane.dz * 24;
    a.vy = -4;
    a.lastState = this.time;
    a.run = 90;
  }

  select(a: Actor, s: number, force = false) {
    if (s < 0 || s > 3 || !a.guns[s] || (s === a.slot && !force)) return;
    a.slot = s;
    a.reloadEnd = 0;
    a.nextFire = Math.max(a.nextFire, this.time + 0.32);
    this.cancelUse(a);
  }

  reload(a: Actor) {
    const g = a.gun;
    const w = WEAPONS[g.w];
    if (!a.alive || !w.ammo || a.reloadEnd > 0 || g.mag >= w.mag || a.ammo[AMMO_TYPES.indexOf(w.ammo)] <= 0) return;
    this.cancelUse(a);
    a.reloadEnd = this.time + w.reload * a.perkFor("recarga");
  }

  useItem(a: Actor, item: string) {
    const def = ITEM[item];
    if (!a.alive || a.mode !== MODE.ground || def?.kind !== "cura" || !(a.items[item] > 0) || a.use || a.swim) return;
    if (a.hp >= 100 && !def.regen) return;
    a.reloadEnd = 0;
    a.use = item;
    a.useEnd = this.time + (def.use ?? 2) * a.perkFor("cura");
  }
  cancelUse(a: Actor) {
    a.use = null;
    a.useEnd = 0;
  }

  throwItem(a: Actor, item: string, o: Vec3, v: Vec3) {
    if (!a.alive || a.mode !== MODE.ground || !(a.items[item] > 0) || ITEM[item]?.kind !== "arremesso") return;
    if (dist(o[0], o[2], a.x, a.z) > 3) return;
    const sp = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    const k = sp > 24 ? 24 / sp : 1;
    a.items[item]--;
    this.cancelUse(a);
    a.nextFire = Math.max(a.nextFire, this.time + 0.55);
    this.nades.push({ item, by: a.id, x: o[0], y: o[1], z: o[2], vx: v[0] * k, vy: v[1] * k, vz: v[2] * k, fuse: item === "granada" ? 2.6 : 1.7 });
    this.events.push({ e: "throw", id: a.id, i: item, o, v: [v[0] * k, v[1] * k, v[2] * k], x: a.x, z: a.z });
  }

  dropGun(a: Actor, s: number) {
    const g = a.guns[s];
    if (!g || s === 3 || !a.alive) return;
    a.guns[s] = null;
    this.events.push({ e: "loot", add: [this.drop(WEAPONS[g.w].id, 1, a, g.mag, 0.7)] });
    if (a.slot === s) this.select(a, a.guns[0] ? 0 : a.guns[1] ? 1 : a.guns[2] ? 2 : 3, true);
  }

  /** Gasta uma bala se a arma puder atirar agora. */
  private spend(a: Actor, slack: number): boolean {
    const g = a.gun;
    const w = WEAPONS[g.w];
    if (!a.alive || a.mode !== MODE.ground || a.swim || !w.ammo || g.mag <= 0) return false;
    if (this.time < a.nextFire - slack) return false;
    a.reloadEnd = 0;
    this.cancelUse(a);
    g.mag--;
    a.nextFire = Math.max(this.time, a.nextFire) + 60 / w.rpm;
    a.firedAt = this.time;
    a.noiseAt = this.time;
    a.noiseR = w.cat === "sniper" ? 170 : w.cat === "pistola" ? 75 : 115;
    return true;
  }

  /** Tiro de bot: raio real contra mundo e corpos. */
  botFire(a: Actor, yaw: number, pitch: number) {
    if (!this.spend(a, 0)) return;
    const w = WEAPONS[a.gun.w];
    const oy = a.y + eyeHeight(a) - 0.06;
    const ends: number[] = [];
    const hits = new Map<Actor, { d: number; part: number; p: Vec3 }>();
    const spread = w.pellets > 1 ? w.aim : w.aim * 0.6;
    for (let i = 0; i < w.pellets; i++) {
      const yy = yaw + this.rng.gauss() * spread;
      const pp = pitch + this.rng.gauss() * spread;
      const cp = Math.cos(pp);
      const dx = Math.sin(yy) * cp;
      const dy = Math.sin(pp);
      const dz = Math.cos(yy) * cp;
      let t = this.world.raycast(a.x, oy, a.z, dx, dy, dz, w.max);
      let who: Actor | null = null;
      let part = 0;
      for (const o of this.actors) {
        if (o === a || !o.alive || o.mode === MODE.plane) continue;
        const ex = o.x - a.x;
        const ey = o.y + 0.9 - oy;
        const ez = o.z - a.z;
        const s = ex * dx + ey * dy + ez * dz;
        if (s < 0 || s > t + 1 || ex * ex + ey * ey + ez * ez - s * s > 1.5) continue;
        const h = rayBody(a.x, oy, a.z, dx, dy, dz, t, o.x, o.y, o.z, o.crouch);
        if (h) {
          t = h.t;
          who = o;
          part = h.part;
        }
      }
      const p: Vec3 = [a.x + dx * t, oy + dy * t, a.z + dz * t];
      if (i < 5) ends.push(round2(p[0]), round2(p[1]), round2(p[2]));
      if (who) {
        const d = damageAt(w, t) * (part === PART.head ? w.head : PART_MUL[part]);
        const e = hits.get(who);
        if (e) {
          e.d += d;
          if (part === PART.head) e.part = part;
        } else hits.set(who, { d, part, p });
      }
    }
    this.events.push({ e: "shot", id: a.id, w: a.gun.w, o: [round2(a.x), round2(oy), round2(a.z)], p: ends });
    for (const [o, h] of hits) this.damage(o, h.d, a, a.gun.w, h.part, h.p);
  }

  /** Tiro de humano: valida o acerto alegado pelo cliente antes de aplicar. */
  private humanFire(a: Actor, m: Extract<ClientMsg, { t: "fire" }>) {
    const slack = this.opt.mode === "online" ? 0.12 : 0.03;
    if (!this.spend(a, slack)) return;
    const w = WEAPONS[a.gun.w];
    const o = m.o;
    if (!o || o.length !== 3 || dist(o[0], o[2], a.x, a.z) > 4) return;
    this.events.push({ e: "shot", id: a.id, w: a.gun.w, o, p: (m.e ?? []).slice(0, 15) });
    const sum = new Map<Actor, { d: number; part: number }>();
    const online = this.opt.mode === "online";
    const when = clamp(m.rt ?? this.time, this.time - 0.6, this.time);
    for (const [id, part, d] of (m.h ?? []).slice(0, w.pellets)) {
      const t = this.byId.get(id);
      if (!t || !t.alive || t === a || !(part >= 0 && part <= 2) || !(d <= w.max + 2)) continue;
      // online, vale onde o alvo estava na tela de quem atirou
      const at = online ? this.past(t, when) : t;
      const real = Math.sqrt((at.x - o[0]) ** 2 + (at.y + 0.9 - o[1]) ** 2 + (at.z - o[2]) ** 2);
      if (Math.abs(real - d) > (online ? 3 : 5)) continue;
      const cy = at.y + (at.crouch ? 0.8 : 1.3);
      if (!this.world.clear(o[0], o[1], o[2], at.x, cy, at.z) && !this.world.clear(o[0], o[1], o[2], at.x, at.y + eyeHeight(at), at.z) && !this.world.clear(a.x, a.y + 1.5, a.z, at.x, cy, at.z)) continue;
      const dmg = damageAt(w, d) * (part === PART.head ? w.head : PART_MUL[part]);
      const e = sum.get(t);
      if (e) {
        e.d += dmg;
        if (part === PART.head) e.part = part;
      } else sum.set(t, { d: dmg, part });
    }
    for (const [t, h] of sum) this.damage(t, h.d, a, a.gun.w, h.part, [t.x, t.y + (h.part === PART.head ? 1.6 : 1.1), t.z]);
  }

  /** Compensação de latência: posição de um jogador em um instante recente. */
  private past(t: Actor, time: number): { x: number; y: number; z: number; crouch: boolean } {
    const h = t.trail;
    for (let i = h.length - 1; i > 0; i--) {
      const p = h[i - 1];
      const q = h[i];
      if (p.t > time) continue;
      const k = clamp((time - p.t) / (q.t - p.t || 1), 0, 1);
      return { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), crouch: q.crouch };
    }
    return h[0] ?? t;
  }

  /** Golpe de facão nos alvos ao alcance. */
  melee(a: Actor, claimed?: number[]) {
    const w = WEAPONS[MELEE];
    if (!a.alive || a.mode !== MODE.ground || this.time < a.nextFire - 0.08) return;
    a.nextFire = this.time + 60 / w.rpm;
    a.firedAt = this.time;
    this.cancelUse(a);
    this.events.push({ e: "swing", id: a.id, x: a.x, z: a.z });
    for (const t of this.actors) {
      if (t === a || !t.alive || t.mode !== MODE.ground || (claimed && !claimed.includes(t.id))) continue;
      const d = dist(a.x, a.z, t.x, t.z);
      if (d > w.range + (claimed ? 1.1 : 0.2) || Math.abs(a.y - t.y) > 1.6) continue;
      if (!claimed && Math.cos(Math.atan2(t.x - a.x, t.z - a.z) - a.yaw) < 0.5) continue;
      this.damage(t, w.dmg, a, MELEE, PART.body, [t.x, t.y + 1.1, t.z]);
      break;
    }
  }

  /** Intensidade dos confrontos entre bots: começa contida e chega a 1 no fim. */
  get heat(): number {
    return smoothstep(30, 350, this.time);
  }

  damage(t: Actor, amount: number, by: Actor | null, cause: number, part: number, p: Vec3) {
    if (!t.alive || amount <= 0 || this.phase === "fim") return;
    if (t.bot && by?.bot && by !== t) amount *= lerp(0.4, 0.8, this.heat);
    if (cause >= 0 || cause === CAUSE.nade) {
      const head = part === PART.head;
      const lv = head ? t.helmLv : part === PART.body ? t.armorLv : 0;
      if (lv > 0) {
        const cut = amount * (ITEM[`${head ? "capacete" : "colete"}${lv}`].reduce ?? 0);
        amount -= cut;
        if (head) {
          t.helm -= cut * 1.3;
          if (t.helm <= 0) t.helm = t.helmLv = 0;
        } else {
          t.armor -= cut * 1.3;
          if (t.armor <= 0) t.armor = t.armorLv = 0;
        }
      }
      amount *= t.perkFor("blindagem");
    }
    const real = Math.min(t.hp, amount);
    t.hp -= amount;
    if (by && by !== t) {
      by.dealt += real;
      t.hitBy = by.id;
      t.hitAt = this.time;
      t.bot?.onHit(by);
    }
    const to = [t.id];
    if (by) to.push(by.id);
    this.events.push({ e: "hit", id: t.id, by: by?.id ?? 0, d: Math.round(real * 10) / 10, part, x: round2(p[0]), y: round2(p[1]), z: round2(p[2]), to });
    if (t.hp <= 0.01) this.eliminate(t, by, cause, part === PART.head);
  }

  eliminate(t: Actor, by: Actor | null, cause: number, hs = false) {
    if (!t.alive) return;
    // quem morre logo após levar tiro conta para o atirador
    if (!by && this.time - t.hitAt < 8) by = this.byId.get(t.hitBy) ?? null;
    if (by === t || (by && !by.alive)) by = by === t ? null : by;
    t.alive = false;
    t.hp = 0;
    t.place = this.alive;
    t.deadAt = this.time;
    t.mode = MODE.dead;
    t.vx = t.vz = 0;
    this.alive--;
    if (by) by.kills++;
    const add: LootNet[] = [];
    for (let s = 0; s < 3; s++) {
      const g = t.guns[s];
      if (g) add.push(this.drop(WEAPONS[g.w].id, 1, t, g.mag));
    }
    t.ammo.forEach((n, i) => n > 0 && add.push(this.drop(`mun_${AMMO_TYPES[i]}`, n, t)));
    for (const [id, n] of Object.entries(t.items)) if (n > 0) add.push(this.drop(id, n, t));
    if (t.armorLv && t.armor > 6) add.push(this.drop(`colete${t.armorLv}`, 1, t, t.armor));
    if (t.helmLv && t.helm > 6) add.push(this.drop(`capacete${t.helmLv}`, 1, t, t.helm));
    if (add.length) this.events.push({ e: "loot", add });
    this.events.push({ e: "kill", v: t.id, k: by?.id ?? 0, w: cause, hs, left: this.alive, x: round2(t.x), y: round2(t.y), z: round2(t.z) });
    if (!t.bot) this.finish(t);
  }

  /** Entrega o resultado de um humano, uma única vez. */
  private finish(a: Actor) {
    if (a.settled) return;
    a.settled = true;
    const total = this.actors.length;
    this.opt.onResult?.(a, {
      place: a.place, total, kills: a.kills, damage: Math.round(a.dealt), time: Math.round(this.time),
      ...rewardFor(this.opt.mode, a.place, total, a.kills, a.dealt),
    });
  }

  // -------------------------------------------------------------- mensagens

  receive(id: number, m: ClientMsg): ServerMsg | null {
    const a = this.byId.get(id);
    if (!a || a.bot) return null;
    switch (m.t) {
      case "st":
        return this.onState(a, m);
      case "fire":
        this.humanFire(a, m);
        break;
      case "melee":
        this.melee(a, (m.h ?? []).slice(0, 4));
        break;
      case "reload":
        this.reload(a);
        break;
      case "slot":
        this.select(a, m.s | 0);
        break;
      case "pick":
        this.pick(a, m.id);
        break;
      case "drop":
        this.dropGun(a, m.s | 0);
        break;
      case "use":
        this.useItem(a, m.i);
        break;
      case "cancel":
        this.cancelUse(a);
        break;
      case "leap":
        this.leap(a);
        break;
      case "throw":
        if (m.o?.length === 3 && m.v?.length === 3) this.throwItem(a, m.i, m.o, m.v);
        break;
      case "fall":
        if (m.v > 15 && a.mode === MODE.ground) this.damage(a, (Math.min(m.v, 40) - 15) * 6.5, null, CAUSE.fall, PART.leg, [a.x, a.y, a.z]);
        break;
      case "emote":
        if (a.alive) this.events.push({ e: "emote", id: a.id, n: m.n | 0, x: a.x, z: a.z });
        break;
      case "view":
        a.viewId = m.id;
        break;
    }
    return null;
  }

  /** O cliente move o próprio corpo; o servidor só aceita passos plausíveis. */
  private onState(a: Actor, m: Extract<ClientMsg, { t: "st" }>): ServerMsg | null {
    if (!a.alive || a.mode === MODE.plane) return null;
    if (![m.x, m.y, m.z, m.vx, m.vz, m.yw, m.pt].every(Number.isFinite)) return null;
    // enviado antes da última correção: já não vale
    if (m.q !== a.fixN) return null;
    const dt = clamp(this.time - a.lastState, 0, 3);
    const top = a.mode === MODE.ground ? SPEED.sprint * 1.25 : 34;
    // o crédito acumula com o tempo e é gasto ao andar: rajadas de rede passam, teleporte não
    a.lastState = this.time;
    a.run = Math.min(top * 3.6, a.run + top * 1.3 * dt);
    a.climb = Math.min(8, a.climb + 9 * dt);
    const moved = dist(m.x, m.z, a.x, a.z);
    const up = Math.max(0, m.y - a.y);
    a.yaw = m.yw;
    a.pitch = clamp(m.pt, -1.5, 1.5);
    if (moved > a.run + 1 || up > a.climb + 0.6) return { t: "fix", x: a.x, y: a.y, z: a.z, m: a.mode, q: ++a.fixN };
    a.run -= Math.min(a.run, moved);
    a.climb -= Math.min(a.climb, up);
    a.x = clamp(m.x, -598, 598);
    a.y = m.y;
    a.z = clamp(m.z, -598, 598);
    a.vx = m.vx;
    a.vz = m.vz;
    a.crouch = (m.f & FLAG.crouch) !== 0;
    a.aim = (m.f & FLAG.aim) !== 0;
    a.sprint = (m.f & FLAG.sprint) !== 0;
    a.grounded = (m.f & FLAG.grounded) !== 0;
    a.swim = (m.f & FLAG.swim) !== 0;
    if (m.m >= a.mode && m.m <= MODE.ground) a.mode = m.m;
    return null;
  }

  leave(id: number) {
    const a = this.byId.get(id);
    if (!a || a.gone) return;
    a.gone = true;
    if (a.alive && this.phase !== "fim") {
      if (this.phase === "espera") {
        this.actors.splice(this.actors.indexOf(a), 1);
        this.byId.delete(id);
        this.alive--;
      } else this.eliminate(a, null, CAUSE.left);
    }
    this.events.push({ e: "leave", id });
  }

  // ------------------------------------------------------------------ passo

  step(dt: number) {
    if (this.phase === "espera") return;
    this.time += dt;
    const now = this.time;
    if (this.phase === "aviao") {
      const p = this.planePos();
      const flown = (now - this.plane.t0) * AIR.planeSpeed;
      const over = flown > AIR.planeReach * 2 - 210;
      let onboard = 0;
      for (const a of this.actors) {
        if (a.mode !== MODE.plane || !a.alive) continue;
        a.x = p[0];
        a.y = p[1];
        a.z = p[2];
        if (over) this.leap(a);
        else onboard++;
      }
      if (!onboard) this.phase = "jogo";
    }
    this.stepZone(dt);
    if (this.ticks++ % 8 === 0) {
      this.hunters.clear();
      for (const a of this.actors) {
        const id = a.alive && a.bot ? a.bot.prey : 0;
        if (id) this.hunters.set(id, (this.hunters.get(id) ?? 0) + 1);
      }
    }
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.bot) a.bot.update(dt);
      else if (a.away) this.drift(a, dt);
      if (a.reloadEnd > 0 && now >= a.reloadEnd) this.finishReload(a);
      if (a.use && now >= a.useEnd) this.finishUse(a);
      if (a.regen > 0 && a.hp < 100) {
        const h = Math.min(a.regen, 2.4 * dt, 100 - a.hp);
        a.hp += h;
        a.regen -= h;
      }
    }
    this.stepNades(dt);
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (now < c.at) continue;
      this.crates.splice(i, 1);
      const at = { x: c.x, y: c.y, z: c.z };
      const gun = this.rng.pick(["harpia", "tatu", "gaviao", "seriema"]);
      const t = WEAPONS[WEAPON_INDEX[gun]].ammo!;
      const add = [this.drop(gun, 1, at, -1, 1.6), this.drop(`mun_${t}`, AMMO[t].pack * 2, at, -1, 1.6), this.drop("colete3", 1, at, -1, 1.6), this.drop("capacete3", 1, at, -1, 1.6), this.drop("kit", 2, at, -1, 1.6), this.drop("granada", 2, at, -1, 1.6)];
      this.events.push({ e: "loot", add });
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) if (this.smokes[i].until < now) this.smokes.splice(i, 1);

    if (this.opt.mode === "online") {
      for (const a of this.actors) {
        if (!a.alive || a.mode === MODE.plane) continue;
        a.trail.push({ t: now, x: a.x, y: a.y, z: a.z, crouch: a.crouch });
        if (a.trail.length > 14) a.trail.shift();
      }
    }

    if (this.phase !== "fim" && this.alive <= 1 && now > 3) {
      this.phase = "fim";
      const w = this.actors.find((a) => a.alive);
      if (w) {
        w.place = 1;
        if (!w.bot) this.finish(w);
      }
    }
  }

  /** Jogador sem conexão: o paraquedas abre sozinho e o corpo fica parado no chão. */
  private drift(a: Actor, dt: number) {
    a.aim = a.sprint = false;
    if (a.mode === MODE.fall || a.mode === MODE.chute) {
      a.pitch = 0;
      moveAir(this.world, a, 0, 0, false, dt);
    } else if (a.mode === MODE.ground) moveGround(this.world, a, 0, 0, 0, false, dt);
  }

  private finishReload(a: Actor) {
    a.reloadEnd = 0;
    const g = a.gun;
    const w = WEAPONS[g.w];
    if (!w.ammo) return;
    const t = AMMO_TYPES.indexOf(w.ammo);
    const n = Math.min(w.mag - g.mag, a.ammo[t]);
    g.mag += n;
    a.ammo[t] -= n;
  }
  private finishUse(a: Actor) {
    const def = ITEM[a.use!];
    if (a.items[def.id] > 0) {
      a.items[def.id]--;
      a.hp = Math.min(100, a.hp + (def.heal ?? 0));
      if (def.regen) a.regen = Math.min(70, a.regen + def.regen);
    }
    this.cancelUse(a);
  }

  private pickNext(i: number) {
    const z = this.zone;
    const nr = ZONE_PHASES[i].radius;
    z.nr = nr;
    const reach = i === 0 ? 250 : Math.max(0, (z.r - nr) * 0.92);
    for (let k = 0; k < 40; k++) {
      const a = this.rng.next() * 6.283;
      const d = Math.sqrt(this.rng.next()) * reach;
      const x = z.cx + Math.cos(a) * d;
      const y = z.cz + Math.sin(a) * d;
      z.nx = x;
      z.nz = y;
      if (this.world.heightAt(x, y) > 1.6 && (nr > 60 || this.world.walkable(x, y))) return;
    }
  }

  private stepZone(dt: number) {
    const z = this.zone;
    const ph = ZONE_PHASES[Math.min(z.i, ZONE_PHASES.length - 1)];
    if (!z.closing) {
      if (this.time >= z.end && z.i < ZONE_PHASES.length) {
        z.closing = true;
        z.end = this.time + ph.shrink;
        this.zr0 = z.r;
        this.zx0 = z.cx;
        this.zz0 = z.cz;
        if (z.i < 4) this.sendCrate();
      }
    } else {
      const t = clamp(1 - (z.end - this.time) / ph.shrink, 0, 1);
      z.r = lerp(this.zr0, z.nr, t);
      z.cx = lerp(this.zx0, z.nx, t);
      z.cz = lerp(this.zz0, z.nz, t);
      if (t >= 1) {
        z.closing = false;
        z.i++;
        if (z.i < ZONE_PHASES.length) {
          z.end = this.time + ZONE_PHASES[z.i].wait;
          this.pickNext(z.i);
        } else z.end = Infinity;
      }
    }
    this.zoneTick += dt;
    if (this.zoneTick < 1) return;
    this.zoneTick -= 1;
    for (const a of this.actors) {
      if (!a.alive || a.mode !== MODE.ground) continue;
      if (dist(a.x, a.z, z.cx, z.cz) > z.r) this.damage(a, ph.dps * a.perkFor("seca"), null, CAUSE.zone, PART.body, [a.x, a.y + 1, a.z]);
    }
  }

  private sendCrate() {
    const z = this.zone;
    for (let i = 0; i < 30; i++) {
      const a = this.rng.next() * 6.283;
      const d = Math.sqrt(this.rng.next()) * z.nr * 0.8;
      const x = z.nx + Math.cos(a) * d;
      const y = z.nz + Math.sin(a) * d;
      if (!this.world.walkable(x, y) || this.world.heightAt(x, y) < 1.4) continue;
      if (this.world.ceilingAt(x, y, this.world.heightAt(x, y) + 1, 0.8) !== Infinity) continue;
      const c = { x, y: this.world.heightAt(x, y), z: y, at: this.time + 16 };
      this.crates.push(c);
      this.drops.push({ x: round2(c.x), y: round2(c.y), z: round2(c.z), at: c.at });
      this.events.push({ e: "crate", x: round2(c.x), y: round2(c.y), z: round2(c.z), at: c.at });
      return;
    }
  }

  private stepNades(dt: number) {
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      stepNade(this.world, n, dt);
      n.fuse -= dt;
      if (n.fuse > 0) continue;
      this.nades.splice(i, 1);
      if (n.item === "poeira") {
        this.smokes.push({ x: n.x, y: n.y + 1.4, z: n.z, until: this.time + 13 });
        this.events.push({ e: "smoke", x: round2(n.x), y: round2(n.y), z: round2(n.z) });
        continue;
      }
      this.events.push({ e: "boom", x: round2(n.x), y: round2(n.y), z: round2(n.z) });
      const by = this.byId.get(n.by) ?? null;
      if (by) {
        by.noiseAt = this.time;
        by.noiseR = Math.max(by.noiseR, 60);
      }
      for (const t of this.actors) {
        if (!t.alive || t.mode === MODE.plane) continue;
        const d = Math.sqrt((t.x - n.x) ** 2 + (t.y + 0.9 - n.y) ** 2 + (t.z - n.z) ** 2);
        if (d > 7.5 || !this.world.clear(n.x, n.y + 0.4, n.z, t.x, t.y + 1.1, t.z)) continue;
        this.damage(t, 108 * (1 - d / 8.4), by, CAUSE.nade, PART.body, [t.x, t.y + 1, t.z]);
      }
    }
  }

  /** A fumaça tapa a visão entre dois pontos? */
  smoked(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    for (const s of this.smokes) {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const t = clamp(((s.x - ax) * dx + (s.y - ay) * dy + (s.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
      if ((ax + dx * t - s.x) ** 2 + (ay + dy * t - s.y) ** 2 + (az + dz * t - s.z) ** 2 < 13) return true;
    }
    return false;
  }

  // -------------------------------------------------------------- retratos

  takeEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  initFor(a: Actor): ServerMsg {
    return {
      t: "init", you: a.id, seed: this.world.seed, time: this.time, phase: this.phase,
      metas: this.actors.map((o) => o.meta),
      loot: [...this.loot.values()].map(netLoot),
      plane: { ...this.plane }, zone: { ...this.zone, end: finite(this.zone.end) },
      self: { x: round2(a.x), y: round2(a.y), z: round2(a.z), yw: round2(a.yaw), m: a.mode, q: a.fixN },
      out: this.actors.filter((o) => !o.alive).map((o) => o.id),
      crates: this.drops,
    };
  }

  meFor(a: Actor): MeState {
    return {
      hp: Math.round(a.hp * 10) / 10, ar: Math.round(a.armor), al: a.armorLv, he: Math.round(a.helm), hl: a.helmLv,
      g: a.guns.map((g) => (g ? [g.w, g.mag] : null)), s: a.slot, am: [...a.ammo], it: { ...a.items },
      rl: a.reloadEnd, us: a.use, ue: a.useEnd, rg: Math.round(a.regen), k: a.kills, d: Math.round(a.dealt), m: a.mode,
    };
  }

  /** Retrato com filtro de interesse: longe atualiza menos, eventos distantes são omitidos. */
  snapFor(a: Actor, events: GameEvent[]): ServerMsg {
    const eye = a.alive ? a : (this.byId.get(a.viewId) ?? a);
    const pl: number[] = [];
    a.tickParity++;
    for (const o of this.actors) {
      if (o === a || o.mode === MODE.plane || (!o.alive && this.time - o.deadAt > 1)) continue;
      const d = dist(o.x, o.z, eye.x, eye.z);
      if (d > 260 && (a.tickParity + o.id) % 6) continue;
      pl.push(o.id, round2(o.x), round2(o.y), round2(o.z), round2(o.yaw), round2(o.pitch), o.flags(this.time), o.mode, o.gun.w, o.armorLv * 4 + o.helmLv);
    }
    const ev = events.filter((e) => {
      if ("to" in e && e.to) return e.to.includes(a.id) || (e.e === "hit" && eye !== a && e.to.includes(eye.id));
      if (e.e === "shot") return e.id !== a.id && dist(e.o[0], e.o[2], eye.x, eye.z) < 330;
      if (e.e === "swing" || e.e === "throw" || e.e === "emote") return e.id !== a.id && dist(e.x, e.z, eye.x, eye.z) < 200;
      return true;
    });
    return {
      t: "snap", time: Math.round(this.time * 1000) / 1000, phase: this.phase, alive: this.alive,
      zone: { ...this.zone, cx: round2(this.zone.cx), cz: round2(this.zone.cz), r: round2(this.zone.r), end: finite(this.zone.end) },
      pl, me: a.alive ? this.meFor(a) : null, ev,
    };
  }
}

const finite = (v: number) => (Number.isFinite(v) ? v : 1e9);

function netLoot(l: Loot): LootNet {
  return { id: l.id, i: ITEM_INDEX[l.item], n: l.n, x: round2(l.x), y: round2(l.y), z: round2(l.z) };
}

/** Física de arremesso, usada também pelo cliente para desenhar a trajetória. */
export function stepNade(
  world: World, n: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, dt: number,
) {
  n.vy -= 16 * dt;
  const sp = Math.sqrt(n.vx * n.vx + n.vy * n.vy + n.vz * n.vz);
  if (sp < 0.3) return;
  const l = sp * dt;
  const t = world.raycast(n.x, n.y, n.z, n.vx / sp, n.vy / sp, n.vz / sp, l + 0.12, true);
  if (t < l + 0.1) {
    const h = world.hit;
    const k = Math.max(0, t - 0.1) / l;
    n.x += n.vx * dt * k;
    n.y += n.vy * dt * k;
    n.z += n.vz * dt * k;
    const vn = n.vx * h.nx + n.vy * h.ny + n.vz * h.nz;
    if (vn < 0) {
      n.vx = (n.vx - h.nx * vn * 1.42) * 0.72;
      n.vy = (n.vy - h.ny * vn * 1.42) * 0.72;
      n.vz = (n.vz - h.nz * vn * 1.42) * 0.72;
    }
    return;
  }
  n.x += n.vx * dt;
  n.y += n.vy * dt;
  n.z += n.vz * dt;
  const g = world.heightAt(n.x, n.z) + 0.08;
  if (n.y < g) {
    n.y = g;
    n.vy = Math.abs(n.vy) * 0.3;
    n.vx *= 0.7;
    n.vz *= 0.7;
  }
}
