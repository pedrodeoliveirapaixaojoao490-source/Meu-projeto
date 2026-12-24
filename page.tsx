import { GameApp } from "@/components/GameApp";
import type { Me } from "@/game/shared/account";
import { ensureSchema } from "@/db/ensure";
import { currentUser } from "@/server/auth";
import { loadMe } from "@/server/profile";

export const dynamic = "force-dynamic";

export default async function Page() {
  let me: Me | null = null;
  try {
    await ensureSchema();
    const u = await currentUser();
    if (u) me = await loadMe(u);
  } catch (e) {
    // sem banco, a tela de entrada ainda abre e explica o erro ao tentar entrar
    console.error("[pagina] perfil indisponível", e);
  }
  return <GameApp initial={me} />;
}
