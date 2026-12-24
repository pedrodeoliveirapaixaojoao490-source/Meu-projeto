/** Executado uma vez quando o servidor sobe: tabelas e partidas online. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // com um servidor de partidas separado, o site não precisa do Socket.IO
  if (!process.env.NEXT_PUBLIC_GAME_SERVER_URL) {
    const { attachToNext } = await import("./server/attach");
    attachToNext();
  }
  const { ensureSchema } = await import("./db/ensure");
  await ensureSchema().catch((e) => console.error("[db] esquema indisponível por enquanto", e));
}
