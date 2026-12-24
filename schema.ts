import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** Contas. Convidados não têm e-mail nem senha e podem virar conta depois. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Nome em minúsculas, para unicidade sem diferenciar caixa. */
  nameKey: text("name_key").notNull().unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  guest: boolean("guest").notNull().default(false),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** Sessões: guardamos só o hash do token. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  xp: integer("xp").notNull().default(0),
  coins: integer("coins").notNull().default(600),
  loadout: jsonb("loadout"),
  settings: jsonb("settings"),
  matches: integer("matches").notNull().default(0),
  wins: integer("wins").notNull().default(0),
  top10: integer("top10").notNull().default(0),
  kills: integer("kills").notNull().default(0),
  damage: integer("damage").notNull().default(0),
  bestKills: integer("best_kills").notNull().default(0),
  playSeconds: integer("play_seconds").notNull().default(0),
  dailyAt: at("daily_at"),
});

export const inventory = pgTable(
  "inventory",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    acquiredAt: at("acquired_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

export const matches = pgTable(
  "matches",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    place: integer("place").notNull(),
    total: integer("total").notNull(),
    kills: integer("kills").notNull(),
    damage: integer("damage").notNull(),
    seconds: integer("seconds").notNull(),
    xp: integer("xp").notNull(),
    coins: integer("coins").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("matches_user_idx").on(t.userId, t.createdAt)],
);

/** Bilhetes de partidas offline: cada um vale um único resultado. */
export const offlineRuns = pgTable("offline_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  total: integer("total").notNull(),
  startedAt: at("started_at").notNull().defaultNow(),
  usedAt: at("used_at"),
});
