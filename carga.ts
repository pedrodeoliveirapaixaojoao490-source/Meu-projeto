/**
 * Teste de carga: jogadores simulados, com Socket.IO de verdade, em uma só sala.
 * Mostra se a hospedagem aguenta uma partida cheia.
 *
 *   npx tsx scripts/carga.ts [endereço] [jogadores] [segundos]
 *
 * Use o mesmo GAME_SECRET e DATABASE_URL do servidor testado. As contas criadas
 * são apagadas no fim.
 */
import "dotenv/config";
import { inArray } from "drizzle-orm";
import { io, type Socket } from "socket.io-client";
import { db, pool } from "@/db";
import { users } from "@/db/schema";
import { readFrame, readLoot } from "@/game/shared/codec";
import { type ClientToServer, NET_VERSION, type Reply, type ServerToClient, SOCKET_PATH } from "@/game/shared/net";
import { moveAir, moveGround, type Mover } from "@/game/shared/physics";
import { PL } from "@/game/shared/protocol";
import { AIR, FLAG, MODE } from "@/game/shared/rules";
import { World } from "@/game/shared/world/world";
import { issuePass } from "@/server/pass";

const [url = "http://localhost:3000", n = "50", secs = "60"] = process.argv.slice(2);
const COUNT = Math.min(50, Number(n));
const world = new World();
const pct = (a: number[], p: number) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * p)] ?? 0;

class Fake {
  readonly sock: Socket<ServerToClient, ClientToServer>;
  readonly me: Mover = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: Math.random() * 6, pitch: 0, mode: MODE.plane, grounded: false, crouch: false, aim: false, sprint: true, swim: false };
  id = 0;
  frames = 0;
  bytes = 0;
  fixes = 0;
  loot = 0;
  fixN = 0;
  done = false;
  private plane = { x: 0, z: 0, dx: 1, dz: 0, t0: 0 };
  private time = 0;
  private jumpAt = 4 + Math.random() * 14;
  private turn = 0;

  constructor(userId: string, private readonly all: Map<number, Fake>, private readonly drift: number[]) {
    this.sock = io(url, { path: SOCKET_PATH, addTrailingSlash: false, transports: ["websocket"], auth: { token: issuePass(userId), v: NET_VERSION } });
    const s = this.sock;
    s.on("connect", () => s.io.engine.on("data", (d: string | ArrayBufferView) => (this.bytes += typeof d === "string" ? d.length : d.byteLength)));
    s.on("go", () => s.emit("sync", () => {}));
    s.on("init", (m, loot) => {
      this.id = m.you;
      this.plane = m.plane;
      this.loot = readLoot(loot).length;
      this.time = m.time;
      this.all.set(this.id, this);
    });
    s.on("p", (b) => {
      const f = readFrame(b);
      this.frames++;
      this.time = f.time;
      for (let i = 0; i < f.pl.length; i += PL.size) {
        const o = this.all.get(f.pl[i]);
        if (o && !o.done && o.me.mode === MODE.ground && f.pl[i + PL.mode] === MODE.ground) this.drift.push(Math.hypot(f.pl[i + PL.x] - o.me.x, f.pl[i + PL.z] - o.me.z));
      }
    });
    s.on("msg", (m) => {
      if (m.t === "result") this.done = true;
      if (m.t !== "fix") return;
      this.fixes++;
      Object.assign(this.me, { x: m.x, y: m.y, z: m.z, mode: m.m });
      this.fixN = m.q;
    });
  }

  step(dt: number) {
    const b = this.me;
    if (!this.id || this.done) return;
    this.time += dt;
    if (b.mode === MODE.plane) {
      if (this.time < this.jumpAt) return;
      const d = (this.time - this.plane.t0) * AIR.planeSpeed;
      Object.assign(b, { mode: MODE.fall, x: this.plane.x + this.plane.dx * d, y: AIR.planeAlt - 3, z: this.plane.z + this.plane.dz * d, vy: -4 });
      this.sock.emit("m", { t: "leap" });
    } else if (b.mode !== MODE.ground) moveAir(world, b, Math.sin(b.yaw), Math.cos(b.yaw), false, dt);
    else {
      if ((this.turn -= dt) < 0) {
        this.turn = 1 + Math.random() * 3;
        b.yaw = Math.random() * 6.28 - 3.14;
        if (Math.random() < 0.5) this.sock.emit("m", { t: "melee", h: [] });
      }
      moveGround(world, b, Math.sin(b.yaw), Math.cos(b.yaw), 6.9, Math.random() < 0.02, dt);
    }
    const r = Math.round;
    this.sock.emit("s", r(b.x * 100), r(b.y * 100), r(b.z * 100), r(b.vx * 10), r(b.vz * 10), r(b.yaw * 1000), 0, FLAG.sprint | (b.grounded ? FLAG.grounded : 0), b.mode, this.fixN);
  }
}

