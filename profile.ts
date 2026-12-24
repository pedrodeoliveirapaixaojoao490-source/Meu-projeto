import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { inventory, matches, offlineRuns, profiles, users } from "@/db/schema";
import { DAILY_COINS, type FinishBody, type HistoryRow, type Me, type RankBy, type RankRow } from "@/game/shared/account";
import { CATALOG_BY_ID, cleanLoadout, type Loadout } from "@/game/shared/catalog";
import { levelFromXp, MAX_PLAYERS, type MatchResult, rewardFor } from "@/game/shared/rules";
import type { User } from "./auth";
import { HttpError } from "./http";

const DAY = 20 * 3600e3;

export async function loadMe(u: User): Promise<Me> {
  const [[p], items] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, u.id)).limit(1),
    db.select({ id: inventory.itemId }).from(inventory).where(eq(inventory.userId, u.id)),
  ]);
  if (!p) {
    await db.insert(profiles).values({ userId: u.id }).onConflictDoNothing();
    return loadMe(u);
  }
  const owned = items.map((i) => i.id);
  return {
    id: u.id, name: u.name, guest: u.guest, email: u.email, xp: p.xp, ...levelFromXp(p.xp), coins: p.coins,
    loadout: cleanLoadout(p.loadout, owned), owned, settings: p.settings,
    stats: { matches: p.matches, wins: p.wins, top10: p.top10, kills: p.kills, damage: p.damage, bestKills: p.bestKills, playSeconds: p.playSeconds },
    dailyReady: !p.dailyAt || Date.now() - p.dailyAt.getTime() > DAY,
  };
}

export async function saveLoadout(userId: string, input: unknown) {
  const items = await db.select({ id: inventory.itemId }).from(inventory).where(eq(inventory.userId, userId));
  await db.update(profiles).set({ loadout: cleanLoadout(input, items.map((i) => i.id)) }).where(eq(profiles.userId, userId));
}
export async function saveSettings(userId: string, settings: unknown) {
  if (JSON.stringify(settings).length > 4000) throw new HttpError(400, "Configuração inválida.");
  await db.update(profiles).set({ settings }).where(eq(profiles.userId, userId));
}

export async function buy(userId: string, itemId: string) {
  const item = CATALOG_BY_ID[itemId];
  if (!item || item.price <= 0) throw new HttpError(404, "Esse item não está à venda.");
  await db.transaction(async (tx) => {
    const added = await tx.insert(inventory).values({ userId, itemId }).onConflictDoNothing().returning();
    if (!added.length) throw new HttpError(409, "Você já tem esse item no baú.");
    // débito condicional: a compra só passa se houver saldo
    const paid = await tx
      .update(profiles)
      .set({ coins: sql`${profiles.coins} - ${item.price}` })
      .where(and(eq(profiles.userId, userId), sql`${profiles.coins} >= ${item.price}`))
      .returning({ coins: profiles.coins });
    if (!paid.length) throw new HttpError(402, "Faltam patacas para esse item.");
  });
}

export async function claimDaily(userId: string) {
  const limit = new Date(Date.now() - DAY);
  const ok = await db
    .update(profiles)
    .set({ coins: sql`${profiles.coins} + ${DAILY_COINS}`, dailyAt: new Date() })
    .where(and(eq(profiles.userId, userId), sql`(${profiles.dailyAt} is null or ${profiles.dailyAt} < ${limit})`))
    .returning({ c: profiles.coins });
  if (!ok.length) throw new HttpError(409, "O presente de hoje já foi aberto. Volte amanhã.");
}

/** O que o servidor de partidas precisa saber de um jogador. */
export async function identity(userId: string): Promise<{ id: string; name: string; level: number; lo: Loadout } | null> {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return null;
  const me = await loadMe(u);
  return { id: u.id, name: u.name, level: me.level, lo: me.loadout };
}

/**
 * Grava o resultado e credita as recompensas em uma transação. Partidas em sala
 * de amigos rendem XP e patacas, mas não mexem nos números do ranking.
 */
