/** Níveis de qualidade gráfica e detecção automática do aparelho. */
export type Level = "baixo" | "medio" | "alto" | "ultra";
export const LEVELS: Level[] = ["baixo", "medio", "alto", "ultra"];
export const LEVEL_LABEL: Record<Level, string> = { baixo: "Baixo", medio: "Médio", alto: "Alto", ultra: "Ultra" };

export interface Quality {
  level: Level;
  /** Teto de densidade de pixels. */
  ratio: number;
  shadow: number;
  shadowRange: number;
  tex: number;
  far: number;
  treeNear: number;
  treeFar: number;
  grass: number;
  grassRange: number;
  /** Materiais físicos e relevo por pixel. */
  pbr: boolean;
  bump: boolean;
  /** Pós-processamento (brilho, vinheta, MSAA em HDR). */
  post: boolean;
  aniso: number;
  /** Distância do modelo detalhado de personagem. */
  charNear: number;
  lod: [number, number];
}

export const QUALITY: Record<Level, Quality> = {
  baixo: { level: "baixo", ratio: 0.85, shadow: 0, shadowRange: 0, tex: 256, far: 620, treeNear: 36, treeFar: 330, grass: 0, grassRange: 0, pbr: false, bump: false, post: false, aniso: 1, charNear: 0, lod: [95, 230] },
  medio: { level: "medio", ratio: 1.15, shadow: 1024, shadowRange: 34, tex: 256, far: 880, treeNear: 58, treeFar: 560, grass: 7500, grassRange: 27, pbr: false, bump: false, post: false, aniso: 2, charNear: 9, lod: [130, 320] },
  alto: { level: "alto", ratio: 1.5, shadow: 2048, shadowRange: 52, tex: 512, far: 1200, treeNear: 96, treeFar: 1000, grass: 24000, grassRange: 42, pbr: true, bump: true, post: false, aniso: 4, charNear: 16, lod: [180, 400] },
  ultra: { level: "ultra", ratio: 2, shadow: 4096, shadowRange: 74, tex: 512, far: 1600, treeNear: 150, treeFar: 1500, grass: 52000, grassRange: 60, pbr: true, bump: true, post: true, aniso: 8, charNear: 26, lod: [260, 560] },
};

export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && window.matchMedia("(hover: none)").matches);
}

/** Palpite inicial; a resolução dinâmica ajusta o resto em tempo real. */
export function detectLevel(renderer?: string): Level {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 4;
  const cores = nav.hardwareConcurrency ?? 4;
  const gpu = (renderer ?? "").toLowerCase();
  if (/swiftshader|llvmpipe|software/.test(gpu)) return "baixo";
  if (isTouchDevice()) {
    if (/adreno \(tm\) (7|8)|mali-g7[1-9]|mali-g[67]1[05]|apple a1[4-9]|apple gpu|immortalis|xclipse/.test(gpu)) return "alto";
    return mem <= 3 || cores <= 4 ? "baixo" : "medio";
  }
  if (/nvidia|geforce|radeon|apple m\d/.test(gpu)) return cores >= 8 ? "ultra" : "alto";
  return cores >= 8 && mem >= 8 ? "alto" : "medio";
}
