import http from "node:http";
import net from "node:net";
import { createGameServer } from "./socket";

/**
 * Pendura o Socket.IO no servidor HTTP que o `next start` já abriu: site e
 * partidas na mesma porta, sem processo extra. O Next ignora os caminhos que não
 * são dele, inclusive o upgrade de WebSocket.
 */
export function attachToNext() {
  const g = globalThis as typeof globalThis & { __carcaraIo?: boolean };
  if (g.__carcaraIo) return;
  g.__carcaraIo = true;
  let done = false;
  const bind = (s: http.Server) => {
    if (done) return;
    done = true;
    const io = createGameServer(s);
    // ao encerrar, solta os jogadores na hora: eles reconectam na versão nova
    for (const sig of ["SIGTERM", "SIGINT"] as const) process.once(sig, () => io.disconnectSockets(true));
    console.log("[socket] Socket.IO ligado ao servidor do site");
  };
  const look = (tries: number) => {
    const handles = (process as unknown as { _getActiveHandles?: () => unknown[] })._getActiveHandles?.() ?? [];
    const s = handles.find((h): h is http.Server => h instanceof net.Server && h.listening && h.listenerCount("request") > 0);
    if (s) bind(s);
    else if (tries > 0) setTimeout(() => look(tries - 1), 250).unref();
    else onFirstRequest(bind);
  };
  look(20);
}

/** Plano B: reconhece o servidor na primeira requisição que ele receber. */
function onFirstRequest(bind: (s: http.Server) => void) {
  const proto = http.Server.prototype;
  const emit = proto.emit;
  proto.emit = function (this: http.Server, ...args: Parameters<typeof emit>) {
    const ev: unknown = args[0];
    if (ev === "request" || ev === "upgrade") {
      proto.emit = emit;
      bind(this);
    }
    return emit.apply(this, args);
  } as typeof emit;
}
