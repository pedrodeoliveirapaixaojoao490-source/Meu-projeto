/** Cliente HTTP do jogo: JSON, mensagens de erro em português. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, method: "GET" | "POST" | "PATCH" = "GET", body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Sem conexão com o servidor. Confira sua internet.");
  }
  const data = (await r.json().catch(() => null)) as { error?: string } | null;
  if (!r.ok) throw new ApiError(r.status, data?.error ?? "Não deu certo. Tente de novo.");
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : "Algo inesperado aconteceu. Tente de novo.");