export async function record(userId: string, mode: "online" | "offline" | "sala", r: MatchResult) {
  await db.transaction(async (tx) => {
    await tx.insert(matches).values({ userId, mode, place: r.place, total: r.total, kills: r.kills, damage: r.damage, seconds: r.time, xp: r.xp, coins: r.coins });
    await tx
      .update(profiles)
      .set({
        xp: sql`${profiles.xp} + ${r.xp}`,
        coins: sql`${profiles.coins} + ${r.coins}`,
        ...(mode === "sala" ? {} : {
        matches: sql`${profiles.matches} + 1`,
        wins: sql`${profiles.wins} + ${r.place === 1 ? 1 : 0}`,
        top10: sql`${profiles.top10} + ${r.place <= 10 ? 1 : 0}`,
        kills: sql`${profiles.kills} + ${r.kills}`,
        damage: sql`${profiles.damage} + ${r.damage}`,
        bestKills: sql`greatest(${profiles.bestKills}, ${r.kills})`,
        playSeconds: sql`${profiles.playSeconds} + ${r.time}`,
        }),
      })
      .where(eq(profiles.userId, userId));
  });
}

export async function startOffline(userId: string): Promise<string> {
  // bilhetes antigos não servem mais
  await db.delete(offlineRuns).where(and(eq(offlineRuns.userId, userId), lt(offlineRuns.startedAt, new Date(Date.now() - 864e5))));
  const [r] = await db.insert(offlineRuns).values({ userId, total: MAX_PLAYERS }).returning({ id: offlineRuns.id });
  return r.id;
}

/**
 * Fecha uma partida offline. A simulação roda no aparelho, então o servidor
 * confere se o resultado é plausível e calcula a recompensa por conta própria.
 */
export async function finishOffline(userId: string, b: FinishBody): Promise<MatchResult> {
  const int = (v: unknown, lo: number, hi: number) => {
    if (typeof v !== "number" || !Number.isFinite(v)) throw new HttpError(400, "Resultado inválido.");
    return Math.min(hi, Math.max(lo, Math.round(v)));
  };
  if (typeof b.run !== "string" || !/^[0-9a-f-]{36}$/.test(b.run)) throw new HttpError(400, "Partida desconhecida.");
  const [run] = await db
    .update(offlineRuns)
    .set({ usedAt: new Date() })
    .where(and(eq(offlineRuns.id, b.run), eq(offlineRuns.userId, userId), isNull(offlineRuns.usedAt)))
    .returning();
  if (!run) throw new HttpError(409, "Essa partida já foi contabilizada.");
  const elapsed = (Date.now() - run.startedAt.getTime()) / 1000;
  const time = Math.min(int(b.time, 0, 1200), Math.round(elapsed + 5));
  const place = int(b.place, 1, run.total);
  const kills = Math.min(int(b.kills, 0, run.total - 1), run.total - place + (place === 1 ? 0 : 1), Math.floor(time / 3));
  const damage = Math.min(int(b.damage, 0, 8000), kills * 100 + 1600);
  if (place === 1 && time < 90) throw new HttpError(422, "Resultado rejeitado.");
  const r: MatchResult = { place, total: run.total, kills, damage, time, ...rewardFor("offline", place, run.total, kills, damage) };
  await record(userId, "offline", r);
  return r;
}

export async function history(userId: string): Promise<HistoryRow[]> {
  const rows = await db.select().from(matches).where(eq(matches.userId, userId)).orderBy(desc(matches.createdAt)).limit(12);
  return rows.map(({ createdAt, userId: _u, ...r }) => ({ ...r, at: createdAt.toISOString() }));
}

export async function ranking(by: RankBy, viewer: string | null): Promise<RankRow[]> {
  const col = by === "vitorias" ? profiles.wins : by === "abates" ? profiles.kills : profiles.xp;
  const rows = await db
    .select({ id: users.id, name: users.name, xp: profiles.xp, value: col, loadout: profiles.loadout })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(sql`${profiles.matches} > 0`)
    .orderBy(desc(col), desc(profiles.xp))
    .limit(50);
  return rows.map((r, i) => {
    const level = levelFromXp(r.xp).level;
    const char = (r.loadout as { personagem?: string } | null)?.personagem ?? "lia";
    return { pos: i + 1, name: r.name, level, value: by === "nivel" ? r.xp : r.value, char, me: r.id === viewer };
  });
}
