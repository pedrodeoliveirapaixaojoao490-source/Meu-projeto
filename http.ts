import { ensureSchema } from "@/db/ensure";

/** Erro com mensagem segura para mostrar ao jogador. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Bloqueia escrita disparada por outro site (CSRF). */
function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].trim();
  if (new URL(origin).host !== host) throw new HttpError(403, "Origem não autorizada.");
}

/** Envolve um manipulador de rota com esquema garantido, CSRF e erros em JSON. */
export function route(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    try {
      if (req.method !== "GET") sameOrigin(req);
      await ensureSchema();
      const data = await fn(req);
      return Response.json(data ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error("[api]", e);
      return Response.json({ error: "O servidor tropeçou. Tente de novo em instantes." }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const v: unknown = await req.json();
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // cai no erro abaixo
  }
  throw new HttpError(400, "Pedido inválido.");
}

const buckets = new Map<string, { n: number; until: number }>();

/** Limite simples por endereço, em memória. */
export function throttle(req: Request, key: string, max: number, seconds: number) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const id = `${key}:${ip}`;
  const now = Date.now();
  const b = buckets.get(id);
  if (!b || b.until < now) {
    buckets.set(id, { n: 1, until: now + seconds * 1000 });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
    return;
  }
  if (++b.n > max) throw new HttpError(429, "Muitas tentativas. Espere um pouco e tente de novo.");
}
