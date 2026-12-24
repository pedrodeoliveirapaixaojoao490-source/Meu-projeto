import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Crachá do servidor de partidas: o site assina quem é o jogador e o Socket.IO
 * confere a assinatura. Funciona mesmo com os dois em máquinas diferentes, desde
 * que ambos usem o mesmo GAME_SECRET.
 */
const HOURS = 12;

function secret(): string {
  const env = process.env.GAME_SECRET;
  if (env) {
    if (env.length < 16) throw new Error("GAME_SECRET precisa ter pelo menos 16 caracteres.");
    return env;
  }
  // sem variável, vale um segredo sorteado para este processo
  const g = globalThis as typeof globalThis & { __carcaraSecret?: string };
  return (g.__carcaraSecret ??= randomBytes(32).toString("base64url"));
}

const sign = (body: string) => createHmac("sha256", secret()).update(body).digest();

export function issuePass(userId: string): string {
  const body = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + HOURS * 3600e3 })).toString("base64url");
  return `${body}.${sign(body).toString("base64url")}`;
}

/** Id do jogador, ou null se o crachá for falso ou estiver vencido. */
export function readPass(token: unknown): string | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = sign(body);
  const got = Buffer.from(mac, "base64url");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { u?: unknown; e?: unknown };
    return typeof p.u === "string" && typeof p.e === "number" && p.e > Date.now() ? p.u : null;
  } catch {
    return null;
  }
}
