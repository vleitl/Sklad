import { NextResponse } from "next/server";
import { sql } from "kysely";
import { apiUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { badRequest, errorResponse, unauthorized } from "@/lib/api";
import { reverseRequestSchema } from "@/lib/issue-types";

export async function POST(request: Request) {
  const session = await apiUser(["skladnik", "admin"]);
  if (!session) return unauthorized();
  const parsed = reverseRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest();
  try {
    await asUser(session.uid, (tx) =>
      sql`select sklad.reverse_movement(${parsed.data.id}, ${parsed.data.originalId}, ${"Storno skladníkem"})`.execute(tx),
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
