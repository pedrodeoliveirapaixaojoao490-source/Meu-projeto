import type { Level } from "./render/quality";

export type Action =
  | "frente" | "tras" | "esquerda" | "direita" | "pular" | "agachar" | "correr" | "recarregar"
  | "pegar" | "curar" | "granada" | "arma1" | "arma2" | "arma3" | "arma4" | "mapa" | "gesto";

export const ACTION_LABEL: Record<Action, string> = {
  frente: "Andar para frente",
  tras: "Andar para trás",
  esquerda: "Andar para a esquerda",
  direita: "Andar para a direita",
  pular: "Pular / abrir paraquedas",
  agachar: "Agachar",
  correr: "Correr",
  recarregar: "Recarregar",
  pegar: "Pegar item / saltar do avião",
  curar: "Cura rápida",
  granada: "Arremessar",
  arma1: "Arma principal 1",
  arma2: "Arma principal 2",
  arma3: "Pistola",
  arma4: "Facão",
  mapa: "Abrir mapa",
  gesto: "Gesto",
};

export interface Settings {
  quality: Level | "auto";
  dynamicRes: boolean;
  fpsCap: 0 | 30 | 60;
  showFps: boolean;
  master: number;
  sfx: number;
  music: number;
  sens: number;
  sensAim: number;
  sensScope: number;
  invertY: boolean;
  toggleAim: boolean;
  autoPickup: boolean;
  aimAssist: boolean;
  vibrate: boolean;
  leftFire: boolean;
  floatingStick: boolean;
  hudScale: number;
  hudOpacity: number;
  keys: Record<Action, string>;
}

export const DEFAULT_KEYS: Record<Action, string> = {
  frente: "KeyW", tras: "KeyS", esquerda: "KeyA", direita: "KeyD", pular: "Space", agachar: "KeyC", correr: "ShiftLeft",
  recarregar: "KeyR", pegar: "KeyF", curar: "KeyH", granada: "KeyG", arma1: "Digit1", arma2: "Digit2", arma3: "Digit3", arma4: "Digit4",
  mapa: "KeyM", gesto: "KeyB",
};

export const DEFAULT_SETTINGS: Settings = {
  quality: "auto", dynamicRes: true, fpsCap: 0, showFps: false,
  master: 0.8, sfx: 0.9, music: 0.5,
  sens: 1, sensAim: 0.75, sensScope: 0.5, invertY: false, toggleAim: false,
  autoPickup: true, aimAssist: true, vibrate: true,
  leftFire: true, floatingStick: true, hudScale: 1, hudOpacity: 0.9,
  keys: DEFAULT_KEYS,
};

const KEY = "carcara:config";

/** Aceita só campos conhecidos e do tipo certo. */
export function cleanSettings(input: unknown): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } };
  if (!input || typeof input !== "object") return out;
  const src = input as Record<string, unknown>;
  const num = (k: "master" | "sfx" | "music" | "sens" | "sensAim" | "sensScope" | "hudScale" | "hudOpacity", lo: number, hi: number) => {
    const v = src[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.min(hi, Math.max(lo, v));
  };
  num("master", 0, 1);
  num("sfx", 0, 1);
  num("music", 0, 1);
  num("sens", 0.2, 3);
  num("sensAim", 0.1, 3);
  num("sensScope", 0.1, 3);
  num("hudScale", 0.75, 1.35);
  num("hudOpacity", 0.3, 1);
  for (const k of ["dynamicRes", "showFps", "invertY", "toggleAim", "autoPickup", "aimAssist", "vibrate", "leftFire", "floatingStick"] as const) {
    if (typeof src[k] === "boolean") out[k] = src[k];
  }
  if (["auto", "baixo", "medio", "alto", "ultra"].includes(src.quality as string)) out.quality = src.quality as Settings["quality"];
  if ([0, 30, 60].includes(src.fpsCap as number)) out.fpsCap = src.fpsCap as Settings["fpsCap"];
  if (src.keys && typeof src.keys === "object") {
    for (const a of Object.keys(DEFAULT_KEYS) as Action[]) {
      const v = (src.keys as Record<string, unknown>)[a];
      if (typeof v === "string" && v.length < 24) out.keys[a] = v;
    }
  }
  return out;
}

export function loadSettings(): Settings {
  try {
    return cleanSettings(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return cleanSettings(null);
  }
}
export function storeSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // armazenamento bloqueado: segue só em memória
  }
}
