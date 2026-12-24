import type { Loadout } from "./catalog";
import type { MatchResult } from "./rules";

/** Mensagens trocadas entre jogo e partida, idênticas no modo offline e online. */
export type Vec3 = [number, number, number];

export interface ActorMeta {
  id: number;
  name: string;
  bot: boolean;
  level: number;
  lo: Loadout;
}

export type ClientMsg =
  /** Estado do próprio jogador: posição, velocidade, olhar, flags e modo. */
  | { t: "st"; x: number; y: number; z: number; vx: number; vz: number; yw: number; pt: number; f: number; m: number; /** Última correção de posição recebida. */ q: number }
  /** Disparo: origem, pontos de impacto e acertos alegados [alvo, parte, distância]. */
  | { t: "fire"; o: Vec3; e: number[]; h: [number, number, number][]; /** Instante da partida que estava na tela ao atirar. */ rt?: number }
  | { t: "melee"; h: number[] }
  | { t: "reload" }
  | { t: "slot"; s: number }
  | { t: "pick"; id: number }
  | { t: "drop"; s: number }
  | { t: "use"; i: string }
  | { t: "cancel" }
  | { t: "leap" }
  | { t: "throw"; i: string; o: Vec3; v: Vec3 }
  | { t: "fall"; v: number }
  | { t: "emote"; n: number }
  | { t: "view"; id: number };

export interface LootNet {
  id: number;
  /** Índice em ITEMS. */
  i: number;
  n: number;
  x: number;
  y: number;
  z: number;
}

export type GameEvent =
  | { e: "shot"; id: number; w: number; o: Vec3; p: number[] }
  | { e: "swing"; id: number; x: number; z: number }
  | { e: "hit"; id: number; by: number; d: number; part: number; x: number; y: number; z: number; to?: number[] }
  | { e: "kill"; v: number; k: number; w: number; hs: boolean; left: number; x: number; y: number; z: number }
  | { e: "loot"; add: LootNet[] }
  | { e: "gone"; ids: number[] }
  | { e: "got"; i: number; n: number; to: number[] }
  | { e: "throw"; id: number; i: string; o: Vec3; v: Vec3; x: number; z: number }
  | { e: "boom"; x: number; y: number; z: number }
  | { e: "smoke"; x: number; y: number; z: number }
  | { e: "crate"; x: number; y: number; z: number; at: number }
  | { e: "emote"; id: number; n: number; x: number; z: number }
  | { e: "leave"; id: number };

/** Estado próprio, enviado só para o dono. */
export interface MeState {
  hp: number;
  ar: number;
  al: number;
  he: number;
  hl: number;
  g: ([number, number] | null)[];
  s: number;
  am: number[];
  it: Record<string, number>;
  /** Fim da recarga e do uso de item (tempo da partida), 0 se inativo. */
  rl: number;
  us: string | null;
  ue: number;
  rg: number;
  k: number;
  d: number;
  m: number;
}

/** Campos por jogador no vetor `pl`. */
export const PL = { id: 0, x: 1, y: 2, z: 3, yaw: 4, pitch: 5, flags: 6, mode: 7, weapon: 8, gear: 9, size: 10 } as const;

export interface ZoneNet {
  cx: number;
  cz: number;
  r: number;
  nx: number;
  nz: number;
  nr: number;
  /** Fase atual e instante em que o estado atual termina. */
  i: number;
  closing: boolean;
  end: number;
}

export type Phase = "espera" | "aviao" | "jogo" | "fim";

export type ServerMsg =
  | {
      t: "init";
      you: number;
      seed: number;
      time: number;
      phase: Phase;
      metas: ActorMeta[];
      loot: LootNet[];
      plane: { x: number; z: number; dx: number; dz: number; t0: number };
      zone: ZoneNet;
      /** Seu corpo como o servidor o guarda (retomada após queda de conexão). */
      self: { x: number; y: number; z: number; yw: number; m: number; q: number };
      /** Quem já foi eliminado. */
      out: number[];
      crates: { x: number; y: number; z: number; at: number }[];
    }
  | {
      t: "snap";
      time: number;
      phase: Phase;
      alive: number;
      zone: ZoneNet;
      pl: number[];
      me: MeState | null;
      ev: GameEvent[];
    }
  | { t: "fix"; x: number; y: number; z: number; m: number; q: number }
  | { t: "result"; r: MatchResult; win: boolean }
  | { t: "err"; text: string };
