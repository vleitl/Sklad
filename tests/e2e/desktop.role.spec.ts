import { expect, test } from "@playwright/test";
import { login, query, stockQty, USERS } from "./helpers";

test("nepřihlášený je přesměrován na přihlášení, API vrací 401", async ({ page, request }) => {
  await page.goto("/prehled");
  await expect(page).toHaveURL(/\/login$/);
  const res = await request.get("/api/katalog");
  expect(res.status()).toBe(401);
});

test("chybný PIN ukáže chybu a nepřihlásí", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Přihlašovací jméno").fill("svoboda");
  await page.getByLabel(/PIN/).fill("9999");
  await page.getByRole("button", { name: "Přihlásit" }).click();
  await expect(page.locator(".msg.error")).toHaveText("Nesprávné jméno nebo PIN.");
  await expect(page).toHaveURL(/\/login$/);
});

test.describe("zákazník (jen čtení)", () => {
  test.beforeEach(async ({ page }) => login(page, USERS.zakaznik));

  test("vidí přehled spotřeby s náklady a stroji", async ({ page }) => {
    await expect(page).toHaveURL(/\/prehled$/);
    await expect(page.getByRole("heading", { name: "Přehled spotřeby" })).toBeVisible();
    await expect(page.getByTestId("kpi-cost")).toContainText("Kč");
    await expect(page.getByRole("cell", { name: /VS-01/ })).toBeVisible();
  });

  test("filtr podle stroje zúží přehled", async ({ page }) => {
    await page.getByLabel("Stroj").selectOption({ label: "KO-01 – Kompresorová stanice" });
    await page.getByRole("button", { name: "Použít" }).click();
    await expect(page).toHaveURL(/stroj=/);
    await expect(page.getByRole("cell", { name: /KO-01/ })).toBeVisible();
    await expect(page.getByRole("cell", { name: /VS-01/ })).toBeHidden();
  });

  test("nemá přístup k administraci ani k výdeji", async ({ page }) => {
    await page.goto("/admin/uzivatele");
    await expect(page).toHaveURL(/\/prehled$/);
    const res = await page.request.post("/api/vydej", { data: {} });
    expect(res.status()).toBe(403);
  });

  test("stáhne CSV pohybů pro Excel", async ({ page }) => {
    await page.goto("/pohyby");
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Stáhnout CSV pro Excel" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^pohyby_.*\.csv$/);
  });
});

test.describe("administrátor a nákup", () => {
  test("nákup vidí díly pod minimem jako podklad pro objednávku", async ({ page }) => {
    await login(page, USERS.nakup);
    await expect(page).toHaveURL(/\/upozorneni$/);
    await expect(page.getByTestId("alert-count")).toBeVisible();
    await expect(page.getByRole("cell", { name: /D-1015/ })).toBeVisible();
  });

  test("admin naskladní díl přes Příjem", async ({ page }) => {
    await login(page, USERS.admin);
    const before = await stockQty("D-1014", "A");
    await page.goto("/admin/prijem");
    await page.getByLabel("Kód dílu").fill("D-1014");
    await page.getByLabel("Lokace").selectOption({ label: "A – Hlavní sklad" });
    await page.getByLabel("Množství").fill("5");
    await page.getByLabel(/Poznámka/).fill("DL 2026/123");
    await page.getByRole("button", { name: "Naskladnit" }).click();
    await expect(page.getByRole("status")).toContainText("Přijato 5 ks dílu D-1014");
    expect(await stockQty("D-1014", "A")).toBe(before + 5);
  });

  test("admin založí díl, který se pak dá vydat", async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto("/admin/dily");
    await page.getByLabel("Kód (nebo EAN)").fill("T-9001");
    await page.getByLabel("Název").fill("Testovací filtr");
    await page.getByLabel("Cena za jednotku (Kč)").fill("150");
    await page.getByLabel("Minimální stav").fill("2");
    await page.getByRole("button", { name: "Založit díl" }).click();
    await expect(page.getByRole("status")).toContainText("Díl T-9001 byl založen");
    const rows = await query("select 1 from sklad.parts where code = 'T-9001'");
    expect(rows).toHaveLength(1);
    // Nový díl se stavem 0 a minimem 2 je hned pod minimem.
    const alerts = await query(
      "select 1 from sklad.alerts a join sklad.parts p on p.id = a.part_id where p.code = 'T-9001' and a.resolved_at is null",
    );
    expect(alerts).toHaveLength(1);
  });

  test("admin vytvoří skladníka, který se hned přihlásí", async ({ page, browser }) => {
    await login(page, USERS.admin);
    await page.goto("/admin/uzivatele");
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Založit" }) });
    await form.getByLabel("Přihlašovací jméno").fill("novy.skladnik");
    await form.getByLabel("Jméno a příjmení").fill("Nový Skladník");
    await form.getByLabel("Role").selectOption({ label: "Skladník" });
    await form.getByLabel(/PIN \(4–8 číslic\)/).fill("5678");
    await form.getByRole("button", { name: "Založit" }).click();
    await expect(form.getByRole("status")).toContainText("Uživatel novy.skladnik založen");

    const other = await browser.newPage();
    await login(other, { login: "novy.skladnik", secret: "5678" });
    await expect(other).toHaveURL(/\/vydej$/);
    await other.close();
  });
});
