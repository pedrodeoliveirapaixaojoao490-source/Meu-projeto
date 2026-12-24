import type { MetadataRoute } from "next";
import { BRAND } from "@/game/brand";

/** Instalado no Android, o jogo abre em tela cheia e sempre deitado. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND.name}: ${BRAND.tagline}`,
    short_name: BRAND.name,
    description: BRAND.description,
    start_url: "/",
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#1c1511",
    theme_color: "#1c1511",
    lang: "pt-BR",
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
