/**
 * Testy databázových pravidel: výdej, idempotence, oprávnění (RLS), nezměnitelnost pohybů,
 * upozornění na minimum, storno, inventura a přihlášení.
 * Běží proti testovací databázi s ukázkovými daty (tests/db/global-setup.ts).
 */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asLogin, connect, ids, stockQty } from "../test-db";

let db: Client;
let id: Awaited<ReturnType<typeof ids>>;

beforeAll(async () => {
  db = await connect();
  id = await ids(db);
});
afterAll(async () => {
  await db.end();
});

const issue = (login: string, args: { id?: string; part: string; location: string; machine: string | null; qty?: number; note?: string }) =>
  asLogin<{ r: { duplicate: boolean; qty: number; below_min: boolean } }>(
    db,
    login,
    "select sklad.issue_part($1, $2, $3, $4, $5, now(), $6) as r",
    [args.id ?? randomUUID(), args.part, args.location, args.machine, args.qty ?? 1, args.note ?? null],
  ).then((rows) => rows[0].r);

describe("výdej", () => {
  it("sníží stav o vydané množství a zapíše pohyb s cenou", async () => {
    const before = await stockQty(db, "D-1001", "A");
    const movementId = randomUUID();
    const result = await issue("novak", {
      id: movementId,
      part: await id.part("D-1001"),
      location: await id.location("A"),
      machine: await id.machine("VS-01"),
    });
    expect(result.duplicate).toBe(false);
    expect(await stockQty(db, "D-1001", "A")).toBe(before - 1);

    const m = await db.query("select type, qty_change, unit_price, user_id from sklad.movements where id = $1", [movementId]);
    expect(m.rows[0].type).toBe("vydej");
    expect(Number(m.rows[0].qty_change)).toBe(-1);
    expect(Number(m.rows[0].unit_price)).toBeGreaterThan(0);
    expect(m.rows[0].user_id).toBe(await id.user("novak"));
  });

  it("je idempotentní: stejné UUID odeslané dvakrát odečte jen jednou", async () => {
    const before = await stockQty(db, "D-1002", "A");
    const args = { id: randomUUID(), part: await id.part("D-1002"), location: await id.location("A"), machine: await id.machine("VS-02") };
    const first = await issue("novak", args);
    const second = await issue("novak", args);
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(await stockQty(db, "D-1002", "A")).toBe(before - 1);
  });

  it("bez stroje vyžaduje poznámku", async () => {
    const args = { part: await id.part("D-1008"), location: await id.location("B"), machine: null };
    await expect(issue("novak", args)).rejects.toThrow(/SKLAD:chybi_stroj/);
    const ok = await issue("novak", { ...args, note: "Rozvaděč haly 1" });
    expect(ok.duplicate).toBe(false);
  });

  it("odmítne nulové nebo záporné množství", async () => {
    const args = { part: await id.part("D-1008"), location: await id.location("B"), machine: await id.machine("VS-01") };
    await expect(issue("novak", { ...args, qty: 0 })).rejects.toThrow(/SKLAD:neplatne_mnozstvi/);
    await expect(issue("novak", { ...args, qty: -2 })).rejects.toThrow(/SKLAD:neplatne_mnozstvi/);
  });

  it("nepovolí výdej na vyřazený stroj", async () => {
    await expect(
      issue("novak", { part: await id.part("D-1008"), location: await id.location("B"), machine: await id.machine("VS-00") }),
    ).rejects.toThrow(/SKLAD:neplatny_stroj/);
  });
});

