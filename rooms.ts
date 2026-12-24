import { randomBytes, randomInt } from "node:crypto";
import type { DefaultEventsMap, Socket } from "socket.io";
import type { Loadout } from "@/game/shared/catalog";
import { packFrame, packLoot } from "@/game/shared/codec";
import { type Actor, Match } from "@/game/shared/match";
import {
  cleanCode, type ClientToServer, DEFAULT_ROOM, GRACE, type InitMsg, ROOM_SIZES, type RoomBrief, type RoomConfig,
  type RoomKind, type RoomPhase, type RoomState, type ServerToClient, type SnapMsg, type WorldPatch,
} from "@/game/shared/net";
import type { GameEvent } from "@/game/shared/protocol";
import { DIFFICULTY, MAX_PLAYERS, type MatchResult, TICK } from "@/game/shared/rules";
import { World } from "@/game/shared/world/world";
import { readMsg } from "./sanitize";

export interface Identity {
  id: string;
  name: string;
  level: number;
  lo: Loadout;
}
export type GameSocket = Socket<ClientToServer, ServerToClient, DefaultEventsMap, { who: Identity }>;

/** Motivo de recusa que pode ser mostrado ao jogador. */
export class RoomError extends Error {}

/** Fila rápida: espera inicial, folga após cada chegada e espera máxima (ms). */
const QUICK = { wait: 18_000, extend: 7_000, most: 45_000 };
const COUNTDOWN = 5_000;
/** Sem movimento por este tempo, o servidor assume o corpo do jogador. */
const AWAY = 2_500;
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 80;

export interface Store {
  save: (userId: string, mode: "online" | "sala", r: MatchResult) => Promise<void>;
  load: (userId: string) => Promise<Identity | null>;
}

/** Um jogador conectado. A vaga pertence à conta, não ao soquete. */
export class Player {
  readonly pid = randomBytes(6).toString("base64url");
  sock: GameSocket | null = null;
  lostAt = 0;
  room: Room | null = null;
  ready = false;
  actor: Actor | null = null;
  /** A tela de jogo está aberta e recebendo a partida. */
  live = false;
  movedAt = 0;
  outcome: { r: MatchResult; win: boolean } | null = null;
  /** Último estado enviado, para mandar só o que mudou. */
  known = { phase: "", zone: "", me: "" };

  constructor(public who: Identity) {}

  get fighting(): boolean {
    return !!this.actor && this.actor.alive && !this.actor.gone && !this.outcome;
  }
}

/** Sala de espera e partida. As de amigos sobrevivem entre uma partida e outra. */
class Room {
  readonly players = new Set<Player>();
  host: Player | null = null;
  phase: RoomPhase = "espera";
  startsAt = 0;
  match: Match | null = null;
  dirty = true;
  private readonly born = Date.now();
  private humans = 0;
  private last = 0;
  private acc = 0;
  private toldAt = 0;
  private endAt = 0;

  constructor(private readonly hub: RoomHub, readonly kind: RoomKind, readonly code: string, readonly config: RoomConfig) {
    if (kind === "rapida") {
      this.phase = "contagem";
      this.startsAt = this.born + QUICK.wait;
    }
  }

  get full(): boolean {
    return this.players.size >= this.config.max;
  }

  add(p: Player) {
    if (this.full) throw new RoomError("Essa sala já está cheia.");
    Object.assign(p, { room: this, ready: false, actor: null, live: false, outcome: null });
    this.players.add(p);
    this.host ??= p;
    if (this.kind === "rapida") {
      const now = Date.now();
      this.startsAt = this.full ? now + 3000 : Math.min(this.born + QUICK.most, Math.max(this.startsAt, now + QUICK.extend));
    }
    this.dirty = true;
  }

