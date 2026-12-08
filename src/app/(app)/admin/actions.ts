"use server";

import { sql } from "kysely";
import type { UserRole } from "@/db/types";
import type { ActionState } from "@/lib/action-state";
import { adminAction, form } from "@/lib/admin";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/offline-queue";

const UNITS = ["ks", "l", "m", "kg", "bal"] as const;
const ROLES: readonly UserRole[] = ["admin", "skladnik", "nakup", "zakaznik"];

async function branchId(tx: Parameters<Parameters<typeof adminAction>[1]>[0]): Promise<string> {
  const row = await tx.selectFrom("branches").select("id").orderBy("created_at").executeTakeFirstOrThrow();
  return row.id;
}

function unit(data: FormData): string {
  const value = String(data.get("unit") ?? "ks");
  if (!(UNITS as readonly string[]).includes(value)) throw new AppError("validace", "Neplatná jednotka.");
  return value;
}

// ---------------------------------------------------------------------------
// Díly
// ---------------------------------------------------------------------------

export async function createPart(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/dily", async (tx) => {
    const code = form.text(data, "code", "Kód", { max: 40 }).toUpperCase();
    const name = form.text(data, "name", "Název");
    const price = form.number(data, "price", "Cena");
    const locationId = form.uuid(data, "locationId", "lokaci");
    const minQty = form.number(data, "minQty", "Minimum");
    const part = await tx
      .insertInto("parts")
      .values({ code, name, unit: unit(data) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx.insertInto("part_prices").values({ part_id: part.id, branch_id: await branchId(tx), price }).execute();
    await tx.insertInto("stock").values({ part_id: part.id, location_id: locationId, min_qty: minQty }).execute();
    return `Díl ${code} byl založen. Stav je 0 – naskladněte ho v Příjmu.`;
  });
}

export async function updatePart(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/dily", async (tx) => {
    const id = form.uuid(data, "id", "díl");
    await tx
      .updateTable("parts")
      .set({ name: form.text(data, "name", "Název"), unit: unit(data), active: form.bool(data, "active") })
      .where("id", "=", id)
      .execute();
    return "Uloženo.";
  });
}

export async function setPrice(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/dily", async (tx) => {
    const partId = form.uuid(data, "partId", "díl");
    const price = form.number(data, "price", "Cena");
    await tx.insertInto("part_prices").values({ part_id: partId, branch_id: await branchId(tx), price }).execute();
    return "Nová cena platí od teď. Dřívější výdeje si ponechávají původní cenu.";
  });
}

export async function addBarcode(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/dily", async (tx) => {
    const partId = form.uuid(data, "partId", "díl");
    const barcode = form.text(data, "barcode", "Čárový kód", { max: 40 });
    const clash = await tx.selectFrom("parts").select("id").where(sql`upper(code)`, "=", barcode.toUpperCase()).executeTakeFirst();
    if (clash) throw new AppError("validace", "Tento kód už je hlavním kódem jiného dílu.");
    await tx.insertInto("part_barcodes").values({ barcode, part_id: partId }).execute();
    return `Kód ${barcode} přidán.`;
  });
}

export async function removeBarcode(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/dily", async (tx) => {
    const barcode = form.text(data, "barcode", "Čárový kód", { max: 40 });
    await tx.deleteFrom("part_barcodes").where("barcode", "=", barcode).execute();
    return `Kód ${barcode} odebrán.`;
  });
}

/** Minimum pro díl v lokaci; když díl v lokaci ještě není, založí ho (se stavem 0). */
export async function setMinimum(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/dily", async (tx) => {
    const partId = form.uuid(data, "partId", "díl");
    const locationId = form.uuid(data, "locationId", "lokaci");
    const minQty = form.number(data, "minQty", "Minimum");
    const updated = await tx
      .updateTable("stock")
      .set({ min_qty: minQty })
      .where("part_id", "=", partId)
      .where("location_id", "=", locationId)
      .executeTakeFirst();
    if (Number(updated.numUpdatedRows) === 0) {
      await tx.insertInto("stock").values({ part_id: partId, location_id: locationId, min_qty: minQty }).execute();
    }
    return "Minimum uloženo.";
  });
}

// ---------------------------------------------------------------------------
// Stroje a lokace
// ---------------------------------------------------------------------------

export async function createMachine(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/stroje", async (tx) => {
    const code = form.text(data, "code", "Označení", { max: 40 }).toUpperCase();
    await tx
      .insertInto("machines")
      .values({ branch_id: await branchId(tx), code, name: form.text(data, "name", "Název") })
      .execute();
    return `Stroj ${code} přidán.`;
  });
}

export async function updateMachine(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/stroje", async (tx) => {
    await tx
      .updateTable("machines")
      .set({ name: form.text(data, "name", "Název"), active: form.bool(data, "active") })
      .where("id", "=", form.uuid(data, "id", "stroj"))
      .execute();
    return "Uloženo.";
  });
}

