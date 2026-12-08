import "server-only";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { requireUser } from "@/lib/auth";
import { asUser, type Tx } from "@/lib/db";
import { AppError, userMessage } from "@/lib/errors";

/**
 * Obal pro serverové akce administrace: ověří roli admin, spustí práci v transakci
 * pod identitou uživatele (platí RLS) a převede chyby na hlášku pro formulář.
 */
export async function adminAction(
  revalidate: string,
  work: (tx: Tx, ctx: { userId: string }) => Promise<string>,
): Promise<ActionState> {
  const session = await requireUser(["admin"]);
  try {
    const message = await asUser(session.uid, (tx) => work(tx, { userId: session.uid }));
    revalidatePath(revalidate, "layout");
    return { ok: true, message };
  } catch (err) {
    if (!(err instanceof AppError)) console.error(err);
    return { ok: false, message: userMessage(err) };
  }
}

/** Čtení polí formuláře s kontrolou. Chyba se ukáže uživateli. */
export const form = {
  text(data: FormData, key: string, label: string, { required = true, max = 200 } = {}): string {
    const value = String(data.get(key) ?? "").trim();
    if (required && !value) throw new AppError("validace", `Vyplňte pole „${label}“.`);
    if (value.length > max) throw new AppError("validace", `Pole „${label}“ je příliš dlouhé.`);
    return value;
  },
  optionalText(data: FormData, key: string, max = 500): string | null {
    const value = String(data.get(key) ?? "").trim();
    return value ? value.slice(0, max) : null;
  },
  number(data: FormData, key: string, label: string, { min = 0, allowZero = true } = {}): number {
    const raw = String(data.get(key) ?? "").trim().replace(",", ".");
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < min || (!allowZero && value === 0)) {
      throw new AppError("validace", `Pole „${label}“ musí být číslo${allowZero ? "" : " větší než 0"}.`);
    }
    return value;
  },
  uuid(data: FormData, key: string, label: string): string {
    const value = String(data.get(key) ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(value)) throw new AppError("validace", `Vyberte ${label}.`);
    return value;
  },
  bool(data: FormData, key: string): boolean {
    return data.get(key) === "on" || data.get(key) === "true";
  },
};