  remove(p: Player) {
    this.abandon(p);
    this.players.delete(p);
    p.room = null;
    p.ready = false;
    if (this.host === p) this.host = [...this.players].find((q) => q.sock) ?? [...this.players][0] ?? null;
    if (this.kind === "amigos" && this.phase === "contagem" && !this.viable) this.phase = "espera";
  }

  /** Sai da partida em andamento, mas continua na sala. */
  abandon(p: Player) {
    // o resultado é entregue dentro de leave(), enquanto o ator ainda está ligado
    if (p.actor) this.match?.leave(p.actor.id);
    p.actor = null;
    p.live = false;
    this.dirty = true;
  }

  private get viable(): boolean {
    return this.config.bots || this.players.size >= 2;
  }

  configure(c: Partial<RoomConfig>) {
    if (this.phase !== "espera") return;
    const k = this.config;
    if (ROOM_SIZES.includes(c.max as (typeof ROOM_SIZES)[number]) && c.max! >= this.players.size) k.max = c.max!;
    if (typeof c.bots === "boolean") k.bots = c.bots;
    if (typeof c.open === "boolean") k.open = c.open;
    if (typeof c.level === "string" && Object.hasOwn(DIFFICULTY, c.level)) k.level = c.level;
    this.dirty = true;
  }

  begin() {
    if (this.phase !== "espera") throw new RoomError("A sala já está em partida.");
    if (!this.viable) throw new RoomError("Sem bots, a sala precisa de pelo menos 2 jogadores.");
    this.phase = "contagem";
    this.startsAt = Date.now() + COUNTDOWN;
    this.dirty = true;
  }
  hold() {
    if (this.kind !== "amigos" || this.phase !== "contagem") return;
    this.phase = "espera";
    this.dirty = true;
  }

  private launch(now: number) {
    const m = new Match({
      world: this.hub.world, mode: "online", seed: randomBytes(4).readInt32LE(), difficulty: this.config.level,
      total: this.config.bots ? this.config.max : this.players.size,
      onResult: (a, r) => this.settle(a, r),
    });
    for (const p of this.players) {
      p.actor = m.addHuman(p.who.name, p.who.level, p.who.lo);
      Object.assign(p, { outcome: null, live: false, ready: false, movedAt: now });
    }
    this.humans = this.players.size;
    m.start();
    m.takeEvents();
    this.match = m;
    this.phase = "partida";
    this.last = now;
    this.acc = this.endAt = 0;
    for (const p of this.players) p.sock?.emit("go");
    this.dirty = true;
  }

  /** Resultado de um humano: grava primeiro e só então avisa o aparelho. */
  private settle(a: Actor, r: MatchResult) {
    const p = [...this.players].find((q) => q.actor === a);
    if (!p || p.outcome) return;
    // salas fechadas rendem conforme o tamanho e não contam para o ranking
    const k = this.kind === "rapida" ? 1 : (this.humans > 1 ? 1 : 0.6) * Math.min(1, r.total / MAX_PLAYERS);
    const out = { r: { ...r, xp: Math.round(r.xp * k), coins: Math.round(r.coins * k) }, win: r.place === 1 };
    p.outcome = out;
    this.dirty = true;
    this.hub.store
      .save(p.who.id, this.kind === "rapida" ? "online" : "sala", out.r)
      .catch((e) => console.error("[salas] falha ao gravar resultado", e))
      .then(() => {
        if (p.outcome === out) p.sock?.emit("msg", { t: "result", ...out });
      });
  }

  tick(now: number) {
    if (this.phase === "contagem" && now >= this.startsAt) this.launch(now);
    if (this.match) this.play(this.match, now);
    // quem espera na sala acompanha quantos seguem vivos
    if (this.match && now - this.toldAt > 2000 && [...this.players].some((p) => !p.actor)) this.dirty = true;
    if (this.dirty && now - this.toldAt > 200) this.tell(now);
  }

