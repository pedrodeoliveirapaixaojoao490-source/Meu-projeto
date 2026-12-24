/** Personagens e cosméticos: tudo que a loja vende e o inventário guarda. */
export type Kind = "personagem" | "roupa" | "cabeca" | "costas" | "paraquedas" | "camuflagem";
export type Rarity = 1 | 2 | 3 | 4;

export const KIND_LABEL: Record<Kind, string> = {
  personagem: "Personagens",
  roupa: "Roupas",
  cabeca: "Cabeça",
  costas: "Costas",
  paraquedas: "Paraquedas",
  camuflagem: "Armas",
};
export const KINDS = Object.keys(KIND_LABEL) as Kind[];
export const RARITY_LABEL = ["", "Comum", "Raro", "Épico", "Lendário"] as const;

export type HairStyle = "cachos" | "curto" | "tranca" | "careca" | "undercut" | "chanel";
export type PerkId = "cura" | "velocidade" | "coice" | "blindagem" | "recarga" | "seca";

export interface Look {
  sex: "f" | "m";
  skin: number;
  hair: HairStyle;
  hairColor: number;
  beard: 0 | 1 | 2;
  eyes: number;
  /** Escala de altura e corpulência. */
  height: number;
  bulk: number;
  age: number;
}

export interface CatalogItem {
  id: string;
  kind: Kind;
  name: string;
  desc: string;
  price: number;
  rarity: Rarity;
}
export interface CharacterDef extends CatalogItem {
  kind: "personagem";
  role: string;
  perk: { id: PerkId; name: string; text: string; value: number };
  look: Look;
}

export type TopStyle = "camisa" | "camiseta" | "jaqueta" | "moletom" | "gibao" | "neoprene";
export type LegStyle = "jeans" | "cargo" | "bermuda" | "neoprene";
export interface OutfitDef extends CatalogItem {
  kind: "roupa";
  top: TopStyle;
  legs: LegStyle;
  colors: { top: number; top2: number; legs: number; shoes: number; accent: number };
  print: "liso" | "listras" | "xadrez" | "camuflado" | "fitas" | "xilo" | "couro" | "refletivo";
  gloves: boolean;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: "lia", kind: "personagem", name: "Lia Brandão", role: "Socorrista", price: 0, rarity: 1,
    desc: "Remava três horas para atender ribeirinhos. Hoje costura gente no meio do tiroteio.",
    perk: { id: "cura", name: "Mão boa", text: "Curas 25% mais rápidas", value: 0.75 },
    look: { sex: "f", skin: 0x8a5a3c, hair: "cachos", hairColor: 0x2a1610, beard: 0, eyes: 0x4a2c18, height: 0.98, bulk: 0.95, age: 27 },
  },
  {
    id: "tiao", kind: "personagem", name: "Tião Ferraz", role: "Vaqueiro", price: 0, rarity: 1,
    desc: "Conhece cada vereda da caatinga. Corre atrás de boi bravo desde menino.",
    perk: { id: "velocidade", name: "Pé de vento", text: "Corre 6% mais rápido", value: 1.06 },
    look: { sex: "m", skin: 0xb27a52, hair: "curto", hairColor: 0x1f1712, beard: 1, eyes: 0x3d2a1a, height: 1, bulk: 1, age: 41 },
  },
  {
    id: "nina", kind: "personagem", name: "Nina Sabiá", role: "Atiradora", price: 1200, rarity: 2,
    desc: "Bicampeã de tiro de feira. Nunca devolveu um urso de pelúcia.",
    perk: { id: "coice", name: "Pulso firme", text: "Coice 18% menor", value: 0.82 },
    look: { sex: "f", skin: 0xd6a27c, hair: "tranca", hairColor: 0x5a2f18, beard: 0, eyes: 0x5d6b3a, height: 0.97, bulk: 0.9, age: 24 },
  },
  {
    id: "bento", kind: "personagem", name: "Bento Muralha", role: "Estivador", price: 1600, rarity: 3,
    desc: "Descarregava navio no braço. Bala, para ele, é carga leve.",
    perk: { id: "blindagem", name: "Couro grosso", text: "Recebe 7% menos dano", value: 0.93 },
    look: { sex: "m", skin: 0x5a3826, hair: "careca", hairColor: 0x14100d, beard: 2, eyes: 0x2c1c12, height: 1.05, bulk: 1.17, age: 36 },
  },
  {
    id: "kaue", kind: "personagem", name: "Kauê Cobalto", role: "Mecânico", price: 1600, rarity: 3,
    desc: "Conserta motor de barco com arame e teimosia. Carregador, então, é brincadeira.",
    perk: { id: "recarga", name: "Mão ligeira", text: "Recarga 18% mais rápida", value: 0.82 },
    look: { sex: "m", skin: 0xc48e66, hair: "undercut", hairColor: 0x2a4f9c, beard: 0, eyes: 0x4a3524, height: 0.99, bulk: 0.94, age: 22 },
  },
  {
    id: "jandira", kind: "personagem", name: "Jandira Lume", role: "Brigadista", price: 2400, rarity: 4,
    desc: "Vinte e dois anos apagando queimada. A Seca já tentou levar. Não conseguiu.",
    perk: { id: "seca", name: "Alma de cacto", text: "Sofre 30% menos na Seca", value: 0.7 },
    look: { sex: "f", skin: 0xa06a48, hair: "chanel", hairColor: 0x8d8a88, beard: 0, eyes: 0x35302c, height: 1.01, bulk: 1.03, age: 52 },
  },
];

