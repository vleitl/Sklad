/** Podepsaný token relace. Bez závislosti na Next.js, používá ho proxy i server. */
import { jwtVerify, SignJWT } from "jose";
import type { UserRole } from "@/db/types";

export const SESSION_COOKIE = "sklad_session";
export const SESSION_HOURS = 12;

export type Session = {
  uid: string;
  role: UserRole;
  name: string;
};

const ROLES: readonly UserRole[] = ["admin", "skladnik", "nakup", "zakaznik"];

function key(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET musí mít alespoň 32 znaků");
  return new TextEncoder().encode(secret);
}

export async function signSession(session: Session): Promise<string> {
  return new SignJWT({ role: session.role, name: session.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.uid)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const role = payload.role;
    if (typeof payload.sub !== "string" || typeof payload.name !== "string") return null;
    if (typeof role !== "string" || !ROLES.includes(role as UserRole)) return null;
    return { uid: payload.sub, role: role as UserRole, name: payload.name };
  } catch {
    return null;
  }
}
