/** Tela cheia e trava em paisagem. Precisa partir de um toque do jogador. */
export async function lockLandscape(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
  } catch {
    // iPhone não permite tela cheia em páginas: segue com o aviso de girar
  }
  try {
    const o = screen.orientation as ScreenOrientation & { lock?: (m: string) => Promise<void> };
    await o?.lock?.("landscape");
  } catch {
    // navegador sem suporte a travar orientação
  }
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // recusado pelo navegador
  }
}