export const OUTFITS: OutfitDef[] = [
  { id: "lida", kind: "roupa", name: "Lida de Campo", desc: "Camisa de brim, calça surrada e bota.", price: 0, rarity: 1, top: "camisa", legs: "jeans", colors: { top: 0x3f7f86, top2: 0xe8dcc2, legs: 0x3a4a66, shoes: 0x5a3a24, accent: 0xd9572b }, print: "liso", gloves: false },
  { id: "passeio", kind: "roupa", name: "Passeio na Vila", desc: "Listrada de domingo e bermuda.", price: 0, rarity: 1, top: "camiseta", legs: "bermuda", colors: { top: 0xefe6d2, top2: 0xc93a2c, legs: 0x9a7b4f, shoes: 0xe9e4da, accent: 0x2e5fa3 }, print: "listras", gloves: false },
  { id: "arraial", kind: "roupa", name: "Arraial", desc: "Xadrez de festa junina, pronto para a quadrilha.", price: 500, rarity: 1, top: "camisa", legs: "jeans", colors: { top: 0xb8322a, top2: 0xf0c34a, legs: 0x2d3a52, shoes: 0x6a4328, accent: 0xf0c34a }, print: "xadrez", gloves: false },
  { id: "doca", kind: "roupa", name: "Turno do Porto", desc: "Colete de sinalização sobre moletom pesado.", price: 700, rarity: 2, top: "moletom", legs: "cargo", colors: { top: 0xe06a1f, top2: 0xf2ead8, legs: 0x3b4238, shoes: 0x2b2725, accent: 0xf4d23a }, print: "refletivo", gloves: true },
  { id: "mata", kind: "roupa", name: "Mata Funda", desc: "Camuflado pintado à mão, folha por folha.", price: 900, rarity: 2, top: "jaqueta", legs: "cargo", colors: { top: 0x4c5f37, top2: 0x2d3a22, legs: 0x5c5a3c, shoes: 0x3a2d20, accent: 0x9aa35c }, print: "camuflado", gloves: true },
  { id: "maresia", kind: "roupa", name: "Maresia", desc: "Neoprene de mergulho com listra de sal.", price: 900, rarity: 2, top: "neoprene", legs: "neoprene", colors: { top: 0x15323f, top2: 0x35b7a6, legs: 0x15262f, shoes: 0x0f1a20, accent: 0x35b7a6 }, print: "liso", gloves: true },
  { id: "gibao", kind: "roupa", name: "Gibão de Couro", desc: "Couro curtido e pespontado, armadura de caatinga.", price: 1500, rarity: 3, top: "gibao", legs: "cargo", colors: { top: 0x9a5a2c, top2: 0xe9c98f, legs: 0x7a4623, shoes: 0x4d2c18, accent: 0xe9c98f }, print: "couro", gloves: true },
  { id: "brigada", kind: "roupa", name: "Brigada da Seca", desc: "Jaqueta de fogo com faixa refletiva.", price: 1500, rarity: 3, top: "jaqueta", legs: "cargo", colors: { top: 0xe3b11e, top2: 0xc7ccd1, legs: 0x2d3138, shoes: 0x1e1c1b, accent: 0xc7362b }, print: "refletivo", gloves: true },
  { id: "folia", kind: "roupa", name: "Folia de Fitas", desc: "Fitas de cetim que não param quietas.", price: 1800, rarity: 3, top: "jaqueta", legs: "bermuda", colors: { top: 0x6a2f8f, top2: 0xf4c542, legs: 0x1f6f8b, shoes: 0xc93a62, accent: 0x35b7a6 }, print: "fitas", gloves: false },
  { id: "cordel", kind: "roupa", name: "Traje de Cordel", desc: "Papel, tinta e faca: a lenda vestida em xilogravura.", price: 3200, rarity: 4, top: "jaqueta", legs: "cargo", colors: { top: 0xf0dfb8, top2: 0x17120e, legs: 0x17120e, shoes: 0xb8321f, accent: 0xe0431f }, print: "xilo", gloves: true },
];

