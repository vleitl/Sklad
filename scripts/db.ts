/**
 * Správa databáze: migrace, ukázková data, reset.
 *
 *   npm run db:migrate   – aplikuje nové soubory ze supabase/migrations
 *   npm run db:seed      – nahraje ukázková data (supabase/seed.sql)
 *   npm run db:reset     – SMAŽE schéma sklad a vytvoří ho znovu + ukázková data
 *
 * Připojení se bere z DATABASE_URL. Reset odmítne běžet proti databázi,
 * která není označená jako ukázková/testovací (ALLOW_DB_RESET=1).
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const root = path.resolve(import.meta.dirname, "..");
const migrationsDir = path.join(root, "supabase", "migrations");

async function connect(): Promise<Client> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Chybí proměnná DATABASE_URL");
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

async function migrate(client: Client): Promise<void> {
  await client.query(`
    create schema if not exists sklad_meta;
    create table if not exists sklad_meta.migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    );`);
  const applied = new Set(
    (await client.query<{ name: string }>("select name from sklad_meta.migrations")).rows.map((r) => r.name),
  );
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    process.stdout.write(`migrace ${file} … `);
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into sklad_meta.migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log("OK");
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
  }
}

async function seed(client: Client): Promise<void> {
  const sql = await readFile(path.join(root, "supabase", "seed.sql"), "utf8");
  await client.query(sql);
  console.log("ukázková data nahrána");
}

async function reset(client: Client): Promise<void> {
  if (process.env.ALLOW_DB_RESET !== "1") {
    throw new Error("Reset je zakázán. Pro ukázkovou/testovací databázi nastavte ALLOW_DB_RESET=1.");
  }
  await client.query("drop schema if exists sklad cascade; drop schema if exists sklad_meta cascade;");
  await migrate(client);
  await seed(client);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const client = await connect();
  try {
    if (command === "migrate") await migrate(client);
    else if (command === "seed") await seed(client);
    else if (command === "reset") await reset(client);
    else throw new Error(`Neznámý příkaz: ${command ?? "(žádný)"}`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