  private play(m: Match, now: number) {
    this.acc = Math.min(0.5, this.acc + (now - this.last) / 1000);
    this.last = now;
    if (this.acc < TICK) return;
    for (const p of this.players) if (p.actor) p.actor.away = !p.live || now - p.movedAt > AWAY;
    const ev: GameEvent[] = [];
    while (this.acc >= TICK) {
      this.acc -= TICK;
      m.step(TICK);
      ev.push(...m.takeEvents());
    }
    let watched = false;
    for (const p of this.players) {
      if (!p.actor) continue;
      watched = true;
      if (p.live && p.sock) this.stream(p, p.sock, m, ev);
    }
    if (m.phase === "fim") this.endAt ||= now + 9000;
    if (!watched || (this.endAt && now > this.endAt)) this.finish();
  }

  /** Posições vão no canal descartável; o resto, só quando muda, com entrega garantida. */
  private stream(p: Player, sock: GameSocket, m: Match, ev: GameEvent[]) {
    const s = m.snapFor(p.actor!, ev) as SnapMsg;
    // primeiro o descartável: ele só sai com o transporte livre
    sock.volatile.emit("p", packFrame(s.time, s.alive, s.zone, s.pl));
    const w: WorldPatch = { t: s.time };
    const z = s.zone;
    const zone = `${z.i}|${z.closing}|${z.nx}|${z.nz}|${z.nr}|${z.end}`;
    if (s.phase !== p.known.phase) w.ph = p.known.phase = s.phase;
    if (zone !== p.known.zone) {
      p.known.zone = zone;
      w.z = z;
    }
    if (s.me) {
      const me = JSON.stringify(s.me);
      if (me !== p.known.me) {
        p.known.me = me;
        w.me = s.me;
      }
    }
    if (s.ev.length) w.ev = s.ev;
    if (w.ph || w.z || w.me || w.ev) sock.emit("w", w);
  }

  private finish() {
    this.match = null;
    for (const p of [...this.players]) {
      p.actor = null;
      p.live = false;
      p.ready = false;
      if (this.kind === "rapida") this.hub.leave(p);
    }
    this.phase = "espera";
    this.dirty = true;
  }

  /** Entrega (ou reenvia) a partida inteira a um jogador. */
  sync(p: Player) {
    if (!this.match || !p.actor || !p.sock) throw new RoomError("Essa partida já terminou.");
    p.live = true;
    p.movedAt = Date.now();
    p.known = { phase: "", zone: "", me: "" };
    const { loot, ...head } = this.match.initFor(p.actor) as InitMsg;
    p.sock.emit("init", head, packLoot(loot));
    if (p.outcome) p.sock.emit("msg", { t: "result", ...p.outcome });
  }

  private base(): Omit<RoomState, "you"> {
    return {
      code: this.code, kind: this.kind, phase: this.phase, config: { ...this.config },
      players: [...this.players].map((p) => ({
        pid: p.pid, name: p.who.name, level: p.who.level, char: p.who.lo.personagem,
        host: p === this.host, ready: p.ready, on: !!p.sock, playing: p.fighting,
      })),
      startsIn: this.phase === "contagem" ? Math.max(0, this.startsAt - Date.now()) / 1000 : null,
      alive: this.match?.alive ?? 0,
    };
  }
  stateFor(p: Player): RoomState {
    return { ...this.base(), you: p.pid };
  }
  private tell(now: number) {
    this.dirty = false;
    this.toldAt = now;
    const b = this.base();
    for (const p of this.players) p.sock?.emit("room", { ...b, you: p.pid });
  }
}

/** Central de salas: quem está online, em qual sala, e o relógio das partidas. */
export class RoomHub {
  readonly world = new World();
  private readonly rooms = new Map<string, Room>();
  private readonly players = new Map<string, Player>();
  private toldOnline = 0;
  private onlineAt = 0;
  /** Custo médio e pior do relógio, em ms (para o diagnóstico). */
  private cost = { avg: 0, worst: 0 };

  constructor(readonly store: Store) {
    setInterval(() => this.tick(), 25);
  }

