import "server-only";
import { NextResponse } from "next/server";
import { dbErrorCode, userMessage } from "@/lib/errors";

/** Jednotná odpověď API při chybě: chyby dat → 4xx (nemá smysl opakovat), ostatní → 500. */
export function errorResponse(err: unknown): NextResponse {
  const code = dbErrorCode(err);
  if (code === "neprihlasen") return NextResponse.json({ error: userMessage(err) }, { status: 401 });
  if (code === "nedostatecna_opravneni") return NextResponse.json({ error: userMessage(err) }, { status: 403 });
  if (code) return NextResponse.json({ error: userMessage(err) }, { status: 422 });
  console.error(err);
  return NextResponse.json({ error: userMessage(err) }, { status: 500 });
}

export const unauthorized = () => NextResponse.json({ error: "Nejste přihlášen." }, { status: 401 });
export const badRequest = (message = "Neplatná data požadavku.") =>
  NextResponse.json({ error: message }, { status: 400 });
