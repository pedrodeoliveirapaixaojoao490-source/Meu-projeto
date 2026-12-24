/** Arsenal original da ilha: nomes de bichos do sertão, da mata e do litoral. */
export type AmmoType = "leve" | "media" | "pesada" | "cartucho";

export const AMMO: Record<AmmoType, { name: string; pack: number; max: number }> = {
  leve: { name: "Munição leve", pack: 32, max: 256 },
  media: { name: "Munição média", pack: 30, max: 240 },
  pesada: { name: "Munição pesada", pack: 8, max: 48 },
  cartucho: { name: "Cartuchos", pack: 8, max: 56 },
};
export const AMMO_TYPES = Object.keys(AMMO) as AmmoType[];

export type WeaponCat =
  | "pistola"
  | "sub"
  | "fuzil"
  | "escopeta"
  | "precisao"
  | "sniper"
  | "metralhadora"
  | "branca";

export const CAT_LABEL: Record<WeaponCat, string> = {
  pistola: "Pistola",
  sub: "Submetralhadora",
  fuzil: "Fuzil",
  escopeta: "Escopeta",
  precisao: "Fuzil de precisão",
  sniper: "Sniper",
  metralhadora: "Metralhadora",
  branca: "Arma branca",
};

export interface WeaponDef {
  id: string;
  name: string;
  cat: WeaponCat;
  slot: "primary" | "secondary" | "melee";
  tier: 1 | 2 | 3 | 4;
  dmg: number;
  pellets: number;
  rpm: number;
  mag: number;
  reload: number;
  ammo: AmmoType | null;
  auto: boolean;
  /** Dispersão em radianos: sem mira, com mira. */
  hip: number;
  aim: number;
  /** Coice vertical por disparo (radianos). */
  recoil: number;
  /** Distância em que o dano começa a cair e alcance máximo. */
  range: number;
  max: number;
  head: number;
  /** Campo de visão com a mira aberta (graus). */
  fov: number;
  scope: boolean;
  /** Multiplicador de velocidade ao carregar a arma. */
  weight: number;
}

export const WEAPONS: WeaponDef[] = [
  { id: "facao", name: "Facão", cat: "branca", slot: "melee", tier: 1, dmg: 42, pellets: 1, rpm: 95, mag: 0, reload: 0, ammo: null, auto: true, hip: 0, aim: 0, recoil: 0, range: 2.3, max: 2.3, head: 1.3, fov: 62, scope: false, weight: 1.04 },
  { id: "tico", name: "Tico-9", cat: "pistola", slot: "secondary", tier: 1, dmg: 14, pellets: 1, rpm: 380, mag: 15, reload: 1.4, ammo: "leve", auto: false, hip: 0.02, aim: 0.009, recoil: 0.009, range: 26, max: 120, head: 1.8, fov: 52, scope: false, weight: 1.03 },
  { id: "juriti", name: "Juriti", cat: "pistola", slot: "secondary", tier: 2, dmg: 36, pellets: 1, rpm: 135, mag: 6, reload: 2.3, ammo: "pesada", auto: false, hip: 0.024, aim: 0.007, recoil: 0.03, range: 34, max: 150, head: 1.9, fov: 50, scope: false, weight: 1.02 },
  { id: "marimbondo", name: "Marimbondo", cat: "sub", slot: "primary", tier: 1, dmg: 12, pellets: 1, rpm: 880, mag: 34, reload: 1.8, ammo: "leve", auto: true, hip: 0.031, aim: 0.016, recoil: 0.0065, range: 20, max: 130, head: 1.6, fov: 52, scope: false, weight: 1 },
  { id: "sagui", name: "Sagui", cat: "sub", slot: "primary", tier: 2, dmg: 15, pellets: 1, rpm: 680, mag: 30, reload: 1.7, ammo: "leve", auto: true, hip: 0.025, aim: 0.011, recoil: 0.0062, range: 27, max: 150, head: 1.7, fov: 50, scope: false, weight: 1 },
  { id: "jararaca", name: "Jararaca", cat: "fuzil", slot: "primary", tier: 2, dmg: 21, pellets: 1, rpm: 540, mag: 30, reload: 2.3, ammo: "media", auto: true, hip: 0.034, aim: 0.0075, recoil: 0.0125, range: 48, max: 260, head: 1.9, fov: 44, scope: false, weight: 0.97 },
  { id: "gaviao", name: "Gavião", cat: "fuzil", slot: "primary", tier: 3, dmg: 17, pellets: 1, rpm: 700, mag: 32, reload: 2.1, ammo: "media", auto: true, hip: 0.03, aim: 0.0058, recoil: 0.0085, range: 55, max: 280, head: 1.9, fov: 42, scope: false, weight: 0.97 },
  { id: "queixada", name: "Queixada 12", cat: "escopeta", slot: "primary", tier: 2, dmg: 9.5, pellets: 10, rpm: 68, mag: 6, reload: 2.9, ammo: "cartucho", auto: false, hip: 0.062, aim: 0.047, recoil: 0.045, range: 10, max: 55, head: 1.25, fov: 54, scope: false, weight: 0.98 },
  { id: "trovoada", name: "Trovoada", cat: "escopeta", slot: "primary", tier: 3, dmg: 7, pellets: 9, rpm: 170, mag: 8, reload: 2.8, ammo: "cartucho", auto: true, hip: 0.07, aim: 0.056, recoil: 0.034, range: 9, max: 50, head: 1.25, fov: 54, scope: false, weight: 0.96 },
  { id: "seriema", name: "Seriema", cat: "precisao", slot: "primary", tier: 3, dmg: 38, pellets: 1, rpm: 230, mag: 12, reload: 2.5, ammo: "pesada", auto: false, hip: 0.05, aim: 0.0024, recoil: 0.024, range: 110, max: 420, head: 2, fov: 27, scope: true, weight: 0.95 },
  { id: "tatu", name: "Tatu-Canastra", cat: "metralhadora", slot: "primary", tier: 4, dmg: 18, pellets: 1, rpm: 620, mag: 75, reload: 4.3, ammo: "media", auto: true, hip: 0.044, aim: 0.0095, recoil: 0.0095, range: 60, max: 280, head: 1.7, fov: 46, scope: false, weight: 0.88 },
  { id: "harpia", name: "Harpia", cat: "sniper", slot: "primary", tier: 4, dmg: 88, pellets: 1, rpm: 42, mag: 5, reload: 3.1, ammo: "pesada", auto: false, hip: 0.09, aim: 0.0006, recoil: 0.06, range: 220, max: 520, head: 2.2, fov: 15, scope: true, weight: 0.92 },
];

export const WEAPON_INDEX: Record<string, number> = Object.fromEntries(
  WEAPONS.map((w, i) => [w.id, i]),
);
export const MELEE = 0;

/** Dano após queda por distância. */
export function damageAt(w: WeaponDef, d: number): number {
  if (d <= w.range) return w.dmg;
  const t = Math.min(1, (d - w.range) / Math.max(1, w.max - w.range));
  const floor = w.cat === "escopeta" ? 0.12 : w.cat === "sniper" ? 0.8 : 0.5;
  return w.dmg * (1 - (1 - floor) * t);
}