  get online(): number {
    let n = 0;
    for (const p of this.players.values()) if (p.sock) n++;
    return n;
  }
  status() {
    const playing = [...this.rooms.values()].filter((r) => r.match).length;
    return { online: this.online, rooms: this.rooms.size, playing, tickMs: Math.round(this.cost.avg * 100) / 100, worstMs: Math.round(this.cost.worst * 10) / 10 };
  }

  // ---------------------------------------------------------------- presença

  enter(who: Identity, sock: GameSocket): Player {
    let p = this.players.get(who.id);
    if (!p) this.players.set(who.id, (p = new Player(who)));
    else if (p.sock && p.sock !== sock) {
      const old = p.sock;
      p.sock = null;
      old.emit("bye", "Sua conta entrou em outra aba ou aparelho.");
      old.disconnect(true);
    }
    p.who = who;
    p.sock = sock;
    p.lostAt = 0;
    p.live = false;
    if (p.room) p.room.dirty = true;
    sock.emit("hello", { online: this.online, room: p.room?.stateFor(p) ?? null, playing: p.fighting });
    return p;
  }

  /** A conexão caiu. Quem está em sala mantém a vaga pelo prazo de tolerância. */
  exit(p: Player, sock: GameSocket) {
    if (p.sock !== sock) return;
    p.sock = null;
    p.live = false;
    p.lostAt = Date.now();
    if (p.room) p.room.dirty = true;
    else this.players.delete(p.who.id);
  }

  async renew(p: Player) {
    const who = await this.store.load(p.who.id);
    if (!who) return;
    p.who = who;
    if (p.room) p.room.dirty = true;
  }

  // ------------------------------------------------------------------- salas

  private open(kind: RoomKind, config: RoomConfig): Room {
    if (this.rooms.size >= MAX_ROOMS) throw new RoomError("O servidor está cheio agora. Tente de novo em instantes.");
    let code = "";
    do code = String(randomInt(100000, 1000000));
    while (this.rooms.has(code));
    const r = new Room(this, kind, code, config);
    this.rooms.set(code, r);
    return r;
  }

  private move(p: Player, r: Room): { code: string } {
    if (p.room !== r) {
      if (r.full) throw new RoomError("Essa sala já está cheia.");
      this.leave(p, false);
      r.add(p);
    }
    p.sock?.emit("room", r.stateFor(p));
    return { code: r.code };
  }

  quick(p: Player) {
    if (p.fighting) throw new RoomError("Você ainda está em uma partida.");
    const free = [...this.rooms.values()].filter((r) => r.kind === "rapida" && r.phase === "contagem" && !r.full);
    free.sort((a, b) => b.players.size - a.players.size);
    this.move(p, free[0] ?? this.open("rapida", { ...DEFAULT_ROOM }));
  }

  create(p: Player, c: Partial<RoomConfig>) {
    if (p.fighting) throw new RoomError("Você ainda está em uma partida.");
    const r = this.open("amigos", { ...DEFAULT_ROOM });
    r.configure(c ?? {});
    return this.move(p, r);
  }

  join(p: Player, raw: unknown) {
    const code = cleanCode(raw);
    if (code.length !== 6) throw new RoomError("O código da sala tem 6 números.");
    const r = this.rooms.get(code);
    if (!r || r.kind !== "amigos") throw new RoomError("Não achei essa sala. Confira o código com quem convidou.");
    if (p.fighting && p.room !== r) throw new RoomError("Você ainda está em uma partida.");
    return this.move(p, r);
  }

  leave(p: Player, tell = true) {
    const r = p.room;
    if (r) {
      r.remove(p);
      if (!r.players.size) this.rooms.delete(r.code);
    }
    if (tell) p.sock?.emit("room", null);
    if (!p.sock) this.players.delete(p.who.id);
  }

