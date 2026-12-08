import { expect, type Page } from "@playwright/test";
import { connect, E2E_DATABASE_URL } from "../test-db";

export const USERS = {
  skladnik: { login: "novak", secret: "1111" },
  skladnik2: { login: "svoboda", secret: "2222" },
  nakup: { login: "dvorakova", secret: "3333" },
  zakaznik: { login: "zakaznik", secret: "4444" },
  admin: { login: "admin", secret: "Demo-admin-2026" },
};

export async function login(page: Page, user: { login: string; secret: string }) {
  await page.goto("/login");
  await page.getByLabel("Přihlašovací jméno").fill(user.login);
  await page.getByLabel(/PIN/).fill(user.secret);
  await page.getByRole("button", { name: "Přihlásit" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Dotaz přímo do E2E databáze (ověření, co se skutečně zapsalo). */
export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = await connect(E2E_DATABASE_URL);
  try {
    return (await client.query(sql, params)).rows as T[];
  } finally {
    await client.end();
  }
}

export async function stockQty(partCode: string, locationCode: string): Promise<number> {
  const rows = await query<{ qty: string }>(
    `select s.qty from sklad.stock s join sklad.parts p on p.id = s.part_id join sklad.locations l on l.id = s.location_id
      where p.code = $1 and l.code = $2`,
    [partCode, locationCode],
  );
  return Number(rows[0].qty);
}

export async function movementCount(partCode: string): Promise<number> {
  const rows = await query<{ n: string }>(
    "select count(*) as n from sklad.movements m join sklad.parts p on p.id = m.part_id where p.code = $1",
    [partCode],
  );
  return Number(rows[0].n);
}

/** Na stránce výdeje: vyhledá díl ručně zadaným kódem a vybere stroj. */
export async function startIssue(page: Page, code: string, machineLabel = "VS-01 – Vstřikovací lis 1") {
  await page.getByLabel("Kód dílu (ruční zadání)").fill(code);
  await page.getByRole("button", { name: "Vyhledat" }).click();
  await expect(page.getByTestId("part-name")).toBeVisible();
  await page.getByLabel("Stroj").selectOption({ label: machineLabel });
}
