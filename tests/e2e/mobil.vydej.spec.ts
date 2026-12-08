import { expect, test } from "@playwright/test";
import { login, movementCount, startIssue, stockQty, USERS } from "./helpers";

test.describe("mobilní výdej", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, USERS.skladnik);
    await expect(page).toHaveURL(/\/vydej$/);
    await expect(page.getByTestId("online-status")).toHaveText("Online");
  });

  test("výdej ručně zadaným kódem sníží stav v databázi o 1", async ({ page }) => {
    const before = await stockQty("D-1001", "A");
    await startIssue(page, "D-1001");
    await page.getByRole("button", { name: "Vydat" }).click();
    await expect(page.getByText(/^Vydáno: D-1001/)).toBeVisible();
    await expect.poll(() => stockQty("D-1001", "A")).toBe(before - 1);
    await expect(page.getByRole("table").getByText("D-1001 Ložisko 6204-2RS").first()).toBeVisible();
  });

  test("výdej podle alternativního čárového kódu a s množstvím 3", async ({ page }) => {
    const before = await stockQty("D-1005", "A");
    await startIssue(page, "2000000010050");
    await expect(page.getByTestId("part-name")).toHaveText("Těsnicí kroužek O-ring 40x3");
    await page.getByLabel("Množství (ks)").fill("3");
    await page.getByRole("button", { name: "Vydat" }).click();
    await expect.poll(() => stockQty("D-1005", "A")).toBe(before - 3);
  });

  test("neznámý kód ukáže srozumitelnou chybu", async ({ page }) => {
    await page.getByLabel("Kód dílu (ruční zadání)").fill("NEEXISTUJE-1");
    await page.getByRole("button", { name: "Vyhledat" }).click();
    await expect(page.locator(".msg.error")).toContainText("nebyl nalezen");
  });

  test("bez povolené kamery aplikace nespadne a ruční zadání funguje", async ({ page }) => {
    await page.getByRole("button", { name: "Skenovat kamerou" }).click();
    await expect(page.getByText(/Kameru se nepodařilo spustit/)).toBeVisible();
    await startIssue(page, "D-1008");
    await expect(page.getByRole("button", { name: "Vydat" })).toBeEnabled();
  });

  test("rozpracovaný výdej přežije obnovení stránky", async ({ page }) => {
    await startIssue(page, "D-1002", "VS-02 – Vstřikovací lis 2");
    await page.getByLabel("Množství (ks)").fill("2");
    await page.getByLabel("Poznámka").fill("výměna ložiska");
    await page.reload();
    await expect(page.getByTestId("part-name")).toHaveText("Ložisko 6305-ZZ");
    await expect(page.getByLabel("Množství (ks)")).toHaveValue("2");
    await expect(page.getByLabel("Poznámka")).toHaveValue("výměna ložiska");
    await expect(page.getByLabel("Stroj")).toHaveValue(/.+/);
  });

  test("výdej bez signálu se uloží v telefonu a po připojení zapíše právě jednou", async ({ page, context }) => {
    const before = await stockQty("D-1011", "C");
    const movementsBefore = await movementCount("D-1011");
    await startIssue(page, "D-1011", "BA-01 – Balicí linka");

    await context.setOffline(true);
    await page.getByRole("button", { name: "Vydat" }).click();
    await expect(page.getByTestId("online-status")).toHaveText("Offline");
    await expect(page.getByTestId("pending-count")).toHaveText("Čeká na odeslání: 1");
    await expect(page.getByText(/Uloženo v telefonu/)).toBeVisible();
    expect(await stockQty("D-1011", "C")).toBe(before);

    // Ani obnovení stránky bez signálu frontu nesmaže.
    await context.setOffline(false);
    await page.reload();
    await expect(page.getByTestId("pending-count")).toBeHidden();
    await expect.poll(() => stockQty("D-1011", "C")).toBe(before - 1);
    expect(await movementCount("D-1011")).toBe(movementsBefore + 1);
  });

  test("skladník může stornovat svůj výdej", async ({ page }) => {
    const before = await stockQty("D-1003", "A");
    await startIssue(page, "D-1003");
    await page.getByRole("button", { name: "Vydat" }).click();
    await expect.poll(() => stockQty("D-1003", "A")).toBe(before - 1);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("row", { name: /D-1003/ }).first().getByRole("button", { name: "Storno" }).click();
    await expect(page.getByText(/^Stornováno: D-1003/)).toBeVisible();
    await expect.poll(() => stockQty("D-1003", "A")).toBe(before);
  });

  test("skladník se nedostane do přehledů ani administrace", async ({ page }) => {
    await page.goto("/admin/dily");
    await expect(page).toHaveURL(/\/vydej$/);
    await page.goto("/prehled");
    await expect(page).toHaveURL(/\/vydej$/);
  });
});