  list(): RoomBrief[] {
    return [...this.rooms.values()]
      .filter((r) => r.kind === "amigos" && r.config.open && !r.full)
      .sort((a, b) => b.players.size - a.players.size)
      .slice(0, 20)
      .map((r) => ({ code: r.code, host: r.host?.who.name ?? "", players: r.players.size, max: r.config.max, bots: r.config.bots, playing: !!r.match }));
  }

  ready(p: Player, on: boolean) {
    if (!p.room) return;
    p.ready = on;
    p.room.dirty = true;
  }

  /** Ações do líder da sala. */
  private lead(p: Player): Room {
    if (!p.room || p.room.host !== p || p.room.kind !== "amigos") throw new RoomError("Só quem lidera a sala pode fazer isso.");
    return p.room;
  }
  configure(p: Player, c: Partial<RoomConfig>) {
    this.lead(p).configure(c ?? {});
  }
  begin(p: Player) {
    this.lead(p).begin();
  }
  hold(p: Player) {
    this.lead(p).hold();
  }
  kick(p: Player, pid: string) {
    const t = [...this.lead(p).players].find((q) => q.pid === pid);
    if (!t || t === p) return;
    const s = t.sock;
    this.leave(t);
    s?.emit("msg", { t: "err", text: "O líder removeu você da sala." });
  }

  // ----------------------------------------------------------------- partida

  sync(p: Player) {
    if (!p.room) throw new RoomError("Essa partida já terminou.");
    p.room.sync(p);
  }

  quit(p: Player) {
    if (!p.room) return;
    if (p.room.kind === "rapida") this.leave(p);
    else p.room.abandon(p);
  }

  /** Movimento compacto, em inteiros (ver `ClientToServer.s`). */
  state(p: Player, n: number[]) {
    const m = p.room?.match;
    if (!m || !p.live || !p.actor || n.length !== 10 || !n.every(Number.isFinite)) return;
    p.movedAt = Date.now();
    const r = m.receive(p.actor.id, { t: "st", x: n[0] / 100, y: n[1] / 100, z: n[2] / 100, vx: n[3] / 10, vz: n[4] / 10, yw: n[5] / 1000, pt: n[6] / 1000, f: n[7], m: n[8], q: n[9] });
    if (r) p.sock?.emit("msg", r);
  }

  message(p: Player, raw: unknown) {
    const m = p.room?.match;
    if (!m || !p.live || !p.actor) return;
    const msg = readMsg(raw);
    if (!msg) return;
    p.movedAt = Date.now();
    const r = m.receive(p.actor.id, msg);
    if (r) p.sock?.emit("msg", r);
  }

  private tick() {
    const t0 = performance.now();
    const now = Date.now();
    for (const p of this.players.values()) {
      if (!p.sock && now - p.lostAt > (p.fighting ? GRACE.match : GRACE.room) * 1000) this.leave(p);
    }
    for (const r of [...this.rooms.values()]) {
      try {
        r.tick(now);
      } catch (e) {
        console.error("[salas] erro na sala", r.code, e);
        for (const p of [...r.players]) this.leave(p);
        this.rooms.delete(r.code);
      }
    }
    if (now - this.onlineAt > 4000) {
      this.onlineAt = now;
      const n = this.online;
      if (n !== this.toldOnline) {
        this.toldOnline = n;
        for (const p of this.players.values()) p.sock?.emit("online", n);
      }
    }
    const ms = performance.now() - t0;
    this.cost.avg += (ms - this.cost.avg) * 0.02;
    this.cost.worst = Math.max(ms, this.cost.worst * 0.999);
  }
}

/** Instância única no processo, mesmo que o bundler duplique este módulo. */
export function hub(): RoomHub {
  const g = globalThis as typeof globalThis & { __carcaraHub?: RoomHub };
  return (g.__carcaraHub ??= new RoomHub({
    save: async (id, mode, r) => (await import("./profile")).record(id, mode, r),
    load: async (id) => (await import("./profile")).identity(id),
  }));
}
