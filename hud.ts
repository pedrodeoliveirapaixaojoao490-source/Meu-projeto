import { useSyncExternalStore } from "react";
import type { Phase } from "../shared/protocol";
import type { MatchResult } from "../shared/rules";

export interface FeedLine {
  key: number;
  killer: string;
  victim: string;
  cause: string;
  head: boolean;
  mine: boolean;
}
export interface NearItem {
  id: number;
  item: string;
  n: number;
}
export interface HudGun {
  id: string;
  mag: number;
  reserve: number;
}

/** Retrato da interface em partida, atualizado algumas vezes por segundo. */
export interface HudState {
  phase: Phase;
  mode: number;
  alive: number;
  total: number;
  kills: number;
  hp: number;
  armor: number;
  armorLv: number;
  helm: number;
  helmLv: number;
  guns: (HudGun | null)[];
  slot: number;
  items: Record<string, number>;
  /** Item em uso e progresso; idem recarga. */
  using: { item: string; left: number; total: number } | null;
  reloading: { left: number; total: number } | null;
  near: NearItem[];
  zone: { closing: boolean; left: number; outside: boolean; away: number; index: number };
  place: string | null;
  feed: FeedLine[];
  scope: boolean;
  aiming: boolean;
  crouch: boolean;
  swim: boolean;
  dead: boolean;
  watching: string | null;
  killedBy: string | null;
  canLeap: boolean;
  canOpen: boolean;
  altitude: number;
  throwItem: string;
  fps: number;
  ping: number;
  online: boolean;
  result: { r: MatchResult; win: boolean } | null;
}

export const EMPTY_HUD: HudState = {
  phase: "espera", mode: 0, alive: 0, total: 0, kills: 0, hp: 100, armor: 0, armorLv: 0, helm: 0, helmLv: 0,
  guns: [null, null, null, null], slot: 3, items: {}, using: null, reloading: null, near: [],
  zone: { closing: false, left: 0, outside: false, away: 0, index: 0 }, place: null, feed: [], scope: false, aiming: false,
  crouch: false, swim: false, dead: false, watching: null, killedBy: null, canLeap: false, canOpen: false, altitude: 0,
  throwItem: "granada", fps: 0, ping: 0, online: false, result: null,
};

export type HudSignal =
  | { k: "hit"; head: boolean; dmg: number; kill: boolean }
  | { k: "hurt"; angle: number | null; dmg: number }
  | { k: "kill"; victim: string; count: number; head: boolean }
  | { k: "toast"; text: string; tone?: "aviso" | "bom" }
  | { k: "zone"; text: string; sub: string };

/** Loja externa mínima: o jogo escreve, o React observa. */
export class HudStore {
  state: HudState = EMPTY_HUD;
  private readonly subs = new Set<() => void>();
  private readonly ears = new Set<(s: HudSignal) => void>();

  set(p: Partial<HudState>) {
    this.state = { ...this.state, ...p };
    for (const f of this.subs) f();
  }
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  signal(s: HudSignal) {
    for (const f of this.ears) f(s);
  }
  listen(f: (s: HudSignal) => void) {
    this.ears.add(f);
    return () => {
      this.ears.delete(f);
    };
  }
}

export function useHud(store: HudStore): HudState {
  return useSyncExternalStore(store.subscribe, () => store.state, () => EMPTY_HUD);
}
