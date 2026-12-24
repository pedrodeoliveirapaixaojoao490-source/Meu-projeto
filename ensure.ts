import { pool } from "./index";

/**
 * Cria as tabelas em um banco vazio, para o jogo funcionar logo no primeiro
 * boot. Espelha `schema.ts`; mudanças de esquema seguem por `drizzle-kit push`.
 */
const DDL = [
  `CREATE TABLE "inventory" (
  "user_id" uuid NOT NULL,
  "item_id" text NOT NULL,
  "acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "inventory_user_id_item_id_pk" PRIMARY KEY("user_id","item_id")
)`,
  `CREATE TABLE "matches" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "mode" text NOT NULL,
  "place" integer NOT NULL,
  "total" integer NOT NULL,
  "kills" integer NOT NULL,
  "damage" integer NOT NULL,
  "seconds" integer NOT NULL,
  "xp" integer NOT NULL,
  "coins" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
  `CREATE TABLE "offline_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "total" integer NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "used_at" timestamp with time zone
)`,
  `CREATE TABLE "profiles" (
  "user_id" uuid PRIMARY KEY NOT NULL,
  "xp" integer DEFAULT 0 NOT NULL,
  "coins" integer DEFAULT 600 NOT NULL,
  "loadout" jsonb,
  "settings" jsonb,
  "matches" integer DEFAULT 0 NOT NULL,
  "wins" integer DEFAULT 0 NOT NULL,
  "top10" integer DEFAULT 0 NOT NULL,
  "kills" integer DEFAULT 0 NOT NULL,
  "damage" integer DEFAULT 0 NOT NULL,
  "best_kills" integer DEFAULT 0 NOT NULL,
  "play_seconds" integer DEFAULT 0 NOT NULL,
  "daily_at" timestamp with time zone
)`,
  `CREATE TABLE "sessions" (
  "token_hash" text PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
  `CREATE TABLE "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "name_key" text NOT NULL,
  "email" text,
  "password_hash" text,
  "guest" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "users_name_key_unique" UNIQUE("name_key"),
  CONSTRAINT "users_email_unique" UNIQUE("email")
)`,
  `ALTER TABLE "inventory" ADD CONSTRAINT "inventory_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`,
  `ALTER TABLE "matches" ADD CONSTRAINT "matches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`,
  `ALTER TABLE "offline_runs" ADD CONSTRAINT "offline_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`,
  `ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`,
  `ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`,
  `CREATE INDEX "matches_user_idx" ON "matches" USING btree ("user_id","created_at")`,
  `CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id")`,
];

let ready: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  ready ??= create().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

async function create() {
  const c = await pool.connect();
  try {
    // trava consultiva: dois processos não criam as tabelas ao mesmo tempo
    await c.query("select pg_advisory_lock(741300)");
    const r = await c.query("select to_regclass('public.users') as t");
    if (r.rows[0].t) return;
    await c.query("begin");
    for (const s of DDL) await c.query(s);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.query("select pg_advisory_unlock(741300)").catch(() => {});
    c.release();
  }
}
