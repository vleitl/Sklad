import { NextResponse, type NextRequest } from "next/server";
import { canAccess, homeFor } from "@/lib/roles";
import { SESSION_COOKIE, verifySession } from "@/lib/session-token";

/**
 * Rychlá kontrola před vykreslením: nepřihlášené pošle na /login, cizí roli na její úvod.
 * Skutečná ochrana dat je v databázi (RLS) a v requireUser/apiUser.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const isApi = pathname.startsWith("/api/");

  if (pathname === "/login") {
    return session ? NextResponse.redirect(new URL(homeFor(session.role), request.url)) : NextResponse.next();
  }
  if (!session) {
    if (isApi) return NextResponse.json({ error: "Nejste přihlášen." }, { status: 401 });
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (!canAccess(session.role, pathname)) {
    if (isApi) return NextResponse.json({ error: "K této akci nemáte oprávnění." }, { status: 403 });
    return NextResponse.redirect(new URL(homeFor(session.role), request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|sw\\.js|manifest\\.webmanifest|icons/|brand/|favicon\\.ico|offline\\.html).*)"],
};
