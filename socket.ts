import type { Server as HttpServer } from "node:http";
import { type DefaultEventsMap, Server } from "socket.io";
import { type ClientToServer, NET_VERSION, type Reply, type ServerToClient, SOCKET_PATH } from "@/game/shared/net";
import { readPass } from "./pass";
import { hub, type Identity, RoomError } from "./rooms";

export type GameServer = Server<ClientToServer, ServerToClient, DefaultEventsMap, { who: Identity }>;

/** Balde de fichas: segura cliente com defeito ou mal-intencionado. */
class Quota {
  private left: number;
  private at = Date.now();
  constructor(private readonly perSecond: number, private readonly burst: number) {
    this.left = burst;
  }
  take(): boolean {
    const now = Date.now();
    this.left = Math.min(this.burst, this.left + ((now - this.at) / 1000) * this.perSecond);
    this.at = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}

/**
 * Liga o Socket.IO a um servidor HTTP. É usado tanto dentro do site (mesma porta
 * do Next) quanto no servidor separado de `server/index.ts`.
 */
export function createGameServer(http: HttpServer, origins?: string[]): GameServer {
  const io: GameServer = new Server(http, {
    path: SOCKET_PATH,
    // sem barra final: o Next redirecionaria o endereço com barra
    addTrailingSlash: false,
    serveClient: false,
    transports: ["websocket", "polling"],
    // batimento curto: queda de rede no celular aparece em segundos
    pingInterval: 6000,
    pingTimeout: 9000,
    maxHttpBufferSize: 32 * 1024,
    perMessageDeflate: false,
    ...(origins ? { cors: { origin: origins.includes("*") ? "*" : origins } } : {}),
  });
  const h = hub();

  io.use((socket, next) => {
    const { token, v } = socket.handshake.auth as { token?: unknown; v?: unknown };
    if (v !== NET_VERSION) return next(new Error("versao"));
    const id = readPass(token);
    if (!id) return next(new Error("credencial"));
    h.store.load(id).then(
      (who) => {
        if (!who) return next(new Error("credencial"));
        socket.data.who = who;
        next();
      },
      (e) => {
        console.error("[socket] perfil indisponível", e);
        next(new Error("servidor"));
      },
    );
  });

  io.on("connection", (socket) => {
    const p = h.enter(socket.data.who, socket);
    const game = new Quota(70, 140);
    const menu = new Quota(6, 15);
    const door = new Quota(0.25, 8);

    /** Executa um pedido e responde; erro inesperado nunca derruba o processo. */
    const run = <T extends object>(q: Quota, cb: ((r: Reply<T>) => void) | null, fn: () => T | void) => {
      const answer = typeof cb === "function" ? cb : () => {};
      if (!q.take()) return answer({ ok: false, error: "Calma: muitos pedidos seguidos." });
      try {
        answer({ ok: true, ...(fn() ?? {}) } as Reply<T>);
      } catch (e) {
        if (!(e instanceof RoomError)) console.error("[socket]", e);
        answer({ ok: false, error: e instanceof RoomError ? e.message : "O servidor tropeçou. Tente de novo." });
      }
    };

    socket.on("quick", (cb) => run(menu, cb, () => h.quick(p)));
    socket.on("create", (c, cb) => run(menu, cb, () => h.create(p, c)));
    socket.on("join", (code, cb) => run(door, cb, () => h.join(p, code)));
    socket.on("leave", (cb) => run(menu, cb, () => h.leave(p)));
    socket.on("list", (cb) => run(menu, cb, () => ({ rooms: h.list() })));
    socket.on("begin", (cb) => run(menu, cb, () => h.begin(p)));
    socket.on("sync", (cb) => run(menu, cb, () => h.sync(p)));
    socket.on("ready", (on) => run(menu, null, () => h.ready(p, on === true)));
    socket.on("config", (c) => run(menu, null, () => h.configure(p, c)));
    socket.on("hold", () => run(menu, null, () => h.hold(p)));
    socket.on("kick", (pid) => run(menu, null, () => h.kick(p, pid)));
    socket.on("quit", () => run(menu, null, () => h.quit(p)));
    socket.on("renew", () => run(menu, null, () => void h.renew(p).catch((e) => console.error("[socket] renew", e))));
    socket.on("s", (...n) => run(game, null, () => h.state(p, n)));
    socket.on("m", (m) => run(game, null, () => h.message(p, m)));
    socket.on("rtt", (cb) => {
      if (typeof cb === "function") cb();
    });
    socket.on("disconnect", () => h.exit(p, socket));
  });
  return io;
}