export async function createLocation(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/lokace", async (tx) => {
    const code = form.text(data, "code", "Kód", { max: 20 }).toUpperCase();
    if (!/^[A-Z0-9-]{1,20}$/.test(code)) throw new AppError("validace", "Kód lokace: jen písmena A–Z, číslice a pomlčka.");
    await tx
      .insertInto("locations")
      .values({ branch_id: await branchId(tx), code, name: form.text(data, "name", "Název") })
      .execute();
    return `Lokace ${code} přidána.`;
  });
}

export async function updateLocation(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/lokace", async (tx) => {
    await tx
      .updateTable("locations")
      .set({ name: form.text(data, "name", "Název"), active: form.bool(data, "active") })
      .where("id", "=", form.uuid(data, "id", "lokaci"))
      .execute();
    return "Uloženo.";
  });
}

// ---------------------------------------------------------------------------
// Uživatelé
// ---------------------------------------------------------------------------

function role(data: FormData): UserRole {
  const value = String(data.get("role") ?? "");
  if (!ROLES.includes(value as UserRole)) throw new AppError("validace", "Vyberte roli.");
  return value as UserRole;
}

export async function createUser(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/uzivatele", async (tx) => {
    const login = form.text(data, "login", "Přihlašovací jméno", { max: 40 }).toLowerCase();
    if (!/^[a-z0-9._-]{2,40}$/.test(login)) {
      throw new AppError("validace", "Přihlašovací jméno: malá písmena bez diakritiky, číslice, tečka, pomlčka.");
    }
    await sql`select sklad.create_user(${login}, ${form.text(data, "fullName", "Jméno")}, ${role(data)}::sklad.user_role,
                                       ${String(data.get("secret") ?? "")})`.execute(tx);
    return `Uživatel ${login} založen.`;
  });
}

export async function updateUser(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/uzivatele", async (tx, { userId }) => {
    const id = form.uuid(data, "id", "uživatele");
    const active = form.bool(data, "active");
    const newRole = role(data);
    if (id === userId && (!active || newRole !== "admin")) {
      throw new AppError("validace", "Sami sobě nemůžete odebrat roli administrátora ani účet deaktivovat.");
    }
    await tx
      .updateTable("users")
      .set({ full_name: form.text(data, "fullName", "Jméno"), role: newRole, active })
      .where("id", "=", id)
      .execute();
    return "Uloženo.";
  });
}

export async function resetSecret(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/uzivatele", async (tx) => {
    await sql`select sklad.set_secret(${form.uuid(data, "id", "uživatele")}, ${String(data.get("secret") ?? "")})`.execute(tx);
    return "PIN/heslo změněno a účet odblokován.";
  });
}

// ---------------------------------------------------------------------------
// Příjem a inventura
// ---------------------------------------------------------------------------

async function partByCode(tx: Parameters<Parameters<typeof adminAction>[1]>[0], raw: string) {
  const code = raw.trim().toUpperCase();
  const part =
    (await tx.selectFrom("parts").select(["id", "code", "unit"]).where(sql`upper(code)`, "=", code).executeTakeFirst()) ??
    (await tx
      .selectFrom("part_barcodes as b")
      .innerJoin("parts as p", "p.id", "b.part_id")
      .select(["p.id", "p.code", "p.unit"])
      .where(sql`upper(b.barcode)`, "=", code)
      .executeTakeFirst());
  if (!part) throw new AppError("validace", `Díl s kódem „${raw}“ neexistuje.`);
  return part;
}

export async function receive(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/prijem", async (tx) => {
    const part = await partByCode(tx, form.text(data, "code", "Kód dílu"));
    const qty = form.number(data, "qty", "Množství", { allowZero: false });
    const { rows } = await sql<{ result: { qty: number } }>`
      select sklad.receive_part(${newId()}, ${part.id}, ${form.uuid(data, "locationId", "lokaci")}, ${qty},
                                ${form.optionalText(data, "note")}) as result`.execute(tx);
    return `Přijato ${qty} ${part.unit} dílu ${part.code}. Nový stav: ${rows[0].result.qty} ${part.unit}.`;
  });
}

export async function adjust(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/admin/inventura", async (tx) => {
    const counted = form.number(data, "counted", "Spočítáno");
    const { rows } = await sql<{ result: { delta: number } }>`
      select sklad.adjust_inventory(${newId()}, ${form.uuid(data, "partId", "díl")}, ${form.uuid(data, "locationId", "lokaci")},
                                    ${counted}, ${form.optionalText(data, "note") ?? "Inventura"}) as result`.execute(tx);
    const delta = rows[0].result.delta;
    return delta === 0 ? "Stav souhlasí, nic se nezapsalo." : `Zapsán inventurní rozdíl ${delta > 0 ? "+" : ""}${delta}.`;
  });
}

export async function reverseAsAdmin(_prev: ActionState, data: FormData): Promise<ActionState> {
  return adminAction("/pohyby", async (tx) => {
    await sql`select sklad.reverse_movement(${newId()}, ${form.uuid(data, "id", "pohyb")},
                                            ${form.optionalText(data, "note") ?? "Storno administrátorem"})`.execute(tx);
    return "Pohyb stornován.";
  });
}
