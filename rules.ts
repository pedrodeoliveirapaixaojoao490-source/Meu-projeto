/** Regras e constantes da partida, usadas pelo cliente e pelo servidor. */
export const MAX_PLAYERS = 50;
export const WORLD_SEED = 7413;
/** Passo fixo da simulação (segundos). */
export const TICK = 1 / 20;

export const BODY = {
  r: 0.36,
  h: 1.8,
  hCrouch: 1.24,
  eye: 1.6,
  eyeCrouch: 1.06,
  step: 0.55,
  gravity: 19,
  jump: 6.7,
} as const;

export const SPEED = {
  walk: 3.2,
  run: 5.3,
  sprint: 6.9,
  crouch: 2.4,
  aim: 2.9,
  swim: 2.3,
  heal: 2.4,
} as const;

export const AIR = {
  planeAlt: 245,
  planeSpeed: 46,
  /** Meia extensão da rota do avião a partir do centro da ilha. */
  planeReach: 690,
  fall: 44,
  dive: 62,
  hFall: 21,
  glide: 6.4,
  glideFast: 10,
  hGlide: 15.5,
  autoOpen: 58,
} as const;

/** Estado de deslocamento de cada jogador. */
export const MODE = { plane: 0, fall: 1, chute: 2, ground: 3, dead: 4 } as const;

export const FLAG = {
  crouch: 1,
  aim: 2,
  sprint: 4,
  grounded: 8,
  swim: 16,
  reload: 32,
  heal: 64,
  fire: 128,
} as const;

export interface ZonePhase {
  wait: number;
  shrink: number;
  radius: number;
  dps: number;
}

export const ZONE_START_RADIUS = 790;
export const ZONE_PHASES: ZonePhase[] = [
  { wait: 70, shrink: 45, radius: 330, dps: 1 },
  { wait: 45, shrink: 35, radius: 185, dps: 2 },
  { wait: 35, shrink: 30, radius: 100, dps: 4 },
  { wait: 25, shrink: 25, radius: 52, dps: 6 },
  { wait: 20, shrink: 22, radius: 22, dps: 9 },
  { wait: 14, shrink: 26, radius: 1, dps: 14 },
];

export type Difficulty = "facil" | "normal" | "dificil";
export const DIFFICULTY: Record<
  Difficulty,
  { label: string; aimError: number; react: number; sight: number; head: number; turn: number; /** Bots que podem caçar o mesmo humano ao mesmo tempo. */ pack: number }
> = {
  facil: { label: "Fácil", aimError: 0.055, react: 1.0, sight: 70, head: 0.03, turn: 3.2, pack: 1 },
  normal: { label: "Normal", aimError: 0.033, react: 0.62, sight: 95, head: 0.09, turn: 4.6, pack: 2 },
  dificil: { label: "Difícil", aimError: 0.019, react: 0.36, sight: 125, head: 0.18, turn: 7, pack: 4 },
};

export interface MatchResult {
  place: number;
  total: number;
  kills: number;
  damage: number;
  time: number;
  xp: number;
  coins: number;
}

export function rewardFor(
  mode: "online" | "offline",
  place: number,
  total: number,
  kills: number,
  damage: number,
): { xp: number; coins: number } {
  const win = place === 1;
  const xp = 40 + (total - place) * 3 + kills * 22 + damage / 12 + (win ? 150 : 0);
  const coins = 20 + (total - place) * 2 + kills * 12 + (win ? 120 : 0);
  const k = mode === "online" ? 1 : 0.6;
  return { xp: Math.round(xp * k), coins: Math.round(coins * k) };
}

/** XP necessário para sair do nível `level`. */
export function xpForLevel(level: number): number {
  return 200 + (level - 1) * 90;
}
export function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = xp;
  while (rest >= xpForLevel(level) && level < 200) {
    rest -= xpForLevel(level);
    level++;
  }
  return { level, into: rest, need: xpForLevel(level) };
}
