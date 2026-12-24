import { HEALS, ITEM } from "./items";
import type { Actor, Loot, Match } from "./match";
import { clamp, dampAngle, dist, lerp, wrapAngle } from "./math";
import { eyeHeight, groundSpeed, moveAir, moveGround } from "./physics";
import { AIR, DIFFICULTY, type Difficulty, MODE } from "./rules";
import { AMMO, AMMO_TYPES, type WeaponCat, WEAPON_INDEX, WEAPONS } from "./weapons";

export const BOT_NAMES = [
  "ZecaDoPorto", "Bia_Redemoinho", "CaboVelho", "TonhoBrasa", "Nandinha77", "PipaNoAr", "Dona_Mira", "Xique_X",
  "Ribeirinho", "Lampejo", "MandacaruBR", "Juju_Tornado", "SeuOsmar", "Calango99", "Tainá_ZN", "Cuscuz",
  "Rapadurinha", "Teco_Teco", "Marola", "Sereno.exe", "Capivara_GG", "BodeBravo", "Lua_Cheia", "Farofa",
  "Meia_Noite", "Trovejou", "Quebra_Mar", "GataDoMato", "Arretado_88", "TiaDoZap", "Ze_Pequi", "Açaí_Puro",
  "Baladeira", "Caxanga", "Pé_de_Serra", "Dudu_Lenha", "Cangote", "NêgaFulô_", "Beiju", "Jabuti_Turbo",
  "Maré_Alta", "Coió", "Vaga_Lume", "Sabiá_Rei", "Facheiro", "Urubu_Rei", "Pimenta.BR", "Moringa",
  "Sol_a_Pino", "Tamanduá", "Chuvisco", "Rolimã", "Estilingue", "Canoa_Furada", "Goiabada", "Queijo_Coalho",
];

type Goal = "nada" | "saque" | "zona" | "ronda" | "caca" | "abrigo";

/** Distância preferida de combate por categoria. */
const PREFER: Record<WeaponCat, number> = { branca: 1.4, pistola: 14, sub: 13, escopeta: 6.5, fuzil: 30, metralhadora: 32, precisao: 60, sniper: 85 };
const AMMO_ITEM = AMMO_TYPES.map((t) => `mun_${t}`);

/**
 * Cérebro de um bot. Percebe por visão e ruído, decide a cada fração de segundo
 * (zona, cura, combate, saque, ronda) e anda com A* pelo mapa de navegação.
 */
export class BotBrain {
  private tgt: Actor | null = null;
  private vis = false;
  private seenAt = -99;
  private lx = 0;
  private lz = 0;
  private react = 0;
  private settle = 2;
  private burst = 4;
  private pause = 0;
  private strafe = 1;
  private strafeT = 0;
  private aimHead = false;

  private goal: Goal = "nada";
  private gx = 0;
  private gz = 0;
  private lootId = 0;
  private path: number[] | null = null;
  private pi = 0;
  private readonly bad = new Map<number, number>();

  private senseT: number;
  private decideT: number;
  private stuckT = 0.8;
  private stuck = 0;
  private px = 0;
  private pz = 0;
  private jump = false;
  private jumpAt = 0;
  private landX = 0;
  private landZ = 0;
  private readonly skill: number;
  private readonly bold: number;

  constructor(private readonly m: Match, private readonly a: Actor, private readonly diff: Difficulty) {
    const r = m.rng;
    this.senseT = r.next() * 0.3;
    this.decideT = r.next() * 0.5;
    this.skill = r.range(0.75, 1.45);
    this.bold = r.next();
  }

