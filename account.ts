import type { Loadout } from "./catalog";
import type { MatchResult } from "./rules";

/** Conta do jogador como o cliente a enxerga. */
export interface Me {
  id: string;
  name: string;
  guest: boolean;
  email: string | null;
  xp: number;
  level: number;
  into: number;
  need: number;
  coins: number;
  loadout: Loadout;
  owned: string[];
  settings: unknown;
  stats: { matches: number; wins: number; top10: number; kills: number; damage: number; bestKills: number; playSeconds: number };
  dailyReady: boolean;
}

export interface HistoryRow {
  id: number;
  mode: string;
  place: number;
  total: number;
  kills: number;
  damage: number;
  seconds: number;
  xp: number;
  coins: number;
  at: string;
}

export type RankBy = "vitorias" | "abates" | "nivel";
export interface RankRow {
  pos: number;
  name: string;
  level: number;
  value: number;
  char: string;
  me: boolean;
}

export const DAILY_COINS = 150;
export const NAME_RULE = /^[\p{L}\p{N}_.-]{3,16}$/u;

export interface FinishBody extends Omit<MatchResult, "xp" | "coins"> {
  run: string;
}