describe("oprávnění", () => {
  it("zákazník ani nákup nesmí vydávat", async () => {
    const args = { part: await id.part("D-1001"), location: await id.location("A"), machine: await id.machine("VS-01") };
    await expect(issue("zakaznik", args)).rejects.toThrow(/SKLAD:nedostatecna_opravneni/);
    await expect(issue("dvorakova", args)).rejects.toThrow(/SKLAD:nedostatecna_opravneni/);
  });

  it("nepřihlášený (anon) nevidí data ani nemůže volat funkce", async () => {
    await expect(asLogin(db, null, "select * from sklad.parts")).rejects.toThrow(/permission denied/);
    await expect(
      asLogin(db, null, "select sklad.issue_part($1, $2, $3, null, 1)", [randomUUID(), await id.part("D-1001"), await id.location("A")]),
    ).rejects.toThrow(/permission denied/);
  });

  it("zákazník čte data, ale nemůže zakládat díly ani měnit minimum", async () => {
    const parts = await asLogin(db, "zakaznik", "select code from sklad.parts");
    expect(parts.length).toBeGreaterThan(0);
    await expect(asLogin(db, "zakaznik", "insert into sklad.parts (code, name) values ('X-1', 'Test')")).rejects.toThrow(
      /row-level security/,
    );
    const updated = await asLogin(db, "zakaznik", "update sklad.stock set min_qty = 99 returning part_id");
    expect(updated).toHaveLength(0);
  });

  it("nikdo nemůže přímo měnit stav skladu, jen přes funkce", async () => {
    await expect(asLogin(db, "admin", "update sklad.stock set qty = 1000")).rejects.toThrow(/permission denied/);
    await expect(
      asLogin(db, "admin", "insert into sklad.movements (id, type, branch_id, part_id, location_id, user_id, qty_change) select gen_random_uuid(), 'prijem', branch_id, (select id from sklad.parts limit 1), id, (select id from sklad.users limit 1), 5 from sklad.locations limit 1"),
    ).rejects.toThrow(/permission denied/);
  });

  it("hash PINu není čitelný ani pro admina", async () => {
    await expect(asLogin(db, "admin", "select secret_hash from sklad.users")).rejects.toThrow(/permission denied/);
  });

  it("uživatel bez role admin vidí v tabulce uživatelů jen sebe", async () => {
    const rows = await asLogin<{ login: string }>(db, "novak", "select login from sklad.users");
    expect(rows.map((r) => r.login)).toEqual(["novak"]);
    const names = await asLogin(db, "zakaznik", "select full_name from sklad.user_names");
    expect(names.length).toBeGreaterThan(1);
  });

  it("deaktivovaný uživatel okamžitě ztrácí přístup", async () => {
    await db.query("update sklad.users set active = false where login = 'svoboda'");
    try {
      const rows = await asLogin(db, "svoboda", "select id from sklad.parts");
      expect(rows).toHaveLength(0);
      await expect(
        issue("svoboda", { part: await id.part("D-1001"), location: await id.location("A"), machine: await id.machine("VS-01") }),
      ).rejects.toThrow(/SKLAD:neprihlasen/);
    } finally {
      await db.query("update sklad.users set active = true where login = 'svoboda'");
    }
  });
});

describe("audit log je nezměnitelný", () => {
  it("pohyb nelze upravit ani smazat – ani vlastníkem databáze", async () => {
    await expect(db.query("update sklad.movements set qty_change = -100 where id = (select id from sklad.movements limit 1)")).rejects.toThrow(
      /SKLAD:pohyby_nelze_menit/,
    );
    await expect(db.query("delete from sklad.movements where id = (select id from sklad.movements limit 1)")).rejects.toThrow(
      /SKLAD:pohyby_nelze_menit/,
    );
    await expect(asLogin(db, "admin", "delete from sklad.movements")).rejects.toThrow(/permission denied/);
  });
});

describe("minimální stav a upozornění", () => {
  it("pokles pod minimum vytvoří upozornění, příjem ho vyřeší", async () => {
    const part = await id.part("D-1009");
    const loc = await id.location("B");
    const current = await stockQty(db, "D-1009", "B");
    await db.query("update sklad.stock set min_qty = $1 where part_id = $2 and location_id = $3", [current, part, loc]);

    const result = await issue("novak", { part, location: loc, machine: await id.machine("KO-01") });
    expect(result.below_min).toBe(true);
    const open = await db.query("select 1 from sklad.alerts where part_id = $1 and location_id = $2 and resolved_at is null", [part, loc]);
    expect(open.rowCount).toBe(1);

    // Druhý výdej pod minimem nevytvoří další upozornění.
    await issue("novak", { part, location: loc, machine: await id.machine("KO-01") });
    const stillOne = await db.query("select 1 from sklad.alerts where part_id = $1 and location_id = $2 and resolved_at is null", [part, loc]);
    expect(stillOne.rowCount).toBe(1);

    await asLogin(db, "admin", "select sklad.receive_part($1, $2, $3, 10, 'test')", [randomUUID(), part, loc]);
    const resolved = await db.query("select 1 from sklad.alerts where part_id = $1 and location_id = $2 and resolved_at is null", [part, loc]);
    expect(resolved.rowCount).toBe(0);
  });

  it("příjem smí jen admin", async () => {
    await expect(
      asLogin(db, "novak", "select sklad.receive_part($1, $2, $3, 10)", [randomUUID(), await id.part("D-1001"), await id.location("A")]),
    ).rejects.toThrow(/SKLAD:nedostatecna_opravneni/);
  });
});