export interface StyleItem extends CatalogItem {
  style: string;
  colors: number[];
}

export const HEADS: StyleItem[] = [
  { id: "cab_nada", kind: "cabeca", name: "Sem acessório", desc: "Cabelo ao vento.", price: 0, rarity: 1, style: "nada", colors: [0] },
  { id: "cab_bone", kind: "cabeca", name: "Boné da Feira", desc: "Brinde de barraca de caldo de cana.", price: 300, rarity: 1, style: "bone", colors: [0xc7362b, 0xf0e4c8] },
  { id: "cab_palha", kind: "cabeca", name: "Chapéu de Palha", desc: "Trançado em carnaúba.", price: 450, rarity: 1, style: "palha", colors: [0xd9b56a, 0x8a3b22] },
  { id: "cab_couro", kind: "cabeca", name: "Chapéu de Vaqueiro", desc: "Aba virada e tachas de latão.", price: 900, rarity: 2, style: "couro", colors: [0x8a4f26, 0xe0b45a] },
  { id: "cab_oculos", kind: "cabeca", name: "Óculos de Solda", desc: "Lente azul-cobalto contra poeira.", price: 900, rarity: 2, style: "oculos", colors: [0x2b2725, 0x2f6fd0] },
  { id: "cab_lenco", kind: "cabeca", name: "Lenço de Poeira", desc: "Cobre o rosto quando a Seca chega.", price: 700, rarity: 2, style: "lenco", colors: [0xb8321f, 0xf0dfb8] },
  { id: "cab_ave", kind: "cabeca", name: "Máscara Carcará", desc: "Bico de madeira entalhada e crista de penas.", price: 2600, rarity: 4, style: "ave", colors: [0xf0dfb8, 0xe0701f, 0x17120e] },
];

export const BACKS: StyleItem[] = [
  { id: "cos_nada", kind: "costas", name: "Sem mochila", desc: "Leve como pluma.", price: 0, rarity: 1, style: "nada", colors: [0] },
  { id: "cos_lona", kind: "costas", name: "Mochila de Lona", desc: "Cabe a casa inteira.", price: 350, rarity: 1, style: "mochila", colors: [0x6b6a45, 0x4a3a28] },
  { id: "cos_cesto", kind: "costas", name: "Cesto de Cipó", desc: "Trançado de feira nas costas.", price: 800, rarity: 2, style: "cesto", colors: [0xb98a4e, 0x7a4f28] },
  { id: "cos_viola", kind: "costas", name: "Viola no Estojo", desc: "Para tocar na vitória.", price: 1400, rarity: 3, style: "viola", colors: [0x3a2418, 0xd9a441] },
  { id: "cos_pipa", kind: "costas", name: "Asas de Pipa", desc: "Bambu, papel de seda e coragem.", price: 2800, rarity: 4, style: "pipa", colors: [0xe0431f, 0xf4c542, 0x2e5fa3] },
];

