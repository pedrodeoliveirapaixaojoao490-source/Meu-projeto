import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { profiles, sessions, users } from "@/db/schema";
import { NAME_RULE } from "@/game/shared/account";
import { HttpError } from "./http";

const COOKIE = "carcara_sessao";
const DAYS = 60;

export type User = typeof users.$inferSelect;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((ok, fail) => scrypt(password, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? fail(e) : ok(k))));
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}
export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [s, h] = stored.split(".");
  const want = Buffer.from(h ?? "", "base64url");
  const got = await derive(password, Buffer.from(s, "base64url"));
  return want.length === got.length && timingSafeEqual(want, got);
}

const digest = (t: string) => createHash("sha256").update(t).digest("base64url");

export async function openSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + DAYS * 864e5);
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ tokenHash: digest(token), userId, expiresAt: expires });
  const h = await headers();
  const https = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim() === "https";
  // em HTTPS o jogo pode rodar dentro de um quadro de outro domínio
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, path: "/", expires, secure: https, sameSite: https ? "none" : "lax", ...(https ? { partitioned: true } : {}),
  });
}

export async function closeSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, digest(token)));
  jar.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, digest(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row?.u ?? null;
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Entre na sua conta para continuar.");
  return u;
}

// ------------------------------------------------------------------ cadastro

export function readName(v: unknown): string {
  const name = typeof v === "string" ? v.trim().normalize("NFC") : "";
  if (!NAME_RULE.test(name)) throw new HttpError(400, "O nome precisa ter de 3 a 16 letras, números, ponto, hífen ou _.");
  return name;
}
export function readEmail(v: unknown): string {
  const email = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "Confira o e-mail digitado.");
  return email;
}
export function readPassword(v: unknown): string {
  if (typeof v !== "string" || v.length < 8 || v.length > 200) throw new HttpError(400, "A senha precisa ter pelo menos 8 caracteres.");
  return v;
}

function conflict(e: unknown): never {
  const c = (e as { cause?: { code?: string; constraint?: string }; code?: string; constraint?: string }) ?? {};
  const code = c.code ?? c.cause?.code;
  const rule = c.constraint ?? c.cause?.constraint ?? "";
  if (code === "23505") throw new HttpError(409, rule.includes("email") ? "Esse e-mail já tem conta. Tente entrar." : "Esse nome já está em uso. Escolha outro.");
  throw e;
}

/** Cria a conta. Se a sessão atual é de convidado, ela é promovida com o progresso. */
export async function register(name: string, email: string, password: string): Promise<User> {
  const passwordHash = await hashPassword(password);
  const now = await currentUser();
  try {
    if (now?.guest) {
      const [u] = await db.update(users).set({ name, nameKey: name.toLowerCase(), email, passwordHash, guest: false }).where(eq(users.id, now.id)).returning();
      return u;
    }
    return await db.transaction(async (tx) => {
      const [u] = await tx.insert(users).values({ name, nameKey: name.toLowerCase(), email, passwordHash }).returning();
      await tx.insert(profiles).values({ userId: u.id });
      return u;
    });
  } catch (e) {
    return conflict(e);
  }
}

export async function createGuest(): Promise<User> {
  for (let i = 0; i < 6; i++) {
    const name = `Recruta${randomInt(1000, 999999)}`;
    try {
      return await db.transaction(async (tx) => {
        const [u] = await tx.insert(users).values({ name, nameKey: name.toLowerCase(), guest: true }).returning();
        await tx.insert(profiles).values({ userId: u.id });
        return u;
      });
    } catch (e) {
      if (i === 5) conflict(e);
    }
  }
  throw new HttpError(500, "Não foi possível criar o convidado.");
}

export async function login(id: string, password: string): Promise<User> {
  const key = id.trim().toLowerCase();
  const [u] = await db.select().from(users).where(key.includes("@") ? eq(users.email, key) : eq(users.nameKey, key)).limit(1);
  // custo constante mesmo quando a conta não existe
  const ok = await checkPassword(password, u?.passwordHash ?? "AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!u || !u.passwordHash || !ok) throw new HttpError(401, "Nome, e-mail ou senha não conferem.");
  return u;
}

export async function rename(userId: string, name: string) {
  try {
    await db.update(users).set({ name, nameKey: name.toLowerCase() }).where(eq(users.id, userId));
  } catch (e) {
    conflict(e);
  }
}