  /** Escolhe onde pousar e o instante do salto. */
  planDrop() {
    const { m } = this;
    const r = m.rng;
    const p = m.plane;
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      const b = r.pick(m.world.layout.buildings);
      if (b.type === "sal" || b.type === "area") continue;
      const x = b.x + r.range(-1, 1) * (b.hx + 3);
      const z = b.z + r.range(-1, 1) * (b.hz + 3);
      if (m.world.heightAt(x, z) < 1) continue;
      const along = (x - p.x) * p.dx + (z - p.z) * p.dz;
      const side = Math.abs((x - p.x) * -p.dz + (z - p.z) * p.dx);
      const score = -Math.max(0, side - 190) * 3 - Math.abs(along - AIR.planeReach) * 0.12 + r.next() * 130;
      if (score > best) {
        best = score;
        this.landX = x;
        this.landZ = z;
      }
    }
    const along = (this.landX - p.x) * p.dx + (this.landZ - p.z) * p.dz;
    this.jumpAt = clamp((along - r.range(60, 130)) / AIR.planeSpeed, 3.2, (AIR.planeReach * 2 - 260) / AIR.planeSpeed);
  }

  onHit(by: Actor) {
    if (this.tgt !== by && (!this.vis || this.m.rng.chance(0.5))) {
      this.tgt = by;
      this.vis = false;
      this.react = this.reaction() * 0.7;
      this.settle = 1.9;
    }
    this.lx = by.x;
    this.lz = by.z;
    this.seenAt = this.m.time;
    this.senseT = Math.min(this.senseT, 0.05);
    this.decideT = Math.min(this.decideT, 0.12);
  }

  /** Id de quem este bot persegue agora (0 se ninguém). */
  get prey(): number {
    return this.tgt?.alive && this.m.time - this.seenAt < 5 ? this.tgt.id : 0;
  }

  private reaction(): number {
    return DIFFICULTY[this.diff].react * this.m.rng.range(0.75, 1.35);
  }

  update(dt: number) {
    const { a, m } = this;
    if (a.mode === MODE.plane) {
      if (m.time >= this.jumpAt) m.leap(a);
      return;
    }
    if (a.mode === MODE.fall || a.mode === MODE.chute) {
      const dx = this.landX - a.x;
      const dz = this.landZ - a.z;
      const d = Math.sqrt(dx * dx + dz * dz) || 1;
      a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 3, dt);
      a.pitch = d < 45 ? -0.9 : -0.15;
      const k = Math.min(1, d / 14);
      moveAir(m.world, a, (dx / d) * k, (dz / d) * k, false, dt);
      return;
    }
    if ((this.senseT -= dt) <= 0) {
      this.senseT = 0.2 + m.rng.next() * 0.12;
      this.sense();
    }
    if ((this.decideT -= dt) <= 0) {
      this.decideT = 0.4 + m.rng.next() * 0.35;
      this.decide();
    }
    let wx = 0;
    let wz = 0;
    const t = this.tgt;
    const engaged = !!t && t.alive && (this.vis || m.time - this.seenAt < 1.6);
    a.aim = false;
    if (engaged && this.goal !== "abrigo" && !(this.goal === "zona" && !this.vis)) {
      [wx, wz] = this.fight(t!, dt);
    } else {
      [wx, wz] = this.follow();
      a.crouch = false;
      if (engaged && this.vis) this.shoot(t!, dt);
      else if (wx || wz) {
        a.yaw = dampAngle(a.yaw, Math.atan2(wx, wz), 9, dt);
        a.pitch = dampAngle(a.pitch, 0, 5, dt);
      } else if (a.use || this.goal === "nada") a.yaw += Math.sin(m.time * 0.7 + a.id) * 0.6 * dt;
    }
    a.sprint = !a.aim && !a.crouch && (wx !== 0 || wz !== 0) && !this.vis;
    const gun = a.gun;
    const speed = groundSpeed(a, WEAPONS[gun.w].weight, a.perkFor("velocidade"), !!a.use);
    moveGround(m.world, a, wx, wz, speed, this.jump, dt);
    this.jump = false;
    if (a.sprint) {
      a.noiseR = Math.max(m.time - a.noiseAt < 1 ? a.noiseR : 0, 13);
      if (m.time - a.noiseAt > 1) a.noiseAt = m.time;
    }
    this.checkStuck(dt, wx !== 0 || wz !== 0);
  }

  private checkStuck(dt: number, moving: boolean) {
    if ((this.stuckT -= dt) > 0) return;
    this.stuckT = 0.8;
    const { a, m } = this;
    const moved = dist(a.x, a.z, this.px, this.pz);
    this.px = a.x;
    this.pz = a.z;
    if (!moving || moved > 0.6) {
      this.stuck = 0;
      return;
    }
    this.stuck++;
    this.jump = this.stuck < 3;
    if (this.stuck === 2) this.path = m.world.findPath(a.x, a.z, this.gx, this.gz);
    if (this.stuck === 2) this.pi = 0;
    if (this.stuck > 3) {
      if (this.lootId) this.bad.set(this.lootId, m.time + 40);
      this.clearGoal();
      const f = m.world.nearestFree(a.x + m.rng.range(-3, 3), a.z + m.rng.range(-3, 3), 4);
      if (f) this.go("ronda", f[0], f[1]);
      this.stuck = 0;
    }
  }

  // --------------------------------------------------------------- percepção

  private sense() {
    const { a, m } = this;
    const conf = DIFFICULTY[this.diff];
    const ey = a.y + eyeHeight(a);
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    const list: { o: Actor; s: number }[] = [];
    // no começo os bots priorizam saque e só brigam entre si de perto
    const calm = 0.24 + 0.76 * m.heat;
    for (const o of m.actors) {
      if (o === a || !o.alive || o.mode === MODE.plane) continue;
      // trégua inicial entre pares de bots, desfeita por agressão ou com o tempo
      const feud = o.id === a.hitBy && m.time - a.hitAt < 9;
      if (o.bot && !feud && (a.id * 31 + o.id * 17) % 100 < 94 - m.heat * 135) continue;
      const dx = o.x - a.x;
      const dz = o.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 170 * 170) continue;
      const d = Math.sqrt(d2);
      // contra humanos: menos olho no pouso e um número limitado de caçadores
      if (!o.bot && o !== this.tgt && !feud && d > 7 && (m.hunters.get(o.id) ?? 0) >= conf.pack) continue;
      const ease = o.id === a.hitBy ? 1 : o.bot ? calm : lerp(0.45, 1, Math.min(1, m.heat * 3));
      const loud = m.time - o.noiseAt < 1.1 && d < o.noiseR * ease;
      const near = d < 5;
      const ahead = d > 0.01 && (dx * fx + dz * fz) / d > 0.3;
      const range = conf.sight * ease * (o.crouch ? 0.6 : 1) * (this.tgt === o ? 1.35 : 1);
      if (!near && !loud && !(ahead && d < range)) continue;
      let s = d;
      if (o === this.tgt) s *= 0.7;
      if (o.id === a.hitBy && m.time - a.hitAt < 6) s *= 0.5;
      if (!ahead) s *= 1.35;
      list.push({ o, s });
    }
    list.sort((p, q) => p.s - q.s);
    this.vis = false;
    for (const { o } of list.slice(0, 3)) {
      const cy = o.y + (o.crouch ? 0.75 : 1.25);
      if (m.smoked(a.x, ey, a.z, o.x, cy, o.z)) continue;
      const open = m.world.clear(a.x, ey, a.z, o.x, cy, o.z) || m.world.clear(a.x, ey, a.z, o.x, o.y + eyeHeight(o), o.z);
      if (!open) {
        // ouviu sem ver: guarda a posição aproximada para investigar
        if (m.time - o.noiseAt < 1.1 && !this.tgt && this.bold > 0.35 && this.armed()) {
          this.lx = o.x + m.rng.range(-6, 6);
          this.lz = o.z + m.rng.range(-6, 6);
          this.seenAt = m.time - 2;
          this.tgt = o;
        }
        continue;
      }
      if (this.tgt !== o || m.time - this.seenAt > 4) {
        this.react = this.reaction();
        this.settle = 2.3;
        this.aimHead = m.rng.chance(conf.head / this.skill);
      }
      this.tgt = o;
      this.vis = true;
      this.seenAt = m.time;
      this.lx = o.x;
      this.lz = o.z;
      return;
    }
    if (this.tgt && (!this.tgt.alive || m.time - this.seenAt > 9)) this.tgt = null;
  }

  // ----------------------------------------------------------------- decisão

  private usable(i: number): boolean {
    const g = this.a.guns[i];
    if (!g) return false;
    const t = WEAPONS[g.w].ammo;
    return !!t && (g.mag > 0 || this.a.ammo[AMMO_TYPES.indexOf(t)] > 0);
  }
  private armed(): boolean {
    return this.usable(0) || this.usable(1) || this.usable(2);
  }
  private chooseGun(d: number) {
    const { a, m } = this;
    let best = 3;
    let bs = Infinity;
    for (let i = 0; i < 3; i++) {
      if (!this.usable(i)) continue;
      const g = a.guns[i]!;
      const w = WEAPONS[g.w];
      let s = Math.abs(PREFER[w.cat] - d) * (d > PREFER[w.cat] ? 1 : 0.6);
      if (g.mag === 0) s += d < 14 ? 60 : 12;
      if (i === 2) s += 9;
      if (i === a.slot) s -= 7;
      if (s < bs) {
        bs = s;
        best = i;
      }
    }
    if (best !== a.slot) m.select(a, best);
  }

  private clearGoal() {
    this.goal = "nada";
    this.path = null;
    this.lootId = 0;
  }
  private go(goal: Goal, x: number, z: number): boolean {
    const p = this.m.world.findPath(this.a.x, this.a.z, x, z);
    if (!p) return false;
    this.goal = goal;
    this.gx = x;
    this.gz = z;
    this.path = p;
    this.pi = 0;
    return true;
  }

  private decide() {
    const { a, m } = this;
    const z = m.zone;
    const now = m.time;
    const dn = dist(a.x, a.z, z.nx, z.nz);
    const dc = dist(a.x, a.z, z.cx, z.cz);
    const inside = dn < z.nr * 0.9;
    const outNow = dc > z.r - 3;
    const travel = Math.max(0, dn - z.nr) / 5.2;
    const late = !inside && (z.closing || z.end - now < travel + 14);
    const fighting = this.tgt && this.vis;

    if ((outNow || late) && !(fighting && dist(a.x, a.z, this.tgt!.x, this.tgt!.z) < 16 && !outNow)) {
      if (this.goal !== "zona" || !this.path) {
        for (let i = 0; i < 6; i++) {
          const ang = m.rng.next() * 6.283;
          const d = Math.sqrt(m.rng.next()) * z.nr * 0.72;
          const x = z.nx + Math.cos(ang) * d;
          const zz = z.nz + Math.sin(ang) * d;
          if (m.world.walkable(x, zz) && this.go("zona", x, zz)) break;
        }
      }
      if (a.use && outNow) m.cancelUse(a);
      return;
    }
    if (a.use) return;

    // ferido: abriga-se e cura
    const hasHeal = HEALS.some((h) => a.items[h] > 0);
    if (a.hp < 45 && fighting && hasHeal && this.goal !== "abrigo" && m.rng.chance(0.7)) {
      if (this.cover(this.tgt!)) return;
    }
    if (a.hp < 72 && !this.vis && now - this.seenAt > 1.2 && hasHeal && this.goal !== "abrigo") {
      m.useItem(a, a.hp < 40 && a.items.kit > 0 ? "kit" : a.items.rapadura > 0 ? "rapadura" : a.items.coco > 0 ? "coco" : "kit");
      if (a.use) {
        this.clearGoal();
        return;
      }
    }
    if (fighting) return;

    // recarrega longe do perigo
    const g = a.gun;
    const w = WEAPONS[g.w];
    if (w.ammo && g.mag < w.mag * 0.55 && !a.reloadEnd) m.reload(a);

    if (this.tgt && now - this.seenAt < 7 && this.armed() && this.bold > 0.3) {
      if (this.goal !== "caca") this.go("caca", this.lx, this.lz);
      return;
    }
    if (this.goal === "saque" && this.path && m.loot.has(this.lootId)) return;
    if (this.goal === "abrigo" && this.path) return;
    const l = this.wanted();
    if (l) {
      this.lootId = l.id;
      if (this.go("saque", l.x, l.z)) return;
      this.bad.set(l.id, now + 60);
    }
    if (this.goal === "ronda" && this.path) return;
    if (a.slot === 3 && this.armed()) this.chooseGun(25);
    this.roam();
  }

  /** Ronda por construções dentro da próxima zona; no fim, caça quem faz barulho. */
  private roam() {
    const { a, m } = this;
    const z = m.zone;
    if (m.alive <= 12 && this.armed()) {
      let best: Actor | null = null;
      let bd = 260;
      for (const o of m.actors) {
        if (o === a || !o.alive || m.time - o.noiseAt > 6) continue;
        const d = dist(a.x, a.z, o.x, o.z);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best && this.go("ronda", best.x + m.rng.range(-12, 12), best.z + m.rng.range(-12, 12))) return;
    }
    for (let i = 0; i < 8; i++) {
      const b = m.rng.pick(m.world.layout.buildings);
      if (b.type === "sal" || b.type === "area") continue;
      if (dist(b.x, b.z, z.nx, z.nz) > z.nr * 0.95 || dist(b.x, b.z, a.x, a.z) > 170) continue;
      if (this.go("ronda", b.x + m.rng.range(-0.6, 0.6) * b.hx, b.z + m.rng.range(-0.6, 0.6) * b.hz)) return;
    }
    const ang = m.rng.next() * 6.283;
    const d = Math.sqrt(m.rng.next()) * Math.min(z.nr * 0.8, 90);
    const f = m.world.nearestFree(z.nx + Math.cos(ang) * d, z.nz + Math.sin(ang) * d, 8);
    if (f) this.go("ronda", f[0], f[1]);
  }

  private worth(l: Loot): number {
    const { a } = this;
    const it = ITEM[l.item];
    switch (it.kind) {
      case "arma": {
        const w = WEAPONS[WEAPON_INDEX[l.item]];
        if (w.slot === "secondary") return a.guns[2] || a.guns[0] ? 0 : 60;
        if (!a.guns[0]) return 120 + w.tier * 12;
        if (!a.guns[1]) return 48 + w.tier * 10;
        const low = Math.min(WEAPONS[a.guns[0].w].tier, WEAPONS[a.guns[1].w].tier);
        return w.tier > low + 1 ? 22 : 0;
      }
      case "municao": {
        const t = AMMO_ITEM.indexOf(l.item);
        const uses = a.guns.some((g) => g && WEAPONS[g.w].ammo === AMMO_TYPES[t]);
        const fill = a.ammo[t] / AMMO[AMMO_TYPES[t]].max;
        return uses && fill < 0.55 ? 55 * (1 - fill) : 0;
      }
      case "cura":
        return (a.items[l.item] ?? 0) < (it.max ?? 1) ? 20 + it.tier * 6 : 0;
      case "colete":
        return it.tier > a.armorLv ? 34 * it.tier : 0;
      case "capacete":
        return it.tier > a.helmLv ? 28 * it.tier : 0;
      default:
        return (a.items[l.item] ?? 0) < 2 ? 8 : 0;
    }
  }

  private wanted(): Loot | null {
    const { a, m } = this;
    const reach = this.armed() ? 38 : 75;
    let best: Loot | null = null;
    let bs = 0.9;
    for (const l of m.loot.values()) {
      if (l.floor !== 0) continue;
      const d = dist(a.x, a.z, l.x, l.z);
      if (d > reach) continue;
      const v = this.worth(l);
      if (v <= 0) continue;
      const s = v / (7 + d);
      if (s <= bs) continue;
      const until = this.bad.get(l.id);
      if (until !== undefined && until > m.time) continue;
      if (dist(l.x, l.z, m.zone.cx, m.zone.cz) > m.zone.r - 2) continue;
      best = l;
      bs = s;
    }
    return best;
  }

  private cover(from: Actor): boolean {
    const { a, m } = this;
    const ey = from.y + eyeHeight(from);
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * 6.283 + m.rng.next() * 0.4;
      const r = 4 + m.rng.next() * 11;
      const x = a.x + Math.cos(ang) * r;
      const z = a.z + Math.sin(ang) * r;
      if (!m.world.walkable(x, z)) continue;
      const y = m.world.heightAt(x, z) + 1.1;
      if (m.world.clear(from.x, ey, from.z, x, y, z)) continue;
      const d = r + Math.max(0, 9 - dist(x, z, from.x, from.z));
      if (d < bd) {
        bd = d;
        best = [x, z];
      }
    }
    return !!best && this.go("abrigo", best[0], best[1]);
  }

  // ------------------------------------------------------------------- ação

  private follow(): [number, number] {
    const { a, m } = this;
    if (a.use) return [0, 0];
    if (!this.path) return [0, 0];
    if (this.goal === "saque") {
      const l = m.loot.get(this.lootId);
      if (!l) {
        this.clearGoal();
        this.decideT = 0;
        return [0, 0];
      }
      if (dist(a.x, a.z, l.x, l.z) < 1.7) {
        if (!m.pick(a, l.id)) this.bad.set(l.id, m.time + 90);
        this.clearGoal();
        this.decideT = Math.min(this.decideT, 0.12);
        return [0, 0];
      }
    }
    const tx = this.path[this.pi];
    const tz = this.path[this.pi + 1];
    const dx = tx - a.x;
    const dz = tz - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.6) {
      this.pi += 2;
      if (this.pi >= this.path.length) {
        this.path = null;
        const left = dist(a.x, a.z, this.gx, this.gz);
        if (left > 4 && (this.goal === "zona" || this.goal === "ronda" || this.goal === "caca")) {
          if (!this.go(this.goal, this.gx, this.gz)) this.clearGoal();
        } else {
          if (this.goal === "saque") this.bad.set(this.lootId, m.time + 60);
          if (this.goal === "caca") this.tgt = null;
          this.clearGoal();
          this.decideT = Math.min(this.decideT, 0.15);
        }
      }
      return [0, 0];
    }
    return [dx / d, dz / d];
  }

  private fight(t: Actor, dt: number): [number, number] {
    const { a, m } = this;
    const dx = (this.vis ? t.x : this.lx) - a.x;
    const dz = (this.vis ? t.z : this.lz) - a.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 0.01;
    if (!this.armed()) {
      // sem munição: briga de perto ou foge para buscar arma
      if (d < 7) {
        if (a.slot !== 3) m.select(a, 3);
        a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 10, dt);
        if (d < 1.9) m.melee(a);
        return d > 1.2 ? [dx / d, dz / d] : [0, 0];
      }
      if (this.path) return this.follow();
      const l = this.wanted();
      if (l) {
        this.lootId = l.id;
        this.go("saque", l.x, l.z);
      }
      return [-dx / d, -dz / d];
    }
    if (a.gun.mag === 0 || a.slot === 3) this.chooseGun(d);
    this.shoot(t, dt);
    const w = WEAPONS[a.gun.w];
    const pref = PREFER[w.cat];
    a.aim = this.vis && d > 11 && a.reloadEnd === 0;
    if ((this.strafeT -= dt) <= 0) {
      this.strafeT = m.rng.range(0.6, 1.7);
      this.strafe = m.rng.pick([-1, 1, 1, -1, 0]);
      a.crouch = this.vis && d > 18 && m.rng.chance(0.28);
      if (d < 16 && m.rng.chance(this.diff === "dificil" ? 0.35 : 0.12)) this.jump = true;
    }
    const fx = dx / d;
    const fz = dz / d;
    const push = !this.vis ? 0.9 : d > pref * 1.4 ? 0.8 : d < pref * 0.5 ? -0.7 : 0;
    let wx = fx * push - fz * this.strafe * 0.8;
    let wz = fz * push + fx * this.strafe * 0.8;
    const l = Math.sqrt(wx * wx + wz * wz);
    if (l < 0.1) return [0, 0];
    wx /= l;
    wz /= l;
    if (!m.world.walkable(a.x + wx * 1.2, a.z + wz * 1.2)) {
      this.strafe = -this.strafe;
      if (!m.world.walkable(a.x - wx * 1.2, a.z - wz * 1.2)) return [0, 0];
      return [-wx, -wz];
    }
    return [wx, wz];
  }

  private shoot(t: Actor, dt: number) {
    const { a, m } = this;
    const conf = DIFFICULTY[this.diff];
    const g = a.gun;
    const w = WEAPONS[g.w];
    const dx = t.x - a.x;
    const dz = t.z - a.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 0.01;
    const ty = t.y + (this.aimHead ? eyeHeight(t) : t.crouch ? 0.7 : 1.12);
    const wantYaw = Math.atan2(dx, dz);
    const wantPitch = Math.atan2(ty - (a.y + eyeHeight(a) - 0.06), d);
    const turn = conf.turn * dt;
    a.yaw += clamp(wrapAngle(wantYaw - a.yaw), -turn, turn);
    a.pitch += clamp(wantPitch - a.pitch, -turn, turn);
    if (!this.vis || !w.ammo) return;
    if (g.mag === 0) {
      if (!a.reloadEnd) {
        if (d < 13 && this.usable(2) && a.guns[2]!.mag > 0 && a.slot !== 2) m.select(a, 2);
        else m.reload(a);
      }
      return;
    }
    this.settle = Math.max(1, this.settle - dt * 0.9);
    if ((this.react -= dt) > 0 || a.reloadEnd > 0) return;
    if (Math.abs(wrapAngle(wantYaw - a.yaw)) > 0.14 || d > w.max * 0.8) return;
    if (this.pause > 0) {
      this.pause -= dt;
      return;
    }
    if (m.time < a.nextFire) return;
    const tv = Math.sqrt(t.vx * t.vx + t.vz * t.vz);
    const duel = t.bot ? lerp(2.7, 1.1, m.heat) : 1;
    const err = conf.aimError * this.skill * this.settle * duel * (1 + tv * 0.075) * (t.crouch ? 1.12 : 1) * (w.cat === "sniper" ? 0.75 : 1);
    m.botFire(a, wantYaw + m.rng.gauss() * err, wantPitch + m.rng.gauss() * err * 0.7);
    if (--this.burst <= 0) {
      this.burst = w.auto ? m.rng.int(4, 9) : m.rng.int(1, 3);
      this.pause = m.rng.range(0.22, 0.65) * (w.auto ? 1 : 0.8);
    }
  }
}