export const CHUTES: StyleItem[] = [
  { id: "par_lona", kind: "paraquedas", name: "Lona Crua", desc: "Padrão de carga, honesto.", price: 0, rarity: 1, style: "liso", colors: [0xe6d6b2, 0xb8321f] },
  { id: "par_anil", kind: "paraquedas", name: "Azul Anil", desc: "Some no céu da manhã.", price: 400, rarity: 1, style: "gomos", colors: [0x2e5fa3, 0xe8f0f2] },
  { id: "par_ipe", kind: "paraquedas", name: "Florada de Ipê", desc: "Amarelo que se vê do mar.", price: 900, rarity: 2, style: "gomos", colors: [0xf4c021, 0x3f7a3a] },
  { id: "par_fitas", kind: "paraquedas", name: "Fitas de Folia", desc: "Um arco de cetim no céu.", price: 1500, rarity: 3, style: "fitas", colors: [0xd43d5b, 0xf4c542, 0x35b7a6, 0x6a2f8f] },
  { id: "par_cordel", kind: "paraquedas", name: "Asa de Cordel", desc: "O carcará impresso em papel gigante.", price: 2400, rarity: 4, style: "xilo", colors: [0xf0dfb8, 0x17120e, 0xe0431f] },
];

export const CAMOS: StyleItem[] = [
  { id: "arm_padrao", kind: "camuflagem", name: "De Fábrica", desc: "Aço fosco e madeira.", price: 0, rarity: 1, style: "liso", colors: [0x34373a, 0x6b4226, 0x9aa0a5] },
  { id: "arm_barro", kind: "camuflagem", name: "Barro Cozido", desc: "Terracota queimada.", price: 400, rarity: 1, style: "liso", colors: [0xa5532d, 0x3a2418, 0xe0b45a] },
  { id: "arm_mar", kind: "camuflagem", name: "Azul do Porto", desc: "Pintura de casco de barco.", price: 800, rarity: 2, style: "liso", colors: [0x1f5f8f, 0xe8e2d2, 0xc7362b] },
  { id: "arm_ipe", kind: "camuflagem", name: "Ipê Dourado", desc: "Latão polido e flor amarela.", price: 1600, rarity: 3, style: "liso", colors: [0xe2a81f, 0x2b2520, 0xfff0b8] },
  { id: "arm_cordel", kind: "camuflagem", name: "Tinta e Papel", desc: "Entalhada como matriz de xilogravura.", price: 2600, rarity: 4, style: "xilo", colors: [0xf0dfb8, 0x17120e, 0xe0431f] },
];

export const CATALOG: CatalogItem[] = [...CHARACTERS, ...OUTFITS, ...HEADS, ...BACKS, ...CHUTES, ...CAMOS];
export const CATALOG_BY_ID: Record<string, CatalogItem> = Object.fromEntries(CATALOG.map((i) => [i.id, i]));
export const FREE_ITEMS = CATALOG.filter((i) => i.price === 0).map((i) => i.id);

export type Loadout = Record<Kind, string>;
export const DEFAULT_LOADOUT: Loadout = {
  personagem: "lia",
  roupa: "lida",
  cabeca: "cab_nada",
  costas: "cos_nada",
  paraquedas: "par_lona",
  camuflagem: "arm_padrao",
};

/** Garante que cada peça existe, é do tipo certo e pertence ao jogador. */
export function cleanLoadout(input: unknown, owned: Iterable<string>): Loadout {
  const have = new Set([...FREE_ITEMS, ...owned]);
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_LOADOUT };
  for (const kind of KINDS) {
    const id = src[kind];
    if (typeof id !== "string") continue;
    const item = CATALOG_BY_ID[id];
    if (item && item.kind === kind && have.has(id)) out[kind] = id;
  }
  return out;
}

export function characterOf(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}
export function outfitOf(id: string): OutfitDef {
  return OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];
}
export function styleOf(list: StyleItem[], id: string): StyleItem {
  return list.find((s) => s.id === id) ?? list[0];
}
