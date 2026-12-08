import "server-only";
import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";
import type { DB } from "@/db/types";

// numeric a bigint (count) vracíme jako number; hodnoty ve skladu jsou malé.
pg.types.setTypeParser(1700, (value) => Number(value));
pg.types.setTypeParser(20, (value) => Number(value));

declare global {
  var __skladDb: Kysely<DB> | undefined;
}

function createDb(): Kysely<DB> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Chybí proměnná DATABASE_URL");
  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({
        connectionString,
        max: Number(process.env.DATABASE_POOL_MAX ?? 5),
        // Supabase: certifikát z Database settings → SSL (obsah souboru, \n jako zalomení řádků).
        // Pozor: parametr sslmode v DATABASE_URL by tohle nastavení přebil.
        ssl: process.env.DATABASE_CA_CERT
          ? { ca: process.env.DATABASE_CA_CERT.replace(/\\n/g, "\n"), rejectUnauthorized: true }
          : undefined,
      }),
    }),
  });
}

function getDb(): Kysely<DB> {
  globalThis.__skladDb ??= createDb();
  return globalThis.__skladDb;
}

export type Tx = Transaction<DB>;

/**
 * Jediný povolený způsob přístupu k databázi z aplikace.
 * Spustí `fn` v transakci pod rolí `authenticated` s identitou uživatele
 * (nebo `anon`, když userId je null), takže platí Row Level Security.
 */
export async function asUser<T>(userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb()
    .transaction()
    .execute(async (tx) => {
      const claims = JSON.stringify(userId ? { uid: userId } : {});
      await sql`select set_config('request.jwt.claims', ${claims}, true),
                       set_config('search_path', 'sklad, extensions', true)`.execute(tx);
      await sql.raw(userId ? "set local role authenticated" : "set local role anon").execute(tx);
      return fn(tx);
    });
}
