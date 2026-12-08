import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { UserRole } from "@/db/types";
import { homeFor } from "@/lib/roles";
import { SESSION_COOKIE, SESSION_HOURS, signSession, verifySession, type Session } from "@/lib/session-token";

export type { Session };

export const getSession = cache(async (): Promise<Session | null> => {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
});

/** Pro stránky: bez přihlášení přesměruje na /login, s jinou rolí na úvodní stránku role. */
export async function requireUser(roles?: readonly UserRole[]): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (roles && !roles.includes(session.role)) redirect(homeFor(session.role));
  return session;
}

/** Pro API: vrací null místo přesměrování. */
export async function apiUser(roles: readonly UserRole[]): Promise<Session | null> {
  const session = await getSession();
  if (!session || !roles.includes(session.role)) return null;
  return session;
}

export async function startSession(session: Session): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, await signSession(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