const ok = <T extends object>(r: Reply<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

async function main() {
  const tag = Date.now().toString(36);
  const rows = await db.insert(users).values(Array.from({ length: COUNT }, (_, i) => ({ name: `carga_${i}`, nameKey: `carga_${tag}_${i}`, guest: true }))).returning({ id: users.id });
  const all = new Map<number, Fake>();
  const drift: number[] = [];
  const list = rows.map((r) => new Fake(r.id, all, drift));
  try {
    await Promise.all(list.map((f) => new Promise<void>((done, fail) => {
      f.sock.once("hello", () => done());
      f.sock.once("connect_error", (e) => fail(new Error(`conexão recusada: ${e.message}`)));
      setTimeout(() => fail(new Error("o servidor não respondeu")), 15000);
    })));
    const { code } = ok(await list[0].sock.emitWithAck("create", { max: 50, bots: COUNT < 50 }));
    for (const f of list.slice(1)) ok(await f.sock.emitWithAck("join", code));
    console.log(`${COUNT} jogadores na sala ${code}. Começando.`);
    ok(await list[0].sock.emitWithAck("begin"));
    await new Promise((r) => setTimeout(r, 5600));
    const in1 = list.reduce((s, f) => s + f.bytes, 0);
    for (const f of list) f.frames = f.bytes = 0;
    const loop = setInterval(() => list.forEach((f) => f.step(0.055)), 55);
    const rtt: number[] = [];
    const ping = setInterval(() => {
      const f = list[Math.floor(Math.random() * COUNT)];
      const t = performance.now();
      f.sock.emit("rtt", () => rtt.push(performance.now() - t));
    }, 100);
    const t0 = performance.now();
    await new Promise((r) => setTimeout(r, Number(secs) * 1000));
    const s = (performance.now() - t0) / 1000;
    clearInterval(loop);
    clearInterval(ping);
    const kbps = list.map((f) => (f.bytes * 8) / 1000 / s);
    console.log(`Entraram na partida: ${all.size} de ${COUNT}. Itens recebidos: ${list[0].loot}. Carga inicial: ${Math.round(in1 / COUNT / 1024)} KB por jogador`);
    console.log(`Quadros por segundo: média ${(list.reduce((a, f) => a + f.frames, 0) / COUNT / s).toFixed(1)}, pior ${(Math.min(...list.map((f) => f.frames)) / s).toFixed(1)} (o ideal é 20)`);
    console.log(`Tráfego por jogador: média ${(kbps.reduce((a, b) => a + b, 0) / COUNT).toFixed(0)} kbps, maior ${Math.max(...kbps).toFixed(0)} kbps. Saída total: ${(kbps.reduce((a, b) => a + b, 0) / 1000).toFixed(1)} Mbps`);
    console.log(`Resposta do servidor: mediana ${pct(rtt, 0.5).toFixed(0)} ms, p95 ${pct(rtt, 0.95).toFixed(0)} ms`);
    console.log(`Diferença entre posição real e recebida: mediana ${pct(drift, 0.5).toFixed(2)} m, p95 ${pct(drift, 0.95).toFixed(2)} m`);
    console.log(`Correções de posição: ${list.reduce((a, f) => a + f.fixes, 0)}`);
  } finally {
    list.forEach((f) => f.sock.disconnect());
    await new Promise((r) => setTimeout(r, 500));
    await db.delete(users).where(inArray(users.id, rows.map((r) => r.id)));
    await pool.end();
  }
}
main().then(() => process.exit(0), (e) => {
  console.error("Falhou:", e instanceof Error ? e.message : e);
  process.exit(1);
});
