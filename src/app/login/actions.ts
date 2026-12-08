"use server";

import { sql } from "kysely";
import { redirect } from "next/navigation";
import type { UserRole } from "@/db/types";
import { startSession } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { userMessage } from "@/lib/errors";
import { homeFor } from "@/lib/roles";

export type LoginState = { error: string | null; login: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const loginName = String(formData.get("login") ?? "").trim().toLowerCase();
  const secret = String(formData.get("secret") ?? "");
  if (!loginName || !secret) return { error: "Vyplňte přihlašovací jméno i PIN.", login: loginName };

  let user: { id: string; full_name: string; role: UserRole } | undefined;
  try {
    user = await asUser(null, async (tx) => {
      const result = await sql<{ id: string; full_name: string; role: UserRole }>`
        select id, full_name, role from sklad.login(${loginName}, ${secret})`.execute(tx);
      return result.rows[0];
    });
  } catch (err) {
    return { error: userMessage(err), login: loginName };
  }
  if (!user) return { error: "Nesprávné jméno nebo PIN.", login: loginName };

  await startSession({ uid: user.id, role: user.role, name: user.full_name });
  redirect(homeFor(user.role));
}
