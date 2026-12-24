import type { Loadout } from "../shared/catalog";
import { Match } from "../shared/match";
import type { ClientMsg, ServerMsg } from "../shared/protocol";
import { type Difficulty, TICK } from "../shared/rules";
import type { World } from "../shared/world/world";

/** Canal entre o jogo e a partida: local (aqui) ou pelo Socket.IO (`net.ts`). */
export interface Connection {
  readonly online: boolean;
  /** Atraso de interpolação recomendado (segundos). */
  readonly delay: number;
  readonly ping: number;
  onMessage: (m: ServerMsg) => void;
  onClose: (reason: string) => void;
  send(m: ClientMsg): void;
  tick(dt: number): void;
  setPaused(p: boolean): void;
  close(): void;
}

/** Partida offline: a simulação completa roda neste aparelho. */
export class LocalConnection implements Connection {
  readonly online = false;
  readonly delay = TICK + 0.015;
  readonly ping = 0;
  onMessage: (m: ServerMsg) => void = () => {};
  onClose: (reason: string) => void = () => {};
  private readonly match: Match;
  private readonly me: number;
  private acc = 0;
  private paused = false;
  private open = true;

  constructor(world: World, name: string, level: number, lo: Loadout, difficulty: Difficulty, total: number) {
    this.match = new Match({
      world, mode: "offline", seed: (Math.random() * 2 ** 31) | 0, difficulty, total,
      onResult: (a, r) => queueMicrotask(() => this.open && this.onMessage({ t: "result", r, win: a.place === 1 })),
    });
    this.me = this.match.addHuman(name, level, lo).id;
  }
  begin() {
    this.match.start();
    this.match.takeEvents();
    this.onMessage(this.match.initFor(this.match.byId.get(this.me)!));
  }
  send(m: ClientMsg) {
    if (!this.open) return;
    const r = this.match.receive(this.me, m);
    if (r) this.onMessage(r);
  }
  tick(dt: number) {
    if (this.paused || !this.open) return;
    this.acc = Math.min(this.acc + dt, 0.3);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      this.match.step(TICK);
      this.onMessage(this.match.snapFor(this.match.byId.get(this.me)!, this.match.takeEvents()));
    }
  }
  setPaused(p: boolean) {
    this.paused = p;
  }
  close() {
    this.open = false;
  }
}