describe("storno", () => {
  it("skladník stornuje vlastní výdej, stav se vrátí, podruhé to nejde", async () => {
    const before = await stockQty(db, "D-1003", "A");
    const original = randomUUID();
    await issue("novak", { id: original, part: await id.part("D-1003"), location: await id.location("A"), machine: await id.machine("VS-03") });
    expect(await stockQty(db, "D-1003", "A")).toBe(before - 1);

    await asLogin(db, "novak", "select sklad.reverse_movement($1, $2)", [randomUUID(), original]);
    expect(await stockQty(db, "D-1003", "A")).toBe(before);
    await expect(asLogin(db, "novak", "select sklad.reverse_movement($1, $2)", [randomUUID(), original])).rejects.toThrow(
      /SKLAD:jiz_stornovano/,
    );
  });

  it("skladník nemůže stornovat cizí výdej, admin ano", async () => {
    const original = randomUUID();
    await issue("svoboda", { id: original, part: await id.part("D-1003"), location: await id.location("A"), machine: await id.machine("VS-03") });
    await expect(asLogin(db, "novak", "select sklad.reverse_movement($1, $2)", [randomUUID(), original])).rejects.toThrow(
      /SKLAD:storno_nepovoleno/,
    );
    await asLogin(db, "admin", "select sklad.reverse_movement($1, $2)", [randomUUID(), original]);
  });

  it("storno storna není možné", async () => {
    const original = randomUUID();
    const reversal = randomUUID();
    await issue("novak", { id: original, part: await id.part("D-1003"), location: await id.location("A"), machine: await id.machine("VS-03") });
    await asLogin(db, "novak", "select sklad.reverse_movement($1, $2)", [reversal, original]);
    await expect(asLogin(db, "admin", "select sklad.reverse_movement($1, $2)", [randomUUID(), reversal])).rejects.toThrow(
      /SKLAD:storno_nelze_stornovat/,
    );
  });
});

describe("inventura", () => {
  it("zapíše rozdíl mezi spočítaným a evidovaným stavem", async () => {
    const part = await id.part("D-1013");
    const loc = await id.location("B");
    const before = await stockQty(db, "D-1013", "B");
    const rows = await asLogin<{ r: { delta: number } }>(db, "admin", "select sklad.adjust_inventory($1, $2, $3, $4) as r", [
      randomUUID(),
      part,
      loc,
      before - 2,
    ]);
    expect(Number(rows[0].r.delta)).toBe(-2);
    expect(await stockQty(db, "D-1013", "B")).toBe(before - 2);
  });
});

describe("přihlášení", () => {
  const login = (name: string, secret: string) =>
    asLogin<{ id: string; role: string }>(db, null, "select * from sklad.login($1, $2)", [name, secret]);

  it("vrátí uživatele při správném PINu a nic při špatném", async () => {
    expect((await login("novak", "1111"))[0].role).toBe("skladnik");
    expect(await login("novak", "0000")).toHaveLength(0);
    expect(await login("neexistuje", "1111")).toHaveLength(0);
  });

  it("po 5 chybných pokusech účet na 15 minut zablokuje", async () => {
    for (let i = 0; i < 5; i += 1) expect(await login("dvorakova", "0000")).toHaveLength(0);
    await expect(login("dvorakova", "3333")).rejects.toThrow(/SKLAD:ucet_zablokovan/);
    await asLogin(db, "admin", "select sklad.set_secret((select id from sklad.users where login = 'dvorakova'), '3333')");
    expect(await login("dvorakova", "3333")).toHaveLength(1);
  });

  it("PIN musí mít 4–8 číslic, admin může mít PIN nebo heslo alespoň 10 znaků", async () => {
    await expect(
      asLogin(db, "admin", "select sklad.create_user('test.pin', 'Test', 'skladnik', '12')"),
    ).rejects.toThrow(/SKLAD:neplatny_pin/);
    await expect(
      asLogin(db, "admin", "select sklad.create_user('test.admin', 'Test', 'admin', 'kratke')"),
    ).rejects.toThrow(/SKLAD:neplatny_pin/);
    await asLogin(db, "admin", "select sklad.create_user('test.admin.pin', 'Test', 'admin', '8112')");
    expect(await login("test.admin.pin", "8112")).toHaveLength(1);
    await asLogin(db, "admin", "select sklad.create_user('test.ok', 'Test OK', 'skladnik', '123456')");
    expect(await login("test.ok", "123456")).toHaveLength(1);
  });
});
