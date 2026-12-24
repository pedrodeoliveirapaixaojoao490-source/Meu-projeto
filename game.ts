import * as THREE from "three";
import { characterOf, type Loadout } from "../shared/catalog";
import { HEALS, ITEM, ITEMS } from "../shared/items";
import { CAUSE_LABEL, stepNade } from "../shared/match";
import { clamp, damp, dampAngle, dist, lerp } from "../shared/math";
import { eyeHeight, FLOAT_Y, groundSpeed, moveAir, moveGround, type Mover, rayBody } from "../shared/physics";
import { type ClientMsg, type GameEvent, type LootNet, type MeState, type Phase, PL, type ServerMsg, type ZoneNet } from "../shared/protocol";
import { AIR, FLAG, type MatchResult, MODE } from "../shared/rules";
import { AMMO, AMMO_TYPES, MELEE, WEAPON_INDEX, WEAPONS } from "../shared/weapons";
import { MAT } from "../shared/world/kit";
import { World } from "../shared/world/world";
import { type ActorContext, ActorView } from "./actors";
import { audio, type Surface } from "./audio";
import type { Connection } from "./connection";
import type { Engine, Stage } from "./engine";
import { type HudStore, EMPTY_HUD } from "./hud";
import type { Input } from "./input";
import { CharacterModel, trimCharacterCache } from "./render/character";
import { Effects } from "./render/effects";
import { Environment } from "./render/environment";
import { createCrate, createParachute, createPlane, createZoneWall, LootView, nadeMesh } from "./render/props";
import type { Level } from "./render/quality";
import type { Action, Settings } from "./settings";

// ------------------------------------------------------------ ilha em cache

export interface Island {
  world: World;
  scene: THREE.Scene;
  env: Environment;
  level: Level;
}
let island: Island | null = null;
let loading: Promise<Island> | null = null;

