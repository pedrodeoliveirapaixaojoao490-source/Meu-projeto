import { AMMO, AMMO_TYPES, WEAPONS } from "./weapons";

export type ItemKind = "arma" | "municao" | "cura" | "colete" | "capacete" | "arremesso";

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  tier: 1 | 2 | 3 | 4;
  /** Máximo carregado (curas e arremessos). */
  max?: number;
  /** Cura: vida restaurada, tempo de uso e regeneração posterior. */
  heal?: number;
  use?: number;
  regen?: number;
  /** Proteção: durabilidade e redução de dano. */
  durability?: number;
  reduce?: number;
}

const gear: ItemDef[] = [
  { id: "rapadura", name: "Rapadura", kind: "cura", tier: 1, max: 6, heal: 22, use: 2 },
  { id: "coco", name: "Água de coco", kind: "cura", tier: 2, max: 4, heal: 8, use: 2.4, regen: 45 },
  { id: "kit", name: "Kit de socorro", kind: "cura", tier: 3, max: 3, heal: 80, use: 4.2 },
  { id: "colete1", name: "Colete de lona", kind: "colete", tier: 1, durability: 55, reduce: 0.25 },
  { id: "colete2", name: "Colete de couro", kind: "colete", tier: 2, durability: 90, reduce: 0.35 },
  { id: "colete3", name: "Colete de placas", kind: "colete", tier: 3, durability: 140, reduce: 0.46 },
  { id: "capacete1", name: "Capacete de obra", kind: "capacete", tier: 1, durability: 40, reduce: 0.25 },
  { id: "capacete2", name: "Capacete de aço", kind: "capacete", tier: 2, durability: 70, reduce: 0.35 },
  { id: "capacete3", name: "Capacete tático", kind: "capacete", tier: 3, durability: 110, reduce: 0.5 },
  { id: "granada", name: "Granada", kind: "arremesso", tier: 2, max: 4 },
  { id: "poeira", name: "Bomba de poeira", kind: "arremesso", tier: 1, max: 4 },
];

export const ITEMS: ItemDef[] = [
  ...WEAPONS.map((w): ItemDef => ({ id: w.id, name: w.name, kind: "arma", tier: w.tier })),
  ...AMMO_TYPES.map((a): ItemDef => ({ id: `mun_${a}`, name: AMMO[a].name, kind: "municao", tier: 1 })),
  ...gear,
];
export const ITEM: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const ITEM_INDEX: Record<string, number> = Object.fromEntries(ITEMS.map((it, i) => [it.id, i]));

export const HEALS = ["kit", "coco", "rapadura"] as const;
export const THROWS = ["granada", "poeira"] as const;

export const TIER_LABEL = ["", "Comum", "Raro", "Épico", "Lendário"] as const;
