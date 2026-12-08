/** Pomůcky pro testy nad testovací databází (nikdy ne ostrá!). */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/sklad_test";

// Testy se spouštějí z kořene projektu (npm test / npm run test:e2e).
const root = process.cwd();

/** Smaže a znovu vytvoří schéma + ukázková data. */
export async function resetTestDatabase(url = TEST_DATABASE_URL): Promise<void> {
  if (!/test|e2e/.test(url)) throw new Error("Reset smí běžet jen proti testovací databázi (název obsahuje test/e2e)");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("drop schema if exists sklad cascade; drop schema if exists sklad_meta cascade;");
    const dir = path.join(root, "supabase", "migrations");
    const { readdir } = await import("node:fs/promises");
    for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      await client.query(await readFile(path.join(dir, file), "utf8"));
    }
    await client.query(await readFile(path.join(root, "supabase", "seed.sql"), "utf8"));
  } finally {
    await client.end();
  }
}

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/sklad_e2e";

export async function connect(url = TEST_DATABASE_URL): Promise<Client> {
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

/** Spustí dotaz jako přihlášený uživatel (stejně jako aplikace), v transakci, kterou potvrdí. */
export async function asLogin<T = Record<string, unknown>>(
  client: Client,
  login: string | null,
  query: string,
  params: unknown[] = [],
): Promise<T[]> {
  await client.query("begin");
  try {
    let uid: string | null = null;
    if (login) {
      const r = await client.query<{ id: string }>("select id from sklad.users where login = $1", [login]);
      uid = r.rows[0].id;
    }
    await client.query("select set_config('request.jwt.claims', $1, true), set_config('search_path', 'sklad, extensions', true)", [
      JSON.stringify(uid ? { uid } : {}),
    ]);
    await client.query(uid ? "set local role authenticated" : "set local role anon");
    const result = await client.query(query, params);
    await client.query("commit");
    return result.rows as T[];
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}

export async function ids(client: Client) {
  const one = async (sql: string, p: unknown[]) => (await client.query<{ id: string }>(sql, p)).rows[0].id;
  return {
    part: (code: string) => one("select id from sklad.parts where code = $1", [code]),
    location: (code: string) => one("select id from sklad.locations where code = $1", [code]),
    machine: (code: string) => one("select id from sklad.machines where code = $1", [code]),
    user: (login: string) => one("select id from sklad.users where login = $1", [login]),
  };
}

export async function stockQty(client: Client, partCode: string, locationCode: string): Promise<number> {
  const r = await client.query<{ qty: string }>(
    `select s.qty from sklad.stock s join sklad.parts p on p.id = s.part_id join sklad.locations l on l.id = s.location_id
      where p.code = $1 and l.code = $2`,
    [partCode, locationCode],
  );
  return Number(r.rows[0].qty);
}