/** Gera (ou reaproveita) a ilha na qualidade atual do motor. */
export async function loadIsland(engine: Engine, progress: (t: number) => void): Promise<Island> {
  const level = engine.quality.level;
  if (island?.level === level) {
    progress(1);
    return island;
  }
  if (loading) await loading;
  if (island?.level === level) return island;
  loading = (async () => {
    progress(0.05);
    await new Promise((r) => setTimeout(r, 30));
    const world: World = island?.world ?? new World();
    island?.env.dispose();
    island = null;
    progress(0.3);
    const scene = new THREE.Scene();
    const env = await Environment.create(scene, world, engine.quality, (t) => progress(0.3 + t * 0.6));
    progress(0.95);
    island = { world, scene, env, level };
    return island;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
    progress(1);
  }
}

// ------------------------------------------------------------------ partida

export interface GameOptions {
  engine: Engine;
  settings: Settings;
  hud: HudStore;
  input: Input;
  conn: Connection;
  name: string;
  loadout: Loadout;
  onResult: (r: MatchResult, win: boolean) => void;
  onStart: () => void;
}

/** O que o minimapa precisa saber, lido direto a cada desenho. */
export interface MapView {
  x: number;
  z: number;
  yaw: number;
  zone: ZoneNet;
  plane: { x: number; z: number; dx: number; dz: number } | null;
  crates: { x: number; z: number }[];
  shots: { x: number; z: number; t: number }[];
}

interface Flying {
  mesh: THREE.Mesh;
  n: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  left: number;
}

const BASE_FOV = 66;
const V = () => new THREE.Vector3();

export class GameClient implements Stage {
  readonly scene: THREE.Scene;
  readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.08, 2000);
  readonly map: MapView;
  readonly chart: HTMLCanvasElement;
  /** Dispersão atual, para a mira na tela (radianos). */
  spread = 0.03;
  /** Há um inimigo exatamente sob a mira. */
  onTarget = false;

  private readonly world: World;
  private readonly env: Environment;
  private readonly own = new THREE.Group();
  private readonly fx: Effects;
  private readonly lootView: LootView;
  private readonly loot = new Map<number, LootNet>();
  private readonly actors = new Map<number, ActorView>();
  private readonly plane = createPlane();
  private readonly wall: ReturnType<typeof createZoneWall>;
  private readonly flying: Flying[] = [];
  private readonly crates: { obj: THREE.Group; x: number; y: number; z: number; at: number }[] = [];
  private readonly arc: THREE.Line;
  private readonly ctx: ActorContext;

  private readonly me: Mover = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, mode: MODE.plane, grounded: false, crouch: false, aim: false, sprint: false, swim: false };
  private readonly model: CharacterModel;
  private chute: THREE.Group | null = null;
  private meId = 0;
  private state: MeState = { hp: 100, ar: 0, al: 0, he: 0, hl: 0, g: [null, null, null, [MELEE, 0]], s: 3, am: [0, 0, 0, 0], it: {}, rl: 0, us: null, ue: 0, rg: 0, k: 0, d: 0, m: 0 };
  private phase: Phase = "espera";
  private zone: ZoneNet = { cx: 0, cz: 0, r: 900, nx: 0, nz: 0, nr: 300, i: 0, closing: false, end: 0 };
  private planePath = { x: 0, z: 0, dx: 1, dz: 0, t0: 0 };
  private alive = 0;
  private total = 0;
  private ready = false;
  private offset = 0;
  private hasTime = false;
  private clock = 0;
  private frame = 0;

  private yaw = 0;
  private pitch = -0.12;
  private camDist = 26;
  private side = 0.5;
  private aimK = 0;
  private eyeY = 1.6;
  private smoothY = 0;
  private kickP = 0;
  private bloom = 0;
  private shake = 0;
  private hot = 0;
  private nextFire = 0;
  private lastShot = -9;
  private armed = true;
  private autoReload = 0;
  private toggled = false;
  private openChute = false;
  private stepped = 0;
  private sendT = 0;
  /** Última correção de posição recebida, ecoada a cada passo. */
  private fixN = 0;
  private hudT = 0;
  private lootT = 0;
  private nearT = 0;
  private alarmT = 0;
  private emberT = 0;
  private asked = new Map<number, number>();
  private near: LootNet[] = [];
  private throwItem = "granada";
  private wasThrowing = false;
  private watch = 0;
  private deadFor = 0;
  private wasOutside = false;
  private place: string | null = null;
  private feedKey = 0;
  private spree = 0;
  private spreeAt = -9;
  private disposed = false;
  private settings: Settings;

  private readonly dir = V();
  private readonly right = V();
  private readonly pivot = V();
  private readonly focus = V();
  private readonly a = V();
  private readonly b = V();
  private readonly c = V();

  constructor(isl: Island, private readonly o: GameOptions) {
    this.scene = isl.scene;
    this.world = isl.world;
    this.env = isl.env;
    this.chart = isl.env.maps.chart;
    this.settings = o.settings;
    const q = o.engine.quality;
    this.camera.far = q.far * 1.25;
    this.fx = new Effects(isl.env.tex.noise, q.level === "baixo" ? 240 : 460);
    this.lootView = new LootView(q.pbr);
    this.wall = createZoneWall(isl.env.tex.noise);
    this.model = new CharacterModel(o.loadout, { levels: q.level === "baixo" ? [1] : [0], texture: q.level === "baixo" ? 512 : 1024, pbr: q.pbr, shadows: q.shadow > 0, splitMag: true });
    this.model.root.visible = this.plane.visible = this.wall.visible = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(46 * 3), 3));
    this.arc = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xfff0c8, dashSize: 0.35, gapSize: 0.22, transparent: true, opacity: 0.9, depthTest: false }));
    this.arc.frustumCulled = false;
    this.arc.visible = false;
    this.own.add(this.fx.group, this.lootView.group, this.plane, this.wall, this.model.root, this.arc);
    this.scene.add(this.own);
    this.map = { x: 0, z: 0, yaw: 0, zone: this.zone, plane: null, crates: [], shots: [] };
    this.ctx = { eye: this.camera.position, forward: this.dir, quality: q, frame: 0, budget: 1, onStep: (v, d) => audio.step(this.surface(v.x, v.y, v.z), 0.55 / (1 + d * 0.14), this.panTo(v.x, v.z)) };
    o.hud.set({ ...EMPTY_HUD, online: o.conn.online });
    o.input.reset();
    o.conn.onMessage = (m) => this.receive(m);
  }

  configure(s: Settings) {
    this.settings = s;
  }

  /** Relógio local da partida (segundos). */
  get elapsed(): number {
    return this.clock;
  }

  // -------------------------------------------------------------- mensagens

  private get now(): number {
    return this.clock + this.offset;
  }

  private receive(m: ServerMsg) {
    if (this.disposed) return;
    switch (m.t) {
      case "init": {
        // chega no início e de novo a cada reconexão: a segunda vez só atualiza
        const again = this.ready;
        this.meId = m.you;
        this.offset = m.time - this.clock;
        this.hasTime = true;
        this.phase = m.phase;
        this.planePath = m.plane;
        this.zone = this.map.zone = m.zone;
        this.total = m.metas.length;
        this.alive = this.total - m.out.length;
        for (const a of m.metas) if (a.id !== m.you && !this.actors.has(a.id)) this.actors.set(a.id, new ActorView(a, this.own as unknown as THREE.Scene));
        for (const id of m.out) this.actors.get(id)?.vanish();
        this.loot.clear();
        for (const l of m.loot) this.loot.set(l.id, l);
        this.lootT = 0;
        for (const c of m.crates) this.addCrate(c);
        if (!again) {
          this.yaw = this.me.yaw = m.self.m === MODE.plane ? Math.atan2(m.plane.dx, m.plane.dz) : m.self.yw;
          this.watch = m.you;
        }
        this.ready = true;
        this.adopt(m.self);
        if (!again) this.o.onStart();
        break;
      }
      case "snap":
        this.onSnap(m);
        break;
      case "fix":
        this.adopt(m);
        break;
      case "result":
        this.o.hud.set({ result: { r: m.r, win: m.win } });
        this.o.onResult(m.r, m.win);
        break;
      case "err":
        this.o.hud.signal({ k: "toast", text: m.text, tone: "aviso" });
        break;
    }
  }

  /** Assume o corpo como o servidor o guarda: retomada ou correção de posição. */
  private adopt(s: { x: number; y: number; z: number; m: number; q: number }) {
    const m = this.me;
    this.fixN = s.q;
    if (s.m === MODE.dead) {
      if (m.mode !== MODE.dead) this.onDeath(0, "");
      return;
    }
    m.x = s.x;
    m.y = this.smoothY = s.y;
    m.z = s.z;
    m.vx = m.vy = m.vz = 0;
    if (m.mode === s.m) return;
    m.mode = s.m;
    this.openChute = s.m === MODE.chute;
    if (s.m === MODE.chute) this.raiseChute();
    else this.dropChute();
  }

  private onSnap(m: Extract<ServerMsg, { t: "snap" }>) {
    // relógio do servidor suavizado, sem andar para trás
    const off = m.time - this.clock;
    this.offset = this.hasTime ? (Math.abs(off - this.offset) > 0.6 ? off : lerp(this.offset, off, 0.08)) : off;
    this.hasTime = true;
    this.phase = m.phase;
    this.alive = m.alive;
    const z = m.zone;
    if (z.closing && !this.zone.closing) {
      this.o.hud.signal({ k: "zone", text: "A Seca está avançando", sub: "Corra para o Oásis" });
      audio.alarm();
    } else if (z.i > this.zone.i && z.i < 6) this.o.hud.signal({ k: "zone", text: "Novo Oásis marcado", sub: `Em ${Math.max(0, Math.round(z.end - m.time))} s a Seca volta a andar` });
    this.zone = z;
    this.map.zone = z;
    for (let i = 0; i < m.pl.length; i += PL.size) this.actors.get(m.pl[i])?.push(m.time, m.pl, i);
    if (m.me) this.onMe(m.me);
    for (const e of m.ev) this.onEvent(e);
  }

  private onMe(s: MeState) {
    const old = this.state;
    // evita que o carregador "volte" enquanto o servidor ainda processa os tiros
    if (this.clock - this.lastShot < 0.3 && s.s === old.s) {
      const a = s.g[s.s];
      const b = old.g[s.s];
      if (a && b && a[0] === b[0]) a[1] = Math.min(a[1], b[1]);
    }
    if (s.rl > 0 && old.rl === 0) {
      this.model.reload();
      audio.reload(0);
    } else if (s.rl === 0 && old.rl > 0) {
      this.model.animator.stopReload();
      if (s.g[s.s]?.[1] !== old.g[old.s]?.[1]) audio.reload(2);
    }
    if (old.us && !s.us && s.hp > old.hp - 1) audio.heal();
    this.state = s;
  }

  private nameOf(id: number): string {
    return id === this.meId ? this.o.name : (this.actors.get(id)?.meta.name ?? "?");
  }
  private panTo(x: number, z: number): number {
    const dx = x - this.camera.position.x;
    const dz = z - this.camera.position.z;
    const l = Math.sqrt(dx * dx + dz * dz) || 1;
    return ((dx * -Math.cos(this.yaw) + dz * Math.sin(this.yaw)) / l) * 0.85;
  }

  private onEvent(e: GameEvent) {
    const eye = this.camera.position;
    switch (e.e) {
      case "shot": {
        const w = WEAPONS[e.w];
        const v = this.actors.get(e.id);
        const from = this.a.set(e.o[0], e.o[1], e.o[2]);
        const d = from.distanceTo(eye);
        if (v?.model) {
          v.model.animator.fire();
          if (d < 160) {
            v.model.muzzle(from);
            this.fx.flash(from, 0.26);
          }
        }
        audio.shot(w.cat, d, this.panTo(e.o[0], e.o[2]));
        for (let i = 0; i + 2 < e.p.length; i += 3) {
          const to = this.b.set(e.p[i], e.p[i + 1], e.p[i + 2]);
          if (d < 260) this.fx.tracer(from, to);
          if (to.distanceTo(eye) < 70) this.markHit(from, to);
        }
        this.map.shots.push({ x: e.o[0], z: e.o[2], t: this.clock });
        if (this.map.shots.length > 12) this.map.shots.shift();
        break;
      }
      case "swing":
        this.actors.get(e.id)?.model?.animator.swing();
        break;
      case "hit":
        if (e.id !== this.meId && dist(e.x, e.z, eye.x, eye.z) < 90) this.fx.ink(e, e.part === 1);
        if (e.by === this.meId && e.id !== this.meId) {
          audio.hit(e.part === 1);
          this.o.hud.signal({ k: "hit", head: e.part === 1, dmg: e.d, kill: false });
        }
        if (e.id === this.meId) {
          const by = this.actors.get(e.by);
          const ang = by ? Math.atan2(by.x - this.me.x, by.z - this.me.z) : null;
          this.o.hud.signal({ k: "hurt", angle: ang === null ? null : this.yaw - ang, dmg: e.d });
          if (by || e.d > 2) {
            audio.hurt();
            this.shake = Math.min(1, this.shake + e.d * 0.012);
            this.buzz(30);
          }
        }
        break;
      case "kill": {
        this.alive = e.left;
        const v = this.actors.get(e.v);
        if (v) {
          v.x = v.dead ? v.x : e.x;
          v.die();
          if (dist(e.x, e.z, eye.x, eye.z) < 130) this.fx.scraps(e);
        }
        const mine = e.k === this.meId;
        const cause = e.w >= 0 ? WEAPONS[e.w].name : (CAUSE_LABEL[e.w] ?? "");
        const line = { key: ++this.feedKey, killer: e.k ? this.nameOf(e.k) : "", victim: this.nameOf(e.v), cause, head: e.hs, mine: mine || e.v === this.meId };
        const feed = [...this.o.hud.state.feed, line].slice(-5);
        this.o.hud.set({ feed });
        setTimeout(() => {
          if (!this.disposed) this.o.hud.set({ feed: this.o.hud.state.feed.filter((f) => f.key !== line.key) });
        }, 6500);
        if (mine) {
          this.spree = this.clock - this.spreeAt < 12 ? this.spree + 1 : 1;
          this.spreeAt = this.clock;
          audio.kill();
          this.buzz(60);
          this.o.hud.signal({ k: "kill", victim: line.victim, count: this.spree, head: e.hs });
        }
        if (e.v === this.meId) this.onDeath(e.k, cause);
        else if (e.v === this.watch && this.me.mode === MODE.dead) this.spectate(e.k || 0);
        break;
      }
      case "loot":
        for (const l of e.add) this.loot.set(l.id, l);
        this.lootT = 0;
        break;
      case "gone":
        for (const id of e.ids) this.loot.delete(id);
        this.lootT = 0;
        break;
      case "got":
        audio.pickup();
        break;
      case "throw":
        this.launch(e.i, e.o, e.v);
        this.actors.get(e.id)?.model?.animator.swing();
        break;
      case "boom": {
        const d = this.a.set(e.x, e.y, e.z).distanceTo(eye);
        this.fx.boom(e);
        audio.boom(d, this.panTo(e.x, e.z));
        this.shake = Math.min(1.2, this.shake + clamp(1.3 - d / 26, 0, 1));
        break;
      }
      case "smoke":
        this.fx.smoke(e);
        audio.boom(60 + this.a.set(e.x, e.y, e.z).distanceTo(eye), this.panTo(e.x, e.z));
        break;
      case "crate": {
        if (this.addCrate(e)) this.o.hud.signal({ k: "zone", text: "Suprimentos a caminho", sub: "Siga o facho vermelho no mapa" });
        break;
      }
      case "emote":
        this.actors.get(e.id)?.model?.animator.emote(e.n);
        break;
      case "leave":
        break;
    }
  }

  private addCrate(e: { x: number; y: number; z: number; at: number }): boolean {
    if (this.crates.some((c) => c.x === e.x && c.z === e.z)) return false;
    const obj = createCrate();
    this.own.add(obj);
    this.crates.push({ obj, x: e.x, y: e.y, z: e.z, at: e.at });
    this.map.crates.push({ x: e.x, z: e.z });
    return true;
  }

  /** Marca de impacto no cenário onde a bala terminou. */
  private markHit(from: THREE.Vector3, to: THREE.Vector3) {
    const d = this.c.subVectors(to, from);
    const l = d.length();
    if (l < 0.5) return;
    d.divideScalar(l);
    const t = this.world.raycast(from.x, from.y, from.z, d.x, d.y, d.z, l + 0.5, true);
    if (t >= l + 0.45) return;
    const h = this.world.hit;
    this.fx.impact(to, d.set(h.nx, h.ny, h.nz), h.mat);
  }

  private launch(item: string, o: [number, number, number], v: [number, number, number]) {
    const mesh = nadeMesh(item);
    this.own.add(mesh);
    this.flying.push({ mesh, n: { x: o[0], y: o[1], z: o[2], vx: v[0], vy: v[1], vz: v[2] }, left: item === "granada" ? 2.6 : 1.7 });
  }

  private onDeath(killer: number, cause: string) {
    this.me.mode = MODE.dead;
    this.me.aim = false;
    this.aimK = 0;
    this.arc.visible = false;
    this.me.vx = this.me.vz = 0;
    this.model.animator.die();
    this.dropChute();
    this.fx.scraps(this.me);
    this.deadFor = 0;
    this.watch = this.meId;
    audio.end(false);
    this.o.hud.set({ dead: true, scope: false, killedBy: killer ? this.nameOf(killer) : cause, near: [], using: null, reloading: null });
    this.o.input.release();
  }

  /** Passa a acompanhar outro jogador vivo (0 = qualquer um). */
  spectate(id = 0) {
    const alive = [...this.actors.values()].filter((a) => !a.dead && a.mode !== MODE.plane && a.seenAt >= 0);
    if (!alive.length) return;
    const cur = alive.findIndex((a) => a.meta.id === this.watch);
    const next = alive.find((a) => a.meta.id === id) ?? alive[(cur + 1) % alive.length];
    this.watch = next.meta.id;
    this.o.conn.send({ t: "view", id: this.watch });
    this.o.hud.set({ watching: next.meta.name });
  }

  private buzz(ms: number) {
    if (this.settings.vibrate && this.o.input.touch) navigator.vibrate?.(ms);
  }
  private send(m: ClientMsg) {
    this.o.conn.send(m);
  }

  // ------------------------------------------------------------------ quadro

  update(dt: number, time: number) {
    if (this.disposed) return;
    this.clock += dt;
    this.frame++;
    this.o.conn.tick(dt);
    const inp = this.o.input;
    inp.poll();
    if (this.me.mode !== MODE.dead) this.look(dt);
    else {
      const [lx, ly] = inp.takeLook();
      this.yaw -= lx * this.settings.sens;
      this.pitch = clamp(this.pitch - ly * this.settings.sens, -1.2, 0.6);
    }
    this.dir.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    this.right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    if (this.ready) {
      for (const a of inp.takeActions()) this.act(a);
      this.move(dt);
      if (this.me.mode === MODE.ground) this.combat(dt);
      this.sendT -= dt;
      if (this.sendT <= 0 && this.me.mode !== MODE.plane && this.me.mode !== MODE.dead) {
        this.sendT = this.o.conn.online ? 0.055 : 0;
        const m = this.me;
        const f = (m.crouch ? FLAG.crouch : 0) | (m.aim ? FLAG.aim : 0) | (m.sprint ? FLAG.sprint : 0) | (m.grounded ? FLAG.grounded : 0) | (m.swim ? FLAG.swim : 0);
        const r = (v: number) => Math.round(v * 100) / 100;
        this.send({ t: "st", x: r(m.x), y: r(m.y), z: r(m.z), vx: r(m.vx), vz: r(m.vz), yw: r(m.yaw), pt: r(m.pitch), f, m: m.mode, q: this.fixN });
      }
    }
    this.rig(dt);
    this.props(dt, time);

    this.ctx.frame = this.frame;
    this.ctx.budget = 1;
    const rt = this.now - this.o.conn.delay;
    for (const a of this.actors.values()) a.update(rt, dt, this.ctx);
    this.fx.update(dt);
    const out = this.ready && this.phase !== "aviao" ? dist(this.focus.x, this.focus.z, this.zone.cx, this.zone.cz) - this.zone.r : -99;
    this.env.update(time, dt, this.camera.position, this.focus, clamp((out + 8) / 16, 0, 1));
    this.soundscape(out);
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.09;
      this.pushHud(out);
    }
  }

  private look(dt: number) {
    const [lx, ly] = this.o.input.takeLook();
    const s = this.settings;
    const g = this.state.g[this.state.s];
    const w = g ? WEAPONS[g[0]] : null;
    let k = s.sens;
    if (this.me.aim && w) k = w.scope ? s.sensScope * (w.fov / BASE_FOV) * 1.6 : s.sensAim;
    let assist = 1;
    if (this.o.input.touch && s.aimAssist && this.me.mode === MODE.ground && w?.ammo) assist = this.magnet(w.max, dt);
    this.yaw -= lx * k * assist;
    this.pitch = clamp(this.pitch - ly * k * assist * (s.invertY ? -1 : 1), -1.35, 1.3);
    // recuperação parcial do coice
    const back = this.kickP * (1 - Math.exp(-7 * dt));
    this.kickP -= back;
    this.pitch -= back * 0.62;
  }

  /** Auxílio de mira no toque: desacelera sobre o alvo e puxa de leve ao atirar. */
  private magnet(range: number, dt: number): number {
    let best = 0.085;
    let hit: ActorView | null = null;
    const e = this.camera.position;
    for (const a of this.actors.values()) {
      if (a.dead || a.mode === MODE.plane || !a.model) continue;
      this.a.set(a.x - e.x, a.y + 1.15 - e.y, a.z - e.z);
      const d = this.a.length();
      if (d > Math.min(range, 130)) continue;
      const ang = Math.acos(clamp(this.a.dot(this.dir) / d, -1, 1));
      if (ang < best) {
        best = ang;
        hit = a;
      }
    }
    if (!hit || !this.world.clear(this.me.x, this.me.y + 1.5, this.me.z, hit.x, hit.y + 1.2, hit.z)) return 1;
    if (this.o.input.fire || this.me.aim) {
      const dy = Math.atan2(hit.x - e.x, hit.z - e.z);
      const l = Math.sqrt((hit.x - e.x) ** 2 + (hit.z - e.z) ** 2);
      this.yaw = dampAngle(this.yaw, dy, 2.6, dt);
      this.pitch = damp(this.pitch, Math.atan2(hit.y + 1.15 - e.y, l), 2.2, dt);
    }
    return 0.55;
  }

  private act(a: Action) {
    const m = this.me;
    if (a === "mapa") return;
    if (m.mode === MODE.dead) {
      if (a === "pegar" || a === "pular") this.spectate();
      return;
    }
    if (m.mode === MODE.plane) {
      if ((a === "pegar" || a === "pular") && this.canLeap()) this.leap();
      return;
    }
    if (m.mode === MODE.fall) {
      if (a === "pular" || a === "pegar") this.openChute = true;
      return;
    }
    if (m.mode !== MODE.ground) return;
    switch (a) {
      case "pular":
        this.toggled = true;
        break;
      case "agachar":
        m.crouch = !m.crouch && !m.swim;
        break;
      case "recarregar":
        this.send({ t: "reload" });
        break;
      case "arma1":
      case "arma2":
      case "arma3":
      case "arma4":
        this.swap(Number(a.slice(-1)) - 1);
        break;
      case "pegar":
        this.grab();
        break;
      case "curar":
        this.heal();
        break;
      case "gesto":
        this.emote(Math.floor(Math.random() * 4));
        break;
    }
  }
  emote(n: number) {
    if (this.me.mode !== MODE.ground) return;
    this.model.animator.emote(n);
    this.send({ t: "emote", n });
  }
  swap(s: number) {
    if (!this.state.g[s]) return;
    this.state.s = s;
    this.armed = false;
    this.nextFire = Math.max(this.nextFire, this.clock + 0.32);
    this.send({ t: "slot", s });
    audio.reload(1);
  }
  heal(item?: string) {
    if (this.state.us) {
      this.send({ t: "cancel" });
      return;
    }
    const it = this.state.it;
    const pick = item ?? (this.state.hp < 45 && it.kit > 0 ? "kit" : (["rapadura", "coco", "kit"] as const).find((h) => it[h] > 0));
    if (pick && HEALS.includes(pick as (typeof HEALS)[number]) && it[pick] > 0) this.send({ t: "use", i: pick });
    else this.o.hud.signal({ k: "toast", text: "Você não tem item de cura", tone: "aviso" });
  }
  grab(id?: number) {
    const l = id === undefined ? this.near[0] : this.near.find((n) => n.id === id);
    if (l) this.send({ t: "pick", id: l.id });
  }
  dropGun(s: number) {
    this.send({ t: "drop", s });
  }
  cycleThrow() {
    this.throwItem = this.throwItem === "granada" ? "poeira" : "granada";
  }

  private canLeap(): boolean {
    return this.me.mode === MODE.plane && this.now - this.planePath.t0 > 2.6;
  }
  private leap() {
    const p = this.planeAt();
    const m = this.me;
    m.mode = MODE.fall;
    m.x = p.x;
    m.y = AIR.planeAlt - 3;
    m.z = p.z;
    m.vx = this.planePath.dx * 24;
    m.vz = this.planePath.dz * 24;
    m.vy = -4;
    this.smoothY = m.y;
    this.pitch = -0.55;
    this.send({ t: "leap" });
    this.model.root.visible = true;
    this.buzz(40);
  }
  private planeAt(): { x: number; z: number } {
    const d = (this.now - this.planePath.t0) * AIR.planeSpeed;
    return { x: this.planePath.x + this.planePath.dx * d, z: this.planePath.z + this.planePath.dz * d };
  }

  // -------------------------------------------------------------- movimento

  private move(dt: number) {
    const m = this.me;
    const inp = this.o.input;
    if (m.mode === MODE.plane) {
      const p = this.planeAt();
      m.x = p.x;
      m.z = p.z;
      m.y = AIR.planeAlt;
      this.smoothY = m.y;
      // fim da rota: salto automático
      if ((this.now - this.planePath.t0) * AIR.planeSpeed > AIR.planeReach * 2 - 235) this.leap();
      return;
    }
    if (m.mode === MODE.dead) return;
    const sx = inp.stickX;
    const sy = inp.stickY;
    const wx = this.dir.x * 0;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const mx = wx + fx * sy + this.right.x * sx;
    const mz = fz * sy + this.right.z * sx;
    m.pitch = this.pitch;
    if (m.mode === MODE.fall || m.mode === MODE.chute) {
      m.yaw = dampAngle(m.yaw, this.yaw, 5, dt);
      const before = m.mode;
      // parado, o corpo segue planando para onde olha
      const idle = Math.abs(sx) + Math.abs(sy) < 0.1;
      moveAir(this.world, m, idle ? fx * 0.45 : mx, idle ? fz * 0.45 : mz, this.openChute, dt);
      if (before === MODE.fall && m.mode === MODE.chute) {
        this.raiseChute();
        audio.chute();
        this.shake = 0.5;
      }
      if ((m.mode as number) === MODE.ground) {
        this.dropChute();
        audio.land();
        this.fx.dust(m, 0.9, 5);
        this.pitch = Math.max(this.pitch, -0.2);
        if (!this.state.g[0] && !this.state.g[1]) this.o.hud.signal({ k: "zone", text: "Ache uma arma", sub: "As melhores ficam dentro das casas" });
      }
      this.smoothY = m.y;
      return;
    }
    const g = this.state.g[this.state.s] ?? this.state.g[3]!;
    const w = WEAPONS[g[0]];
    const moving = Math.abs(sx) + Math.abs(sy) > 0.08;
    m.sprint = inp.sprint && moving && sy > 0.2 && !m.aim && this.hot <= 0;
    if (m.sprint && m.crouch) m.crouch = false;
    if (m.swim) m.crouch = false;
    const c = characterOf(this.o.loadout.personagem);
    const speed = groundSpeed(m, w.weight, c.perk.id === "velocidade" ? c.perk.value : 1, !!this.state.us);
    const wasSwim = m.swim;
    let jump = this.toggled;
    this.toggled = false;
    if (jump && m.crouch) {
      m.crouch = false;
      jump = false;
    }
    const left = Math.min(dt, 0.1);
    const n = Math.ceil(left / 0.034);
    let impact = 0;
    for (let i = 0; i < n; i++) impact = Math.max(impact, moveGround(this.world, m, mx, mz, speed, jump && i === 0, left / n));
    if (impact > 4) {
      audio.land();
      this.fx.dust(m, 0.5, 2);
      if (impact > 15) this.send({ t: "fall", v: impact });
    }
    if (m.swim !== wasSwim) audio.step("agua", 0.8);
    this.smoothY = Math.abs(this.smoothY - m.y) > 1.4 || !m.grounded ? m.y : damp(this.smoothY, m.y, 17, dt);

    // corpo olha para a mira; correndo solto, acompanha o movimento
    const v = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
    const free = m.sprint && v > 3;
    m.yaw = dampAngle(m.yaw, free ? Math.atan2(m.vx, m.vz) : this.yaw, this.hot > 0 || m.aim ? 26 : 13, dt);
    if (m.grounded && v > 1.5) {
      this.stepped += v * dt;
      if (this.stepped > (m.sprint ? 2.35 : 1.75)) {
        this.stepped = 0;
        const s = this.surface(m.x, m.y, m.z);
        audio.step(s, m.crouch ? 0.13 : m.sprint ? 0.5 : 0.34);
        if (m.sprint && s !== "piso" && s !== "agua") this.fx.dust(m, 0.24, 1, s === "grama" ? 0xb9a878 : 0xcaa67a);
      }
    }
  }

  private surface(x: number, y: number, z: number): Surface {
    const h = this.world.heightAt(x, z);
    if (y < -0.25) return "agua";
    if (y - h > 0.12) return "piso";
    if (h < 2.8) return "areia";
    return this.world.terrain.roadAt(x, z) < 4 || this.world.terrain.dry(x, z) > 0.6 ? "terra" : "grama";
  }

  // ---------------------------------------------------------------- combate

  private combat(dt: number) {
    const inp = this.o.input;
    const s = this.state;
    const m = this.me;
    const g = s.g[s.s] ?? s.g[3]!;
    const w = WEAPONS[g[0]];
    this.model.setWeapon(g[0]);
    this.model.setGear(s.al, s.hl);
    this.hot = Math.max(0, this.hot - dt);
    this.bloom = damp(this.bloom, 0, 6, dt);
    const reloading = s.rl > this.now;
    m.aim = inp.aim && !!w.ammo && !reloading && !s.us && !m.swim;
    if (!inp.fire) this.armed = true;
    const v = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
    const base = m.aim ? w.aim : w.hip;
    this.spread = w.ammo ? (base + this.bloom * (m.aim ? 0.35 : 1)) * (1 + v * (m.aim ? 0.13 : 0.09)) * (m.crouch ? 0.72 : 1) * (m.grounded ? 1 : 2.1) : 0.012;

    if (inp.fire && this.clock >= this.nextFire && !m.swim) {
      const again = w.auto || this.armed || inp.touch;
      if (!w.ammo) {
        this.armed = false;
        this.slash();
      } else if (g[1] <= 0) {
        if (this.armed) {
          audio.empty();
          this.send({ t: "reload" });
        }
        this.armed = false;
        this.nextFire = this.clock + 0.25;
      } else if (again) {
        this.armed = false;
        this.shoot(w, g);
      }
    }
    if (this.autoReload > 0 && this.clock > this.autoReload) {
      this.autoReload = 0;
      this.send({ t: "reload" });
    }

    // arremesso: segura para mirar, solta para lançar
    const has = (i: string) => (s.it[i] ?? 0) > 0;
    if (!has(this.throwItem)) this.throwItem = has("granada") ? "granada" : has("poeira") ? "poeira" : this.throwItem;
    if (inp.throwing && has(this.throwItem)) {
      this.wasThrowing = true;
      this.drawArc();
    } else {
      if (this.wasThrowing && has(this.throwItem)) this.hurl();
      this.wasThrowing = false;
      this.arc.visible = false;
    }

    this.nearT -= dt;
    if (this.nearT <= 0) {
      this.nearT = 0.12;
      this.scanLoot();
      this.onTarget = !!w.ammo && this.trace(w.max).foe;
    }
  }

  private slash() {
    this.nextFire = this.clock + 60 / WEAPONS[MELEE].rpm;
    this.model.animator.swing();
    this.hot = 0.5;
    audio.swing();
    const ids: number[] = [];
    for (const a of this.actors.values()) {
      if (a.dead || a.mode !== MODE.ground) continue;
      const dx = a.x - this.me.x;
      const dz = a.z - this.me.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < WEAPONS[MELEE].range + 0.35 && (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / (d || 1) > 0.45) ids.push(a.meta.id);
    }
    this.send({ t: "melee", h: ids });
  }

  private shoot(w: (typeof WEAPONS)[number], g: [number, number]) {
    const m = this.me;
    this.nextFire = Math.max(this.clock, this.nextFire) + 60 / w.rpm;
    this.lastShot = this.clock;
    this.hot = 0.65;
    g[1]--;
    if (g[1] === 0 && this.state.am[AMMO_TYPES.indexOf(w.ammo!)] > 0) this.autoReload = this.clock + 0.3;

    // 1) o que está sob a mira da câmera
    const cam = this.camera.position;
    const { reach } = this.trace(w.max);
    const aimAt = this.c.copy(this.b).addScaledVector(this.dir, reach).clone();
    // 2) o disparo parte dos olhos do personagem até esse ponto
    const ox = m.x;
    const oy = m.y + eyeHeight(m) - 0.05;
    const oz = m.z;
    const d0 = this.a.set(aimAt.x - ox, aimAt.y - oy, aimAt.z - oz);
    const base = d0.length() < 1.3 ? this.dir.clone() : d0.normalize().clone();
    const by = Math.atan2(base.x, base.z);
    const bp = Math.asin(clamp(base.y, -1, 1));
    const ends: number[] = [];
    const hits: [number, number, number][] = [];
    const muzzle = this.model.muzzle(V());
    const r2 = (n: number) => Math.round(n * 100) / 100;
    for (let i = 0; i < w.pellets; i++) {
      const rr = Math.sqrt(Math.random()) * this.spread;
      const ra = Math.random() * 6.283;
      const y = by + Math.cos(ra) * rr;
      const p = bp + Math.sin(ra) * rr;
      const dx = Math.sin(y) * Math.cos(p);
      const dy = Math.sin(p);
      const dz = Math.cos(y) * Math.cos(p);
      let t = this.world.raycast(ox, oy, oz, dx, dy, dz, w.max, true);
      const h = { nx: this.world.hit.nx, ny: this.world.hit.ny, nz: this.world.hit.nz, mat: this.world.hit.mat };
      let who = 0;
      let part = 0;
      for (const a of this.actors.values()) {
        if (a.dead || a.mode === MODE.plane) continue;
        const q = rayBody(ox, oy, oz, dx, dy, dz, t, a.x, a.y, a.z, (a.flags & FLAG.crouch) !== 0);
        if (q) {
          t = q.t;
          who = a.meta.id;
          part = q.part;
        }
      }
      const end = this.c.set(ox + dx * t, oy + dy * t, oz + dz * t);
      if (i < 5) {
        ends.push(r2(end.x), r2(end.y), r2(end.z));
        this.fx.tracer(muzzle, end);
      }
      if (who) hits.push([who, part, r2(t)]);
      else if (t < w.max - 1 && end.distanceTo(cam) < 90) this.fx.impact(end, this.a.set(h.nx, h.ny, h.nz), h.mat === -1 ? MAT.grass : h.mat);
    }
    this.send({ t: "fire", o: [r2(ox), r2(oy), r2(oz)], e: ends, h: hits, rt: this.now - this.o.conn.delay });

    if (this.model.root.visible) this.fx.flash(muzzle, w.cat === "escopeta" || w.cat === "sniper" ? 0.42 : 0.27);
    this.model.animator.fire();
    audio.shot(w.cat);
    this.buzz(w.pellets > 1 || w.recoil > 0.02 ? 24 : 9);
    const c = characterOf(this.o.loadout.personagem);
    const k = w.recoil * (c.perk.id === "coice" ? c.perk.value : 1) * (m.crouch ? 0.75 : 1) * (m.aim ? 0.88 : 1);
    this.pitch = Math.min(1.3, this.pitch + k);
    this.kickP += k;
    this.yaw += (Math.random() - 0.5) * k * 0.8;
    this.bloom = Math.min(0.045, this.bloom + w.recoil * 0.45);
    this.shake = Math.min(0.6, this.shake + w.recoil * 2.2);
  }

  /** Raio do centro da tela, a partir do plano do jogador; a origem fica em `b`. */
  private trace(max: number): { reach: number; foe: boolean } {
    const cam = this.camera.position;
    const d = this.dir;
    const ahead = Math.max(0.1, this.a.set(this.me.x - cam.x, 0, this.me.z - cam.z).dot(d) + 0.35);
    const s = this.b.copy(cam).addScaledVector(d, ahead);
    let reach = this.world.raycast(s.x, s.y, s.z, d.x, d.y, d.z, max);
    let foe = false;
    for (const a of this.actors.values()) {
      if (a.dead || a.mode === MODE.plane) continue;
      const h = rayBody(s.x, s.y, s.z, d.x, d.y, d.z, reach, a.x, a.y, a.z, (a.flags & FLAG.crouch) !== 0);
      if (h) {
        reach = h.t;
        foe = true;
      }
    }
    return { reach, foe };
  }

  private throwVector(): [number, number, number] {
    const d = this.dir;
    return [d.x * 17 + this.me.vx * 0.35, d.y * 17 + 4.2, d.z * 17 + this.me.vz * 0.35];
  }
  private drawArc() {
    const p = this.arc.geometry.getAttribute("position") as THREE.BufferAttribute;
    const [vx, vy, vz] = this.throwVector();
    const n = { x: this.me.x + this.right.x * 0.25, y: this.me.y + eyeHeight(this.me) + 0.1, z: this.me.z + this.right.z * 0.25, vx, vy, vz };
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, n.x, n.y, n.z);
      stepNade(this.world, n, 1 / 24);
    }
    p.needsUpdate = true;
    this.arc.computeLineDistances();
    this.arc.visible = true;
  }
  private hurl() {
    const v = this.throwVector();
    const o: [number, number, number] = [this.me.x + this.right.x * 0.25, this.me.y + eyeHeight(this.me) + 0.1, this.me.z + this.right.z * 0.25];
    this.send({ t: "throw", i: this.throwItem, o, v });
    this.state.it[this.throwItem]--;
    this.launch(this.throwItem, o, v);
    this.model.animator.swing();
    audio.swing();
    this.hot = 0.5;
  }

  /** Itens ao alcance e coleta automática do que é útil. */
  private scanLoot() {
    const m = this.me;
    const list: { l: LootNet; d: number }[] = [];
    for (const l of this.loot.values()) {
      const dx = l.x - m.x;
      const dz = l.z - m.z;
      const d = dx * dx + dz * dz;
      if (d < 6.8 && Math.abs(l.y - m.y) < 1.9) list.push({ l, d });
    }
    list.sort((a, b) => a.d - b.d);
    this.near = [];
    for (const { l } of list) {
      const auto = this.settings.autoPickup && this.wants(l);
      if (auto) {
        if ((this.asked.get(l.id) ?? -9) < this.clock - 0.7) {
          this.asked.set(l.id, this.clock);
          this.send({ t: "pick", id: l.id });
        }
      } else this.near.push(l);
    }
  }
  private wants(l: LootNet): boolean {
    const it = ITEMS[l.i];
    const s = this.state;
    switch (it.kind) {
      case "arma": {
        const w = WEAPONS[WEAPON_INDEX[it.id]];
        return w.slot === "secondary" ? !s.g[2] : !s.g[0] || !s.g[1];
      }
      case "municao": {
        const t = AMMO_TYPES.findIndex((a) => `mun_${a}` === it.id);
        const used = s.g.some((g) => g && WEAPONS[g[0]].ammo === AMMO_TYPES[t]);
        return s.am[t] < AMMO[AMMO_TYPES[t]].max && (used || s.am[t] < AMMO[AMMO_TYPES[t]].pack);
      }
      case "cura":
      case "arremesso":
        return (s.it[it.id] ?? 0) < (it.max ?? 1);
      case "colete":
        return it.tier > s.al;
      case "capacete":
        return it.tier > s.hl;
    }
  }

  // ----------------------------------------------------------------- câmera

  private rig(dt: number) {
    const m = this.me;
    const cam = this.camera;
    const g = this.state.g[this.state.s];
    const w = g ? WEAPONS[g[0]] : WEAPONS[0];
    let who: ActorView | null = null;
    if (m.mode === MODE.dead) {
      this.deadFor += dt;
      if (this.deadFor > 2.6 && this.watch === this.meId) this.spectate(0);
      who = this.watch !== this.meId ? (this.actors.get(this.watch) ?? null) : null;
      if (who && this.o.input.stickX === 0) this.yaw = dampAngle(this.yaw, who.yaw, 1.6, dt);
    }
    this.aimK = damp(this.aimK, m.aim ? 1 : 0, 15, dt);
    const scoped = m.mode === MODE.ground && m.aim && w.scope && this.aimK > 0.72;
    let want: number;
    let eye: number;
    let side: number;
    switch (m.mode) {
      case MODE.plane:
        want = 27;
        eye = 3;
        side = 0;
        break;
      case MODE.fall:
        want = 5.6;
        eye = 1.2;
        side = 0;
        break;
      case MODE.chute:
        want = 7.6;
        eye = 2.1;
        side = 0;
        break;
      case MODE.dead:
        want = who ? 3.6 : 4.6;
        eye = who ? 1.62 : 0.9;
        side = 0;
        break;
      default:
        want = lerp(3.25, 1.72, this.aimK);
        eye = m.swim ? 1.5 : m.crouch ? 1.2 : 1.63;
        side = lerp(0.52, 0.46, this.aimK);
    }
    this.camDist = damp(this.camDist, want, 9, dt);
    this.eyeY = damp(this.eyeY, eye, 11, dt);
    this.side = damp(this.side, side, 9, dt);
    const px = who ? who.x : m.x;
    const py = who ? who.y : this.smoothY;
    const pz = who ? who.z : m.z;
    this.pivot.set(px, py + this.eyeY, pz);
    this.focus.set(px, m.mode === MODE.ground || who ? py : this.world.heightAt(px, pz), pz);
    if (m.mode === MODE.plane || m.mode === MODE.fall || m.mode === MODE.chute) this.focus.set(px, py, pz);

    if (scoped) {
      cam.position.set(m.x, this.smoothY + eyeHeight(m), m.z);
    } else {
      const W = this.world;
      const solid = m.mode === MODE.ground || m.mode === MODE.dead || m.mode === MODE.chute;
      let sd = this.side;
      if (solid && sd > 0.05) {
        const t = W.raycast(this.pivot.x, this.pivot.y, this.pivot.z, this.right.x, 0, this.right.z, sd + 0.25);
        sd = Math.max(0, Math.min(sd, t - 0.25));
      }
      const o = this.a.copy(this.pivot).addScaledVector(this.right, sd);
      o.y += 0.08;
      let d = this.camDist;
      if (solid) {
        const t = W.raycast(o.x, o.y, o.z, -this.dir.x, -this.dir.y, -this.dir.z, d + 0.3);
        d = Math.max(0.35, Math.min(d, t - 0.28));
      }
      cam.position.copy(o).addScaledVector(this.dir, -d);
      const floor = W.heightAt(cam.position.x, cam.position.z) + 0.25;
      if (cam.position.y < floor) cam.position.y = floor;
      if (m.mode !== MODE.plane && cam.position.y < 0.35 && floor < 0.3) cam.position.y = 0.35;
    }
    this.shake = damp(this.shake, 0, 7, dt);
    const sh = this.shake * 0.022;
    const t = this.clock * 47;
    cam.lookAt(
      cam.position.x + this.dir.x + this.right.x * Math.sin(t) * sh,
      cam.position.y + this.dir.y + Math.cos(t * 1.31) * sh,
      cam.position.z + this.dir.z + this.right.z * Math.sin(t) * sh,
    );
    const air = m.mode === MODE.fall ? 10 : m.mode === MODE.plane ? 2 : 0;
    const fov = m.aim ? lerp(BASE_FOV, w.fov, this.aimK) : BASE_FOV + air + (m.sprint ? 4 : 0);
    const nf = damp(cam.fov, fov, scoped ? 30 : 12, dt);
    if (Math.abs(nf - cam.fov) > 0.01) {
      cam.fov = nf;
      cam.updateProjectionMatrix();
    }

    // próprio modelo
    const root = this.model.root;
    root.visible = m.mode !== MODE.plane && !scoped && cam.position.distanceTo(this.pivot) > 0.62;
    root.position.set(m.x, this.smoothY, m.z);
    if (m.mode !== MODE.plane) {
      this.model.update(dt, { yaw: m.yaw, pitch: m.pitch, vx: m.vx, vz: m.vz, mode: m.mode, crouch: m.crouch, aim: m.aim, grounded: m.grounded || m.mode === MODE.dead, swim: m.swim, heal: !!this.state.us });
    }
    this.map.x = px;
    this.map.z = pz;
    this.map.yaw = this.yaw;
    this.o.hud.state.scope !== scoped && this.o.hud.set({ scope: scoped });
  }

  // ---------------------------------------------------------------- cenário

  private props(dt: number, time: number) {
    const flown = (this.now - this.planePath.t0) * AIR.planeSpeed;
    const flying = this.ready && flown < AIR.planeReach * 2 + 500 && flown > -400;
    this.plane.visible = flying;
    if (flying) {
      const p = this.planeAt();
      this.plane.position.set(p.x, AIR.planeAlt, p.z);
      this.plane.rotation.set(Math.sin(time * 0.7) * 0.012, Math.atan2(this.planePath.dx, this.planePath.dz), Math.sin(time * 0.5) * 0.02);
      for (const q of this.plane.userData.props as THREE.Object3D[]) q.rotation.z += dt * 38;
      this.map.plane = flown < AIR.planeReach * 2 ? { ...p, dx: this.planePath.dx, dz: this.planePath.dz } : null;
    } else this.map.plane = null;

    const z = this.zone;
    this.wall.visible = this.ready && z.r > 0.6;
    this.wall.position.set(z.cx, 0, z.cz);
    this.wall.scale.set(Math.max(0.5, z.r), 1, Math.max(0.5, z.r));
    this.wall.material.uniforms.uTime.value = time;
    this.wall.material.uniforms.uR.value = z.r;

    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      stepNade(this.world, f.n, dt);
      f.mesh.position.set(f.n.x, f.n.y - 0.06, f.n.z);
      f.mesh.rotation.x += dt * 9;
      f.mesh.rotation.z += dt * 6;
      if ((f.left -= dt) <= 0) {
        f.mesh.removeFromParent();
        this.flying.splice(i, 1);
      }
    }
    for (const c of this.crates) {
      const left = Math.max(0, c.at - this.now);
      if (left > 0 && !c.obj.userData.chute) {
        const p = createParachute("par_lona", false);
        p.scale.setScalar(1.1);
        c.obj.add(p);
        c.obj.userData.chute = p;
      }
      c.obj.position.set(c.x, c.y + left * 9, c.z);
      if (left <= 0 && c.obj.userData.chute) {
        (c.obj.userData.chute as THREE.Object3D).removeFromParent();
        c.obj.userData.chute = null;
        c.obj.userData.done = true;
        this.fx.dust(c, 1.6, 7);
      }
      const near = dist(c.x, c.z, this.me.x, this.me.z) < 5;
      if (near) (c.obj.userData.beam as THREE.Object3D).visible = false;
    }
    this.lootT -= dt;
    if (this.lootT <= 0) {
      this.lootT = 0.35;
      const high = this.focus.y - this.world.heightAt(this.focus.x, this.focus.z) > 40;
      this.lootView.update(this.loot, this.focus.x, this.focus.z, high ? 0 : this.o.engine.quality.level === "baixo" ? 34 : 58);
    }
  }

  private raiseChute() {
    if (this.chute) return;
    this.chute = createParachute(this.o.loadout.paraquedas, this.o.engine.quality.shadow > 0);
    this.model.root.add(this.chute);
  }
  private dropChute() {
    this.chute?.removeFromParent();
    this.chute = null;
  }

  private soundscape(out: number) {
    const m = this.me;
    const v = Math.abs(m.vy);
    audio.setWind(m.mode === MODE.fall ? clamp(v / 55, 0.2, 1) : m.mode === MODE.chute ? 0.3 : out > 0 && m.mode === MODE.ground ? 0.34 : 0);
    if (this.ready) {
      const p = this.planeAt();
      const d = this.a.set(p.x, AIR.planeAlt, p.z).distanceTo(this.camera.position);
      audio.setPlane(this.plane.visible ? clamp(1.25 - d / 260, 0, 1) : 0);
    }
    const outside = out > 0 && m.mode === MODE.ground;
    if (outside && this.clock > this.alarmT) {
      this.alarmT = this.clock + 7;
      if (!this.wasOutside) audio.alarm();
    }
    this.wasOutside = outside;
    if (outside && this.clock > this.emberT) {
      this.emberT = this.clock + 0.05;
      const c = this.camera.position;
      this.fx.ember({ x: c.x + this.dir.x * 5 + (Math.random() - 0.5) * 9, y: c.y + (Math.random() - 0.4) * 4, z: c.z + this.dir.z * 5 + (Math.random() - 0.5) * 9 });
    }
  }

  // -------------------------------------------------------------------- HUD

  private pushHud(out: number) {
    const s = this.state;
    const m = this.me;
    const now = this.now;
    const z = this.zone;
    const w = s.g[s.s] ? WEAPONS[s.g[s.s]![0]] : WEAPONS[0];
    const perk = characterOf(this.o.loadout.personagem).perk;
    const ground = Math.max(FLOAT_Y, this.world.heightAt(m.x, m.z));
    const place = m.mode === MODE.plane ? null : this.world.placeAt(this.focus.x, this.focus.z);
    if (place !== this.place) this.place = place;
    const away = dist(this.focus.x, this.focus.z, z.nx, z.nz) - z.nr;
    this.o.hud.set({
      phase: this.phase, mode: m.mode, alive: this.alive, total: this.total, kills: s.k,
      hp: m.mode === MODE.dead ? 0 : s.hp, armor: s.ar, armorLv: s.al, helm: s.he, helmLv: s.hl,
      guns: s.g.map((g) => (g ? { id: WEAPONS[g[0]].id, mag: g[1], reserve: WEAPONS[g[0]].ammo ? s.am[AMMO_TYPES.indexOf(WEAPONS[g[0]].ammo!)] : 0 } : null)),
      slot: s.s, items: s.it,
      using: s.us ? { item: s.us, left: Math.max(0, s.ue - now), total: (ITEM[s.us].use ?? 1) * (perk.id === "cura" ? perk.value : 1) } : null,
      reloading: s.rl > now ? { left: s.rl - now, total: w.reload * (perk.id === "recarga" ? perk.value : 1) } : null,
      near: m.mode === MODE.ground ? this.near.slice(0, 6).map((l) => ({ id: l.id, item: ITEMS[l.i].id, n: l.n })) : [],
      zone: { closing: z.closing, left: Math.max(0, z.end - now), outside: out > 0 && m.mode === MODE.ground, away: Math.max(0, away), index: z.i },
      place: this.place, aiming: m.aim, crouch: m.crouch, swim: m.swim,
      canLeap: this.canLeap(), canOpen: m.mode === MODE.fall && !this.openChute, altitude: Math.max(0, Math.round(m.y - ground)),
      throwItem: this.throwItem, fps: Math.round(this.o.engine.fps), ping: Math.round(this.o.conn.ping),
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.o.conn.onMessage = () => {};
    audio.setWind(0);
    audio.setPlane(0);
    for (const a of this.actors.values()) a.dispose();
    this.model.dispose();
    this.own.removeFromParent();
    // recursos exclusivos da partida; malhas de personagens e armas ficam em cache
    for (const o of [this.fx.group, this.plane, this.wall, this.arc, ...this.crates.map((c) => c.obj)]) {
      o.traverse((n) => {
        const m = n as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    trimCharacterCache();
  }
}
